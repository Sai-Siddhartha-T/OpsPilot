import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { Membership } from './models/identity.js';
import { WORKFLOW_TEMPLATES } from './routes/workflows.js';

describe('OpsPilot API — Phase 13 (Workflow Automation Studio)', () => {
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

  it('pauses at human approval gate, blocks unauthorized resume, and completes after approval', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'wf@ops.dev',
      password: 'StrongPassword123!',
      name: 'WF Owner',
      orgName: 'WF Org',
    });
    const token = reg.body.accessToken;
    const orgId = reg.body.organization.id;

    const tpl = WORKFLOW_TEMPLATES[0];
    const wf = await request(app)
      .post('/api/v1/workflows')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: tpl.name,
        description: tpl.description,
        triggerType: tpl.triggerType,
        triggerEvent: tpl.triggerEvent,
        nodes: tpl.nodes,
      });
    expect(wf.status).toBe(201);

    const exec = await request(app)
      .post(`/api/v1/workflows/${wf.body.data._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(exec.status).toBe(201);
    expect(exec.body.data.status).toBe('awaiting_approval');
    expect(exec.body.data.approvalActionId).toBeTruthy();

    // Viewer cannot resume
    await Membership.updateOne({ orgId }, { $set: { role: 'viewer' } });
    const denied = await request(app)
      .post(`/api/v1/workflows/executions/${exec.body.data._id}/resume`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'approve' });
    expect(denied.status).toBe(403);

    // Owner approves and resumes to completion
    await Membership.updateOne({ orgId }, { $set: { role: 'owner' } });
    const resumed = await request(app)
      .post(`/api/v1/workflows/executions/${exec.body.data._id}/resume`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'approve' });
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.status).toBe('completed');
    expect(resumed.body.data.stepLogs.length).toBeGreaterThanOrEqual(6);
  });
});
