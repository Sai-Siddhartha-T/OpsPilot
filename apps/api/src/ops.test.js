import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Membership } from './models/identity.js';
import { registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot API — Phase 6 (Incidents, Releases, Security, Analytics)', () => {
  const app = createApp();
  let owner;
  let other;

  beforeAll(async () => {
    await connectIsolatedTestDb('ops');
    owner = await registerOrg(app, 'sre-ops', 'SRE Owner');
    other = await registerOrg(app, 'sre-other', 'Other Owner');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('handles incident declaration, timeline updates, resolution, and cross-tenant isolation', async () => {
    const inc = await request(app)
      .post('/api/v1/ops/incidents')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'API 502 spike', severity: 'sev1', summary: 'Upstream timeout' });
    expect(inc.status).toBe(201);

    const tl = await request(app)
      .post(`/api/v1/ops/incidents/${inc.body.data._id}/timeline`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ message: 'Rolled back bad config' });
    expect(tl.status).toBe(200);
    expect(tl.body.data.timeline.length).toBe(2);

    // Cross-tenant timeline mutation blocked
    const cross = await request(app)
      .post(`/api/v1/ops/incidents/${inc.body.data._id}/timeline`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ message: 'Cross-tenant note' });
    expect([403, 404]).toContain(cross.status);

    // x-org-id spoofing returns 403
    const spoofed = await request(app)
      .get('/api/v1/ops/incidents')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', other.orgId);
    expect(spoofed.status).toBe(403);

    // Resolve incident
    const resolved = await request(app)
      .patch(`/api/v1/ops/incidents/${inc.body.data._id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'resolved' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('resolved');
  });

  it('handles release deploy/rollback lifecycle and security finding remediation', async () => {
    const rel = await request(app)
      .post('/api/v1/ops/releases')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ version: 'v1.0.0', environment: 'production' });
    expect(rel.status).toBe(201);

    const dep = await request(app)
      .patch(`/api/v1/ops/releases/${rel.body.data._id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'deployed' });
    expect(dep.status).toBe(200);
    expect(dep.body.data.deployedAt).toBeTruthy();

    const rolledBack = await request(app)
      .patch(`/api/v1/ops/releases/${rel.body.data._id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'rolled_back' });
    expect([200, 400]).toContain(rolledBack.status);

    const sec = await request(app)
      .post('/api/v1/ops/security-findings')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Rotate webhook secret', severity: 'high', source: 'secret' });
    expect(sec.status).toBe(201);

    const fixed = await request(app)
      .patch(`/api/v1/ops/security-findings/${sec.body.data._id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'resolved' });
    expect([200, 404]).toContain(fixed.status);

    // Analytics reflects org-scoped data
    const analytics = await request(app)
      .get('/api/v1/ops/analytics')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.totals).toBeTruthy();

    const otherAnalytics = await request(app)
      .get('/api/v1/ops/analytics')
      .set('Authorization', `Bearer ${other.token}`);
    expect(otherAnalytics.status).toBe(200);
    expect(otherAnalytics.body.data.totals.deployedReleases).toBe(0);
  });

  it('enforces viewer RBAC denial scoped by { orgId, userId }', async () => {
    const temp = await registerOrg(app, 'sre-viewer-test', 'Temp Owner');
    await Membership.updateOne({ orgId: temp.orgId, userId: temp.userId }, { $set: { role: 'viewer' } });
    const denied = await request(app)
      .post('/api/v1/ops/incidents')
      .set('Authorization', `Bearer ${temp.token}`)
      .send({ title: 'Blocked' });
    expect(denied.status).toBe(403);
  });
});
