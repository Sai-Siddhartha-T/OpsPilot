import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { WorkItem } from './models/engineering.js';
import { Membership } from './models/identity.js';
import { AIActionRequest } from './models/ai.js';
import { ToolExecution } from './models/toolExecution.js';
import { registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Stage 3 — Model Context Protocol (MCP) JSON-RPC 2.0', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('mcp');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('supports initialize, RBAC-filtered tools/list, read tools, HITL proposal persistence, JSON-RPC errors, auth, and orgId spoofing', async () => {
    const owner = await registerOrg(app, 'mcp-owner', 'MCP Owner');
    const other = await registerOrg(app, 'mcp-other', 'Other Owner');
    const { token, orgId, userId } = owner;

    // Missing auth returns 401
    const unauth = await request(app).post('/api/v1/mcp').send({ jsonrpc: '2.0', id: 0, method: 'initialize' });
    expect(unauth.status).toBe(401);

    // x-org-id spoofing returns 403
    const spoofed = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', other.orgId)
      .send({ jsonrpc: '2.0', id: 9, method: 'initialize' });
    expect(spoofed.status).toBe(403);

    // JSON-RPC invalid version & unknown method
    const badVer = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '1.0', id: 10, method: 'initialize' });
    expect(badVer.status).toBe(400);

    const badMethod = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '2.0', id: 11, method: 'unknown/method' });
    expect(badMethod.body?.error).toBeTruthy();

    // 1. initialize
    const init = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(init.status).toBe(200);
    expect(init.body.result.serverInfo.name).toBe('opspilot-mcp');

    // 2. tools/list as owner includes proposal tool and read tool
    const listOwner = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const ownerTools = listOwner.body.result.tools.map((t) => t.name);
    expect(ownerTools).toContain('opspilot_propose_work_item');

    // Read-only MCP tool invocation via tools/call
    const readToolName = ownerTools.find((n) => n !== 'opspilot_propose_work_item');
    if (readToolName) {
      const readRes = await request(app)
        .post('/api/v1/mcp')
        .set('Authorization', `Bearer ${token}`)
        .send({ jsonrpc: '2.0', id: 20, method: 'tools/call', params: { name: readToolName, arguments: {} } });
      expect(readRes.status).toBe(200);
    }

    // 3. tools/call propose_work_item pauses at pending_approval without mutating WorkItem
    const beforeItems = await WorkItem.countDocuments({ orgId });
    const callProp = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'opspilot_propose_work_item',
          arguments: { title: 'Add MCP integration docs', type: 'task', priority: 'medium' },
        },
      });
    expect(callProp.status).toBe(200);
    expect(callProp.body.result.data.status).toBe('pending_approval');
    expect(await WorkItem.countDocuments({ orgId })).toBe(beforeItems);
    const reqDoc = await AIActionRequest.findOne({ orgId, title: /Add MCP integration docs/i }).lean();
    expect(reqDoc).toBeTruthy();
    expect(reqDoc.payloadVersion).toBe(1);
    expect(reqDoc.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    const mcpExecution = await ToolExecution.findOne({ orgId, approvalRequestId: reqDoc._id }).lean();
    expect(mcpExecution?.source).toBe('mcp');
    expect(mcpExecution?.status).toBe('awaiting_approval');

    const invalidArgs = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({
        jsonrpc: '2.0',
        id: 31,
        method: 'tools/call',
        params: { name: 'opspilot_list_work_items', arguments: { limit: 101 } },
      });
    expect(invalidArgs.status).toBe(400);

    // 4. Demote to viewer scoped by { orgId, userId } -> propose tool hidden and call blocked with 403
    await Membership.updateOne({ orgId, userId }, { $set: { role: 'viewer' } });
    const listViewer = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
    expect(listViewer.body.result.tools.map((t) => t.name)).not.toContain('opspilot_propose_work_item');

    const deniedCall = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'opspilot_propose_work_item', arguments: { title: 'Sneaky' } },
      });
    expect(deniedCall.status).toBe(403);
  });
});
