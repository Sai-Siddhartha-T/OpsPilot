import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from './app.js';
import { AIActionRequest } from './routes/ai.js';
import { isReusablePolicyNote } from './models/proceduralPolicy.js';

let mongod;
let app;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('OpsPilot — Closed-Loop Procedural Learning & Trace Explorer API', () => {
  it('detects reusable policy rejection notes accurately', () => {
    expect(isReusablePolicyNote('Never modify migration files in emergency hotfix PRs')).toBe(true);
    expect(isReusablePolicyNote('typo')).toBe(false);
  });

  it('stages a candidate policy on rejection, requires confirmation, isolates orgs, and exposes traces', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: `proc-a-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner A',
      orgName: `Proc Org A ${Date.now()}`,
    });
    const regB = await request(app).post('/api/v1/auth/register').send({
      email: `proc-b-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner B',
      orgName: `Proc Org B ${Date.now()}`,
    });

    const tokenA = regA.body.accessToken;
    const orgA = regA.body.organization.id;
    const userA = regA.body.user.id;
    const tokenB = regB.body.accessToken;
    const orgB = regB.body.organization.id;

    const action = await AIActionRequest.create({
      orgId: orgA,
      requestedByUserId: userA,
      actionType: 'github.create_comment',
      riskLevel: 'high_risk',
      title: 'Modify migration in hotfix PR',
      status: 'pending_approval',
    });

    const rejectRes = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/reject`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-org-id', orgA)
      .send({ note: 'Never modify database migration files in emergency hotfix PRs.' });

    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.candidatePolicy?.status).toBe('candidate');
    const policyId = rejectRes.body.candidatePolicy._id;

    // Org B cannot see Org A's candidate policy
    const listB = await request(app)
      .get('/api/v1/ai/policies')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-org-id', orgB);
    expect(listB.status).toBe(200);
    expect(listB.body.data).toHaveLength(0);

    // Owner A confirms candidate -> active
    const confirmRes = await request(app)
      .post(`/api/v1/ai/policies/${policyId}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-org-id', orgA)
      .send({});
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('active');

    // Trace Explorer API & Evaluations API respond cleanly
    const evalsRes = await request(app)
      .get('/api/v1/ai/evaluations')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-org-id', orgA);
    expect(evalsRes.status).toBe(200);
    expect(evalsRes.body.data.deterministic?.overallScore).toBe(1);

    const tracesRes = await request(app)
      .get('/api/v1/sre/traces')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-org-id', orgA);
    expect(tracesRes.status).toBe(200);
    expect(Array.isArray(tracesRes.body.data)).toBe(true);
  });
});
