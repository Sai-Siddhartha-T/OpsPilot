import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { Membership } from './models/identity.js';
import { AIActionRequest } from './routes/ai.js';

describe('OpsPilot API — Phase 5 (HITL AI Approval Engine)', () => {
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

  it('blocks unauthorized users from approving AI actions and executes upon owner approval', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'lead@hitl.dev',
      password: 'StrongPassword123!',
      name: 'Lead Owner',
      orgName: 'HITL Org',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.accessToken;
    const orgId = reg.body.organization.id;
    const wsId = reg.body.workspace.id;

    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ workspaceId: wsId, name: 'AI Ops', key: 'AIO' });
    expect(projRes.status).toBe(201);

    const action = await AIActionRequest.create({
      orgId,
      requestedByUserId: reg.body.user.id,
      actionType: 'workitem.create',
      riskLevel: 'standard',
      title: 'Create task from Developer Agent',
      rationale: 'Pausing for human approval',
      payload: {
        projectId: projRes.body.data._id,
        type: 'task',
        title: 'Harden webhook rate limiter',
        priority: 'medium',
        status: 'todo',
      },
      status: 'pending_approval',
    });

    // Demote to developer (lacks ai:approve_standard) -> must be blocked
    await Membership.updateOne({ orgId }, { $set: { role: 'developer' } });
    const denied = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/approve`)
      .set('Authorization', `Bearer ${token}`);
    expect(denied.status).toBe(403);

    // Stale payloadVersion must be rejected with 409
    await Membership.updateOne({ orgId }, { $set: { role: 'owner' } });
    const stale = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ payloadVersion: 99 });
    expect(stale.status).toBe(409);

    // Single-record fetch works
    const single = await request(app)
      .get(`/api/v1/ai/actions/${action._id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(single.status).toBe(200);
    expect(single.body.data.status).toBe('pending_approval');

    // Owner approves -> executed
    const approved = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ payloadVersion: 1 });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('executed');
    expect(approved.body.data.executionResult.issueKey).toBe('AIO-1');

    // Double-approval must be rejected with 409
    const doubleApprove = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .send({ payloadVersion: 1 });
    expect(doubleApprove.status).toBe(409);
  });
});
