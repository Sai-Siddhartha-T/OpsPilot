import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { SandboxJob } from './models/sandboxJob.js';
import { ToolExecution } from './models/toolExecution.js';
import { OutboxEvent } from './models/outboxEvent.js';
import { registerSandboxWorker } from './routes/sandbox.js';
import { registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('P1 — Recovery Tests for Interrupted Tool Execution & Lost Worker Leases', () => {
  const app = createApp();
  let owner;

  beforeAll(async () => {
    await connectIsolatedTestDb('recovery_leases');
    await Promise.all([ToolExecution.init(), SandboxJob.init(), OutboxEvent.init()]);
    owner = await registerOrg(app, uniqueTag('rec-lease'));
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('transitions expired ToolExecution lease to timed_out on replay without double-executing', async () => {
    const key = `expired-${Date.now()}`;
    const scopedKey = `v2:${crypto.createHash('sha256').update(JSON.stringify([
      String(owner.orgId), String(owner.userId), 'project.list', 'read', key,
    ])).digest('hex')}`;
    const args = { limit: 10 };
    const { computePayloadHash } = await import('./utils/hash.js');

    await ToolExecution.create({
      orgId: owner.orgId,
      userId: owner.userId,
      toolName: 'project.list',
      category: 'projects',
      operation: 'read',
      risk: 'R0',
      status: 'running',
      source: 'api',
      idempotencyKey: scopedKey,
      requestHash: computePayloadHash({ args, source: 'api', workspaceId: null, threadId: null }),
      leaseOwner: 'crashed-worker-1',
      leaseExpiresAt: new Date(Date.now() - 10_000),
      heartbeatAt: new Date(Date.now() - 30_000),
    });

    const replay = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({ toolName: 'project.list', args, idempotencyKey: key });

    expect(replay.status, JSON.stringify(replay.body)).toBe(200);
    expect(replay.body.data.deduplicated).toBe(true);
    expect(replay.body.data.status).toBe('timed_out');
  });

  it('rejects late completion from a worker whose lease expired', async () => {
    const { rawToken, completionKeyHex, worker } = await registerSandboxWorker({
      workerId: `lost-worker-${Date.now()}`,
      name: 'Lost Lease Worker',
      isolationRuntime: 'rootless-container',
      isolationVerified: false,
      attestationStatus: 'unverified',
      maxConcurrency: 2,
    });

    const enq = await request(app)
      .post('/api/v1/sandbox/jobs')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({
        repoFullName: 'opspilot/recovery-repo',
        command: 'inspect',
        idempotencyKey: `rec-sbx-${Date.now()}`,
      });
    expect(enq.status).toBe(201);

    const claim = await request(app)
      .post('/api/v1/sandbox/worker/claim')
      .set('x-worker-token', rawToken)
      .send({});
    expect(claim.status).toBe(200);
    const job = claim.body.data;
    const jobId = job._id || job.id;

    // Force-expire the lease to simulate worker crash/network partition
    await SandboxJob.updateOne(
      { _id: jobId },
      { $set: { leaseExpiresAt: new Date(Date.now() - 5_000) } }
    );

    const { sha256Hex, signEnvelope } = await import('../../sandbox-worker/worker.js');
    const output = 'late output';
    const outputHash = sha256Hex(output);
    const executedAt = new Date().toISOString();
    const completionSignature = signEnvelope({
      jobId: String(jobId),
      workerId: worker.workerId,
      leaseId: job.leaseId,
      manifestHash: job.manifestHash,
      outputHash,
      exitCode: 0,
      status: 'succeeded',
      executedAt,
      nonce: job.completionNonce,
    }, completionKeyHex);

    const late = await request(app)
      .post(`/api/v1/sandbox/worker/jobs/${jobId}/complete`)
      .set('x-worker-token', rawToken)
      .send({
        leaseId: job.leaseId,
        nonce: job.completionNonce,
        manifestHash: job.manifestHash,
        outputHash,
        exitCode: 0,
        output,
        status: 'succeeded',
        executedAt,
        completionSignature,
      });
    expect(late.status).toBe(401);
  });

  it('tracks OutboxEvent stuck publishing leases cleanly for recovery', async () => {
    const evt = await OutboxEvent.create({
      eventId: `evt-${Date.now()}`,
      orgId: new mongoose.Types.ObjectId(owner.orgId),
      entityType: 'workitem',
      entityId: 'WI-1',
      eventType: 'workitem.updated',
      status: 'publishing',
      leaseOwner: 'dead-publisher',
      leaseExpiresAt: new Date(Date.now() - 10_000),
      attempts: 1,
    });
    const stuck = await OutboxEvent.find({
      status: 'publishing',
      leaseExpiresAt: { $lte: new Date() },
    }).lean();
    expect(stuck.some((s) => s.eventId === evt.eventId)).toBe(true);
  });
});
