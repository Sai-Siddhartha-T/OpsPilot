import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AuditLog } from './models/identity.js';
import { SandboxJob } from './models/sandboxJob.js';
import {
  computeSha256Hex,
  registerSandboxWorker,
  signCompletionEnvelope,
} from './routes/sandbox.js';
import { registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('M5 — Remote Sandbox Worker Lease, Ownership & Signed Completion Envelope', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('m5_sandbox_runner');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('enforces worker ownership, lease, concurrency cap, signed completion envelope, replay protection & honest attestation', async () => {
    const orgA = await registerOrg(app, 'sbx-a');
    const orgB = await registerOrg(app, 'sbx-b');

    const { worker: workerA, rawToken: tokenA, completionKeyHex: keyA } = await registerSandboxWorker({
      workerId: uniqueTag('gvisor-a'),
      name: 'Worker A',
      isolationRuntime: 'gvisor',
      maxConcurrency: 1,
    });
    const { rawToken: tokenB, completionKeyHex: keyB } = await registerSandboxWorker({
      workerId: uniqueTag('gvisor-b'),
      name: 'Worker B',
      isolationRuntime: 'gvisor',
      maxConcurrency: 1,
    });

    // Unverified worker must NOT be reported as remote-isolated
    const inventory = await request(app)
      .get('/api/v1/sandbox/workers')
      .set('Authorization', `Bearer ${orgA.token}`);
    expect(inventory.status).toBe(200);
    expect(inventory.body.data.executionMode).toBe('policy-only');

    // Submit two jobs for Org A
    const sub1 = await request(app)
      .post('/api/v1/sandbox/jobs')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({ repoFullName: 'org/repo', command: 'test', idempotencyKey: uniqueTag('idem1') });
    expect(sub1.status).toBe(201);
    const jobId = sub1.body.data.job._id;

    await request(app)
      .post('/api/v1/sandbox/jobs')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({ repoFullName: 'org/repo', command: 'test', idempotencyKey: uniqueTag('idem2') });

    // Tenant B cannot view Tenant A's job
    const crossGet = await request(app)
      .get(`/api/v1/sandbox/jobs/${jobId}`)
      .set('Authorization', `Bearer ${orgB.token}`);
    expect(crossGet.status).toBe(404);

    // Worker A claims job #1
    const claim1 = await request(app).post('/api/v1/sandbox/worker/claim').set('x-worker-token', tokenA);
    expect(claim1.status).toBe(200);
    const job = claim1.body.data;
    expect(job.assignedWorkerId).toBe(workerA.workerId);
    expect(job.leaseId).toBeTruthy();
    expect(job.manifestHash).toHaveLength(64);
    expect(job.completionNonce).toBeTruthy();

    // Server-side maxConcurrency=1 blocks Worker A from claiming job #2
    const overCap = await request(app).post('/api/v1/sandbox/worker/claim').set('x-worker-token', tokenA);
    expect(overCap.status).toBe(429);

    const output = '\u001b[32mPASS\u001b[0m leak=ghp_123456789012345678901234567890';
    const outputHash = computeSha256Hex(output);
    const executedAt = new Date().toISOString();
    const baseEnvelope = {
      jobId: String(job._id),
      workerId: workerA.workerId,
      leaseId: job.leaseId,
      manifestHash: job.manifestHash,
      outputHash,
      exitCode: 0,
      status: 'succeeded',
      executedAt,
      nonce: job.completionNonce,
    };

    // Wrong worker cannot complete Worker A's job (403)
    const wrongWorker = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/complete`)
      .set('x-worker-token', tokenB)
      .send({
        ...baseEnvelope,
        output,
        completionSignature: signCompletionEnvelope(baseEnvelope, keyB),
      });
    expect(wrongWorker.status).toBe(403);

    // Returning manifest payloadSignature instead of worker completion envelope is rejected (401)
    const manifestReuse = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/complete`)
      .set('x-worker-token', tokenA)
      .send({
        ...baseEnvelope,
        output,
        completionSignature: job.payloadSignature,
      });
    expect(manifestReuse.status).toBe(401);

    // Modified output hash rejected (401)
    const badHash = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/complete`)
      .set('x-worker-token', tokenA)
      .send({
        ...baseEnvelope,
        output: 'tampered output',
        completionSignature: signCompletionEnvelope(baseEnvelope, keyA),
      });
    expect(badHash.status).toBe(401);

    // Valid signed completion succeeds, sanitizes output, consumes nonce, writes audit
    const good = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/complete`)
      .set('x-worker-token', tokenA)
      .send({
        ...baseEnvelope,
        output,
        completionSignature: signCompletionEnvelope(baseEnvelope, keyA),
      });
    expect(good.status).toBe(200);
    expect(good.body.data.status).toBe('succeeded');
    expect(good.body.data.sanitizedOutput).not.toContain('\u001b');
    expect(good.body.data.sanitizedOutput).not.toContain('ghp_1234567890');
    expect(good.body.data.sanitizedOutput).toContain('[REDACTED]');

    // Replayed completion rejected (409 terminal state)
    const replay = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/complete`)
      .set('x-worker-token', tokenA)
      .send({
        ...baseEnvelope,
        output,
        completionSignature: signCompletionEnvelope(baseEnvelope, keyA),
      });
    expect(replay.status).toBe(409);

    // Expired lease rejected
    const claim2 = await request(app).post('/api/v1/sandbox/worker/claim').set('x-worker-token', tokenA);
    expect(claim2.status).toBe(200);
    const job2 = claim2.body.data;
    await SandboxJob.updateOne({ _id: job2._id }, { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } });
    const env2 = {
      jobId: String(job2._id),
      workerId: workerA.workerId,
      leaseId: job2.leaseId,
      manifestHash: job2.manifestHash,
      outputHash: computeSha256Hex('late'),
      exitCode: 0,
      status: 'succeeded',
      executedAt: new Date().toISOString(),
      nonce: job2.completionNonce,
    };
    const expired = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job2._id}/complete`)
      .set('x-worker-token', tokenA)
      .send({
        ...env2,
        output: 'late',
        completionSignature: signCompletionEnvelope(env2, keyA),
      });
    expect(expired.status).toBe(401);

    const audit = await AuditLog.findOne({
      orgId: orgA.orgId,
      action: 'sandbox.job.succeeded',
      resourceId: String(job._id),
    }).lean();
    expect(audit).toBeTruthy();
  });
});
