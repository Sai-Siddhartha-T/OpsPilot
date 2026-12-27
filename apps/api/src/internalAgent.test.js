import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Membership } from './models/identity.js';
import { ToolExecution } from './models/toolExecution.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import { signAgentDelegationToken } from './utils/jwt.js';

describe('Delegated internal LangGraph tool boundary', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('internal-agent');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('requires an API-signed delegation, discovers current role tools, validates and persists dispatches', async () => {
    const owner = await registerOrg(app, 'internal-agent-owner', 'Internal Agent Owner');
    const developer = await createMemberToken(app, owner.orgId, 'developer', 'internal-agent-dev');
    const ownerDelegation = signAgentDelegationToken({ userId: owner.userId, orgId: owner.orgId });
    const developerDelegation = signAgentDelegationToken({ userId: developer.userId, orgId: owner.orgId });

    const missing = await request(app).post('/api/v1/internal/agent/tools').send({});
    expect(missing.status).toBe(401);

    const ownerTools = await request(app)
      .post('/api/v1/internal/agent/tools')
      .set('Authorization', `Bearer ${ownerDelegation}`)
      .send({});
    expect(ownerTools.status).toBe(200);
    const ownerCatalog = ownerTools.body.data.tools;
    expect(ownerCatalog.map((tool) => tool.name)).toContain('project.delete');
    expect(ownerCatalog.find((tool) => tool.name === 'workitem.create')?.inputSchema?.properties?.title).toBeTruthy();

    const devTools = await request(app)
      .post('/api/v1/internal/agent/tools')
      .set('Authorization', `Bearer ${developerDelegation}`)
      .send({});
    expect(devTools.status).toBe(200);
    expect(devTools.body.data.tools.map((tool) => tool.name)).not.toContain('project.delete');

    const execution = await request(app)
      .post('/api/v1/internal/agent/tools/execute')
      .set('Authorization', `Bearer ${ownerDelegation}`)
      .send({ toolName: 'project.list', args: {}, idempotencyKey: 'internal-agent-read-1' });
    expect(execution.status).toBe(200);
    expect(execution.body.data.status).toBe('succeeded');
    const saved = await ToolExecution.findById(execution.body.data.executionId).lean();
    expect(saved.source).toBe('text');
    expect(String(saved.userId)).toBe(owner.userId);

    const invalid = await request(app)
      .post('/api/v1/internal/agent/tools/execute')
      .set('Authorization', `Bearer ${ownerDelegation}`)
      .send({ toolName: 'nav.open_route', args: {} });
    expect(invalid.status).toBe(400);

    await Membership.updateOne({ orgId: owner.orgId, userId: owner.userId }, { $set: { status: 'suspended' } });
    const suspended = await request(app)
      .post('/api/v1/internal/agent/tools')
      .set('Authorization', `Bearer ${ownerDelegation}`)
      .send({});
    expect(suspended.status).toBe(403);
  });
});
