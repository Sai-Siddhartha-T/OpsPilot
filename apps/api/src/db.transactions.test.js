import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import * as dbModule from './config/db.js';
import { Project } from './models/engineering.js';
import { OutboxEvent } from './models/outboxEvent.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

const app = createApp();

describe('MongoDB Transaction Rollback & Readiness Checks', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('db_transactions');
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectIsolatedTestDb();
  });

  it('reports 200 ready on replica-set topology and 503 degraded when transactions are unavailable', async () => {
    const okRes = await request(app).get('/ready');
    expect(okRes.status).toBe(200);
    expect(okRes.body.status).toBe('ready');
    expect(okRes.body.checks.mongodb).toBe('up');
    expect(okRes.body.checks.mongoTransactions).toBe('supported');
    expect(typeof okRes.body.checks.dbLatencyMs).toBe('number');

    const spy = vi.spyOn(dbModule, 'getDatabaseHealthDetails').mockResolvedValueOnce({
      ready: true,
      topology: 'standalone',
      transactions: false,
      pingMs: 1.2,
    });
    const degradedRes = await request(app).get('/ready');
    expect(degradedRes.status).toBe(503);
    expect(degradedRes.body.status).toBe('degraded');
    expect(degradedRes.body.checks.mongoTransactions).toBe('unsupported');
    spy.mockRestore();
  });

  it('rolls back multi-document writes atomically on error with zero partial commits', async () => {
    const orgId = new (await import('mongoose')).default.Types.ObjectId();
    const userId = new (await import('mongoose')).default.Types.ObjectId();
    const key = `TX${crypto.randomUUID().slice(0, 5).toUpperCase()}`;

    await expect(
      dbModule.withDatabaseTransaction(async (session) => {
        await Project.create([{
          orgId,
          workspaceId: orgId,
          name: 'Rollback Me',
          key,
          createdBy: userId,
        }], { session });
        await OutboxEvent.create([{
          eventId: crypto.randomUUID(),
          schemaVersion: 1,
          orgId,
          entityType: 'project',
          entityId: key,
          eventType: 'entity:mutated',
        }], { session });
        throw new Error('force_transaction_rollback');
      })
    ).rejects.toThrow('force_transaction_rollback');

    expect(await Project.countDocuments({ orgId, key })).toBe(0);
    expect(await OutboxEvent.countDocuments({ orgId, entityId: key })).toBe(0);
  });
});
