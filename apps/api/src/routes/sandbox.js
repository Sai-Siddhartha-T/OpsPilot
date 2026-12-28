import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { env } from '../config/env.js';
import { withDatabaseTransaction } from '../config/db.js';
import { createOutboxEvent } from '../services/outbox.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { SandboxJob } from '../models/sandboxJob.js';
import { SandboxWorker } from '../models/sandboxWorker.js';
import { writeAuditLog } from '../services/audit.js';
import { recordVerificationForSession } from '../services/recordVerification.js';
import {
  acknowledgeSandboxCancellation,
  cancelSandboxJob,
  enqueueSandboxJob,
  reapExpiredSandboxLeases,
  sanitizeSandboxOutput,
  signSandboxPayload,
  verifySandboxSignature,
} from '../services/sandboxQueue.js';
import { canonicalJson } from '../utils/hash.js';
import { Errors } from '../utils/errors.js';
import { hashToken } from '../utils/jwt.js';

const createJobSchema = z.object({
  repoFullName: z.string().trim().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  command: z.enum(['inspect', 'test', 'build', 'lint', 'static_analysis', 'diff']),
  idempotencyKey: z.string().trim().min(4).max(128),
  codingSessionId: z.string().trim().optional(),
  limits: z
    .object({
      memoryMb: z.number().int().min(64).max(4096).optional(),
      cpus: z.number().min(0.25).max(4).optional(),
      timeoutSeconds: z.number().int().min(5).max(600).optional(),
    })
    .optional(),
});

const completeJobSchema = z.object({
  leaseId: z.string().min(8).max(128),
  nonce: z.string().min(8).max(128),
  manifestHash: z.string().length(64),
  outputHash: z.string().length(64),
  exitCode: z.number().int().min(-1).max(255),
  output: z.string().max(500_000).default(''),
  status: z.enum(['succeeded', 'failed', 'timed_out']).optional(),
  executedAt: z.string().min(10).max(64),
  completionSignature: z.string().min(32).max(256),
});

function getSandboxSigningSecret() {
  const base = process.env.SANDBOX_SIGNING_SECRET || env.AI_SERVICE_TOKEN;
  return crypto.createHash('sha256').update(`opspilot-sandbox:${base}`).digest('hex');
}

export function computeSha256Hex(value) {
  return crypto.createHash('sha256').update(String(value ?? '')).digest('hex');
}

export function signCompletionEnvelope(envelope, completionKeyHex) {
  return signSandboxPayload(envelope, completionKeyHex);
}

export async function registerSandboxWorker({
  workerId,
  name,
  isolationRuntime,
  isolationVerified = false,
  attestationStatus = 'unverified',
  capabilities = ['inspect', 'test', 'build', 'lint', 'static_analysis', 'diff'],
  maxConcurrency = 2,
}) {
  const rawToken = `sbxw_${crypto.randomBytes(24).toString('base64url')}`;
  const completionKeyHex = crypto.randomBytes(32).toString('hex');
  const worker = await SandboxWorker.create({
    workerId,
    name,
    isolationRuntime,
    isolationVerified,
    attestationStatus,
    capabilities,
    maxConcurrency,
    tokenHash: hashToken(rawToken),
    completionKeyHex,
    status: 'online',
    lastHeartbeatAt: new Date(),
  });
  return { worker, rawToken, completionKeyHex };
}

async function requireWorkerAuth(req, _res, next) {
  try {
    const raw = req.header('x-worker-token') || '';
    if (!raw.startsWith('sbxw_')) {
      throw Errors.unauthorized('Missing or malformed worker token');
    }
    const worker = await SandboxWorker.findOne({ tokenHash: hashToken(raw) })
      .select('+completionKeyHex')
      .lean();
    if (!worker || worker.status === 'offline') {
      throw Errors.unauthorized('Invalid or offline sandbox worker token');
    }
    req.sandboxWorker = worker;
    next();
  } catch (err) {
    next(err);
  }
}

export const sandboxRouter = Router();

// --- Worker Control-Plane Endpoints (Isolated Worker Token + Lease + Signed Envelope) ---
sandboxRouter.post('/worker/heartbeat', requireWorkerAuth, async (req, res, next) => {
  try {
    const updated = await SandboxWorker.findOneAndUpdate(
      { _id: req.sandboxWorker._id },
      { $set: { lastHeartbeatAt: new Date(), status: 'online' } },
      { returnDocument: 'after' }
    )
      .select('-tokenHash -completionKeyHex')
      .lean();
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.post('/worker/claim', requireWorkerAuth, async (req, res, next) => {
  try {
    const now = new Date();
    await reapExpiredSandboxLeases({ now });
    const leaseId = crypto.randomUUID();
    const completionNonce = crypto.randomBytes(16).toString('hex');
    const claim = await withDatabaseTransaction(async (session) => {
      // The worker document serializes capacity reservation across API instances.
      const reservedWorker = await SandboxWorker.findOneAndUpdate(
        {
          _id: req.sandboxWorker._id,
          status: 'online',
          $expr: { $lt: ['$activeJobs', '$maxConcurrency'] },
        },
        { $inc: { activeJobs: 1 }, $set: { lastHeartbeatAt: now } },
        { returnDocument: 'after', session }
      ).lean();
      if (!reservedWorker) return { capacityReached: true, candidate: null };

      const queueFilter = {
        status: 'queued',
        expiresAt: { $gt: now },
        cancelRequestedAt: null,
        command: { $in: reservedWorker.capabilities || [] },
      };
      let queued = null;
      if (reservedWorker.lastScheduledOrgId) {
        queued = await SandboxJob.findOne({ ...queueFilter, orgId: { $gt: reservedWorker.lastScheduledOrgId } })
          .sort({ orgId: 1, createdAt: 1 }).session(session).lean();
        if (!queued) {
          queued = await SandboxJob.findOne({ ...queueFilter, orgId: { $lte: reservedWorker.lastScheduledOrgId } })
            .sort({ orgId: 1, createdAt: 1 }).session(session).lean();
        }
      } else {
        queued = await SandboxJob.findOne(queueFilter).sort({ orgId: 1, createdAt: 1 }).session(session).lean();
      }
      if (!queued) {
        await SandboxWorker.updateOne({ _id: reservedWorker._id }, { $inc: { activeJobs: -1 } }, { session });
        return { capacityReached: false, candidate: null };
      }

      const leaseMs = Math.min(Math.max((queued.limits?.timeoutSeconds || 120) * 1000, 10_000), 600_000);
      const manifestPayload = {
        orgId: String(queued.orgId),
        correlationId: queued.correlationId,
        repoFullName: queued.repoFullName,
        command: queued.command,
        limits: queued.limits,
      };
      const candidate = await SandboxJob.findOneAndUpdate(
        { _id: queued._id, status: 'queued', expiresAt: { $gt: now }, cancelRequestedAt: null },
        {
          $set: {
            status: 'dispatched',
            assignedWorkerId: reservedWorker.workerId,
            leaseId,
            completionNonce,
            leaseExpiresAt: new Date(now.getTime() + leaseMs),
            manifestHash: computeSha256Hex(canonicalJson(manifestPayload)),
            dispatchedAt: now,
          },
          $inc: { attempts: 1, eventVersion: 1 },
        },
        { sort: { createdAt: 1 }, returnDocument: 'after', session }
      ).lean();
      if (!candidate) {
        await SandboxWorker.updateOne({ _id: reservedWorker._id }, { $inc: { activeJobs: -1 } }, { session });
      } else {
        await SandboxWorker.updateOne(
          { _id: reservedWorker._id },
          { $set: { lastScheduledOrgId: candidate.orgId } },
          { session }
        );
        await createOutboxEvent({
          session,
          orgId: candidate.orgId,
          entityType: 'sandbox_job',
          entityId: candidate._id,
          entityVersion: candidate.eventVersion,
          eventType: SOCKET_EVENTS.ENTITY_MUTATED,
          correlationId: candidate.correlationId,
          metadata: { category: 'coder', toolName: 'sandbox.job.update', operation: 'write', status: 'dispatched' },
          occurredAt: now,
        });
      }
      return { capacityReached: false, candidate };
    });

    if (claim.capacityReached) {
      res.status(429).json({
        error: {
          code: 'WORKER_AT_CAPACITY',
          message: 'Worker has reached its configured concurrent job capacity.',
        },
      });
      return;
    }
    const candidate = claim.candidate;
    if (!candidate) {
      res.status(204).end();
      return;
    }

    await writeAuditLog({
      orgId: candidate.orgId,
      actorType: 'system',
      actorId: req.sandboxWorker.workerId,
      action: 'sandbox.job.dispatched',
      resourceType: 'sandbox_job',
      resourceId: String(candidate._id),
      traceId: candidate.correlationId,
      metadata: {
        leaseId,
        schedulingPolicy: candidate.schedulingPolicy,
        scheduledOrgId: String(candidate.orgId),
        isolationRuntime: req.sandboxWorker.isolationRuntime,
        attestationStatus: req.sandboxWorker.attestationStatus,
      },
    });
    res.json({ data: candidate });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.get('/worker/jobs/:id/cancel-status', requireWorkerAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid job ID');
    const job = await SandboxJob.findOne({
      _id: req.params.id,
      assignedWorkerId: req.sandboxWorker.workerId,
      leaseId: req.query.leaseId,
      status: { $in: ['dispatched', 'running', 'cancel_requested'] },
    }).select('status cancelRequestedAt').lean();
    if (!job) throw Errors.notFound('Active worker lease');
    res.json({ data: { cancelRequested: job.status === 'cancel_requested' || Boolean(job.cancelRequestedAt) } });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.post('/worker/jobs/:id/cancel-ack', requireWorkerAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid job ID');
    const parsed = z.object({
      leaseId: z.string().min(8).max(128),
      nonce: z.string().min(8).max(128),
      signature: z.string().min(32).max(256),
    }).safeParse(req.body ?? {});
    if (!parsed.success) throw Errors.badRequest('Invalid cancellation acknowledgment');
    const job = await SandboxJob.findOne({
      _id: req.params.id,
      assignedWorkerId: req.sandboxWorker.workerId,
      leaseId: parsed.data.leaseId,
      status: 'cancel_requested',
    }).lean();
    if (!job || job.completionNonce !== parsed.data.nonce) {
      throw Errors.conflict('Cancellation request is no longer active for this worker lease');
    }
    const envelope = {
      jobId: String(job._id),
      workerId: req.sandboxWorker.workerId,
      leaseId: parsed.data.leaseId,
      nonce: parsed.data.nonce,
      result: 'terminated',
    };
    if (!verifySandboxSignature(envelope, parsed.data.signature, req.sandboxWorker.completionKeyHex)) {
      throw Errors.unauthorized('Invalid worker cancellation acknowledgment signature');
    }
    const updated = await acknowledgeSandboxCancellation({
      workerId: req.sandboxWorker.workerId,
      jobId: job._id,
      leaseId: parsed.data.leaseId,
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.post('/worker/jobs/:id/complete', requireWorkerAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid job ID');
    const parsed = completeJobSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid completion envelope', parsed.error.flatten().fieldErrors);
    }

    const now = new Date();
    const job = await SandboxJob.findOne({ _id: req.params.id }).lean();
    if (!job) throw Errors.notFound('Sandbox job');
    if (job.status === 'cancelled' || job.cancelRequestedAt) {
      throw Errors.conflict('Sandbox job was cancelled and cannot accept completion');
    }
    if (!['dispatched', 'running'].includes(job.status)) {
      throw Errors.conflict(`Sandbox job is already in terminal state "${job.status}"`);
    }
    // Strict ownership + lease + nonce checks
    if (job.assignedWorkerId !== req.sandboxWorker.workerId) {
      throw Errors.forbidden('Job is assigned to a different sandbox worker');
    }
    if (!job.leaseId || job.leaseId !== parsed.data.leaseId) {
      throw Errors.unauthorized('Invalid sandbox job lease ID');
    }
    if (!job.leaseExpiresAt || new Date(job.leaseExpiresAt).getTime() <= now.getTime()) {
      throw Errors.unauthorized('Sandbox job lease has expired');
    }
    if (!job.completionNonce || job.completionNonce !== parsed.data.nonce) {
      throw Errors.unauthorized('Invalid or replayed sandbox completion nonce');
    }
    if (job.manifestHash !== parsed.data.manifestHash) {
      throw Errors.unauthorized('Manifest hash mismatch');
    }
    const executedAt = new Date(parsed.data.executedAt);
    const dispatchedAt = new Date(job.dispatchedAt || job.createdAt);
    if (!Number.isFinite(executedAt.getTime()) || executedAt < new Date(dispatchedAt.getTime() - 60_000) || executedAt > new Date(now.getTime() + 60_000)) {
      throw Errors.unauthorized('Worker execution timestamp is outside the accepted lease window');
    }

    // Reject forged/modified output via SHA-256 outputHash binding
    const computedOutputHash = computeSha256Hex(parsed.data.output);
    if (computedOutputHash !== parsed.data.outputHash) {
      throw Errors.unauthorized('Output hash mismatch');
    }

    const nextStatus =
      parsed.data.status || (parsed.data.exitCode === 0 ? 'succeeded' : 'failed');

    // Verify signed completion envelope against the REGISTERED WORKER's own key
    // (returning the original manifest payloadSignature is strictly rejected).
    const envelope = {
      jobId: String(job._id),
      workerId: req.sandboxWorker.workerId,
      leaseId: parsed.data.leaseId,
      manifestHash: parsed.data.manifestHash,
      outputHash: parsed.data.outputHash,
      exitCode: parsed.data.exitCode,
      status: nextStatus,
      executedAt: parsed.data.executedAt,
      nonce: parsed.data.nonce,
    };
    if (!verifySandboxSignature(envelope, parsed.data.completionSignature, req.sandboxWorker.completionKeyHex)) {
      throw Errors.unauthorized('Invalid worker completion envelope signature');
    }

    const sanitized = sanitizeSandboxOutput(parsed.data.output);
    const updated = await withDatabaseTransaction(async (session) => {
      const finalized = await SandboxJob.findOneAndUpdate(
        {
          _id: job._id,
          assignedWorkerId: req.sandboxWorker.workerId,
          leaseId: parsed.data.leaseId,
          completionNonce: parsed.data.nonce,
          leaseExpiresAt: { $gt: now },
          status: { $in: ['dispatched', 'running'] },
        },
        {
          $set: {
            status: nextStatus,
            exitCode: parsed.data.exitCode,
            outputHash: computedOutputHash,
            sanitizedOutput: sanitized,
            completionNonce: null,
            leaseId: null,
            leaseExpiresAt: null,
            assignedWorkerId: null,
            completedAt: now,
          },
          $inc: { eventVersion: 1 },
          $push: {
            leaseHistory: {
              workerId: req.sandboxWorker.workerId,
              leaseId: parsed.data.leaseId,
              dispatchedAt: job.dispatchedAt || job.createdAt,
              endedAt: now,
              outcome: 'completed',
            },
          },
        },
        { returnDocument: 'after', session }
      ).lean();
      if (!finalized) throw Errors.conflict('Sandbox job was already finalized, cancelled, or expired');
      await SandboxWorker.updateOne(
        { _id: req.sandboxWorker._id, activeJobs: { $gt: 0 } },
        { $inc: { activeJobs: -1 } },
        { session }
      );
      await createOutboxEvent({
        session,
        orgId: finalized.orgId,
        entityType: 'sandbox_job',
        entityId: finalized._id,
        entityVersion: finalized.eventVersion,
        eventType: SOCKET_EVENTS.ENTITY_MUTATED,
        correlationId: finalized.correlationId,
        metadata: { category: 'coder', toolName: 'sandbox.job.update', operation: 'write', status: finalized.status },
        occurredAt: now,
      });
      return finalized;
    });

    await recordVerificationForSession(updated, sanitized);

    await writeAuditLog({
      orgId: job.orgId,
      actorType: 'system',
      actorId: req.sandboxWorker.workerId,
      action: `sandbox.job.${nextStatus}`,
      resourceType: 'sandbox_job',
      resourceId: String(job._id),
      traceId: job.correlationId,
      metadata: {
        leaseId: parsed.data.leaseId,
        exitCode: parsed.data.exitCode,
        outputHash: computedOutputHash,
        isolationRuntime: req.sandboxWorker.isolationRuntime,
      },
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

// --- Tenant-Scoped API Endpoints (Authoritative RBAC Boundary) ---
sandboxRouter.use(requireAuth, requireTenant);

sandboxRouter.get('/workers', requirePermission('org:read'), async (_req, res, next) => {
  try {
    const hasVerifiedIsolated = Boolean(await SandboxWorker.exists({
      status: 'online',
      isolationVerified: true,
      attestationStatus: 'verified',
      lastHeartbeatAt: { $gte: new Date(Date.now() - 60_000) },
    }));
    res.json({
      data: {
        executionMode: hasVerifiedIsolated ? 'remote-isolated' : 'policy-only',
        availability: hasVerifiedIsolated ? 'available' : 'unavailable',
      },
    });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.get('/jobs', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
    const jobs = await SandboxJob.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({ data: jobs });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.get('/jobs/:id', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid job ID');
    const job = await SandboxJob.findOne({ _id: req.params.id, orgId: req.tenant.orgId }).lean();
    if (!job) throw Errors.notFound('Sandbox job');
    res.json({ data: job });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.post('/jobs', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const parsed = createJobSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid sandbox job request', parsed.error.flatten().fieldErrors);
    }
    const { job, duplicate } = await enqueueSandboxJob({
      orgId: req.tenant.orgId,
      requestedByUserId: req.auth.userId,
      codingSessionId: parsed.data.codingSessionId || null,
      repoFullName: parsed.data.repoFullName,
      command: parsed.data.command,
      idempotencyKey: parsed.data.idempotencyKey,
      limits: parsed.data.limits,
      signingSecret: getSandboxSigningSecret(),
    });
    res.status(duplicate ? 200 : 201).json({ data: { job, duplicate } });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.post('/jobs/:id/cancel', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid job ID');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : 'cancelled_by_user';
    const job = await cancelSandboxJob({
      orgId: req.tenant.orgId,
      jobId: req.params.id,
      actorId: req.auth.userId,
      reason,
    });
    res.json({ data: job });
  } catch (err) {
    next(err);
  }
});
