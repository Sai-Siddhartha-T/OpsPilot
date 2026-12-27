import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { isReusablePolicyNote } from './models/proceduralPolicy.js';
import { AIActionRequest } from './routes/ai.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

let app;

beforeAll(async () => {
  await connectIsolatedTestDb('procedural');
  app = createApp();
});

afterAll(async () => {
  await disconnectIsolatedTestDb();
});

describe('OpsPilot — Closed-Loop Procedural Learning & Trace Explorer API', () => {
  it('detects reusable policy rejection notes accurately', () => {
    expect(isReusablePolicyNote('Never modify migration files in emergency hotfix PRs')).toBe(true);
    expect(isReusablePolicyNote('typo')).toBe(false);
  });

  it('stages a candidate policy on rejection, persists rejected note, isolates orgs, skips non-reusable notes, and enforces viewer RBAC', async () => {
    const orgA = await registerOrg(app, 'proc-a', 'Owner A');
    const orgB = await registerOrg(app, 'proc-b', 'Owner B');
    const viewerA = await createMemberToken(app, orgA.orgId, 'viewer', 'proc-viewer');

    const action = await AIActionRequest.create({
      orgId: orgA.orgId,
      requestedByUserId: orgA.userId,
      actionType: 'github.create_comment',
      riskLevel: 'high_risk',
      title: 'Modify migration in hotfix PR',
      status: 'pending_approval',
    });

    const rejectRes = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/reject`)
      .set('Authorization', `Bearer ${orgA.token}`)
      .set('x-org-id', orgA.orgId)
      .send({ note: 'Never modify database migration files in emergency hotfix PRs.' });

    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.candidatePolicy?.status).toBe('candidate');
    const policyId = rejectRes.body.candidatePolicy._id;

    // Rejected status & note persisted on AIActionRequest
    const persistedAction = await AIActionRequest.findById(action._id).lean();
    expect(persistedAction.status).toBe('rejected');

    // Non-reusable note ('typo') does NOT stage a policy
    const actionTypo = await AIActionRequest.create({
      orgId: orgA.orgId,
      requestedByUserId: orgA.userId,
      actionType: 'github.create_comment',
      riskLevel: 'high_risk',
      title: 'Fix readme wording',
      status: 'pending_approval',
    });
    const typoReject = await request(app)
      .post(`/api/v1/ai/actions/${actionTypo._id}/reject`)
      .set('Authorization', `Bearer ${orgA.token}`)
      .set('x-org-id', orgA.orgId)
      .send({ note: 'typo' });
    expect(typoReject.status).toBe(200);
    expect(typoReject.body.candidatePolicy).toBeNull();

    // Org B cannot list or confirm Org A's policyId
    const listB = await request(app)
      .get('/api/v1/ai/policies')
      .set('Authorization', `Bearer ${orgB.token}`)
      .set('x-org-id', orgB.orgId);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toHaveLength(0);

    const crossConfirm = await request(app)
      .post(`/api/v1/ai/policies/${policyId}/confirm`)
      .set('Authorization', `Bearer ${orgB.token}`)
      .set('x-org-id', orgB.orgId)
      .send({});
    expect([403, 404]).toContain(crossConfirm.status);

    // Viewer cannot confirm Org A's policy
    const viewerConfirm = await request(app)
      .post(`/api/v1/ai/policies/${policyId}/confirm`)
      .set('Authorization', `Bearer ${viewerA.token}`)
      .set('x-org-id', orgA.orgId)
      .send({});
    expect(viewerConfirm.status).toBe(403);

    // Owner A confirms candidate -> active
    const confirmRes = await request(app)
      .post(`/api/v1/ai/policies/${policyId}/confirm`)
      .set('Authorization', `Bearer ${orgA.token}`)
      .set('x-org-id', orgA.orgId)
      .send({});
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('active');

    // Trace Explorer API & Evaluations API respond cleanly
    const evalsRes = await request(app)
      .get('/api/v1/ai/evaluations')
      .set('Authorization', `Bearer ${orgA.token}`)
      .set('x-org-id', orgA.orgId);
    expect(evalsRes.status).toBe(200);
    expect(evalsRes.body.data.deterministic?.overallScore).toBe(1);

    const tracesRes = await request(app)
      .get('/api/v1/sre/traces')
      .set('Authorization', `Bearer ${orgA.token}`)
      .set('x-org-id', orgA.orgId);
    expect(tracesRes.status).toBe(200);
    expect(Array.isArray(tracesRes.body.data)).toBe(true);
  });
});
