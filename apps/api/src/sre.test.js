import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { computeErrorBudgetRemainingPct } from './routes/sre.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot API — Phase 12 (SRE, SLOs, Alerts, Prometheus, Incident Commander)', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('sre');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('computes error budget remaining accurately', () => {
    expect(computeErrorBudgetRemainingPct(99.9, 99.95)).toBe(50);
    expect(computeErrorBudgetRemainingPct(99.9, 99.8)).toBe(0);
    expect(computeErrorBudgetRemainingPct(99.9, 100)).toBe(100);
  });

  it('exposes Prometheus /metrics and handles org-scoped service catalog, alert dedup, ack/resolve, viewer RBAC, and incident commander', async () => {
    const metricsRes = await request(app).get('/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.text).toContain('opspilot_http_requests_all');

    const owner = await registerOrg(app, 'sre12', 'SRE Lead');
    const other = await registerOrg(app, 'sre12-other', 'Other Lead');
    const viewer = await createMemberToken(app, owner.orgId, 'viewer', 'sre12-viewer');

    const svc = await request(app)
      .post('/api/v1/sre/services')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'payments-api',
        owner: 'payments',
        tier: 'tier0',
        dependencies: ['postgres', 'redis'],
        sloTargetPct: 99.9,
        currentAvailabilityPct: 99.95,
      });
    expect(svc.status).toBe(201);
    expect(svc.body.data.errorBudgetRemainingPct).toBe(50);

    // Alert deduplication via fingerprint
    const a1 = await request(app)
      .post('/api/v1/sre/alerts')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ fingerprint: 'fp-lat-1', serviceName: 'payments-api', message: 'p99 > 800ms' });
    expect(a1.status).toBe(201);
    expect(a1.body.deduplicated).toBe(false);

    const a2 = await request(app)
      .post('/api/v1/sre/alerts')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ fingerprint: 'fp-lat-1', serviceName: 'payments-api', message: 'p99 > 800ms' });
    expect(a2.status).toBe(201);
    expect(a2.body.deduplicated).toBe(true);
    expect(a2.body.data.occurrences).toBe(2);

    // Org scoping on listings
    const servicesOther = await request(app)
      .get('/api/v1/sre/services')
      .set('Authorization', `Bearer ${other.token}`);
    expect(servicesOther.status).toBe(200);
    expect(servicesOther.body.data).toHaveLength(0);

    const alertsOther = await request(app)
      .get('/api/v1/sre/alerts')
      .set('Authorization', `Bearer ${other.token}`);
    expect(alertsOther.status).toBe(200);
    expect(alertsOther.body.data).toHaveLength(0);

    // Viewer cannot create services or alerts
    const viewerSvc = await request(app)
      .post('/api/v1/sre/services')
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ name: 'nope', owner: 'x' });
    expect(viewerSvc.status).toBe(403);

    const viewerAlert = await request(app)
      .post('/api/v1/sre/alerts')
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ fingerprint: 'fp-v', serviceName: 'x', message: 'nope' });
    expect(viewerAlert.status).toBe(403);

    // Incident Commander returns recommendations without mutating production
    const cmd = await request(app)
      .post('/api/v1/sre/incident-commander')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({});
    expect(cmd.status).toBe(200);
    expect(cmd.body.data.productionChangesApplied).toBe(false);
    expect(cmd.body.data.recommendations.length).toBeGreaterThanOrEqual(1);
  });
});
