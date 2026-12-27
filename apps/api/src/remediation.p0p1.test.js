import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import { env } from './config/env.js';
import { Comment, Notification, Project } from './models/engineering.js';
import { GitHubInstallation, WebhookEvent } from './models/github.js';
import { AuditLog, RefreshToken, User, Workspace } from './models/identity.js';
import { processWebhookEvent } from './queues/githubQueue.js';
import { createMemberToken, registerOrg, uniqueTag } from './test/fixtures.js';
import { canonicalJson, computePayloadHash } from './utils/hash.js';
import { escapeRegex } from './utils/security.js';

function signWebhook(bodyString, secret) {
  return `sha256=${crypto.createHmac('sha256', secret).update(bodyString).digest('hex')}`;
}

describe('OpsPilot P0/P1 Remediation Regression Suite', () => {
  const app = createApp();
  const prevSecret = env.GITHUB_WEBHOOK_SECRET;
  const prevAppId = env.GITHUB_APP_ID;
  const prevKeyPath = env.GITHUB_PRIVATE_KEY_PATH;

  beforeAll(async () => {
    await connectIsolatedTestDb('remediation_p0p1');
    env.GITHUB_WEBHOOK_SECRET = 'test-webhook-secret-p0p1';
  });

  afterAll(async () => {
    env.GITHUB_WEBHOOK_SECRET = prevSecret;
    env.GITHUB_APP_ID = prevAppId;
    env.GITHUB_PRIVATE_KEY_PATH = prevKeyPath;
    vi.restoreAllMocks();
    await disconnectIsolatedTestDb();
  });

  it('canonicalJson and computePayloadHash match JSON/MongoDB round-trip semantics', () => {
    const original = {
      b: 2,
      a: undefined,
      arr: [1, undefined, { z: undefined, y: 'ok' }],
      nested: { keep: true, drop: undefined },
    };
    const roundTripped = JSON.parse(JSON.stringify(original));
    expect(canonicalJson(original)).toBe(canonicalJson(roundTripped));
    expect(computePayloadHash(original)).toBe(computePayloadHash(roundTripped));
    expect(canonicalJson({ d: new Date('2026-01-01T00:00:00.000Z') })).toBe(
      '{"d":"2026-01-01T00:00:00.000Z"}'
    );
  });

  it('escapeRegex neutralizes regex metacharacters cleanly', () => {
    const raw = 'foo.*+?^${}()|[]\\bar';
    expect(new RegExp(escapeRegex(raw)).test(raw)).toBe(true);
    expect(new RegExp(escapeRegex(raw)).test('fooxxxbar')).toBe(false);
  });

  it('auth: atomic refresh rotation, reuse revokes family, preserves orgId, rejects malformed cookie & inactive user', async () => {
    const org = await registerOrg(app, 'auth-p0');
    const cookies1 = org.res.headers['set-cookie'];
    expect(cookies1?.length).toBeGreaterThan(0);

    // Reject malformed refresh cookie
    const badRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', ['opspilot_refresh=short']);
    expect(badRes.status).toBe(401);

    // First rotation succeeds
    const r1 = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies1);
    expect(r1.status).toBe(200);
    expect(r1.body.accessToken).toBeTruthy();
    const cookies2 = r1.headers['set-cookie'];
    expect(cookies2?.length).toBeGreaterThan(0);

    // Reuse of old rotated token triggers reuse detection and revokes the family
    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies1);
    expect(replay.status).toBe(401);

    // Newly issued token from the same family is now revoked as well
    const afterReuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies2);
    expect(afterReuse.status).toBe(401);

    const familyTokens = await RefreshToken.find({ userId: org.userId }).lean();
    expect(familyTokens.every((t) => t.revokedAt !== null)).toBe(true);
    expect(familyTokens.every((t) => String(t.orgId) === org.orgId)).toBe(true);

    // Deactivated user is rejected by GET /auth/me
    await User.updateOne({ _id: org.userId }, { $set: { isActive: false } });
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${org.token}`);
    expect(meRes.status).toBe(401);
  });

  it('github: blocks cross-tenant installationId on /sync (403 IDOR) and handles duplicate webhook delivery cleanly', async () => {
    const orgA = await registerOrg(app, 'gh-a');
    const orgB = await registerOrg(app, 'gh-b');

    const instId = 900000 + Math.floor(Math.random() * 90000);
    await GitHubInstallation.create({
      orgId: orgA.orgId,
      installationId: instId,
      accountLogin: 'org-a',
      accountType: 'Organization',
      status: 'active',
    });

    // Create a temporary placeholder key file so isGitHubAppConfigured() passes in CI
    // without relying on a local .env or real .pem file, then remove it immediately.
    const tmpKeyPath = path.join(os.tmpdir(), `opspilot-ci-placeholder-${Date.now()}.pem`);
    fs.writeFileSync(tmpKeyPath, 'placeholder-for-ownership-check-test');
    env.GITHUB_APP_ID = '123456';
    env.GITHUB_PRIVATE_KEY_PATH = tmpKeyPath;

    let idorRes;
    try {
      idorRes = await request(app)
        .post('/api/v1/github/sync')
        .set('Authorization', `Bearer ${orgB.token}`)
        .send({ installationId: instId });
    } finally {
      fs.rmSync(tmpKeyPath, { force: true });
    }
    expect(idorRes.status).toBe(403);

    // Webhook E11000 race / duplicate handling
    const deliveryId = uniqueTag('dlv');
    const body = JSON.stringify({
      action: 'ping',
      installation: { id: instId },
    });
    await WebhookEvent.create({
      deliveryId,
      event: 'ping',
      installationId: instId,
      status: 'received',
    });
    const dupRes = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', deliveryId)
      .set('x-github-event', 'ping')
      .set('x-hub-signature-256', signWebhook(body, env.GITHUB_WEBHOOK_SECRET))
      .send(body);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.duplicate).toBe(true);
  });

  it('githubQueue: processWebhookEvent rethrows when rethrowOnError is true', async () => {
    const spy = vi.spyOn(GitHubInstallation, 'findOne').mockImplementationOnce(() => {
      throw new Error('simulated transient mongo failure');
    });
    await expect(
      processWebhookEvent(
        {
          deliveryId: uniqueTag('retry-dlv'),
          event: 'ping',
          installationId: 1234567,
          payload: {},
        },
        { rethrowOnError: true }
      )
    ).rejects.toThrow('simulated transient mongo failure');
    spy.mockRestore();
  });

  it('enterprise: validates governance policy URL/providers, escapes meeting regex, blocks scope escalation, and audits revocation', async () => {
    const owner = await registerOrg(app, 'ent-owner');
    const admin = await createMemberToken(app, owner.orgId, 'admin', 'ent-admin');

    // Invalid ssoIssuerUrl (javascript:)
    const badUrl = await request(app)
      .patch('/api/v1/enterprise/governance/policy')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ ssoIssuerUrl: 'javascript:alert(1)' });
    expect(badUrl.status).toBe(400);

    // Invalid AI provider
    const badProvider = await request(app)
      .patch('/api/v1/enterprise/governance/policy')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ allowedAiProviders: ['nonexistent-llm'] });
    expect(badProvider.status).toBe(400);

    // Safe regex search with broken regex characters does not 500
    const regexRes = await request(app)
      .get('/api/v1/enterprise/meetings')
      .query({ q: '.*[' })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(regexRes.status).toBe(200);
    expect(Array.isArray(regexRes.body.data)).toBe(true);

    // Invalid scope rejected
    const badScope = await request(app)
      .post('/api/v1/enterprise/governance/api-keys')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'bad-scope', scopes: ['root:everything'] });
    expect(badScope.status).toBe(400);

    // Valid key creation, invalid ID rejected, revocation audited
    const created = await request(app)
      .post('/api/v1/enterprise/governance/api-keys')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'ci-reader', scopes: ['project:read'] });
    expect(created.status).toBe(201);

    const badId = await request(app)
      .delete('/api/v1/enterprise/governance/api-keys/not-an-objectid')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badId.status).toBe(400);

    const revoked = await request(app)
      .delete(`/api/v1/enterprise/governance/api-keys/${created.body.data.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(revoked.status).toBe(200);

    const audit = await AuditLog.findOne({
      orgId: owner.orgId,
      action: 'governance.apikey.revoked',
      resourceId: String(created.body.data.id),
    }).lean();
    expect(audit).toBeTruthy();
  });

  it('engineering: invalid sprintId does not increment nextIssueNumber, delete cascades comments, notification readAt preserved', async () => {
    const owner = await registerOrg(app, 'eng-p1');
    const ws = await Workspace.findOne({ orgId: owner.orgId }).lean();
    expect(ws).toBeTruthy();

    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ workspaceId: ws._id.toString(), key: 'ENGP', name: 'Eng P1' });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data._id;

    // Attempt creating a work item with a non-existent sprintId
    const fakeSprintId = new mongoose.Types.ObjectId().toString();
    const failItem = await request(app)
      .post('/api/v1/work-items')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        projectId,
        sprintId: fakeSprintId,
        title: 'Should fail before increment',
        type: 'task',
      });
    expect(failItem.status).toBe(404);

    // Next valid work item must still get ENGP-1 (counter was NOT burned)
    const okItem = await request(app)
      .post('/api/v1/work-items')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        projectId,
        title: 'First real item',
        type: 'task',
      });
    expect(okItem.status).toBe(201);
    expect(okItem.body.data.issueKey).toBe('ENGP-1');

    const proj = await Project.findById(projectId).lean();
    expect(proj.nextIssueNumber).toBe(2);

    // Add comment and verify delete cascades
    const commentRes = await request(app)
      .post(`/api/v1/work-items/${okItem.body.data._id}/comments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ body: 'Orphan check comment' });
    expect(commentRes.status).toBe(201);
    expect(commentRes.body.data.authorId?.name).toBeTruthy();

    const delRes = await request(app)
      .delete(`/api/v1/work-items/${okItem.body.data._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.status).toBe(200);
    const remainingComments = await Comment.countDocuments({
      orgId: owner.orgId,
      resourceId: okItem.body.data._id,
    });
    expect(remainingComments).toBe(0);

    // Notification readAt preserved on repeated PATCH
    const notif = await Notification.create({
      orgId: owner.orgId,
      userId: owner.userId,
      type: 'system',
      title: 'Initial alert',
      message: 'Initial alert body',
    });
    const read1 = await request(app)
      .patch(`/api/v1/notifications/${notif._id}/read`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(read1.status).toBe(200);
    const firstReadAt = read1.body.data.readAt;
    expect(firstReadAt).toBeTruthy();

    await new Promise((r) => setTimeout(r, 15));
    const read2 = await request(app)
      .patch(`/api/v1/notifications/${notif._id}/read`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(read2.status).toBe(200);
    expect(read2.body.data.readAt).toBe(firstReadAt);
  });

  it('brain & coder: validate sourceUrl scheme and repoFullName format', async () => {
    const owner = await registerOrg(app, 'bc-p1');

    const badBrain = await request(app)
      .post('/api/v1/brain/ingest')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'XSS URL test',
        content: 'test content',
        sourceUrl: 'javascript:alert(1)',
      });
    expect(badBrain.status).toBe(400);

    const badCoder = await request(app)
      .post('/api/v1/coder/sessions')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        repoFullName: '../etc/passwd',
        taskPrompt: 'should fail validation',
      });
    expect(badCoder.status).toBe(400);
  });
});
