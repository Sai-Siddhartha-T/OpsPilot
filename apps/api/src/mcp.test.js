import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { Membership } from './models/identity.js';

describe('OpsPilot Stage 3 — Model Context Protocol (MCP) JSON-RPC 2.0', () => {
  let mongoServer;
  const app = createApp();

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri());
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('supports initialize, RBAC-filtered tools/list, read tools, and HITL-gated proposal tool', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'mcp@ops.dev',
      password: 'StrongPassword123!',
      name: 'MCP Owner',
      orgName: 'MCP Org',
    });
    const token = reg.body.accessToken;
    const orgId = reg.body.organization.id;

    // 1. initialize
    const init = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(init.status).toBe(200);
    expect(init.body.result.serverInfo.name).toBe('opspilot-mcp');

    // 2. tools/list as owner includes proposal tool
    const listOwner = await request(app)
      .post('/api/v1/mcp')
      .set('Authorization', `Bearer ${token}`)
      .send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const ownerTools = listOwner.body.result.tools.map((t) => t.name);
    expect(ownerTools).toContain('opspilot_propose_work_item');

    // 3. tools/call propose_work_item pauses at pending_approval (never writes WorkItem directly)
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

    // 4. Demote to viewer -> propose tool hidden and call blocked with 403
    await Membership.updateOne({ orgId }, { $set: { role: 'viewer' } });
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
