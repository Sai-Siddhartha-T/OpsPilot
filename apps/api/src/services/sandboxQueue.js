import crypto from 'node:crypto';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { SandboxJob } from '../models/sandboxJob.js';
import { SandboxWorker } from '../models/sandboxWorker.js';
import { sanitizeSandboxChunk } from './sandboxStream.js';
import { writeAuditLog } from './audit.js';
import { canonicalJson } from '../utils/hash.js';
import { Errors } from '../utils/errors.js';
import { withDatabaseTransaction } from '../config/db.js';
import { createOutboxEvent } from './outbox.js';

export function signSandboxPayload(payload, secret) {
  if (!secret || secret.length < 16) {
    throw new Error('Sandbox signing secret must be at least 16 characters');
  }
  return crypto
    .createHmac('sha256', secret)
    .update(canonicalJson(payload))
    .digest('hex');
}

export function verifySandboxSignature(payload, providedSig, secret) {
  if (!providedSig || typeof providedSig !== 'string') return false;
  const expected = signSandboxPayload(payload, secret);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(providedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sanitizeSandboxOutput(rawOutput) {
  return String(rawOutput || '')
    .split(/\r?\n/)
    .map((line) =>
      sanitizeSandboxChunk(line).replace(
        /(AIza[0-9A-Za-z_-]{16,}|ghp_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._-]+)/g,
        '[REDACTED]'
      )
    )
    .join('\n')
    .slice(0, 64_000);
}

export async function enqueueSandboxJob({
  orgId,
  requestedByUserId,
  codingSessionId = null,
  repoFullName,
  command,
  idempotencyKey,
  limits = {},
  signingSecret,
}) {
  const correlationId = crypto.randomUUID();
  const normalizedLimits = {
    memoryMb: Math.min(Math.max(Number(limits.memoryMb) || 512, 64), 4096),
    cpus: Math.min(Math.max(Number(limits.cpus) || 1, 0.25), 4),
    timeoutSeconds: Math.min(Math.max(Number(limits.timeoutSeconds) || 120, 5), 600),
    egressPolicy: 'none',
    readOnlyRootfs: true,
  };
  const handoffPayload = {
    orgId: String(orgId),
    correlationId,
    repoFullName,
    command,
    limits: normalizedLimits,
  };
  const payloadSignature = signSandboxPayload(handoffPayload, signingSecret);
  const expiresAt = new Date(Date.now() + normalizedLimits.timeoutSeconds * 1000);
  const intentMatches = (existing) =>
    existing.repoFullName === repoFullName &&
    existing.command === command &&
    String(existing.codingSessionId || '') === String(codingSessionId || '') &&
    canonicalJson(existing.limits || {}) === canonicalJson(normalizedLimits);
  await SandboxJob.init();
  const prior = await SandboxJob.findOne({ orgId, idempotencyKey }).lean();
  if (prior) {
    if (!intentMatches(prior)) throw Errors.conflict('Sandbox idempotency key was already used for a different request');
    return { job: prior, duplicate: true };
  }
  let job;
  try {
    job = await withDatabaseTransaction(async (session) => {
      const [created] = await SandboxJob.create([{
        orgId,
        requestedByUserId,
        codingSessionId,
        correlationId,
        idempotencyKey,
        repoFullName,
        command,
        limits: normalizedLimits,
        payloadSignature,
        expiresAt,
      }], { session });
      await createOutboxEvent({
        session,
        orgId,
        entityType: 'sandbox_job',
        entityId: created._id,
        entityVersion: created.eventVersion,
        eventType: SOCKET_EVENTS.ENTITY_MUTATED,
        correlationId,
        metadata: { category: 'coder', toolName: 'sandbox.job.update', operation: 'write', status: 'queued' },
      });
      return created;
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    const existing = await SandboxJob.findOne({ orgId, idempotencyKey }).lean();
    if (!existing) throw err;
    if (!intentMatches(existing)) throw Errors.conflict('Sandbox idempotency key was already used for a different request');
    return { job: existing, duplicate: true };
  }

  await writeAuditLog({
    orgId,
    actorType: 'user',
    actorId: String(requestedByUserId),
    action: 'sandbox.job.queued',
    resourceType: 'sandbox_job',
    resourceId: String(job._id),
    traceId: correlationId,
    metadata: { repoFullName, command, egressPolicy: 'none', schedulingPolicy: 'shared-tenant-round-robin-v1' },
  });
  return { job, duplicate: false };
}

export async function cancelSandboxJob({ orgId, jobId, actorId, reason = 'cancelled_by_user' }) {
  const now = new Date();
  const result = await withDatabaseTransaction(async (session) => {
    const current = await SandboxJob.findOne({ _id: jobId, orgId }).session(session).lean();
    if (!current) throw Errors.notFound('Active sandbox job');
    if (current.status === 'cancel_requested' || current.status === 'cancelled') {
      return { job: current, changed: false, terminalNow: current.status === 'cancelled' };
    }
    if (!['queued', 'dispatched', 'running'].includes(current.status)) {
      throw Errors.conflict(`Sandbox job is already ${current.status}`);
    }
    const terminalNow = current.status === 'queued';
    const job = await SandboxJob.findOneAndUpdate(
      { _id: current._id, orgId, status: current.status },
      {
        $set: {
          status: terminalNow ? 'cancelled' : 'cancel_requested',
          cancelRequestedAt: now,
          cancelReason: String(reason).slice(0, 300),
          ...(terminalNow ? { completionNonce: null, completedAt: now } : {}),
        },
        $inc: { eventVersion: 1 },
      },
      { returnDocument: 'after', session }
    ).lean();
    if (!job) throw Errors.conflict('Sandbox job changed while cancellation was being requested');
    await createOutboxEvent({
      session,
      orgId,
      entityType: 'sandbox_job',
      entityId: job._id,
      entityVersion: job.eventVersion,
      eventType: SOCKET_EVENTS.ENTITY_MUTATED,
      correlationId: job.correlationId,
      metadata: { category: 'coder', toolName: 'sandbox.job.update', operation: 'write', status: job.status },
      occurredAt: now,
    });
    return { job, changed: true, terminalNow };
  });
  const { job, changed, terminalNow } = result;
  if (!changed) return job;
  await writeAuditLog({
    orgId,
    actorType: 'user',
    actorId: String(actorId),
    action: terminalNow ? 'sandbox.job.cancelled' : 'sandbox.job.cancel_requested',
    resourceType: 'sandbox_job',
    resourceId: String(job._id),
    traceId: job.correlationId,
    metadata: { reason: job.cancelReason },
  });
  return job;
}

export async function acknowledgeSandboxCancellation({ workerId, jobId, leaseId }) {
  const now = new Date();
  const job = await withDatabaseTransaction(async (session) => {
    const current = await SandboxJob.findOne({
      _id: jobId,
      assignedWorkerId: workerId,
      leaseId,
      status: 'cancel_requested',
    }).session(session).lean();
    if (!current) throw Errors.conflict('Cancellation request is no longer active for this worker lease');
    const updated = await SandboxJob.findOneAndUpdate(
      { _id: current._id, assignedWorkerId: workerId, leaseId, status: 'cancel_requested' },
      {
        $set: {
          status: 'cancelled',
          cancelAcknowledgedAt: now,
          completionNonce: null,
          leaseId: null,
          leaseExpiresAt: null,
          assignedWorkerId: null,
          completedAt: now,
        },
        $inc: { eventVersion: 1 },
        $push: {
          leaseHistory: {
            workerId,
            leaseId,
            dispatchedAt: current.dispatchedAt || current.createdAt,
            endedAt: now,
            outcome: 'cancelled',
          },
        },
      },
      { returnDocument: 'after', session }
    ).lean();
    if (!updated) throw Errors.conflict('Cancellation was concurrently finalized');
    await SandboxWorker.updateOne(
      { workerId, activeJobs: { $gt: 0 } },
      { $inc: { activeJobs: -1 } },
      { session }
    );
    await createOutboxEvent({
      session,
      orgId: updated.orgId,
      entityType: 'sandbox_job',
      entityId: updated._id,
      entityVersion: updated.eventVersion,
      eventType: SOCKET_EVENTS.ENTITY_MUTATED,
      correlationId: updated.correlationId,
      metadata: { category: 'coder', toolName: 'sandbox.job.update', operation: 'write', status: 'cancelled' },
      occurredAt: now,
    });
    return updated;
  });
  await writeAuditLog({
    orgId: job.orgId,
    actorType: 'system',
    actorId: workerId,
    action: 'sandbox.job.cancelled',
    resourceType: 'sandbox_job',
    resourceId: String(job._id),
    traceId: job.correlationId,
    metadata: { leaseId },
  });
  return job;
}

export async function reapExpiredSandboxLeases({ now = new Date(), limit = 100 } = {}) {
  const boundedLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const expiredQueued = await SandboxJob.find({ status: 'queued', expiresAt: { $lte: now } })
    .sort({ expiresAt: 1 })
    .limit(boundedLimit)
    .select('_id')
    .lean();
  const results = [];
  for (const candidate of expiredQueued) {
    const expired = await withDatabaseTransaction(async (session) => {
      const updated = await SandboxJob.findOneAndUpdate(
        { _id: candidate._id, status: 'queued', expiresAt: { $lte: now } },
        {
          $set: { status: 'timed_out', completedAt: now, completionNonce: null, leaseId: null, leaseExpiresAt: null },
          $inc: { eventVersion: 1 },
        },
        { returnDocument: 'after', session }
      ).lean();
      if (!updated) return null;
      await createOutboxEvent({
        session,
        orgId: updated.orgId,
        entityType: 'sandbox_job',
        entityId: updated._id,
        entityVersion: updated.eventVersion,
        eventType: SOCKET_EVENTS.ENTITY_MUTATED,
        correlationId: updated.correlationId,
        metadata: { category: 'coder', toolName: 'sandbox.job.update', operation: 'write', status: 'timed_out' },
        occurredAt: now,
      });
      return updated;
    });
    if (!expired) continue;
    results.push(expired);
    await writeAuditLog({
      orgId: expired.orgId,
      actorType: 'system',
      actorId: 'sandbox-reaper',
      action: 'sandbox.job.queue_expired',
      resourceType: 'sandbox_job',
      resourceId: String(expired._id),
      traceId: expired.correlationId,
      metadata: { status: expired.status },
    });
  }

  const candidates = await SandboxJob.find({
    status: { $in: ['dispatched', 'running', 'cancel_requested'] },
    leaseExpiresAt: { $lte: now },
  })
    .sort({ leaseExpiresAt: 1 })
    .limit(boundedLimit)
    .select('_id')
    .lean();
  for (const candidate of candidates) {
    const result = await withDatabaseTransaction(async (session) => {
      const current = await SandboxJob.findOne({
        _id: candidate._id,
        status: { $in: ['dispatched', 'running', 'cancel_requested'] },
        leaseExpiresAt: { $lte: now },
      }).session(session).lean();
      if (!current) return null;
      const wasCancelled = current.status === 'cancel_requested';
      const exhausted = current.attempts >= current.maxAttempts;
      const nextStatus = wasCancelled ? 'cancel_failed' : exhausted ? 'failed' : 'queued';
      const outcome = wasCancelled ? 'cancel_failed' : exhausted ? 'exhausted' : 'requeued';
      const update = {
        $set: {
          status: nextStatus,
          assignedWorkerId: null,
          leaseId: null,
          leaseExpiresAt: null,
          completionNonce: null,
          manifestHash: null,
          ...(nextStatus === 'queued' ? { cancelRequestedAt: null, cancelReason: null } : { completedAt: now }),
        },
        $inc: { eventVersion: 1 },
        $push: {
          leaseHistory: {
            workerId: current.assignedWorkerId,
            leaseId: current.leaseId,
            dispatchedAt: current.dispatchedAt || current.createdAt,
            endedAt: now,
            outcome,
          },
        },
      };
      const updated = await SandboxJob.findOneAndUpdate(
        { _id: current._id, status: current.status, leaseId: current.leaseId, leaseExpiresAt: { $lte: now } },
        update,
        { returnDocument: 'after', session }
      ).lean();
      if (!updated) return null;
      await SandboxWorker.updateOne(
        { workerId: current.assignedWorkerId, activeJobs: { $gt: 0 } },
        { $inc: { activeJobs: -1 } },
        { session }
      );
      await createOutboxEvent({
        session,
        orgId: updated.orgId,
        entityType: 'sandbox_job',
        entityId: updated._id,
        entityVersion: updated.eventVersion,
        eventType: SOCKET_EVENTS.ENTITY_MUTATED,
        correlationId: updated.correlationId,
        metadata: { category: 'coder', toolName: 'sandbox.job.update', operation: 'write', status: updated.status },
        occurredAt: now,
      });
      return { job: updated, workerId: current.assignedWorkerId, leaseId: current.leaseId, outcome };
    });
    if (!result) continue;
    results.push(result.job);
    await writeAuditLog({
      orgId: result.job.orgId,
      actorType: 'system',
      actorId: result.workerId || 'sandbox-reaper',
      action: `sandbox.lease.${result.outcome}`,
      resourceType: 'sandbox_job',
      resourceId: String(result.job._id),
      traceId: result.job.correlationId,
      metadata: { leaseId: result.leaseId, attempts: result.job.attempts, status: result.job.status },
    });
  }
  return results;
}
