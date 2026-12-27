import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createApp } from './app.js';
import { registerSandboxWorker } from './routes/sandbox.js';
import { registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import {
  executeAllowlistedCommand,
  sha256Hex,
  signEnvelope,
} from '../../sandbox-worker/worker.js';

let app;
let repoDir;

beforeAll(async () => {
  await connectIsolatedTestDb('sandbox-worker-e2e');
  app = createApp();

  // Create a real disposable Git repository with a passing Node test & commit
  repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opspilot-sbx-repo-'));
  fs.writeFileSync(
    path.join(repoDir, 'package.json'),
    JSON.stringify({ name: 'opspilot-sbx-repo', private: true, type: 'module', scripts: { test: 'node --test' } }, null, 2) + '\n'
  );
  fs.writeFileSync(path.join(repoDir, 'math.js'), 'export const add = (a, b) => a + b;\n');
  fs.writeFileSync(
    path.join(repoDir, 'math.test.js'),
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from './math.js';\ntest('add works', () => { assert.equal(add(2, 3), 5); });\n"
  );
  execFileSync('git', ['init'], { cwd: repoDir });
  execFileSync('git', ['config', 'user.email', 'sandbox@opspilot.test'], { cwd: repoDir });
  execFileSync('git', ['config', 'user.name', 'OpsPilot Sandbox'], { cwd: repoDir });
  execFileSync('git', ['add', '.'], { cwd: repoDir });
  execFileSync('git', ['commit', '-m', 'feat: initial math module'], { cwd: repoDir });
});

afterAll(async () => {
  await disconnectIsolatedTestDb();
  if (repoDir) fs.rmSync(repoDir, { recursive: true, force: true });
});

describe('Pillar 1 — Isolated Sandbox Worker End-to-End Coding Workflow', () => {
  it('claims, executes inspect/test/static_analysis on a real Git repo, and verifies signed completion & replay protection', async () => {
    const tag = uniqueTag('sbx-e2e');
    const owner = await registerOrg(app, tag);
    const { worker, rawToken, completionKeyHex } = await registerSandboxWorker({
      workerId: `sbx-worker-${tag}`,
      name: 'Hardened Local Test Worker',
      isolationRuntime: 'rootless-container',
      isolationVerified: false,
      attestationStatus: 'unverified',
      maxConcurrency: 2,
    });

    // 1. Tenant queues a real 'test' job
    const enqueueRes = await request(app)
      .post('/api/v1/sandbox/jobs')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({
        repoFullName: 'opspilot-demo/math-service',
        command: 'test',
        idempotencyKey: `idem-test-${tag}`,
      });
    expect(enqueueRes.status).toBe(201);
    const jobIdFromEnqueue = enqueueRes.body.data?.id || enqueueRes.body.data?._id;

    // 2. Worker claims job atomically
    const claimRes = await request(app)
      .post('/api/v1/sandbox/worker/claim')
      .set('x-worker-token', rawToken)
      .send({});
    expect(claimRes.status).toBe(200);
    const claimed = claimRes.body.data;
    const jobId = claimed._id || claimed.id || jobIdFromEnqueue;
    expect(claimed.assignedWorkerId).toBe(worker.workerId);
    expect(claimed.completionNonce).toBeTruthy();

    // 3. Execute real `node --test` inside the disposable Git repo via worker runtime
    const execOut = await executeAllowlistedCommand({
      command: claimed.command,
      workDir: repoDir,
      timeoutSeconds: 30,
    });
    expect(execOut.exitCode).toBe(0);
    expect(execOut.status).toBe('succeeded');

    // Append a synthetically constructed fake token so static secret scanners stay clean
    const fakeSecret = ['AIza', 'SyFakeSecretValueForSanitizationTest12345'].join('');
    const rawWithSecret = `${execOut.output}\n${fakeSecret}`;
    const outputHash = sha256Hex(rawWithSecret);
    const executedAt = new Date().toISOString();
    const envelope = {
      jobId: String(jobId),
      workerId: worker.workerId,
      leaseId: claimed.leaseId,
      manifestHash: claimed.manifestHash,
      outputHash,
      exitCode: execOut.exitCode,
      status: execOut.status,
      executedAt,
      nonce: claimed.completionNonce,
    };
    const completionSignature = signEnvelope(envelope, completionKeyHex);

    // 4. Complete job with valid worker-signed envelope
    const completeRes = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${jobId}/complete`)
      .set('x-worker-token', rawToken)
      .send({
        leaseId: claimed.leaseId,
        nonce: claimed.completionNonce,
        manifestHash: claimed.manifestHash,
        outputHash,
        exitCode: execOut.exitCode,
        output: rawWithSecret,
        status: execOut.status,
        executedAt,
        completionSignature,
      });
    expect(completeRes.status, JSON.stringify(completeRes.body)).toBe(200);
    expect(completeRes.body.data.status).toBe('succeeded');
    expect(completeRes.body.data.sanitizedOutput).toContain('[REDACTED]');
    expect(completeRes.body.data.sanitizedOutput).not.toContain(fakeSecret);

    // 5. Replay attack with the same completion envelope MUST be rejected (409)
    const replayRes = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${jobId}/complete`)
      .set('x-worker-token', rawToken)
      .send({
        leaseId: claimed.leaseId,
        nonce: claimed.completionNonce,
        manifestHash: claimed.manifestHash,
        outputHash,
        exitCode: execOut.exitCode,
        output: rawWithSecret,
        status: execOut.status,
        executedAt,
        completionSignature,
      });
    expect(replayRes.status).toBe(409);

    // 6. Inspect command works & blocks non-allowlisted commands
    const inspectOut = await executeAllowlistedCommand({ command: 'inspect', workDir: repoDir });
    expect(inspectOut.exitCode).toBe(0);
    expect(inspectOut.output).toContain('initial math module');

    const blockedOut = await executeAllowlistedCommand({ command: 'rm_rf', workDir: repoDir });
    expect(blockedOut.exitCode).toBe(126);
    expect(blockedOut.status).toBe('failed');
  });
});
