import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { Membership } from './models/identity.js';

describe('OpsPilot API — Phase 6 (Incidents, Releases, Security, Analytics)', () => {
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

  it('handles incident timeline, release lifecycle, security findings, RBAC, and analytics', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'sre@ops.dev',
      password: 'StrongPassword123!',
      name: 'SRE Owner',
      orgName: 'Ops Org',
    });
    expect(reg.status).toBe(201);
    const token = reg.body.accessToken;
    const orgId = reg.body.organization.id;

    // Incident + timeline + resolve
    const inc = await request(app)
      .post('/api/v1/ops/incidents')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'API 502 spike', severity: 'sev1', summary: 'Upstream timeout' });
    expect(inc.status).toBe(201);

    const tl = await request(app)
      .post(`/api/v1/ops/incidents/${inc.body.data._id}/timeline`)
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'Rolled back bad config' });
    expect(tl.status).toBe(200);
    expect(tl.body.data.timeline.length).toBe(2);

    // Release
    const rel = await request(app)
      .post('/api/v1/ops/releases')
      .set('Authorization', `Bearer ${token}`)
      .send({ version: 'v1.0.0', environment: 'production' });
    expect(rel.status).toBe(201);
    const dep = await request(app)
      .patch(`/api/v1/ops/releases/${rel.body.data._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'deployed' });
    expect(dep.status).toBe(200);
    expect(dep.body.data.deployedAt).toBeTruthy();

    // Security finding
    const sec = await request(app)
      .post('/api/v1/ops/security-findings')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Rotate webhook secret', severity: 'high', source: 'secret' });
    expect(sec.status).toBe(201);

    // Analytics aggregation
    const analytics = await request(app)
      .get('/api/v1/ops/analytics')
      .set('Authorization', `Bearer ${token}`);
    expect(analytics.status).toBe(200);
    expect(analytics.body.data.totals.openIncidents).toBe(1);
    expect(analytics.body.data.totals.deployedReleases).toBe(1);
    expect(analytics.body.data.totals.openFindings).toBe(1);

    // RBAC: viewer cannot declare incidents
    await Membership.updateOne({ orgId }, { $set: { role: 'viewer' } });
    const denied = await request(app)
      .post('/api/v1/ops/incidents')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Blocked' });
    expect(denied.status).toBe(403);
  });
});
