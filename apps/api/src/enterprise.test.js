import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { detectCostAnomalies } from './routes/enterprise.js';

describe('OpsPilot API — Phase 14 (FinOps, Meetings, Governance & Scoped Keys)', () => {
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

  it('detects FinOps cost anomalies via Z-score', () => {
    const anomalies = detectCostAnomalies([
      { _id: '1', resource: 'a', amountUsd: 100 },
      { _id: '2', resource: 'b', amountUsd: 110 },
      { _id: '3', resource: 'c', amountUsd: 105 },
      { _id: '4', resource: 'gpu-spike', amountUsd: 900 },
    ]);
    expect(anomalies.length).toBe(1);
    expect(anomalies[0].resource).toBe('gpu-spike');
  });

  it('enforces meeting consent, tracks FinOps spend, and hashes scoped API keys', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'ent@ops.dev',
      password: 'StrongPassword123!',
      name: 'Enterprise Owner',
      orgName: 'Ent Org',
    });
    const token = reg.body.accessToken;

    // FinOps
    await request(app)
      .post('/api/v1/enterprise/finops')
      .set('Authorization', `Bearer ${token}`)
      .send({ resource: 'cluster-a', projectKey: 'OPS', amountUsd: 420, period: '2026-12', utilizationPct: 12 });
    const finops = await request(app)
      .get('/api/v1/enterprise/finops')
      .set('Authorization', `Bearer ${token}`);
    expect(finops.status).toBe(200);
    expect(finops.body.data.totalUsd).toBe(420);
    expect(finops.body.data.idleResources.length).toBe(1);

    // Meeting consent required
    const blockedMeeting = await request(app)
      .post('/api/v1/enterprise/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'No consent', participantConsent: false, transcript: 'hello' });
    expect(blockedMeeting.status).toBe(400);

    const okMeeting = await request(app)
      .post('/api/v1/enterprise/meetings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Arch Sync',
        participantConsent: true,
        transcript: 'Decided to keep pure JavaScript.\nAction: update CI script.',
      });
    expect(okMeeting.status).toBe(201);
    expect(okMeeting.body.data.decisions.length).toBe(1);
    expect(okMeeting.body.data.actionItems.length).toBe(1);

    // Scoped API key: plaintext returned ONCE, never stored/listed
    const keyRes = await request(app)
      .post('/api/v1/enterprise/governance/api-keys')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'ci-bot', scopes: ['project:read'] });
    expect(keyRes.status).toBe(201);
    expect(keyRes.body.data.plaintextKey).toMatch(/^opsp_/);

    const govRes = await request(app)
      .get('/api/v1/enterprise/governance')
      .set('Authorization', `Bearer ${token}`);
    expect(govRes.body.data.apiKeys[0].keyHash).toBeUndefined();
    expect(govRes.body.data.apiKeys[0].plaintextKey).toBeUndefined();
  });
});
