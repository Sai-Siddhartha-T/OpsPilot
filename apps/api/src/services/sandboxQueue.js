import crypto from 'node:crypto';
import { SandboxJob } from '../models/sandboxJob.js';
import { sanitizeSandboxChunk } from './sandboxStream.js';
import { writeAuditLog } from './audit.js';
import { canonicalJson } from '../utils/hash.js';
import { Errors } from '../utils/errors.js';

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
  const existing = await SandboxJob.findOne({ orgId, idempotencyKey }).lean();
  if (existing) {
    return { job: existing, duplicate: true };
  }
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

  const job = await SandboxJob.create({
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
  });

  await writeAuditLog({
    orgId,
    actorType: 'user',
    actorId: String(requestedByUserId),
    action: 'sandbox.job.queued',
    resourceType: 'sandbox_job',
    resourceId: String(job._id),
    traceId: correlationId,
    metadata: { repoFullName, command, egressPolicy: 'none' },
  });
  return { job, duplicate: false };
}

export async function cancelSandboxJob({ orgId, jobId, actorId, reason = 'cancelled_by_user' }) {
  const now = new Date();
  const job = await SandboxJob.findOneAndUpdate(
    { _id: jobId, orgId, status: { $in: ['queued', 'dispatched', 'running'] } },
    {
      $set: {
        status: 'cancelled',
        cancelRequestedAt: now,
        cancelReason: String(reason).slice(0, 300),
        completionNonce: null,
        completedAt: now,
      },
    },
    { returnDocument: 'after' }
  );
  if (!job) throw Errors.notFound('Active sandbox job');
  await writeAuditLog({
    orgId,
    actorType: 'user',
    actorId: String(actorId),
    action: 'sandbox.job.cancelled',
    resourceType: 'sandbox_job',
    resourceId: String(job._id),
    traceId: job.correlationId,
    metadata: { reason: job.cancelReason },
  });
  return job;
}
