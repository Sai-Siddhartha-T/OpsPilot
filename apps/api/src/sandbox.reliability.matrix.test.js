import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AuditLog } from './models/identity.js';
import { SandboxJob } from './models/sandboxJob.js';
import { SandboxWorker } from './models/sandboxWorker.js';
import { registerSandboxWorker, computeSha256Hex, signCompletionEnvelope } from './routes/sandbox.js';
import { reapExpiredSandboxLeases, signSandboxPayload } from './services/sandboxQueue.js';
import { executeAllowlistedCommand } from '../../sandbox-worker/worker.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

const app = createApp();
const SIGNING_SECRET = 'test-signing-secret-matrix-0123456789abcdef';

describe('Sandbox Reliability Matrix (Exhaustion, Cancel Kill, Lost Ack, Multi-Instance Reaping)', () => {
  beforeAll(async () => {
    await connectIsolatedTestDb('sandbox_matrix');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('transitions job to failed on retry exhaustion and records full lease history', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const workerId = `sbx-exhaust-${crypto.randomUUID().slice(0, 8)}`;
    const completionKeyHex = crypto.randomBytes(32).toString('hex');
    await SandboxWorker.create({
      workerId,
      name: 'Exhaustion Worker',
      isolationRuntime: 'rootless-container',
      tokenHash: crypto.createHash('sha256').update(`tok-${workerId}`).digest('hex'),
      completionKeyHex,
      maxConcurrency: 2,
      activeJobs: 1,
      status: 'online',
    });

    const job = await SandboxJob.create({
      orgId,
      requestedByUserId: userId,
      correlationId: crypto.randomUUID(),
      idempotencyKey: `exhaust-${crypto.randomUUID()}`,
      repoFullName: 'opspilot/test-repo',
      command: 'inspect',
      status: 'running',
      attempts: 3,
      maxAttempts: 3,
      assignedWorkerId: workerId,
      leaseId: 'lease-final-attempt',
      leaseExpiresAt: new Date(Date.now() - 5000),
      dispatchedAt: new Date(Date.now() - 60_000),
      expiresAt: new Date(Date.now() + 60_000),
      payloadSignature: signSandboxPayload({ orgId: String(orgId), command: 'inspect' }, SIGNING_SECRET),
    });

    const reaped = await reapExpiredSandboxLeases({ now: new Date() });
    expect(reaped.some((r) => String(r._id) === String(job._id))).toBe(true);

    const updated = await SandboxJob.findById(job._id).lean();
    expect(updated.status).toBe('failed');
    expect(updated.leaseHistory.at(-1)?.outcome).toBe('exhausted');

    const audit = await AuditLog.findOne({ orgId, action: 'sandbox.lease.exhausted', resourceId: String(job._id) }).lean();
    expect(audit).toBeTruthy();

    const updatedWorker = await SandboxWorker.findOne({ workerId }).lean();
    expect(updatedWorker.activeJobs).toBe(0);
  });

  it('kills a real child process cleanly when AbortSignal triggers cancel', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opspilot-cancel-kill-'));
    const pidFile = path.join(tmpDir, 'grandchild.pid');
    try {
      const sleeperScript = path.join(tmpDir, 'sleep.js');
      fs.writeFileSync(
        sleeperScript,
        `const fs = require('node:fs'); fs.writeFileSync('grandchild.pid', String(process.pid)); setTimeout(() => process.exit(0), 30000);`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(tmpDir, 'package.json'),
        JSON.stringify({
          name: 'cancel-test',
          scripts: {
            test: 'node sleep.js',
          },
        }),
        'utf8'
      );
      const controller = new AbortController();
      const started = Date.now();
      const runPromise = executeAllowlistedCommand({
        command: 'test',
        workDir: tmpDir,
        timeoutSeconds: 30,
        signal: controller.signal,
      });

      try {
        // Wait until the grandchild node process has spawned before cancelling
        const deadline = Date.now() + 8000;
        while (!fs.existsSync(pidFile) && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 25));
        }
        expect(fs.existsSync(pidFile)).toBe(true);
        const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
        controller.abort();

        const result = await runPromise;
        const elapsed = Date.now() - started;
        expect(elapsed).toBeLessThan(10_000);
        expect(['timed_out', 'failed']).toContain(result.status);

        // Verify the grandchild process itself is gone (not just npm)
        let stillAlive = true;
        for (let i = 0; i < 20; i += 1) {
          try {
            process.kill(grandchildPid, 0);
            await new Promise((r) => setTimeout(r, 50));
          } catch {
            stillAlive = false;
            break;
          }
        }
        expect(stillAlive).toBe(false);
      } finally {
        controller.abort();
        await runPromise.catch(() => {});
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it('prevents duplicate transitions during multi-instance concurrent reaping', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const workerId = `sbx-reap-${crypto.randomUUID().slice(0, 8)}`;
    await SandboxWorker.create({
      workerId,
      name: 'Concurrent Reaper Worker',
      isolationRuntime: 'rootless-container',
      tokenHash: crypto.createHash('sha256').update(`tok-${workerId}`).digest('hex'),
      completionKeyHex: crypto.randomBytes(32).toString('hex'),
      maxConcurrency: 2,
      activeJobs: 1,
      status: 'online',
    });

    const job = await SandboxJob.create({
      orgId,
      requestedByUserId: userId,
      correlationId: crypto.randomUUID(),
      idempotencyKey: `multi-reap-${crypto.randomUUID()}`,
      repoFullName: 'opspilot/test-repo',
      command: 'inspect',
      status: 'running',
      attempts: 1,
      maxAttempts: 3,
      assignedWorkerId: workerId,
      leaseId: 'lease-concurrent-reap',
      leaseExpiresAt: new Date(Date.now() - 5000),
      dispatchedAt: new Date(Date.now() - 30_000),
      expiresAt: new Date(Date.now() + 60_000),
      payloadSignature: signSandboxPayload({ orgId: String(orgId), command: 'inspect' }, SIGNING_SECRET),
    });

    const [r1, r2] = await Promise.all([
      reapExpiredSandboxLeases({ now: new Date() }),
      reapExpiredSandboxLeases({ now: new Date() }),
    ]);

    const hits = [...r1, ...r2].filter((x) => String(x._id) === String(job._id));
    expect(hits.length).toBe(1);

    const updated = await SandboxJob.findById(job._id).lean();
    expect(updated.status).toBe('queued');
    expect(updated.leaseHistory.length).toBe(1);

    const workerAfter = await SandboxWorker.findOne({ workerId }).lean();
    expect(workerAfter.activeJobs).toBe(0);
  });

  it('rejects duplicate completion replay after lost acknowledgment with 409', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const workerId = `sbx-ack-${crypto.randomUUID().slice(0, 8)}`;
    const registered = await registerSandboxWorker({
      workerId,
      name: 'Lost Ack Worker',
      isolationRuntime: 'rootless-container',
      maxConcurrency: 2,
    });

    await SandboxJob.create({
      orgId,
      requestedByUserId: userId,
      correlationId: crypto.randomUUID(),
      idempotencyKey: `lost-ack-${crypto.randomUUID()}`,
      repoFullName: 'opspilot/test-repo',
      command: 'inspect',
      status: 'queued',
      expiresAt: new Date(Date.now() + 60_000),
      payloadSignature: signSandboxPayload({ orgId: String(orgId), command: 'inspect' }, SIGNING_SECRET),
    });

    const claimRes = await request(app)
      .post('/api/v1/sandbox/worker/claim')
      .set('x-worker-token', registered.rawToken)
      .send({});
    expect(claimRes.status).toBe(200);
    const job = claimRes.body.data;

    const output = 'ok';
    const outputHash = computeSha256Hex(output);
    const executedAt = new Date().toISOString();
    const envelope = {
      jobId: String(job._id),
      workerId,
      leaseId: job.leaseId,
      manifestHash: job.manifestHash,
      outputHash,
      exitCode: 0,
      status: 'succeeded',
      nonce: job.completionNonce,
      executedAt,
    };
    const completionSignature = signCompletionEnvelope(envelope, registered.completionKeyHex);

    // First completion succeeds (even if client lost HTTP response)
    const first = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/complete`)
      .set('x-worker-token', registered.rawToken)
      .send({ ...envelope, output, completionSignature });
    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe('succeeded');

    // Replayed completion returns 409 without drifting eventVersion
    const replay = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/complete`)
      .set('x-worker-token', registered.rawToken)
      .send({ ...envelope, output, completionSignature });
    expect(replay.status).toBe(409);

    const after = await SandboxJob.findById(job._id).lean();
    expect(after.eventVersion).toBe(first.body.data.eventVersion);
  });
});
