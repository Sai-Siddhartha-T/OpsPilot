import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AIActionRequest } from './models/ai.js';
import { AuditLog } from './models/identity.js';
import { WorkflowRun } from './models/workflowRun.js';
import { buildExecutionPlan, extractEntities } from './jarvis/planner.js';
import { createMemberToken, registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('JARVIS Autonomous Intelligence — Planner, TTL & Durable Workflows', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_autonomous');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('extracts entities and detects ambiguity before execution', () => {
    const ent = extractEntities('Diagnose failing CI on Sai-Siddhartha-T/OpsPilot for OPS-42 high priority');
    expect(ent.repoFullName).toBe('Sai-Siddhartha-T/OpsPilot');
    expect(ent.issueKey).toBe('OPS-42');
    expect(ent.priority).toBe('high');

    const ambiguous = buildExecutionPlan({ prompt: 'help me do something', role: 'owner' });
    expect(ambiguous.clarificationNeeded).toBe(true);
    expect(ambiguous.steps.length).toBe(0);

    const delNoTarget = buildExecutionPlan({ prompt: 'delete project', role: 'owner' });
    expect(delNoTarget.clarificationNeeded).toBe(true);
    expect(delNoTarget.highestRisk).toBe('R4');
    expect(delNoTarget.requiresApproval).toBe(true);
  });

  it('plans cross-module analysis and respects RBAC role restrictions', async () => {
    const owner = await registerOrg(app, 'plan-owner');
    const viewer = await createMemberToken(app, owner.orgId, 'viewer', 'plan-viewer');

    const planRes = await request(app)
      .post('/api/v1/jarvis/plan')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ prompt: 'Analyze risks across my projects and GitHub PRs' });
    expect(planRes.status).toBe(200);
    expect(planRes.body.data.intent).toBe('cross_module_analysis');
    expect(planRes.body.data.steps.length).toBeGreaterThanOrEqual(4);
    expect(planRes.body.data.highestRisk).toBe('R0');

    // Viewer lacks ai:invoke — blocked from planner endpoint
    const viewerPlan = await request(app)
      .post('/api/v1/jarvis/plan')
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ prompt: 'Analyze risks' });
    expect(viewerPlan.status).toBe(403);
  });

  it('attaches bounded default expiresAt TTL to R4 AIActionRequest records', async () => {
    const owner = await registerOrg(app, 'ttl-owner');
    const before = Date.now();
    const res = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        toolName: 'project.delete',
        args: { projectId: '000000000000000000000000', reason: 'ttl check' },
        source: 'text',
      });
    expect(res.status).toBe(202);
    const action = await AIActionRequest.findById(res.body.data.approvalRequestId).lean();
    expect(action.expiresAt).toBeTruthy();
    expect(new Date(action.expiresAt).getTime()).toBeGreaterThan(before + 60_000);
  });

  it('persists WorkflowRun, deduplicates by idempotencyKey, logs uniform ops.analyze_risks steps, isolates tenants & cancels planned runs', async () => {
    const orgA = await registerOrg(app, 'wf-a');
    const orgB = await registerOrg(app, 'wf-b');
    const idemKey = uniqueTag('wf-idem');

    const run1 = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({ workflow: 'ops.analyze_risks', idempotencyKey: idemKey });
    expect(run1.status).toBe(200);
    expect(run1.body.data.runId).toBeTruthy();
    expect(run1.body.data.stepsCompleted.length).toBe(4);
    expect(run1.body.data.deduplicated).toBe(false);

    // Repeat with same idempotencyKey returns persisted run without duplicating
    const run2 = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({ workflow: 'ops.analyze_risks', idempotencyKey: idemKey });
    expect(run2.status).toBe(200);
    expect(run2.body.data.runId).toBe(run1.body.data.runId);
    expect(run2.body.data.deduplicated).toBe(true);

    // Cross-tenant GET blocked
    const crossGet = await request(app)
      .get(`/api/v1/jarvis/workflows/runs/${run1.body.data.runId}`)
      .set('Authorization', `Bearer ${orgB.token}`);
    expect(crossGet.status).toBe(404);

    // Cancellation works for planned workflow runs and writes audit log
    const planned = await request(app)
      .post('/api/v1/jarvis/workflows/run')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({
        workflow: 'task.plan_batch',
        args: { tasks: [{ title: `Cancelable ${uniqueTag('t')}`, priority: 'low' }] },
      });
    expect(planned.status).toBe(200);
    expect(planned.body.data.status).toBe('planned');

    const cancel = await request(app)
      .post(`/api/v1/jarvis/workflows/runs/${planned.body.data.runId}/cancel`)
      .set('Authorization', `Bearer ${orgA.token}`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('cancelled');

    const audit = await AuditLog.findOne({
      orgId: orgA.orgId,
      action: 'jarvis.workflow.cancelled',
      resourceId: planned.body.data.runId,
    }).lean();
    expect(audit).toBeTruthy();

    const listA = await request(app)
      .get('/api/v1/jarvis/workflows/runs')
      .set('Authorization', `Bearer ${orgA.token}`);
    expect(listA.status).toBe(200);
    expect(listA.body.data.length).toBeGreaterThanOrEqual(2);
    expect(await WorkflowRun.countDocuments({ orgId: orgA.orgId, idempotencyKey: idemKey })).toBe(1);
  });
});
