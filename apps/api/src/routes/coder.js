import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { CodingSession } from '../models/codingSession.js';
import { GitHubInstallation, Repository } from '../models/github.js';
import { AIActionRequest } from '../models/ai.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { evaluateCoderPolicy } from '../services/coderPolicy.js';
import { ALLOWED_TOOL_NAMES } from '../services/repoTools.js';
import { isDockerAvailable } from '../services/sandbox.js';
import { getEngineeringEvidence } from '../services/engineeringEvidence.js';
import { Errors } from '../utils/errors.js';
import { computePayloadHash } from '../utils/hash.js';

const GEMINI_ALLOWED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.5-flash',
];

const createCoderSessionSchema = z.object({
  repoFullName: z.string().trim().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'Invalid owner/repo format'),
  taskPrompt: z.string().trim().min(1).max(6000),
  baseBranch: z.string().trim().min(1).max(120).default('main'),
  llmProvider: z.enum(['gemini', 'openai', 'anthropic', 'ollama']).default('gemini'),
  llmModel: z.string().trim().min(1).max(120).optional(),
});

const requestPrSchema = z.object({
  draft: z.boolean().optional().default(true),
});

const cancelSessionSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const coderRouter = Router();
coderRouter.use(requireAuth, requireTenant);

const evidenceQuerySchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  repository: z.string().trim().max(200).optional(),
  outcome: z.enum(['successful', 'failed', 'rejected', 'incomplete', 'unverified']).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

coderRouter.get('/evidence', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const parsed = evidenceQuerySchema.safeParse(req.query);
    if (!parsed.success) throw Errors.badRequest('Invalid evidence filters');
    const { from, to, ...filters } = parsed.data;
    if (from && to && new Date(from) > new Date(to)) throw Errors.badRequest('Invalid date range');
    const data = await getEngineeringEvidence({
      orgId: new mongoose.Types.ObjectId(req.tenant.orgId),
      ...filters,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

coderRouter.get('/status', requirePermission('ai:invoke'), async (_req, res) => {
  const dockerAvailable = await isDockerAvailable();
  res.json({
    data: {
      dockerSandboxAvailable: dockerAvailable,
      sandboxMode: dockerAvailable ? 'docker' : 'policy-only',
      sandboxNote: dockerAvailable
        ? 'Host Docker sandbox is active (--network=none, 512MB RAM, read-only rootfs).'
        : 'SOC 2 Policy & Secret Gate active. Host Docker socket is intentionally unmounted inside the API container.',
      defaultModels: {
        gemini: GEMINI_ALLOWED_MODELS[0],
        openai: 'gpt-4o-mini',
        anthropic: 'claude-3-5-sonnet',
        ollama: 'llama3.1',
      },
      allowedGeminiModels: GEMINI_ALLOWED_MODELS,
      allowedTools: ALLOWED_TOOL_NAMES,
      networkPolicy: 'none',
      resourceLimits: { memory: '512m', cpus: 1, pidsLimit: 128, readOnlyRootfs: true },
    },
  });
});

coderRouter.get('/sessions', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const filter = { orgId: req.tenant.orgId };
    if (typeof req.query.status === 'string' && req.query.status) {
      filter.status = req.query.status;
    }
    const sessions = await CodingSession.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    const actionIds = sessions.map((s) => s.approvalActionId).filter(Boolean);
    const actions = actionIds.length
      ? await AIActionRequest.find({ _id: { $in: actionIds }, orgId: req.tenant.orgId })
          .select('status payloadVersion payloadHash riskLevel reviewNote reviewedAt executionResult')
          .lean()
      : [];
    const actionMap = new Map(actions.map((a) => [a._id.toString(), a]));
    const enriched = sessions.map((s) => {
      const linked = s.approvalActionId ? actionMap.get(s.approvalActionId.toString()) || null : null;
      return {
        ...s,
        approvalAction: linked,
        approvalStatus: linked?.status || s.approvalStatus || null,
      };
    });
    res.json({ data: enriched });
  } catch (err) {
    next(err);
  }
});

coderRouter.get('/sessions/:id', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid session ID');
    const session = await CodingSession.findOne({
      _id: req.params.id,
      orgId: req.tenant.orgId,
    }).lean();
    if (!session) throw Errors.notFound('Coding session');
    res.json({ data: session });
  } catch (err) {
    next(err);
  }
});

coderRouter.post('/sessions', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const parsed = createCoderSessionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid coding session request', parsed.error.flatten().fieldErrors);
    }
    const { repoFullName, taskPrompt, baseBranch, llmProvider, llmModel } = parsed.data;
    if (llmProvider === 'gemini' && llmModel && !GEMINI_ALLOWED_MODELS.includes(llmModel)) {
      throw Errors.badRequest(
        `Unsupported Gemini model "${llmModel}". Allowed: ${GEMINI_ALLOWED_MODELS.join(', ')}`
      );
    }

    const escapedRepoName = repoFullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const activeInstallations = await GitHubInstallation.find({ orgId: req.tenant.orgId, status: 'active' })
      .select('installationId')
      .lean();
    const activeInstallationIds = activeInstallations.map((item) => item.installationId);
    if (!activeInstallationIds.length) throw Errors.conflict('An active GitHub App installation is required for coding sessions.');
    const linkedRepos = await Repository.find({
      orgId: req.tenant.orgId,
      installationId: { $in: activeInstallationIds },
      fullName: new RegExp(`^${escapedRepoName}$`, 'i'),
    }).limit(2).select('fullName defaultBranch').lean();
    if (!linkedRepos.length) throw Errors.notFound('Connected repository in the active organization');
    if (linkedRepos.length > 1) throw Errors.badRequest('Repository name is ambiguous; use its exact connected name.');
    const selectedRepo = linkedRepos[0];

    const branchSlug = taskPrompt
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32);
    const branchName = `opspilot/${branchSlug || 'task'}-${Date.now().toString(36)}`;

    let aiPlan = {
      plan: ['Inspect repository structure', 'Identify target modules', 'Generate changes & tests', 'Run build/test in sandbox', 'Request human approval for PR'],
      proposedEdits: [],
      summary: 'Autonomous plan created (AI service unavailable for detailed diff generation).',
      toolSteps: [],
      provider: null,
      model: null,
    };

    try {
      const headers = {
        'Content-Type': 'application/json',
        'x-service-token': env.AI_SERVICE_TOKEN,
      };
      const tp = req.header('traceparent');
      if (tp) headers.traceparent = tp;
      const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/coder/plan`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          org_id: req.tenant.orgId,
          repo_full_name: selectedRepo.fullName,
          task_prompt: taskPrompt,
          base_branch: baseBranch,
          llm_provider: llmProvider,
          ...(llmModel ? { llm_model: llmModel } : {}),
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (aiRes.ok) {
        aiPlan = await aiRes.json();
      } else {
        logger.warn({ status: aiRes.status, repoFullName: selectedRepo.fullName }, 'AI coder planner returned non-OK status');
      }
    } catch (aiErr) {
      logger.warn({ err: aiErr?.message || aiErr, repoFullName: selectedRepo.fullName }, 'AI coder planner unreachable; using fallback plan');
    }

    const policyReport = evaluateCoderPolicy(aiPlan.proposedEdits || []);
    const toolSteps = [...(aiPlan.toolSteps || [])];
    const hasNoFiles = policyReport.checkedFiles === 0 || policyReport.filesWithContent === 0;
    toolSteps.push({
      tool: 'soc2_policy_gate',
      args: { checkedFiles: policyReport.checkedFiles, sha256: policyReport.sha256Digest.slice(0, 12) },
      resultSummary: !policyReport.passed
        ? `Blocked: ${policyReport.blockers.map((b) => b.message).join('; ').slice(0, 180)}`
        : hasNoFiles
          ? 'Skipped — no generated files to scan (LLM fallback)'
          : `Passed (${policyReport.filesWithContent}/${policyReport.checkedFiles} files with code, ${policyReport.warnings.length} warnings)`,
      status: !policyReport.passed ? 'error' : hasNoFiles ? 'warning' : 'ok',
    });

    const session = await CodingSession.create({
      orgId: req.tenant.orgId,
      createdBy: req.auth.userId,
      repoFullName: selectedRepo.fullName,
      baseBranch: String(baseBranch),
      branchName,
      taskPrompt: String(taskPrompt).trim(),
      status: policyReport.passed ? 'planned' : 'policy_blocked',
      plan: aiPlan.plan || [],
      proposedEdits: aiPlan.proposedEdits || [],
      summary: aiPlan.summary || '',
      policyReport,
      toolSteps,
      provider: aiPlan.provider || null,
      model: aiPlan.model || null,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'coder.session.create',
      resourceType: 'coding_session',
      resourceId: session._id.toString(),
      traceId: req.requestId,
      metadata: {
        repoFullName: session.repoFullName,
        branchName,
        policyPassed: policyReport.passed,
        blockersCount: policyReport.blockers.length,
        sha256Digest: policyReport.sha256Digest,
      },
      ip: req.ip,
    });

    res.status(201).json({ data: session });
  } catch (err) {
    next(err);
  }
});

/**
 * Consequential action gate: opening a GitHub PR ALWAYS runs the deterministic
 * SOC 2 CC6.8 policy gate and creates a high-risk AIActionRequest paused at
 * `pending_approval` with canonical payloadHash integrity verification.
 */
coderRouter.post(
  '/sessions/:id/request-pr',
  requirePermission('ai:invoke'),
  async (req, res, next) => {
    try {
      const session = await CodingSession.findOne({
        _id: req.params.id,
        orgId: req.tenant.orgId,
      });
      if (!session) throw Errors.notFound('Coding session');

      if (session.approvalActionId) {
        const existing = await AIActionRequest.findById(session.approvalActionId).lean();
        if (existing && existing.status === 'pending_approval') {
          res.json({ data: { session, approvalAction: existing } });
          return;
        }
      }

      const policyReport = evaluateCoderPolicy(session.proposedEdits || []);
      session.policyReport = policyReport;
      if (!policyReport.passed) {
        session.status = 'policy_blocked';
        session.toolSteps.push({
          tool: 'soc2_policy_gate',
          args: { stage: 'pre_pr' },
          resultSummary: `PR request blocked: ${policyReport.blockers.map((b) => b.message).join('; ').slice(0, 180)}`,
          status: 'error',
        });
        await session.save();
        throw Errors.badRequest(
          `SOC 2 Policy Gate blocked PR request: ${policyReport.blockers[0]?.message || 'policy violation'}`
        );
      }

      const parsedPr = requestPrSchema.safeParse(req.body ?? {});
      if (!parsedPr.success) {
        throw Errors.badRequest('Invalid PR request body', parsedPr.error.flatten().fieldErrors);
      }
      const { draft } = parsedPr.data;
      const payload = {
        codingSessionId: session._id.toString(),
        repoFullName: session.repoFullName,
        headBranch: session.branchName,
        baseBranch: session.baseBranch || 'main',
        draft,
        summary: session.summary,
        editsCount: session.proposedEdits.length,
        filesWithContent: policyReport.filesWithContent,
        policyDigest: policyReport.sha256Digest,
      };

      const approvalAction = await AIActionRequest.create({
        orgId: req.tenant.orgId,
        workspaceId: session.workspaceId || null,
        requestedByUserId: req.auth.userId,
        requestedByAgent: 'developer_agent',
        actionType: 'github.create_pr',
        riskLevel: 'high_risk',
        title: `Open ${draft ? 'Draft ' : ''}PR on ${session.repoFullName}: ${session.taskPrompt.slice(0, 80)}`,
        rationale:
          'Autonomous Developer Workforce changes require explicit human review and approval before pushing a branch or opening a pull request (SOC 2 CC8.1).',
        targetResource: `${session.repoFullName}@${session.branchName}`,
        payload,
        payloadVersion: 1,
        payloadHash: computePayloadHash(payload),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        status: 'pending_approval',
      });

      session.status = 'awaiting_approval';
      session.approvalActionId = approvalAction._id;
      session.approvalStatus = 'pending_approval';
      session.errorMessage = null;
      session.toolSteps.push({
        tool: 'create_pull_request',
        args: { repoFullName: session.repoFullName, headBranch: session.branchName, draft },
        resultSummary: `Paused for HITL approval (${approvalAction._id})`,
        status: 'approval_required',
      });
      await session.save();

      await writeAuditLog({
        orgId: req.tenant.orgId,
        actorType: 'agent',
        actorId: 'developer_agent',
        action: 'coder.pr.approval_requested',
        resourceType: 'coding_session',
        resourceId: session._id.toString(),
        traceId: req.requestId,
        metadata: { approvalActionId: approvalAction._id.toString(), draft, policyDigest: policyReport.sha256Digest },
        ip: req.ip,
      });

      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_UPDATED, approvalAction);

      res.status(202).json({ data: { session, approvalAction } });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Allows an authorized engineer to cancel a stuck or unwanted coding session cleanly.
 */
coderRouter.post(
  '/sessions/:id/cancel',
  requirePermission('ai:invoke'),
  async (req, res, next) => {
    try {
      const session = await CodingSession.findOne({
        _id: req.params.id,
        orgId: req.tenant.orgId,
      });
      if (!session) throw Errors.notFound('Coding session');

      const parsedCancel = cancelSessionSchema.safeParse(req.body ?? {});
      if (!parsedCancel.success) {
        throw Errors.badRequest('Invalid cancel note', parsedCancel.error.flatten().fieldErrors);
      }
      const cancelNote = parsedCancel.data.note || 'Cancelled from Dev Workforce';
      if (session.approvalActionId) {
        await AIActionRequest.findOneAndUpdate(
          {
            _id: session.approvalActionId,
            orgId: req.tenant.orgId,
            status: 'pending_approval',
          },
          {
            $set: {
              status: 'cancelled',
              reviewedByUserId: req.auth.userId,
              reviewedAt: new Date(),
              reviewNote: cancelNote,
            },
            $inc: { version: 1 },
          }
        );
      }

      session.status = 'rejected';
      session.approvalStatus = 'cancelled';
      session.toolSteps.push({
        tool: 'session_cancelled',
        args: {},
        resultSummary: cancelNote,
        status: 'error',
      });
      await session.save();

      await writeAuditLog({
        orgId: req.tenant.orgId,
        actorType: 'user',
        actorId: req.auth.userId,
        action: 'coder.session.cancel',
        resourceType: 'coding_session',
        resourceId: session._id.toString(),
        traceId: req.requestId,
        ip: req.ip,
      });

      res.json({ data: session });
    } catch (err) {
      next(err);
    }
  }
);
