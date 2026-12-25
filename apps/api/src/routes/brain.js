import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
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
    const docs = await KnowledgeDocument.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data: docs });
  } catch (err) {
    next(err);
  }
});

brainRouter.post('/ingest', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const { title, content, sourceType = 'doc', workspaceId = null, sourceUrl = null } = req.body ?? {};
    if (!title || !String(title).trim() || !content || !String(content).trim()) {
      throw Errors.badRequest('title and content are required');
    }

    const docId = crypto.randomUUID();
    const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/brain/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': env.AI_SERVICE_TOKEN,
      },
      body: JSON.stringify({
        org_id: req.tenant.orgId,
        doc_id: docId,
        title: String(title).trim(),
        content: String(content),
        source_type: sourceType,
        workspace_id: workspaceId,
        source_url: sourceUrl,
      }),
    });

    if (!aiRes.ok) {
      const detail = await aiRes.text();
      throw new AppError(502, 'AI_SERVICE_ERROR', `Company Brain ingestion failed: ${detail.slice(0, 200)}`);
    }

    const result = await aiRes.json();
    const doc = await KnowledgeDocument.create({
      orgId: req.tenant.orgId,
      workspaceId,
      docId,
      title: String(title).trim(),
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
    const { query, limit = 6, sourceType, workspaceId, synthesize = true, llmProvider } =
      req.body ?? {};
    if (!query || !String(query).trim()) {
      throw Errors.badRequest('query is required');
    }

    const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/brain/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': env.AI_SERVICE_TOKEN,
      },
      body: JSON.stringify({
        org_id: req.tenant.orgId,
        query: String(query).trim(),
        limit: Number(limit) || 6,
        source_type: sourceType || null,
        workspace_id: workspaceId || null,
        synthesize: Boolean(synthesize),
        llm_provider: llmProvider || null,
      }),
    });

    if (!aiRes.ok) {
      const detail = await aiRes.text();
      throw new AppError(502, 'AI_SERVICE_ERROR', `Company Brain search failed: ${detail.slice(0, 200)}`);
    }

    const result = await aiRes.json();
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});
