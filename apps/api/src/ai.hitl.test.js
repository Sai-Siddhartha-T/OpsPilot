import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { AIActionRequest, computePayloadHash } from './routes/ai.js';
import { Project } from './models/engineering.js';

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

async function registerOwner() {
  const email = `hitl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@opspilot.dev`;
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ email, password: 'Password123!', name: 'HITL Owner', orgName: `HITL Org ${Date.now()}` });
  expect(res.status).toBe(201);
  return {
    token: res.body.accessToken,
    orgId: res.body.organization.id,
    wsId: res.body.workspace.id,
    userId: res.body.user.id,
  };
}

describe('OpsPilot HITL — Atomic Approvals & Payload Integrity', () => {
  it('canonical payload hash is key-order independent', () => {
    expect(computePayloadHash({ a: 1, b: { c: 2, d: 3 } })).toBe(
      computePayloadHash({ b: { d: 3, c: 2 }, a: 1 })
    );
  });

  it('guarantees only one winner when two approvals race simultaneously and rejects hash mismatch', async () => {
    const { token, orgId, wsId, userId } = await registerOwner();

    const project = await Project.create({
      orgId,
      workspaceId: wsId,
      name: 'OpsPilot API',
      key: 'OPA',
      createdBy: userId,
    });

    const payload = { type: 'task', title: 'Race test task', priority: 'high', projectId: String(project._id) };
    const payloadHash = computePayloadHash(payload);

    const action = await AIActionRequest.create({
      orgId,
      requestedByUserId: userId,
      actionType: 'workitem.create',
      riskLevel: 'standard',
      title: 'Create race test task',
      rationale: 'Verify atomic transition',
      payload,
      payloadVersion: 1,
      payloadHash,
      status: 'pending_approval',
    });

    // Wrong payloadHash must be rejected with 409
    const badHash = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', orgId)
      .send({ payloadVersion: 1, payloadHash: 'deadbeef' });
    expect(badHash.status).toBe(409);

    // Two concurrent approve requests -> exactly one 200 and one 409
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/v1/ai/actions/${action._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .set('x-org-id', orgId)
        .send({ payloadVersion: 1, payloadHash }),
      request(app)
        .post(`/api/v1/ai/actions/${action._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .set('x-org-id', orgId)
        .send({ payloadVersion: 1, payloadHash }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const winner = r1.status === 200 ? r1.body.data : r2.body.data;
    expect(winner.status).toBe('executed');
    expect(winner.executionResult?.issueKey).toMatch(/^OPA-/);
  });
});
