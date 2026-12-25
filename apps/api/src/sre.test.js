import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { computeErrorBudgetRemainingPct } from './routes/sre.js';

describe('OpsPilot API — Phase 12 (SRE, SLOs, Alerts, Prometheus, Incident Commander)', () => {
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

  it('computes error budget remaining accurately', () => {
    expect(computeErrorBudgetRemainingPct(99.9, 99.95)).toBe(50);
    expect(computeErrorBudgetRemainingPct(99.9, 99.8)).toBe(0);
    expect(computeErrorBudgetRemainingPct(99.9, 100)).toBe(100);
  });

  it('exposes Prometheus /metrics and handles service catalog, alert dedup & incident commander', async () => {
    const metricsRes = await request(app).get('/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.text).toContain('opspilot_http_requests_all');

    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'sre12@ops.dev',
      password: 'StrongPassword123!',
      name: 'SRE Lead',
      orgName: 'SRE Org',
    });
    const token = reg.body.accessToken;

    const svc = await request(app)
      .post('/api/v1/sre/services')
      .set('Authorization', `Bearer ${token}`)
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
      .set('Authorization', `Bearer ${token}`)
      .send({ fingerprint: 'fp-lat-1', serviceName: 'payments-api', message: 'p99 > 800ms' });
    expect(a1.body.deduplicated).toBe(false);

    const a2 = await request(app)
      .post('/api/v1/sre/alerts')
      .set('Authorization', `Bearer ${token}`)
      .send({ fingerprint: 'fp-lat-1', serviceName: 'payments-api', message: 'p99 > 800ms' });
    expect(a2.body.deduplicated).toBe(true);
    expect(a2.body.data.occurrences).toBe(2);

    // Incident Commander returns recommendations without mutating production
    const cmd = await request(app)
      .post('/api/v1/sre/incident-commander')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(cmd.status).toBe(200);
    expect(cmd.body.data.productionChangesApplied).toBe(false);
    expect(cmd.body.data.recommendations.length).toBeGreaterThanOrEqual(1);
  });
});
