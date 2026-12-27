import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { Router } from 'express';
import { SOCKET_EVENTS, hasPermission } from '@opspilot/shared';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { Project, WorkItem } from '../models/engineering.js';
import { CodingSession } from '../models/codingSession.js';
import { GitHubInstallation, Repository } from '../models/github.js';
import { ProceduralPolicy, isReusablePolicyNote } from '../models/proceduralPolicy.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { evaluateCoderPolicy } from '../services/coderPolicy.js';
import {
  createGitBranch,
  createGitHubPullRequest,
  getBranchSha,
  upsertRepoFile,
} from '../services/github.js';
import { AppError, Errors } from '../utils/errors.js';

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function computePayloadHash(payload) {
  return crypto.createHash('sha256').update(canonicalJson(payload ?? {})).digest('hex');
}

async function notifyLangGraphResume({ orgId, threadId, decision, actorId, note }) {
  if (!threadId) return null;
  try {
    const res = await fetch(`${env.AI_SERVICE_URL}/v1/agents/resume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': env.AI_SERVICE_TOKEN,
      },
      body: JSON.stringify({
        org_id: String(orgId),
        thread_id: threadId,
        decision,
        actor_id: actorId ? String(actorId) : null,
        note: note || null,
      }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const agentRunSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    prompt: { type: String, required: true },
    selectedAgent: { type: String, required: true },
    targetAgents: { type: Array, default: [] },
    agentTitle: { type: String },
    agentMessages: { type: Array, default: [] },
    response: { type: String, default: '' },
    provider: { type: String, default: null },
    model: { type: String, default: null },
    totalLatencyMs: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    estimatedCostUsd: { type: Number, default: 0 },
    events: { type: Array, default: [] },
    traceId: { type: String },
  },
  { timestamps: true }
);
agentRunSchema.index({ orgId: 1, createdAt: -1 });

const aiActionSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', default: null },
    runId: { type: mongoose.Schema.Types.ObjectId, ref: 'AgentRun', default: null },
    threadId: { type: String, default: null },
    streamRunId: { type: String, default: null },
    messageId: { type: String, default: null },
    toolCallId: { type: String, default: null },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByAgent: { type: String, default: null },
    actionType: { type: String, required: true },
    riskLevel: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical', 'standard', 'high_risk'],
      default: 'standard',
    },
    title: { type: String, required: true },
    rationale: { type: String, default: '' },
    targetResource: { type: String, default: null },
    previousPayload: { type: mongoose.Schema.Types.Mixed, default: null },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    payloadVersion: { type: Number, default: 1 },
    payloadHash: { type: String, default: null },
    version: { type: Number, default: 1 },
    expiresAt: { type: Date, default: null },
    status: {
      type: String,
      enum: [
        'pending_approval',
        'approved',
        'rejected',
        'executing',
        'executed',
        'failed',
        'expired',
        'cancelled',
      ],
      default: 'pending_approval',
    },
    reviewedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: null },
    executionResult: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);
aiActionSchema.index({ orgId: 1, status: 1, createdAt: -1 });

export const AgentRun = mongoose.models.AgentRun || mongoose.model('AgentRun', agentRunSchema);
export const AIActionRequest =
  mongoose.models.AIActionRequest || mongoose.model('AIActionRequest', aiActionSchema);

export const aiRouter = Router();
aiRouter.use(requireAuth, requireTenant);

aiRouter.get('/runs', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const runs = await AgentRun.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    res.json({ data: runs });
  } catch (err) {
    next(err);
  }
});

aiRouter.get('/actions', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const filter = { orgId: req.tenant.orgId };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.workspaceId) filter.workspaceId = req.query.workspaceId;
    const actions = await AIActionRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ data: actions });
  } catch (err) {
    next(err);
  }
});

aiRouter.get('/actions/:actionId', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const action = await AIActionRequest.findOne({
      _id: req.params.actionId,
      orgId: req.tenant.orgId,
    }).lean();
    if (!action) throw Errors.notFound('AI action request');
    res.json({ data: action });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/stream', requirePermission('ai:invoke'), async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const upstreamController = new AbortController();
  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
    upstreamController.abort();
  });

  const writeNormalized = (envelope) => {
    if (clientClosed) return;
    if (envelope.eventId) {
      res.write(`id: ${envelope.eventId}\n`);
    }
    res.write(`event: ${envelope.type}\ndata: ${JSON.stringify(envelope)}\n\n`);
  };

  const heartbeat = setInterval(() => {
    if (!clientClosed) res.write(': ping\n\n');
  }, 15000);

  const threadId = req.body?.threadId || `thread_${crypto.randomBytes(6).toString('hex')}`;
  const runId = req.body?.runId || `run_${crypto.randomBytes(6).toString('hex')}`;
  const messageId = req.body?.messageId || `msg_${crypto.randomBytes(6).toString('hex')}`;

  try {
    const {
      prompt,
      requestedAgent = null,
      collaborative = false,
      workspaceId = null,
      llmProvider = null,
      projectId = null,
      context = null,
    } = req.body ?? {};
    if (!prompt || !String(prompt).trim()) {
      writeNormalized({
        version: 1,
        eventId: `evt_${crypto.randomBytes(6).toString('hex')}`,
        type: 'run.failed',
        threadId,
        runId,
        messageId,
        data: { message: 'prompt is required' },
      });
      res.end();
      return;
    }

    const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/agents/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': env.AI_SERVICE_TOKEN,
        ...(req.traceContext?.traceparent ? { traceparent: req.traceContext.traceparent } : {}),
        ...(req.traceContext?.traceId ? { 'x-trace-id': req.traceContext.traceId } : {}),
      },
      body: JSON.stringify({
        org_id: req.tenant.orgId,
        workspace_id: workspaceId || null,
        thread_id: threadId,
        run_id: runId,
        message_id: messageId,
        prompt: String(prompt).trim(),
        requested_agent: requestedAgent || null,
        collaborative: Boolean(collaborative),
        llm_provider: llmProvider || null,
        context: context || null,
      }),
      signal: upstreamController.signal,
    });

    if (!aiRes.ok || !aiRes.body) {
      const detail = await aiRes.text().catch(() => '');
      writeNormalized({
        version: 1,
        eventId: `evt_${crypto.randomBytes(6).toString('hex')}`,
        type: 'run.failed',
        threadId,
        runId,
        messageId,
        data: { message: `AI Service error: ${detail.slice(0, 180) || aiRes.status}` },
      });
      res.end();
      return;
    }

    const reader = aiRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const createdActions = [];

    const processFrame = async (rawFrame) => {
      const lines = rawFrame.split(/\r?\n/);
      let eventType = '';
      const dataLines = [];
      for (const line of lines) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) eventType = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
      if (dataLines.length === 0) return;

      let envelope;
      try {
        envelope = JSON.parse(dataLines.join('\n'));
      } catch {
        return;
      }
      envelope.version = envelope.version || 1;
      envelope.type = envelope.type || eventType || 'message';
      envelope.threadId = envelope.threadId || threadId;
      envelope.runId = envelope.runId || runId;
      envelope.messageId = envelope.messageId || messageId;

      if (envelope.type === 'approval.required') {
        const proposed = envelope.data?.proposal || {};
        const mergedPayload = { ...(proposed.payload || {}), projectId };
        const actionDoc = await AIActionRequest.create({
          orgId: req.tenant.orgId,
          workspaceId: workspaceId || null,
          threadId: envelope.threadId,
          streamRunId: envelope.runId,
          messageId: envelope.messageId,
          toolCallId: envelope.data?.toolCallId || null,
          requestedByUserId: req.auth.userId,
          requestedByAgent: proposed.agent || requestedAgent || null,
          actionType: proposed.actionType || 'workitem.create',
          riskLevel: proposed.riskLevel || 'standard',
          title: proposed.title || 'AI Action Approval Required',
          rationale: proposed.rationale || '',
          targetResource: proposed.targetResource || (projectId ? `project:${projectId}` : null),
          payload: mergedPayload,
          payloadVersion: 1,
          payloadHash: computePayloadHash(mergedPayload),
          version: 1,
          status: 'pending_approval',
        });
        createdActions.push(actionDoc);

        // Persist BEFORE broadcasting so every client can immediately fetch it
        emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_REQUESTED, actionDoc);
        emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_REQUESTED, actionDoc);

        writeNormalized({
          ...envelope,
          data: {
            requestId: String(actionDoc._id),
            toolCallId: envelope.data?.toolCallId || null,
            actionType: actionDoc.actionType,
            riskLevel: actionDoc.riskLevel,
            summary: actionDoc.title,
            targetResource: actionDoc.targetResource,
            payloadVersion: actionDoc.payloadVersion,
            action: actionDoc,
          },
        });
        return;
      }

      if (envelope.type === 'run.completed') {
        const runData = envelope.data || {};
        const run = await AgentRun.create({
          orgId: req.tenant.orgId,
          userId: req.auth.userId,
          prompt: String(prompt).trim(),
          selectedAgent: runData.selectedAgent || 'engineering_manager',
          targetAgents: runData.targetAgents || [runData.selectedAgent || 'engineering_manager'],
          agentTitle: runData.agentTitle,
          agentMessages: runData.agentMessages || [],
          response: runData.response || '',
          provider: runData.provider || null,
          model: runData.model || null,
          totalLatencyMs: runData.totalLatencyMs || 0,
          totalTokens: runData.totalTokens || 0,
          estimatedCostUsd: runData.estimatedCostUsd || 0,
          events: runData.events || [],
          traceId: req.requestId,
        });
        writeNormalized({
          ...envelope,
          data: { ...runData, persistedRunId: String(run._id), proposedCount: createdActions.length },
        });
        return;
      }

      writeNormalized(envelope);
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || '';
      for (const frame of parts) {
        await processFrame(frame);
      }
    }
    if (buffer.trim()) {
      await processFrame(buffer);
    }
  } catch (err) {
    if (!clientClosed && err.name !== 'AbortError') {
      writeNormalized({
        version: 1,
        eventId: `evt_${crypto.randomBytes(6).toString('hex')}`,
        type: 'run.failed',
        threadId,
        runId,
        messageId,
        data: { message: err.message || 'Streaming failed' },
      });
    }
  } finally {
    clearInterval(heartbeat);
    if (!clientClosed) res.end();
  }
});

aiRouter.post('/run', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const {
      prompt,
      requestedAgent = null,
      collaborative = false,
      workspaceId = null,
      llmProvider = null,
      projectId = null,
    } = req.body ?? {};
    if (!prompt || !String(prompt).trim()) {
      throw Errors.badRequest('prompt is required');
    }

    const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/agents/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': env.AI_SERVICE_TOKEN,
      },
      body: JSON.stringify({
        org_id: req.tenant.orgId,
        workspace_id: workspaceId || null,
        prompt: String(prompt).trim(),
        requested_agent: requestedAgent || null,
        collaborative: Boolean(collaborative),
        llm_provider: llmProvider || null,
      }),
    });

    if (!aiRes.ok) {
      const detail = await aiRes.text();
      throw new AppError(502, 'AI_SERVICE_ERROR', `Agent run failed: ${detail.slice(0, 200)}`);
    }

    const result = await aiRes.json();
    const run = await AgentRun.create({
      orgId: req.tenant.orgId,
      userId: req.auth.userId,
      prompt: String(prompt).trim(),
      selectedAgent: result.selectedAgent || 'engineering_manager',
      targetAgents: result.targetAgents || [result.selectedAgent || 'engineering_manager'],
      agentTitle: result.agentTitle,
      agentMessages: result.agentMessages || [],
      response: result.response || '',
      provider: result.provider || null,
      model: result.model || null,
      totalLatencyMs: result.totalLatencyMs || 0,
      totalTokens: result.totalTokens || 0,
      estimatedCostUsd: result.estimatedCostUsd || 0,
      events: result.events || [],
      traceId: req.requestId,
    });

    const createdActions = [];
    for (const proposed of result.proposedActions || []) {
      const actionDoc = await AIActionRequest.create({
        orgId: req.tenant.orgId,
        runId: run._id,
        requestedByUserId: req.auth.userId,
        actionType: proposed.actionType,
        riskLevel: proposed.riskLevel || 'standard',
        title: proposed.title,
        rationale: proposed.rationale || '',
        payload: { ...(proposed.payload || {}), projectId },
        status: 'pending_approval',
      });
      createdActions.push(actionDoc);
      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_REQUESTED, actionDoc);
      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_REQUESTED, actionDoc);
    }

    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_RUN_EVENT, {
      runId: run._id,
      selectedAgent: run.selectedAgent,
      agentTitle: run.agentTitle,
      proposedCount: createdActions.length,
    });

    res.status(201).json({
      data: {
        run,
        proposedActions: createdActions,
      },
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/actions/:actionId/approve', async (req, res, next) => {
  try {
    const existing = await AIActionRequest.findOne({
      _id: req.params.actionId,
      orgId: req.tenant.orgId,
    });
    if (!existing) throw Errors.notFound('AI action request');

    const isHighRisk = ['high_risk', 'high', 'critical'].includes(existing.riskLevel);
    const requiredPerm = isHighRisk ? 'ai:approve_high_risk' : 'ai:approve_standard';
    if (!hasPermission(req.tenant.role, requiredPerm)) {
      throw Errors.forbidden(`Missing required permission: ${requiredPerm}`);
    }

    if (existing.expiresAt && existing.expiresAt.getTime() < Date.now()) {
      const expired = await AIActionRequest.findOneAndUpdate(
        { _id: existing._id, orgId: req.tenant.orgId, status: 'pending_approval' },
        { $set: { status: 'expired' }, $inc: { version: 1 } },
        { returnDocument: 'after' }
      );
      if (expired) {
        emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_UPDATED, expired);
      }
      throw Errors.conflict('Approval request has expired');
    }

    const expectedVersion =
      req.body?.payloadVersion !== undefined ? Number(req.body.payloadVersion) : null;
    if (expectedVersion !== null && expectedVersion !== Number(existing.payloadVersion || 1)) {
      throw Errors.conflict(
        `Stale payloadVersion (${expectedVersion} != ${existing.payloadVersion || 1}); refresh before approving`
      );
    }
    if (req.body?.payloadHash && existing.payloadHash && req.body.payloadHash !== existing.payloadHash) {
      throw Errors.conflict('Payload hash mismatch; refresh before approving');
    }

    // Atomic conditional transition guarantees exactly one concurrent approver wins
    const atomicFilter = {
      _id: existing._id,
      orgId: req.tenant.orgId,
      status: 'pending_approval',
    };
    if (expectedVersion !== null) {
      atomicFilter.payloadVersion = expectedVersion;
    }

    const action = await AIActionRequest.findOneAndUpdate(
      atomicFilter,
      {
        $set: {
          status: 'executing',
          reviewedByUserId: req.auth.userId,
          reviewedAt: new Date(),
          reviewNote: req.body?.note || null,
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' }
    );
    if (!action) {
      const latest = await AIActionRequest.findOne({
        _id: req.params.actionId,
        orgId: req.tenant.orgId,
      }).lean();
      throw Errors.conflict(
        latest ? `Action is already ${latest.status}` : 'Action is no longer pending approval'
      );
    }

    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_EXECUTION_STARTED, action);

    let executionResult = { note: 'Approved; external executor pending' };
    let nextStatus = 'approved';

    try {
      if (action.actionType === 'workitem.create') {
        const targetProjectId = action.payload?.projectId;
        const project = targetProjectId
          ? await Project.findOneAndUpdate(
              { _id: targetProjectId, orgId: req.tenant.orgId },
              { $inc: { nextIssueNumber: 1 } },
              { returnDocument: 'before' }
            )
          : await Project.findOneAndUpdate(
              { orgId: req.tenant.orgId },
              { $inc: { nextIssueNumber: 1 } },
              { returnDocument: 'before' }
            );

        if (!project) {
          throw Errors.badRequest('Create at least one project before executing workitem.create');
        }

        const item = await WorkItem.create({
          orgId: req.tenant.orgId,
          workspaceId: project.workspaceId,
          projectId: project._id,
          issueKey: `${project.key}-${project.nextIssueNumber}`,
          type: action.payload?.type || 'task',
          title: action.payload?.title || action.title,
          description: `Created via approved AI action (${action._id}).\n\nRationale: ${action.rationale}`,
          status: action.payload?.status || 'todo',
          priority: action.payload?.priority || 'medium',
          reporterId: req.auth.userId,
        });

        emitToRoom(`project:${project._id}`, SOCKET_EVENTS.WORKITEM_CREATED, item);
        executionResult = { workItemId: item._id, issueKey: item.issueKey };
        nextStatus = 'executed';
      } else if (action.actionType === 'github.create_pull_request') {
        const codingSessionId = action.payload?.codingSessionId;
        const session = codingSessionId
          ? await CodingSession.findOne({ _id: codingSessionId, orgId: req.tenant.orgId })
          : null;
        if (!session) {
          throw Errors.badRequest('Linked CodingSession not found for github.create_pull_request');
        }

        const edits = Array.isArray(session.proposedEdits) ? session.proposedEdits : [];
        const policyReport = evaluateCoderPolicy(edits);
        session.policyReport = policyReport;
        if (!policyReport.passed) {
          session.status = 'policy_blocked';
          session.approvalStatus = 'failed';
          session.errorMessage = policyReport.blockers[0]?.message || 'Policy check failed';
          await session.save();
          throw Errors.badRequest(`SOC 2 Policy Gate blocked PR execution: ${session.errorMessage}`);
        }

        const editsWithCode = edits.filter((e) => String(e?.content || '').trim().length > 0);
        if (editsWithCode.length === 0) {
          session.status = 'failed';
          session.approvalStatus = 'failed';
          session.errorMessage =
            'This session has no generated file contents (legacy planner-only session). Launch a new session to generate reviewable code.';
          session.toolSteps.push({
            tool: 'github_create_pr',
            args: { repoFullName: session.repoFullName },
            resultSummary: session.errorMessage,
            status: 'error',
          });
          await session.save();
          throw Errors.badRequest(session.errorMessage);
        }

        const [owner, repo] = String(session.repoFullName || '').split('/');
        if (!owner || !repo) {
          throw Errors.badRequest(`Invalid repoFullName: ${session.repoFullName}`);
        }

        const repoDoc = await Repository.findOne({
          orgId: req.tenant.orgId,
          fullName: session.repoFullName,
        }).lean();
        const installation = repoDoc?.installationId
          ? await GitHubInstallation.findOne({
              orgId: req.tenant.orgId,
              installationId: repoDoc.installationId,
              status: 'active',
            }).lean()
          : await GitHubInstallation.findOne({
              orgId: req.tenant.orgId,
              status: 'active',
            }).lean();
        if (!installation?.installationId) {
          throw Errors.badRequest(
            `No active GitHub App installation found for ${session.repoFullName}. Connect GitHub first.`
          );
        }

        const baseBranch = action.payload?.baseBranch || session.baseBranch || 'main';
        const headBranch = action.payload?.headBranch || session.branchName;
        const draft = action.payload?.draft !== undefined ? Boolean(action.payload.draft) : true;

        let baseSha;
        try {
          baseSha = await getBranchSha(installation.installationId, owner, repo, baseBranch);
        } catch (branchErr) {
          if (branchErr?.code === 'GITHUB_REPO_EMPTY') {
            const initRes = await upsertRepoFile(installation.installationId, owner, repo, {
              filePath: 'README.md',
              content: `# ${repo}\n\nInitialized by OpsPilot Autonomous Developer Workforce.\n`,
              message: `chore: initialize ${baseBranch} branch`,
              branch: baseBranch,
            });
            baseSha = initRes.commitSha || (await getBranchSha(installation.installationId, owner, repo, baseBranch));
            session.toolSteps.push({
              tool: 'github_bootstrap_repo',
              args: { repoFullName: session.repoFullName, baseBranch },
              resultSummary: `Initialized empty repository with README.md on ${baseBranch} (${String(baseSha || '').slice(0, 8)})`,
              status: 'ok',
            });
          } else {
            throw branchErr;
          }
        }
        await createGitBranch(installation.installationId, owner, repo, headBranch, baseSha);

        let lastCommitSha = baseSha;
        for (const edit of editsWithCode) {
          const commitRes = await upsertRepoFile(installation.installationId, owner, repo, {
            filePath: edit.filePath,
            content: edit.content,
            message: `feat(opspilot): ${edit.action || 'update'} ${edit.filePath}`,
            branch: headBranch,
          });
          if (commitRes.commitSha) lastCommitSha = commitRes.commitSha;
        }

        const prBody = [
          `## Autonomous Developer Workforce PR`,
          ``,
          `**Task:** ${session.taskPrompt}`,
          `**Summary:** ${session.summary || 'Generated by OpsPilot'}`,
          `**SOC 2 Policy Gate:** Passed (\`sha256:${policyReport.sha256Digest.slice(0, 16)}\`)`,
          `**Approved By:** ${req.auth.userId} (Action \`${action._id}\`)`,
          `**Files Changed:** ${editsWithCode.map((e) => `\`${e.filePath}\``).join(', ')}`,
        ].join('\n');

        const pr = await createGitHubPullRequest(installation.installationId, owner, repo, {
          title: action.title,
          body: prBody,
          head: headBranch,
          base: baseBranch,
          draft,
        });

        session.status = 'pr_opened';
        session.approvalStatus = 'executed';
        session.pullRequestUrl = pr.htmlUrl;
        session.pullRequestNumber = pr.number;
        session.commitSha = lastCommitSha;
        session.errorMessage = null;
        session.toolSteps.push({
          tool: 'github_create_pr',
          args: { repoFullName: session.repoFullName, headBranch, baseBranch, draft },
          resultSummary: `Opened ${draft ? 'draft ' : ''}PR #${pr.number} (${pr.htmlUrl})`,
          status: 'ok',
        });
        await session.save();

        executionResult = {
          codingSessionId: session._id.toString(),
          pullRequestNumber: pr.number,
          pullRequestUrl: pr.htmlUrl,
          draft: pr.draft,
          commitSha: lastCommitSha,
        };
        nextStatus = 'executed';
      }
    } catch (execErr) {
      const errorMessage = execErr.message || 'Execution failed';
      action.status = 'failed';
      action.executionResult = { error: errorMessage };
      action.version = (action.version || 1) + 1;
      await action.save();

      if (action.actionType === 'github.create_pull_request' && action.payload?.codingSessionId) {
        await CodingSession.findOneAndUpdate(
          { _id: action.payload.codingSessionId, orgId: req.tenant.orgId },
          {
            $set: {
              status: 'failed',
              approvalStatus: 'failed',
              errorMessage,
            },
            $push: {
              toolSteps: {
                tool: 'github_create_pr',
                args: { repoFullName: action.payload?.repoFullName || null },
                resultSummary: errorMessage.slice(0, 240),
                status: 'error',
                executedAt: new Date(),
              },
            },
          }
        );
      }

      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_EXECUTION_FAILED, action);
      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_UPDATED, action);
      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_UPDATED, action);

      if (execErr instanceof AppError) throw execErr;
      if (execErr?.statusCode && execErr.statusCode >= 400 && execErr.statusCode < 500) {
        throw new AppError(execErr.statusCode, execErr.code || 'GITHUB_API_ERROR', errorMessage);
      }
      throw execErr;
    }

    action.status = nextStatus;
    action.executionResult = executionResult;
    action.version = (action.version || 1) + 1;
    await action.save();

    // Resume checkpointed LangGraph thread if one is attached
    if (action.threadId) {
      void notifyLangGraphResume({
        orgId: req.tenant.orgId,
        threadId: action.threadId,
        decision: 'approved',
        actorId: req.auth.userId,
        note: req.body?.note || null,
      });
    }

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: `ai.action.${nextStatus}`,
      resourceType: 'ai_action_request',
      resourceId: action._id.toString(),
      traceId: req.requestId,
      metadata: { actionType: action.actionType, riskLevel: action.riskLevel, executionResult },
      ip: req.ip,
    });

    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_EXECUTION_COMPLETED, action);
    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_UPDATED, action);
    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_UPDATED, action);
    res.json({ data: action });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/actions/:actionId/reject', requirePermission('ai:approve_standard'), async (req, res, next) => {
  try {
    const action = await AIActionRequest.findOneAndUpdate(
      {
        _id: req.params.actionId,
        orgId: req.tenant.orgId,
        status: 'pending_approval',
      },
      {
        $set: {
          status: 'rejected',
          reviewedByUserId: req.auth.userId,
          reviewedAt: new Date(),
          reviewNote: req.body?.note || null,
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' }
    );
    if (!action) throw Errors.notFound('Pending AI action request');

    if (action.threadId) {
      void notifyLangGraphResume({
        orgId: req.tenant.orgId,
        threadId: action.threadId,
        decision: 'rejected',
        actorId: req.auth.userId,
        note: req.body?.note || null,
      });
    }

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'ai.action.rejected',
      resourceType: 'ai_action_request',
      resourceId: action._id.toString(),
      traceId: req.requestId,
      metadata: { note: req.body?.note || null },
      ip: req.ip,
    });

    if (action.actionType === 'github.create_pull_request' && action.payload?.codingSessionId) {
      await CodingSession.findOneAndUpdate(
        { _id: action.payload.codingSessionId, orgId: req.tenant.orgId },
        {
          $set: { status: 'rejected', approvalStatus: 'rejected' },
          $push: {
            toolSteps: {
              tool: 'approval_rejected',
              args: { actionId: action._id.toString() },
              resultSummary: req.body?.note || 'PR request rejected by human reviewer',
              status: 'error',
              executedAt: new Date(),
            },
          },
        }
      );
    }

    // Closed-loop procedural learning: stage a candidate policy ONLY (never auto-activate)
    let candidatePolicy = null;
    if (isReusablePolicyNote(req.body?.note)) {
      candidatePolicy = await ProceduralPolicy.create({
        orgId: req.tenant.orgId,
        workspaceId: action.workspaceId || null,
        originatingActionId: action._id,
        createdByUserId: req.auth.userId,
        ruleText: String(req.body.note).trim().slice(0, 500),
        contextTags: [action.actionType],
        status: 'candidate',
        version: 1,
      });
    }

    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_UPDATED, action);
    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_UPDATED, action);
    res.json({ data: action, candidatePolicy });
  } catch (err) {
    next(err);
  }
});

// ---- Closed-Loop Procedural Learning Policies ----
aiRouter.get('/policies', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const filter = { orgId: req.tenant.orgId };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.workspaceId) filter.workspaceId = req.query.workspaceId;
    const policies = await ProceduralPolicy.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ data: policies });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/policies/:policyId/confirm', requirePermission('ai:approve_high_risk'), async (req, res, next) => {
  try {
    const policy = await ProceduralPolicy.findOneAndUpdate(
      { _id: req.params.policyId, orgId: req.tenant.orgId, status: 'candidate' },
      {
        $set: {
          status: 'active',
          approvedByUserId: req.auth.userId,
          reviewedAt: new Date(),
          ...(req.body?.ruleText ? { ruleText: String(req.body.ruleText).trim().slice(0, 500) } : {}),
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' }
    );
    if (!policy) throw Errors.notFound('Candidate procedural policy');

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'ai.policy.confirmed',
      resourceType: 'procedural_policy',
      resourceId: policy._id.toString(),
      traceId: req.requestId,
      metadata: { originatingActionId: policy.originatingActionId },
      ip: req.ip,
    });
    res.json({ data: policy });
  } catch (err) {
    next(err);
  }
});

aiRouter.delete('/policies/:policyId', requirePermission('ai:approve_high_risk'), async (req, res, next) => {
  try {
    const deleted = await ProceduralPolicy.findOneAndDelete({
      _id: req.params.policyId,
      orgId: req.tenant.orgId,
    });
    if (!deleted) throw Errors.notFound('Procedural policy');
    res.json({ ok: true, id: deleted._id });
  } catch (err) {
    next(err);
  }
});

// ---- AI Evaluation Reports (deterministic CI + optional nightly live Gemini) ----
aiRouter.get('/evaluations', requirePermission('ai:invoke'), async (_req, res) => {
  const readJsonIfExists = (relPath) => {
    try {
      const full = path.resolve(process.cwd(), relPath);
      if (!fs.existsSync(full)) return null;
      return JSON.parse(fs.readFileSync(full, 'utf8'));
    } catch {
      return null;
    }
  };
  const deterministic =
    readJsonIfExists('../../docs/eval-report-v1.json') || readJsonIfExists('docs/eval-report-v1.json');
  const live =
    readJsonIfExists('../../docs/live-eval-report.json') || readJsonIfExists('docs/live-eval-report.json');
  res.json({ data: { deterministic, live } });
});
