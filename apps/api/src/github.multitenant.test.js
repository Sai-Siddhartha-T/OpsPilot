import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from './app.js';
import { Commit, GitHubInstallation, Repository, WebhookEvent } from './models/github.js';
import { processWebhookEvent } from './queues/githubQueue.js';

let mongod;
let app;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create({
    binary: { version: process.env.MONGOMS_VERSION || '7.0.24' },
  });
  await mongoose.connect(mongod.getUri());
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('OpsPilot — Multi-Tenant GitHub App Installation & Event Isolation', () => {
  it('links separate installations, blocks cross-tenant hijack (409), persists commits, and isolates data', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: `mt-a-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Tenant A',
      orgName: `MT Org A ${Date.now()}`,
    });
    const regB = await request(app).post('/api/v1/auth/register').send({
      email: `mt-b-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Tenant B',
      orgName: `MT Org B ${Date.now()}`,
    });

    const tokenA = regA.body.accessToken;
    const orgA = regA.body.organization.id;
    const wsA = regA.body.workspace.id;
    const tokenB = regB.body.accessToken;
    const orgB = regB.body.organization.id;

    // Tenant A links installation 1001 to its workspace
    const linkA = await request(app)
      .post('/api/v1/github/installations/link')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-org-id', orgA)
      .send({ installationId: 1001, workspaceId: wsA, accountLogin: 'tenant-a-org' });
    expect(linkA.status).toBe(201);
    expect(linkA.body.data.status).toBe('active');

    // Tenant B cannot hijack Tenant A's active installation -> 409 Conflict
    const hijack = await request(app)
      .post('/api/v1/github/installations/link')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-org-id', orgB)
      .send({ installationId: 1001 });
    expect(hijack.status).toBe(409);

    // Push event persists commit metadata idempotently for Tenant A only
    const pushJob = {
      deliveryId: 'del-push-mt-1',
      event: 'push',
      installationId: 1001,
      payload: {
        ref: 'refs/heads/main',
        compare: 'https://github.com/tenant-a/api/compare/a...b',
        repository: { id: 501, full_name: 'tenant-a/api', name: 'api', owner: { login: 'tenant-a' }, html_url: 'https://github.com/tenant-a/api' },
        commits: [
          {
            id: 'sha111aaa',
            message: 'feat: initial webhook handler',
            author: { name: 'Ada', email: 'ada@tenant-a.dev' },
            url: 'https://github.com/tenant-a/api/commit/sha111aaa',
            timestamp: '2026-12-25T10:00:00Z',
          },
        ],
      },
    };
    await processWebhookEvent(pushJob);
    await processWebhookEvent(pushJob); // duplicate replay must remain idempotent

    expect(await Commit.countDocuments({ orgId: orgA, sha: 'sha111aaa' })).toBe(1);

    // Unassigned webhook event MUST NOT leak to Tenant B
    await WebhookEvent.create({ deliveryId: 'del-unassigned-99', event: 'ping', orgId: null, status: 'received' });
    const webhooksB = await request(app)
      .get('/api/v1/github/webhooks')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-org-id', orgB);
    expect(webhooksB.status).toBe(200);
    expect(webhooksB.body.data).toHaveLength(0);

    // Tenant B cannot see Tenant A's commits
    const commitsB = await request(app)
      .get('/api/v1/github/commits')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-org-id', orgB);
    expect(commitsB.status).toBe(200);
    expect(commitsB.body.data).toHaveLength(0);

    // installation_repositories added/removed sync
    await processWebhookEvent({
      deliveryId: 'del-inst-repos-1',
      event: 'installation_repositories',
      installationId: 1001,
      payload: {
        repositories_added: [{ id: 502, full_name: 'tenant-a/web', name: 'web', private: true }],
        repositories_removed: [{ id: 501 }],
      },
    });
    const reposA = await Repository.find({ orgId: orgA }).lean();
    expect(reposA.map((r) => r.fullName)).toEqual(['tenant-a/web']);

    // installation suspend lifecycle
    await processWebhookEvent({
      deliveryId: 'del-inst-suspend',
      event: 'installation',
      action: 'suspend',
      installationId: 1001,
      payload: { installation: { id: 1001 } },
    });
    const inst = await GitHubInstallation.findOne({ orgId: orgA, installationId: 1001 }).lean();
    expect(inst?.status).toBe('suspended');
  });
});
