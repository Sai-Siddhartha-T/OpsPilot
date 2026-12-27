import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Membership } from './models/identity.js';
import { WORKFLOW_TEMPLATES } from './routes/workflows.js';
import { registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot API — Phase 13 (Workflow Automation Studio)', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('workflows');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('pauses at human approval gate, blocks unauthorized resume, and completes after approval', async () => {
    const { token, orgId, userId } = await registerOrg(app, 'wf', 'WF Owner');
    const other = await registerOrg(app, 'wf-other', 'Other Owner');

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

    // Missing workflow returns 404
    const missingId = new mongoose.Types.ObjectId().toString();
    const missingRes = await request(app)
      .post(`/api/v1/workflows/${missingId}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(missingRes.status).toBe(404);

    // Cross-tenant run & resume blocked (403/404)
    const crossRun = await request(app)
      .post(`/api/v1/workflows/${wf.body.data._id}/run`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({});
    expect([403, 404]).toContain(crossRun.status);

    const crossResume = await request(app)
      .post(`/api/v1/workflows/executions/${exec.body.data._id}/resume`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ decision: 'approve' });
    expect([403, 404]).toContain(crossResume.status);

    // Viewer cannot resume (scoped strictly by { orgId, userId })
    await Membership.updateOne({ orgId, userId }, { $set: { role: 'viewer' } });
    const denied = await request(app)
      .post(`/api/v1/workflows/executions/${exec.body.data._id}/resume`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'approve' });
    expect(denied.status).toBe(403);

    // Owner approves and resumes to completion
    await Membership.updateOne({ orgId, userId }, { $set: { role: 'owner' } });
    const resumed = await request(app)
      .post(`/api/v1/workflows/executions/${exec.body.data._id}/resume`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'approve' });
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.status).toBe('completed');
    expect(resumed.body.data.stepLogs.length).toBeGreaterThanOrEqual(6);

    // Second run rejected cleanly
    const exec2 = await request(app)
      .post(`/api/v1/workflows/${wf.body.data._id}/run`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(exec2.status).toBe(201);
    const rejected = await request(app)
      .post(`/api/v1/workflows/executions/${exec2.body.data._id}/resume`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'reject' });
    expect(rejected.status).toBe(200);
    expect(['rejected', 'cancelled']).toContain(rejected.body.data.status);
  });
});
