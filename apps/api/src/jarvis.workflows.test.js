import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, Sprint, WorkItem } from './models/engineering.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Phase 6 — Autonomous Multi-Step Engineering Workflows', () => {
  const app = createApp();
  let ownerToken;
  let viewerToken;
  let otherToken;
  let orgId;
  let otherOrgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_workflows');
    const owner = await registerOrg(app, 'jw-owner', 'WF Owner');
    ownerToken = owner.token;
    orgId = owner.orgId;
    const other = await registerOrg(app, 'jw-other', 'Other Owner');
    otherToken = other.token;
    otherOrgId = other.orgId;
    viewerToken = (await createMemberToken(app, orgId, 'viewer', 'jw-viewer')).token;

    const proj = await Project.create({
      orgId,
      workspaceId: orgId,
      createdBy: owner.userId,
      name: 'Release Core',
      key: 'REL',
    });
    await Sprint.create({
      orgId,
      workspaceId: orgId,
      projectId: proj._id,
      name: 'Sprint 4',
      status: 'active',
      createdBy: owner.userId,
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
      reporterId: owner.userId,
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

    const beforeCount = await WorkItem.countDocuments({ orgId });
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
    // Planning workflow does not mutate WorkItem collection without approval
    expect(await WorkItem.countDocuments({ orgId })).toBe(beforeCount);

    // Re-run with identical batch produces same deterministic dedup counts
    const rerun = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({
        workflow: 'task.plan_batch',
        args: {
          tasks: [
            { title: 'Critical payment bug' },
            { title: 'Add smoke test for checkout', priority: 'high' },
          ],
        },
      });
    expect(rerun.status).toBe(200);
    expect(rerun.body.data.duplicateCount).toBe(1);
    expect(rerun.body.data.plannedCount).toBe(1);
  });

  it('rejects unknown workflows (404), blocks viewer (403), isolates tenants, and blocks x-org-id spoofing (403)', async () => {
    const unknown = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ workflow: 'unknown.workflow' });
    expect(unknown.status).toBe(404);

    const viewerDenied = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${viewerToken}`)
      .set('x-org-id', orgId)
      .send({ workflow: 'sprint.analyze_workload' });
    expect(viewerDenied.status).toBe(403);

    const spoofed = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', otherOrgId)
      .send({ workflow: 'sprint.analyze_workload' });
    expect(spoofed.status).toBe(403);

    const otherSprint = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-org-id', otherOrgId)
      .send({ workflow: 'sprint.analyze_workload' });
    expect(otherSprint.status).toBe(200);
    expect(otherSprint.body.data.summary.activeSprints).toBe(0);
    expect(otherSprint.body.data.summary.totalOpenItems).toBe(0);
  });
});
