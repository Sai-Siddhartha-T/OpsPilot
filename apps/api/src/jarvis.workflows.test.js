import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, Sprint, WorkItem } from './models/engineering.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Phase 6 — Autonomous Multi-Step Engineering Workflows', () => {
  const app = createApp();
  let ownerToken;
  let orgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_workflows');
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `jw-owner-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'WF Owner',
      orgName: `JW Org ${Date.now()}`,
    });
    ownerToken = reg.body.accessToken;
    orgId = reg.body.organization.id;
    const userId = reg.body.user.id;

    const proj = await Project.create({
      orgId,
      workspaceId: orgId,
      createdBy: userId,
      name: 'Release Core',
      key: 'REL',
    });
    await Sprint.create({
      orgId,
      workspaceId: orgId,
      projectId: proj._id,
      name: 'Sprint 4',
      status: 'active',
      createdBy: userId,
    });
    await WorkItem.create({
      orgId,
      workspaceId: orgId,
      projectId: proj._id,
      issueKey: 'REL-1',
      title: 'Critical payment bug',
      type: 'bug',
      status: 'todo',
      priority: 'critical',
      reporterId: userId,
    });
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('runs sprint workload analysis, CI diagnosis, release readiness, and deduplicated task planning', async () => {
    const sprintRes = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ workflow: 'sprint.analyze_workload' });
    expect(sprintRes.status).toBe(200);
    expect(sprintRes.body.data.summary.activeSprints).toBe(1);
    expect(sprintRes.body.data.summary.totalOpenItems).toBe(1);

    const ciRes = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ workflow: 'github.diagnose_ci' });
    expect(ciRes.status).toBe(200);
    expect(ciRes.body.data.stepsCompleted).toHaveLength(4);

    const releaseRes = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ workflow: 'release.assess_readiness' });
    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.data.readiness.riskLevel).toBe('high');
    expect(releaseRes.body.data.readiness.readyForRelease).toBe(false);
    expect(releaseRes.body.data.readiness.blockers.length).toBeGreaterThan(0);

    const batchRes = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({
        workflow: 'task.plan_batch',
        args: {
          tasks: [
            { title: 'Critical payment bug' }, // duplicate
            { title: 'Add smoke test for checkout', priority: 'high' },
          ],
        },
      });
    expect(batchRes.status).toBe(200);
    expect(batchRes.body.data.status).toBe('planned');
    expect(batchRes.body.data.duplicateCount).toBe(1);
    expect(batchRes.body.data.plannedCount).toBe(1);
  });

  it('rejects unknown workflow names with 404', async () => {
    const res = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ workflow: 'unknown.workflow' });
    expect(res.status).toBe(404);
  });
});
