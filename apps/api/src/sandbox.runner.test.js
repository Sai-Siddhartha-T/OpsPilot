import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AuditLog } from './models/identity.js';
import { SandboxJob } from './models/sandboxJob.js';
import { SandboxWorker } from './models/sandboxWorker.js';
import {
  computeSha256Hex,
  registerSandboxWorker,
  signCompletionEnvelope,
} from './routes/sandbox.js';
import { enqueueSandboxJob, reapExpiredSandboxLeases } from './services/sandboxQueue.js';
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
    expect(claim1.status, JSON.stringify(claim1.body)).toBe(200);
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
    await SandboxJob.updateOne({ _id: job2._id }, { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } });
    await reapExpiredSandboxLeases({ now: new Date(), limit: 20 });
    await SandboxJob.deleteMany({ orgId: orgA.orgId });
  });

  it('reserves capacity atomically and recovers an expired lease exactly once', async () => {
    const org = await registerOrg(app, 'sbx-capacity');
    const { worker, rawToken } = await registerSandboxWorker({
      workerId: uniqueTag('capacity-worker'),
      name: 'Capacity Worker',
      isolationRuntime: 'gvisor',
      maxConcurrency: 2,
    });
    const jobs = await Promise.all(Array.from({ length: 8 }, (_, i) => enqueueSandboxJob({
      orgId: org.orgId,
      requestedByUserId: org.userId,
      repoFullName: 'org/repo',
      command: 'test',
      idempotencyKey: uniqueTag(`capacity-${i}`),
      signingSecret: 'sandbox-test-signing-secret-32chars',
    })));
    const claims = await Promise.all(Array.from({ length: 8 }, () =>
      request(app).post('/api/v1/sandbox/worker/claim').set('x-worker-token', rawToken)
    ));
    const accepted = claims.filter((response) => response.status === 200);
    expect(accepted).toHaveLength(2);
    expect(claims.every((response) => [200, 429].includes(response.status))).toBe(true);
    expect(await SandboxJob.countDocuments({ assignedWorkerId: worker.workerId, status: { $in: ['dispatched', 'running'] } })).toBe(2);
    expect((await SandboxWorker.findById(worker._id).lean()).activeJobs).toBe(2);

    const staleLease = accepted[0].body.data;
    await SandboxJob.updateOne({ _id: staleLease._id }, { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } });
    const recovered = await reapExpiredSandboxLeases({ now: new Date(), limit: 20 });
    const recoveredJob = recovered.find((item) => String(item._id) === String(staleLease._id));
    expect(recoveredJob?.status).toBe('queued');
    expect(recoveredJob?.attempts).toBe(1);
    expect(recoveredJob?.leaseId).toBeNull();
    expect((await SandboxWorker.findById(worker._id).lean()).activeJobs).toBe(1);
    const secondPass = await reapExpiredSandboxLeases({ now: new Date(), limit: 20 });
    expect(secondPass.some((item) => String(item._id) === String(staleLease._id))).toBe(false);
    await SandboxJob.updateMany(
      { assignedWorkerId: worker.workerId, status: { $in: ['dispatched', 'running'] } },
      { $set: { leaseExpiresAt: new Date(Date.now() - 1000) } }
    );
    await reapExpiredSandboxLeases({ now: new Date(), limit: 20 });
    await SandboxJob.deleteMany({ orgId: org.orgId });
  });

  it('keeps cancellation pending until the owning worker signs process termination', async () => {
    const org = await registerOrg(app, 'sbx-cancel');
    const { worker, rawToken, completionKeyHex } = await registerSandboxWorker({
      workerId: uniqueTag('cancel-worker'),
      name: 'Cancel Worker',
      isolationRuntime: 'gvisor',
      maxConcurrency: 1,
    });
    const queued = await request(app)
      .post('/api/v1/sandbox/jobs')
      .set('Authorization', `Bearer ${org.token}`)
      .send({ repoFullName: 'org/repo', command: 'test', idempotencyKey: uniqueTag('cancel-job') });
    expect(queued.status).toBe(201);
    const claimed = await request(app).post('/api/v1/sandbox/worker/claim').set('x-worker-token', rawToken);
    expect(claimed.status).toBe(200);
    const job = claimed.body.data;

    const cancel = await request(app)
      .post(`/api/v1/sandbox/jobs/${job._id}/cancel`)
      .set('Authorization', `Bearer ${org.token}`)
      .send({ reason: 'test cancellation' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('cancel_requested');

    const poll = await request(app)
      .get(`/api/v1/sandbox/worker/jobs/${job._id}/cancel-status`)
      .query({ leaseId: job.leaseId })
      .set('x-worker-token', rawToken);
    expect(poll.status).toBe(200);
    expect(poll.body.data.cancelRequested).toBe(true);
    const envelope = {
      jobId: String(job._id),
      workerId: worker.workerId,
      leaseId: job.leaseId,
      nonce: job.completionNonce,
      result: 'terminated',
    };
    const ack = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${job._id}/cancel-ack`)
      .set('x-worker-token', rawToken)
      .send({ leaseId: job.leaseId, nonce: job.completionNonce, signature: signCompletionEnvelope(envelope, completionKeyHex) });
    expect(ack.status).toBe(200);
    expect(ack.body.data.status).toBe('cancelled');
    expect((await SandboxWorker.findById(worker._id).lean()).activeJobs).toBe(0);
  });

  it('marks queued jobs expired before dispatch as timed out exactly once', async () => {
    const org = await registerOrg(app, 'sbx-queue-expiry');
    const { job } = await enqueueSandboxJob({
      orgId: org.orgId,
      requestedByUserId: org.userId,
      repoFullName: 'org/repo',
      command: 'test',
      idempotencyKey: uniqueTag('expired-queue-job'),
      signingSecret: 'sandbox-test-signing-secret-32chars',
    });
    const expiredAt = new Date(Date.now() - 1000);
    await SandboxJob.updateOne({ _id: job._id }, { $set: { expiresAt: expiredAt } });
    const firstPass = await reapExpiredSandboxLeases({ now: new Date(), limit: 20 });
    const timedOut = firstPass.find((item) => String(item._id) === String(job._id));
    expect(timedOut?.status).toBe('timed_out');
    expect(timedOut?.completedAt).toBeTruthy();
    const secondPass = await reapExpiredSandboxLeases({ now: new Date(), limit: 20 });
    expect(secondPass.some((item) => String(item._id) === String(job._id))).toBe(false);
    await SandboxJob.deleteMany({ orgId: org.orgId });
  });
});
