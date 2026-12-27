import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { Workspace } from '../models/identity.js';
import { writeAuditLog } from '../services/audit.js';
import { AppError, Errors } from '../utils/errors.js';

const knowledgeDocSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: String, default: null },
    docId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    sourceType: {
      type: String,
      enum: ['doc', 'rfc', 'postmortem', 'runbook', 'github_pr', 'workitem'],
      default: 'doc',
    },
    sourceUrl: { type: String, default: null },
    chunksCount: { type: Number, default: 0 },
    embeddingProvider: { type: String, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
knowledgeDocSchema.index({ orgId: 1, createdAt: -1 });
knowledgeDocSchema.index({ orgId: 1, docId: 1 }, { unique: true });

export const KnowledgeDocument =
  mongoose.models.KnowledgeDocument || mongoose.model('KnowledgeDocument', knowledgeDocSchema);

const ingestSchema = z.object({
  title: z.string().trim().min(1).max(250),
  content: z.string().min(1).max(500_000),
  sourceType: z.enum(['doc', 'rfc', 'postmortem', 'runbook', 'github_pr', 'workitem']).default('doc'),
  workspaceId: z.string().trim().min(1).nullable().optional(),
  sourceUrl: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => /^https?:\/\//i.test(v), 'sourceUrl must use http:// or https://')
    .nullable()
    .optional(),
});

const searchSchema = z.object({
  query: z.string().trim().min(1).max(500),
  limit: z.number().int().min(1).max(20).optional().default(6),
  sourceType: z.enum(['doc', 'rfc', 'postmortem', 'runbook', 'github_pr', 'workitem']).nullable().optional(),
  workspaceId: z.string().trim().min(1).nullable().optional(),
  synthesize: z.boolean().optional().default(true),
  llmProvider: z.enum(['gemini', 'openai', 'anthropic', 'ollama']).nullable().optional(),
});

export const brainRouter = Router();
brainRouter.use(requireAuth, requireTenant);

brainRouter.get('/status', requirePermission('project:read'), async (_req, res) => {
  try {
    const aiRes = await fetch(`${env.AI_SERVICE_URL}/ready`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!aiRes.ok) {
      res.json({ data: { aiServiceUp: false, status: 'degraded' } });
      return;
    }
    const payload = await aiRes.json();
    res.json({ data: { aiServiceUp: true, ...payload } });
  } catch {
    res.json({ data: { aiServiceUp: false, status: 'offline' } });
  }
});

brainRouter.get('/documents', requirePermission('project:read'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const skip = Math.max(Number(req.query.skip) || 0, 0);
    const filter = { orgId: req.tenant.orgId };
    if (typeof req.query.sourceType === 'string' && req.query.sourceType) {
      filter.sourceType = req.query.sourceType;
    }
    if (typeof req.query.workspaceId === 'string' && req.query.workspaceId) {
      filter.workspaceId = req.query.workspaceId;
    }
    const docs = await KnowledgeDocument.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();
    res.json({ data: docs });
  } catch (err) {
    next(err);
  }
});

brainRouter.post('/ingest', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const parsed = ingestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid ingestion payload', parsed.error.flatten().fieldErrors);
    }
    const { title, content, sourceType, workspaceId = null, sourceUrl = null } = parsed.data;

    if (workspaceId && mongoose.isValidObjectId(workspaceId)) {
      const wsExists = await Workspace.exists({ _id: workspaceId, orgId: req.tenant.orgId });
      if (!wsExists) throw Errors.notFound('Workspace');
    }

    const docId = crypto.randomUUID();
    const headers = {
      'Content-Type': 'application/json',
      'x-service-token': env.AI_SERVICE_TOKEN,
    };
    const tp = req.header('traceparent');
    if (tp) headers.traceparent = tp;

    const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/brain/ingest`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        org_id: req.tenant.orgId,
        doc_id: docId,
        title,
        content,
        source_type: sourceType,
        workspace_id: workspaceId,
        source_url: sourceUrl,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!aiRes.ok) {
      const detail = await aiRes.text().catch(() => '');
      logger.error({ status: aiRes.status, detail: detail.slice(0, 300), docId }, 'AI service brain ingest failed');
      throw new AppError(502, 'AI_SERVICE_ERROR', 'Company Brain ingestion failed');
    }

    const result = await aiRes.json();
    const doc = await KnowledgeDocument.create({
      orgId: req.tenant.orgId,
      workspaceId,
      docId,
      title,
      sourceType,
      sourceUrl,
      chunksCount: result.chunksStored ?? 0,
      embeddingProvider: result.embeddingProvider ?? null,
      createdBy: req.auth.userId,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'brain.ingest',
      resourceType: 'knowledge_document',
      resourceId: doc._id.toString(),
      traceId: req.requestId,
      metadata: { title: doc.title, chunksCount: doc.chunksCount },
      ip: req.ip,
    });

    res.status(201).json({ data: doc });
  } catch (err) {
    next(err);
  }
});

brainRouter.post('/search', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const parsed = searchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid search payload', parsed.error.flatten().fieldErrors);
    }
    const { query, limit, sourceType = null, workspaceId = null, synthesize, llmProvider = null } = parsed.data;

    const headers = {
      'Content-Type': 'application/json',
      'x-service-token': env.AI_SERVICE_TOKEN,
    };
    const tp = req.header('traceparent');
    if (tp) headers.traceparent = tp;

    const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/brain/search`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        org_id: req.tenant.orgId,
        query,
        limit,
        source_type: sourceType,
        workspace_id: workspaceId,
        synthesize,
        llm_provider: llmProvider,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!aiRes.ok) {
      const detail = await aiRes.text().catch(() => '');
      logger.error({ status: aiRes.status, detail: detail.slice(0, 300) }, 'AI service brain search failed');
      throw new AppError(502, 'AI_SERVICE_ERROR', 'Company Brain search failed');
    }

    const result = await aiRes.json();
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});
