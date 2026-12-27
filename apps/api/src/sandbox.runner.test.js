import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AuditLog } from './models/identity.js';
import { registerSandboxWorker } from './routes/sandbox.js';
import { registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('M5 — Remote Sandbox Worker Control Plane & Signed Handoff', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectIsolatedTestDb('m5_sandbox_runner');
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('registers worker, enforces worker auth, atomically claims once, rejects bad sig, sanitizes output & isolates tenants', async () => {
    const orgA = await registerOrg(app, 'sbx-a');
    const orgB = await registerOrg(app, 'sbx-b');

    const { rawToken: workerToken } = await registerSandboxWorker({
      workerId: uniqueTag('gvisor-w'),
      name: 'Test gVisor Worker',
      isolationRuntime: 'gvisor',
    });

    // Reject unauthenticated worker heartbeat
    const badHb = await request(app).post('/api/v1/sandbox/worker/heartbeat').send({ activeJobs: 0 });
    expect(badHb.status).toBe(401);

    // Authenticated heartbeat succeeds and never exposes tokenHash
    const hb = await request(app)
      .post('/api/v1/sandbox/worker/heartbeat')
      .set('x-worker-token', workerToken)
      .send({ activeJobs: 0 });
    expect(hb.status).toBe(200);
    expect(hb.body.data.tokenHash).toBeUndefined();

    // Tenant A submits a job (idempotent)
    const idem = uniqueTag('sbx-idem');
    const sub1 = await request(app)
      .post('/api/v1/sandbox/jobs')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({ repoFullName: 'org/repo', command: 'test', idempotencyKey: idem });
    expect(sub1.status).toBe(201);
    const jobId = sub1.body.data.job._id;

    const sub2 = await request(app)
      .post('/api/v1/sandbox/jobs')
      .set('Authorization', `Bearer ${orgA.token}`)
      .send({ repoFullName: 'org/repo', command: 'test', idempotencyKey: idem });
    expect(sub2.status).toBe(200);
    expect(sub2.body.data.duplicate).toBe(true);

    // Tenant B cannot view or cancel Tenant A's job
    const crossGet = await request(app)
      .get(`/api/v1/sandbox/jobs/${jobId}`)
      .set('Authorization', `Bearer ${orgB.token}`);
    expect(crossGet.status).toBe(404);

    // Concurrent claim race guarantees only one worker claims the job
    const [c1, c2] = await Promise.all([
      request(app).post('/api/v1/sandbox/worker/claim').set('x-worker-token', workerToken),
      request(app).post('/api/v1/sandbox/worker/claim').set('x-worker-token', workerToken),
    ]);
    const claimed = [c1, c2].find((r) => r.status === 200);
    const empty = [c1, c2].find((r) => r.status === 204);
    expect(claimed).toBeTruthy();
    expect(empty).toBeTruthy();
    const sig = claimed.body.data.payloadSignature;

    // Tampered signature rejected on complete
    const badComplete = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${jobId}/complete`)
      .set('x-worker-token', workerToken)
      .send({ exitCode: 0, output: 'ok', signature: '0000000000000000deadbeef' });
    expect(badComplete.status).toBe(401);

    // Valid signed completion sanitizes ANSI & secrets and writes audit log
    const goodComplete = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${jobId}/complete`)
      .set('x-worker-token', workerToken)
      .send({
        exitCode: 0,
        output: '\u001b[32mPASS\u001b[0m leak=ghp_123456789012345678901234567890',
        signature: sig,
      });
    expect(goodComplete.status).toBe(200);
    expect(goodComplete.body.data.status).toBe('succeeded');
    expect(goodComplete.body.data.sanitizedOutput).not.toContain('\u001b');
    expect(goodComplete.body.data.sanitizedOutput).not.toContain('ghp_1234567890');
    expect(goodComplete.body.data.sanitizedOutput).toContain('[REDACTED]');

    // Replay completion rejected
    const replay = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${jobId}/complete`)
      .set('x-worker-token', workerToken)
      .send({ exitCode: 0, output: 'replay', signature: sig });
    expect(replay.status).toBe(404);

    const audit = await AuditLog.findOne({
      orgId: orgA.orgId,
      action: 'sandbox.job.succeeded',
      resourceId: String(jobId),
    }).lean();
    expect(audit).toBeTruthy();
  });
});
