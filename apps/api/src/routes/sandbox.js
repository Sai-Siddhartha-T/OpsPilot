import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { SandboxJob } from '../models/sandboxJob.js';
import { SandboxWorker } from '../models/sandboxWorker.js';
import { writeAuditLog } from '../services/audit.js';
import {
  cancelSandboxJob,
  enqueueSandboxJob,
  sanitizeSandboxOutput,
  verifySandboxSignature,
} from '../services/sandboxQueue.js';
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
  exitCode: z.number().int().min(-1).max(255),
  output: z.string().max(500_000).default(''),
  status: z.enum(['succeeded', 'failed', 'timed_out']).optional(),
  signature: z.string().min(16).max(256),
});

function getSandboxSigningSecret() {
  // Derive isolated signing key from dedicated env var when configured, else domain-separated AI token
  const base = process.env.SANDBOX_SIGNING_SECRET || env.AI_SERVICE_TOKEN;
  return crypto.createHash('sha256').update(`opspilot-sandbox:${base}`).digest('hex');
}

export async function registerSandboxWorker({
  workerId,
  name,
  isolationRuntime,
  capabilities = ['inspect', 'test', 'build', 'lint', 'static_analysis', 'diff'],
  maxConcurrency = 2,
}) {
  const rawToken = `sbxw_${crypto.randomBytes(24).toString('base64url')}`;
  const worker = await SandboxWorker.create({
    workerId,
    name,
    isolationRuntime,
    capabilities,
    maxConcurrency,
    tokenHash: hashToken(rawToken),
    status: 'online',
    lastHeartbeatAt: new Date(),
  });
  return { worker, rawToken };
}

async function requireWorkerAuth(req, _res, next) {
  try {
    const raw = req.header('x-worker-token') || '';
    if (!raw.startsWith('sbxw_')) {
      throw Errors.unauthorized('Missing or malformed worker token');
    }
    const worker = await SandboxWorker.findOne({ tokenHash: hashToken(raw) }).lean();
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

// --- Worker Control-Plane Endpoints (Isolated Worker Token Auth) ---
sandboxRouter.post('/worker/heartbeat', requireWorkerAuth, async (req, res, next) => {
  try {
    const activeJobs = Math.max(Number(req.body?.activeJobs) || 0, 0);
    const updated = await SandboxWorker.findOneAndUpdate(
      { _id: req.sandboxWorker._id },
      { $set: { lastHeartbeatAt: new Date(), activeJobs } },
      { returnDocument: 'after' }
    )
      .select('-tokenHash')
      .lean();
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.post('/worker/claim', requireWorkerAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const job = await SandboxJob.findOneAndUpdate(
      {
        status: 'queued',
        expiresAt: { $gt: now },
        command: { $in: req.sandboxWorker.capabilities || [] },
      },
      { $set: { status: 'dispatched' } },
      { sort: { createdAt: 1 }, returnDocument: 'after' }
    ).lean();
    if (!job) {
      res.status(204).end();
      return;
    }
    await writeAuditLog({
      orgId: job.orgId,
      actorType: 'system',
      actorId: req.sandboxWorker.workerId,
      action: 'sandbox.job.dispatched',
      resourceType: 'sandbox_job',
      resourceId: String(job._id),
      traceId: job.correlationId,
      metadata: { isolationRuntime: req.sandboxWorker.isolationRuntime },
    });
    res.json({ data: job });
  } catch (err) {
    next(err);
  }
});

sandboxRouter.post('/worker/jobs/:id/complete', requireWorkerAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid job ID');
    const parsed = completeJobSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid job completion payload', parsed.error.flatten().fieldErrors);
    }

    const job = await SandboxJob.findOne({
      _id: req.params.id,
      status: { $in: ['dispatched', 'running'] },
    }).lean();
    if (!job) throw Errors.notFound('Active dispatched sandbox job');

    const signingSecret = getSandboxSigningSecret();
    const expectedPayload = {
      orgId: String(job.orgId),
      correlationId: job.correlationId,
      repoFullName: job.repoFullName,
      command: job.command,
      limits: job.limits,
    };
    if (!verifySandboxSignature(expectedPayload, parsed.data.signature, signingSecret)) {
      throw Errors.unauthorized('Invalid sandbox job handoff signature');
    }

    const nextStatus =
      parsed.data.status || (parsed.data.exitCode === 0 ? 'succeeded' : 'failed');
    const sanitized = sanitizeSandboxOutput(parsed.data.output);

    const updated = await SandboxJob.findOneAndUpdate(
      { _id: job._id, status: { $in: ['dispatched', 'running'] } },
      {
        $set: {
          status: nextStatus,
          exitCode: parsed.data.exitCode,
          sanitizedOutput: sanitized,
          completedAt: new Date(),
        },
      },
      { returnDocument: 'after' }
    ).lean();
    if (!updated) throw Errors.conflict('Sandbox job was already finalized or cancelled');

    await writeAuditLog({
      orgId: job.orgId,
      actorType: 'system',
      actorId: req.sandboxWorker.workerId,
      action: `sandbox.job.${nextStatus}`,
      resourceType: 'sandbox_job',
      resourceId: String(job._id),
      traceId: job.correlationId,
      metadata: { exitCode: parsed.data.exitCode, isolationRuntime: req.sandboxWorker.isolationRuntime },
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
    const workers = await SandboxWorker.find({}).select('-tokenHash').sort({ lastHeartbeatAt: -1 }).lean();
    res.json({
      data: {
        executionMode: workers.some((w) => w.status === 'online') ? 'remote-isolated' : 'policy-only',
        workers,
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
    const job = await cancelSandboxJob({
      orgId: req.tenant.orgId,
      jobId: req.params.id,
      actorId: req.auth.userId,
    });
    res.json({ data: job });
  } catch (err) {
    next(err);
  }
});
