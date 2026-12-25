import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from './app.js';
import { Membership, User } from './models/identity.js';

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

describe('OpsPilot Voice API — Auth, RBAC & HITL Tool Authorization', () => {
  it('blocks unauthenticated requests and viewer role from voice endpoints', async () => {
    const unauth = await request(app).post('/api/v1/voice/session').send({});
    expect(unauth.status).toBe(401);

    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `voice-owner-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Voice Owner',
      orgName: `Voice Org ${Date.now()}`,
    });
    expect(reg.status).toBe(201);
    const orgId = reg.body.organization.id;

    // Create viewer member
    const viewerEmail = `voice-viewer-${Date.now()}@opspilot.dev`;
    const bcrypt = (await import('bcryptjs')).default;
    const viewerUser = await User.create({
      email: viewerEmail,
      name: 'Voice Viewer',
      passwordHash: await bcrypt.hash('Password123!', 8),
    });
    await Membership.create({ orgId, userId: viewerUser._id, role: 'viewer', status: 'active' });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: viewerEmail, password: 'Password123!' });
    const viewerToken = loginRes.body.accessToken;

    const viewerSession = await request(app)
      .post('/api/v1/voice/session')
      .set('Authorization', `Bearer ${viewerToken}`)
      .set('x-org-id', orgId)
      .send({});
    expect(viewerSession.status).toBe(403);
  });

  it('enforces HITL approval for consequential voice tool calls and permits safe reads', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `voice-tool-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Voice Tool Owner',
      orgName: `Voice Tool Org ${Date.now()}`,
    });
    const token = reg.body.accessToken;
    const orgId = reg.body.organization.id;

    const readRes = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', orgId)
      .send({ toolName: 'project.summary', args: {} });
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.status).toBe('allowed_read');

    const rollbackRes = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', orgId)
      .send({
        toolName: 'release.rollback',
        args: { title: 'Rollback checkout v2.4', version: 'v2.4' },
      });
    expect(rollbackRes.status).toBe(202);
    expect(rollbackRes.body.data.status).toBe('approval_required');
    expect(rollbackRes.body.data.action.status).toBe('pending_approval');
    expect(rollbackRes.body.data.action.riskLevel).toBe('high_risk');
  });
});
