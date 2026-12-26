import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { CodingSession } from './models/codingSession.js';
import { evaluateCoderPolicy } from './services/coderPolicy.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot — Dev Workforce SOC 2 Policy Gate & HITL PR Lifecycle', () => {
  const app = createApp();
  let ownerToken;
  let orgId;
  let userId;

  beforeAll(async () => {
    await connectIsolatedTestDb('coder_policy');
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `coder-soc2-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Coder Owner',
      orgName: `Coder Org ${Date.now()}`,
    });
    ownerToken = reg.body.accessToken;
    orgId = reg.body.organization.id;
    userId = reg.body.user.id;
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('blocks sensitive files, path traversal, and leaked secret literals deterministically', () => {
    const fakePemHeader = ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ');
    const fakeAwsKey = `${'AKIA'}${'IOSFODNN7EXAMPLE'}`;
    const blocked = evaluateCoderPolicy([
      { filePath: '.env.production', action: 'create', content: 'FOO=bar' },
      { filePath: '../outside.js', action: 'edit', content: 'console.log(1);' },
      {
        filePath: 'src/config.js',
        action: 'create',
        content: `export const k = "${fakePemHeader}\nabc";`,
      },
      {
        filePath: 'src/aws.js',
        action: 'create',
        content: `export const ak = "${fakeAwsKey}";`,
      },
    ]);

    expect(blocked.passed).toBe(false);
    expect(blocked.blockers.length).toBeGreaterThanOrEqual(4);
    expect(blocked.blockers.some((b) => b.code === 'sensitive_file')).toBe(true);
    expect(blocked.blockers.some((b) => b.code === 'path_traversal')).toBe(true);
    expect(blocked.blockers.some((b) => b.code === 'private_key_block')).toBe(true);
    expect(blocked.blockers.some((b) => b.code === 'aws_access_key')).toBe(true);
  });

  it('passes clean code, surfaces security warnings, and computes deterministic SHA-256 digest', () => {
    const edits = [
      {
        filePath: 'index.html',
        action: 'create',
        content: '<!doctype html><html><body><h1>Hello</h1></body></html>',
      },
      {
        filePath: 'app.js',
        action: 'create',
        content: 'export const run = (x) => eval(x);',
      },
    ];
    const r1 = evaluateCoderPolicy(edits);
    const r2 = evaluateCoderPolicy(edits);

    expect(r1.passed).toBe(true);
    expect(r1.filesWithContent).toBe(2);
    expect(r1.warnings.some((w) => w.code === 'eval_call')).toBe(true);
    expect(r1.sha256Digest).toBe(r2.sha256Digest);
  });

  it('returns honest sandboxMode and defaultModels from /api/v1/coder/status', async () => {
    const res = await request(app)
      .get('/api/v1/coder/status')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId);

    expect(res.status).toBe(200);
    expect(['docker', 'policy-only']).toContain(res.body.data.sandboxMode);
    expect(res.body.data.defaultModels.gemini).toBeTruthy();
    expect(res.body.data.sandboxNote).toBeTruthy();
  });

  it('enforces policy gate on request-pr, hashes approval payload, and syncs rejection', async () => {
    // 1. Policy-blocked session cannot request PR
    const blockedSession = await CodingSession.create({
      orgId,
      createdBy: userId,
      repoFullName: 'acme/demo',
      branchName: 'opspilot/blocked',
      taskPrompt: 'Write secret file',
      status: 'planned',
      proposedEdits: [{ filePath: '.env', action: 'create', content: 'SECRET=1234567890' }],
    });

    const blockedPr = await request(app)
      .post(`/api/v1/coder/sessions/${blockedSession._id}/request-pr`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ draft: true });
    expect(blockedPr.status).toBe(400);
    const reloadedBlocked = await CodingSession.findById(blockedSession._id).lean();
    expect(reloadedBlocked.status).toBe('policy_blocked');

    // 2. Clean session with generated code pauses with payloadHash & payloadVersion
    const validSession = await CodingSession.create({
      orgId,
      createdBy: userId,
      repoFullName: 'acme/demo',
      branchName: 'opspilot/hello-world',
      taskPrompt: 'Build hello world page',
      status: 'planned',
      proposedEdits: [
        { filePath: 'index.html', action: 'create', description: 'Entry page', content: '<h1>Hi</h1>' },
      ],
    });

    const prReq = await request(app)
      .post(`/api/v1/coder/sessions/${validSession._id}/request-pr`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ draft: true });

    expect(prReq.status).toBe(202);
    const action = prReq.body.data.approvalAction;
    expect(action.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    expect(action.payloadVersion).toBe(1);
    expect(action.payload.draft).toBe(true);

    // 3. Rejecting the approval transitions CodingSession cleanly to rejected (never stuck!)
    const rejectRes = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/reject`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ note: 'Needs unit test first' });

    expect(rejectRes.status).toBe(200);
    const reloadedValid = await CodingSession.findById(validSession._id).lean();
    expect(reloadedValid.status).toBe('rejected');
    expect(reloadedValid.approvalStatus).toBe('rejected');
  });

  it('fails honestly when approving a legacy planner-only session with no generated code', async () => {
    const legacySession = await CodingSession.create({
      orgId,
      createdBy: userId,
      repoFullName: 'acme/demo',
      branchName: 'opspilot/legacy-no-code',
      taskPrompt: 'Old session without code',
      status: 'planned',
      proposedEdits: [{ filePath: 'index.html', action: 'create', description: 'Description only' }],
    });

    const prReq = await request(app)
      .post(`/api/v1/coder/sessions/${legacySession._id}/request-pr`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ draft: true });
    expect(prReq.status).toBe(202);

    const action = prReq.body.data.approvalAction;
    const approveRes = await request(app)
      .post(`/api/v1/ai/actions/${action._id}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ payloadVersion: action.payloadVersion, payloadHash: action.payloadHash });

    expect(approveRes.status).toBe(400);
    const reloaded = await CodingSession.findById(legacySession._id).lean();
    expect(reloaded.status).toBe('failed');
    expect(reloaded.errorMessage).toMatch(/no generated file contents/i);
  });
});
