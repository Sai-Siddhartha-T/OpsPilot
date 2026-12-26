import { Router } from 'express';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { CodingSession } from '../models/codingSession.js';
import { AIActionRequest, computePayloadHash } from './ai.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { evaluateCoderPolicy } from '../services/coderPolicy.js';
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
      sandboxMode: dockerAvailable ? 'docker' : 'policy-only',
      sandboxNote: dockerAvailable
        ? 'Host Docker sandbox is active (--network=none, 512MB RAM, read-only rootfs).'
        : 'SOC 2 Policy & Secret Gate active. Host Docker socket is intentionally unmounted inside the API container.',
      defaultModels: {
        gemini: 'gemini-3.5-flash-lite',
        openai: 'gpt-4o-mini',
        anthropic: 'claude-3-5-sonnet',
        ollama: 'llama3.1',
      },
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

    const policyReport = evaluateCoderPolicy(aiPlan.proposedEdits || []);
    const toolSteps = [...(aiPlan.toolSteps || [])];
    toolSteps.push({
      tool: 'soc2_policy_gate',
      args: { checkedFiles: policyReport.checkedFiles, sha256: policyReport.sha256Digest.slice(0, 12) },
      resultSummary: policyReport.passed
        ? `Passed (${policyReport.filesWithContent}/${policyReport.checkedFiles} files with code, ${policyReport.warnings.length} warnings)`
        : `Blocked: ${policyReport.blockers.map((b) => b.message).join('; ').slice(0, 180)}`,
      status: policyReport.passed ? 'ok' : 'error',
    });

    const session = await CodingSession.create({
      orgId: req.tenant.orgId,
      createdBy: req.auth.userId,
      repoFullName: String(repoFullName).trim(),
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

      const draft = req.body?.draft !== undefined ? Boolean(req.body.draft) : true;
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
        requestedByUserId: req.auth.userId,
        requestedByAgent: 'developer_agent',
        actionType: 'github.create_pull_request',
        riskLevel: 'high_risk',
        title: `Open ${draft ? 'Draft ' : ''}PR on ${session.repoFullName}: ${session.taskPrompt.slice(0, 80)}`,
        rationale:
          'Autonomous Developer Workforce changes require explicit human review and approval before pushing a branch or opening a pull request (SOC 2 CC8.1).',
        targetResource: `${session.repoFullName}@${session.branchName}`,
        payload,
        payloadVersion: 1,
        payloadHash: computePayloadHash(payload),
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
              reviewNote: req.body?.note || 'Cancelled from Dev Workforce',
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
        resultSummary: req.body?.note || 'Cancelled by engineer',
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
