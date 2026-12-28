import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import { ToolExecution } from './models/toolExecution.js';
import { dispatchTool } from './jarvis/toolDispatcher.js';

const { handler } = vi.hoisted(() => ({ handler: vi.fn() }));
vi.mock('./jarvis/toolRegistry.js', async () => {
  const { z } = await import('zod');
  return { getToolSpec: (name) => ({
    name, category: 'projects', operation: ['example.slow-write', 'example.autowrite'].includes(name) ? 'write' : 'read', risk: 'R0',
    permissions: ['project:read'], requiresApproval: false, timeoutMs: name === 'example.slow-write' ? 10 : 5000,
    inputSchema: z.object({ limit: z.number().int() }), handler,
  }) };
});
vi.mock('./services/audit.js', () => ({ writeAuditLog: vi.fn().mockResolvedValue(null) }));
vi.mock('./realtime/socket.js', () => ({ emitToRoom: vi.fn() }));

beforeAll(async () => {
  await connectIsolatedTestDb('tool-reliability');
  await ToolExecution.init();
});
afterAll(disconnectIsolatedTestDb);

describe('tool execution reservation', () => {
  it('runs one handler for concurrent requests and rejects changed arguments', async () => {
    handler.mockReset().mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { count: 1 };
    });
    const options = {
      name: 'example.read', args: { limit: 1 }, idempotencyKey: 'one-request',
      tenant: { orgId: '507f1f77bcf86cd799439011', role: 'owner' },
      auth: { userId: '507f1f77bcf86cd799439012' },
    };
    const results = await Promise.all(Array.from({ length: 100 }, () => dispatchTool(options)));
    expect(handler).toHaveBeenCalledTimes(1);
    expect(new Set(results.map((result) => result.executionId)).size).toBe(1);
    expect(await ToolExecution.countDocuments({ toolName: 'example.read' })).toBe(1);
    await expect(dispatchTool({ ...options, args: { limit: 2 } })).rejects.toThrow(/different arguments/);
    const retry = await dispatchTool(options);
    expect(retry.status).toBe('succeeded');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('marks timed out mutations ambiguous and does not retry the side effect under the same key', async () => {
    handler.mockReset().mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return { updated: true };
    });
    const options = {
      name: 'example.slow-write', args: { limit: 1 }, idempotencyKey: 'slow-write-once',
      tenant: { orgId: '507f1f77bcf86cd799439011', role: 'owner' },
      auth: { userId: '507f1f77bcf86cd799439012' },
    };
    await expect(dispatchTool(options)).rejects.toThrow(/timeout/i);
    const record = await ToolExecution.findOne({ toolName: 'example.slow-write' }).lean();
    expect(record.status).toBe('ambiguous');
    expect(record.resultSummary).toMatchObject({ outcome: 'unknown', retryAllowed: false });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const retry = await dispatchTool(options);
    expect(retry.status).toBe('ambiguous');
    expect(retry.deduplicated).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('deduplicates legacy writes that omit a caller idempotency key', async () => {
    handler.mockReset().mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { id: 'created-once' };
    });
    const options = {
      name: 'example.autowrite', args: { limit: 7 },
      tenant: { orgId: '507f1f77bcf86cd799439021', role: 'owner' },
      auth: { userId: '507f1f77bcf86cd799439022' },
    };
    const [first, retry] = await Promise.all([dispatchTool(options), dispatchTool(options)]);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(first.executionId).toBe(retry.executionId);
    expect([first, retry].filter((result) => result.deduplicated)).toHaveLength(1);
  });
});
