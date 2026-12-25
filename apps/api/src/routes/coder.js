import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { CodingSession } from '../models/codingSession.js';
import { AIActionRequest } from './ai.js';
import { writeAuditLog } from '../services/audit.js';
import { ALLOWED_TOOL_NAMES } from '../services/repoTools.js';
import { isDockerAvailable } from '../services/sandbox.js';
import { Errors } from '../utils/errors.js';

export const coderRouter = Router();
coderRouter.use(requireAuth, requireTenant);

coderRouter.get('/status', requirePermission('ai:invoke'), async (_req, res) => {
  const dockerAvailable = await isDockerAvailable();
  res.json({
    data: {
      dockerSandboxAvailable: dockerAvailable,
      allowedTools: ALLOWED_TOOL_NAMES,
      networkPolicy: 'none',
      resourceLimits: { memory: '512m', cpus: 1, pidsLimit: 128, readOnlyRootfs: true },
    },
  });
});

coderRouter.get('/sessions', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const sessions = await CodingSession.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ data: sessions });
  } catch (err) {
    next(err);
  }
});

coderRouter.get('/sessions/:id', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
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
    const { repoFullName, taskPrompt, baseBranch = 'main', llmProvider = 'gemini' } = req.body ?? {};
    if (!repoFullName || !String(repoFullName).trim()) {
      throw Errors.badRequest('repoFullName is required');
    }
    if (!taskPrompt || !String(taskPrompt).trim()) {
      throw Errors.badRequest('taskPrompt is required');
    }

    const branchSlug = String(taskPrompt)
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
      const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/coder/plan`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': env.AI_SERVICE_TOKEN,
        },
        body: JSON.stringify({
          org_id: req.tenant.orgId,
          repo_full_name: String(repoFullName).trim(),
          task_prompt: String(taskPrompt).trim(),
          base_branch: String(baseBranch),
          llm_provider: llmProvider,
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (aiRes.ok) {
        aiPlan = await aiRes.json();
      }
    } catch {
      // Keep honest degraded plan summary if AI service is not running locally
    }

    const session = await CodingSession.create({
      orgId: req.tenant.orgId,
      createdBy: req.auth.userId,
      repoFullName: String(repoFullName).trim(),
      branchName,
      taskPrompt: String(taskPrompt).trim(),
      status: 'planned',
      plan: aiPlan.plan || [],
      proposedEdits: aiPlan.proposedEdits || [],
      summary: aiPlan.summary || '',
      toolSteps: aiPlan.toolSteps || [],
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
      metadata: { repoFullName: session.repoFullName, branchName },
      ip: req.ip,
    });

    res.status(201).json({ data: session });
  } catch (err) {
    next(err);
  }
});

/**
 * Consequential action gate: opening a GitHub PR ALWAYS creates a high-risk
 * AIActionRequest paused at `pending_approval`.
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
        if (existing) {
          res.json({ data: { session, approvalAction: existing } });
          return;
        }
      }

      const approvalAction = await AIActionRequest.create({
        orgId: req.tenant.orgId,
        requestedByUserId: req.auth.userId,
        actionType: 'github.create_pull_request',
        riskLevel: 'high_risk',
        title: `Open PR on ${session.repoFullName}: ${session.taskPrompt.slice(0, 80)}`,
        rationale:
          'Autonomous Developer Workforce changes require explicit human review and approval before creating a pull request.',
        payload: {
          codingSessionId: session._id.toString(),
          repoFullName: session.repoFullName,
          headBranch: session.branchName,
          baseBranch: 'main',
          summary: session.summary,
          editsCount: session.proposedEdits.length,
        },
        status: 'pending_approval',
      });

      session.status = 'awaiting_approval';
      session.approvalActionId = approvalAction._id;
      session.toolSteps.push({
        tool: 'create_pull_request',
        args: { repoFullName: session.repoFullName, headBranch: session.branchName },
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
        metadata: { approvalActionId: approvalAction._id.toString() },
        ip: req.ip,
      });

      res.status(202).json({ data: { session, approvalAction } });
    } catch (err) {
      next(err);
    }
  }
);
