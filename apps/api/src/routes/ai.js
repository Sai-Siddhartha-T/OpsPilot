import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { Router } from 'express';
import { SOCKET_EVENTS, hasPermission } from '@opspilot/shared';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { AgentRun, AIActionRequest } from '../models/ai.js';
import { Project, Sprint, WorkItem } from '../models/engineering.js';
import { CodingSession } from '../models/codingSession.js';
import { GitHubInstallation, Repository } from '../models/github.js';
import { Membership } from '../models/identity.js';
import { Incident } from '../models/ops.js';
import { ToolExecution } from '../models/toolExecution.js';
import { ProceduralPolicy, isReusablePolicyNote } from '../models/proceduralPolicy.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { evaluateCoderPolicy } from '../services/coderPolicy.js';
import { createGitHubIssueComment } from '../services/github.js';
import {
  createGitBranch,
  createGitHubPullRequest,
  getBranchSha,
  upsertRepoFile,
} from '../services/github.js';
import { AppError, Errors } from '../utils/errors.js';
import { computePayloadHash } from '../utils/hash.js';
import { getToolSpec } from '../jarvis/toolRegistry.js';
import { signAgentDelegationToken } from '../utils/jwt.js';
export { computePayloadHash };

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

function validateApprovalProposal(proposed, projectId = null) {
  const actionType = String(proposed?.actionType || '');
  const tool = getToolSpec(actionType);
  if (!tool?.requiresApproval) {
    throw Errors.badRequest(`Agent proposed unregistered or non-approval tool: ${actionType || '(empty)'}`);
  }
  const rawPayload = proposed?.payload && typeof proposed.payload === 'object' ? proposed.payload : {};
  const parsed = tool.inputSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw Errors.badRequest(
      `Invalid payload for proposed ${actionType}: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`
    );
  }
  const payload = { ...parsed.data };
  if (actionType === 'workitem.create') {
    if (projectId) payload.projectId = projectId;
    if (rawPayload.status === 'todo') payload.status = 'todo';
  }
  return {
    actionType,
    payload,
    riskLevel: tool.approvalRiskLevel || (tool.risk === 'R4' ? 'high_risk' : 'standard'),
    title: String(proposed?.title || payload.title || `Approved ${actionType}`).slice(0, 140),
    rationale: String(proposed?.rationale || '').slice(0, 2000),
    targetResource: proposed?.targetResource || (projectId ? `project:${projectId}` : null),
    payloadVersion: 1,
    payloadHash: computePayloadHash(payload),
  };
}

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
        user_id: req.auth.userId,
        delegation_token: signAgentDelegationToken({ userId: req.auth.userId, orgId: req.tenant.orgId }),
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
        let actionDoc;
        if (envelope.data?.existingApprovalRequestId) {
          actionDoc = await AIActionRequest.findOne({
            _id: envelope.data.existingApprovalRequestId,
            orgId: req.tenant.orgId,
            requestedByUserId: req.auth.userId,
            status: 'pending_approval',
          });
          if (!actionDoc) throw Errors.notFound('Existing JARVIS approval request');
        } else {
          const validated = validateApprovalProposal(proposed, projectId);
          actionDoc = await AIActionRequest.create({
            orgId: req.tenant.orgId,
            workspaceId: workspaceId || null,
            threadId: envelope.threadId,
            streamRunId: envelope.runId,
            messageId: envelope.messageId,
            toolCallId: envelope.data?.toolCallId || null,
            requestedByUserId: req.auth.userId,
            requestedByAgent: proposed.agent || requestedAgent || null,
            actionType: validated.actionType,
            riskLevel: validated.riskLevel,
            title: validated.title || 'AI Action Approval Required',
            rationale: validated.rationale,
            targetResource: validated.targetResource,
            payload: validated.payload,
            payloadVersion: validated.payloadVersion,
            payloadHash: validated.payloadHash,
            version: 1,
            status: 'pending_approval',
          });
        }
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
          toolResults: runData.toolResults || [],
          evidence: runData.evidence || [],
          replanningCount: runData.replanningCount || 0,
          traceId: req.requestId,
        });
        for (const toolResult of runData.toolResults || []) {
          if (toolResult?.status !== 'awaiting_approval' || !toolResult.approvalRequestId) continue;
          const proposal = toolResult.action || {};
          const approvalEnvelope = {
            version: 1,
            type: 'approval.required',
            threadId: envelope.threadId,
            runId: envelope.runId,
            messageId: envelope.messageId,
            data: {
              existingApprovalRequestId: toolResult.approvalRequestId,
              toolCallId: toolResult.executionId || null,
              proposal: {
                actionType: proposal.actionType,
                agent: proposal.requestedByAgent,
              },
            },
          };
          await processFrame(`event: approval.required\ndata: ${JSON.stringify(approvalEnvelope)}`);
        }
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
    const runId = `run_${crypto.randomBytes(6).toString('hex')}`;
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
        user_id: req.auth.userId,
        delegation_token: signAgentDelegationToken({ userId: req.auth.userId, orgId: req.tenant.orgId }),
        workspace_id: workspaceId || null,
        run_id: runId,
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
      toolResults: result.toolResults || [],
      evidence: result.evidence || [],
      replanningCount: result.replanningCount || 0,
      traceId: req.requestId,
    });

    const createdActions = [];
    for (const proposed of result.proposedActions || []) {
      const validated = validateApprovalProposal(proposed, projectId);
      const actionDoc = await AIActionRequest.create({
        orgId: req.tenant.orgId,
        runId: run._id,
        requestedByUserId: req.auth.userId,
        requestedByAgent: proposed.agent || requestedAgent || null,
        actionType: validated.actionType,
        riskLevel: validated.riskLevel,
        title: validated.title,
        rationale: validated.rationale,
        targetResource: validated.targetResource,
        payload: validated.payload,
        payloadVersion: validated.payloadVersion,
        payloadHash: validated.payloadHash,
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
    if (existing.payloadHash && computePayloadHash(existing.payload || {}) !== existing.payloadHash) {
      throw Errors.conflict('Stored approval payload integrity check failed; reject and recreate this request');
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

    let executionResult = null;
    let nextStatus = 'executed';

    try {
      const executorToolName = action.actionType === 'github.create_pull_request'
        ? 'github.create_pr'
        : action.actionType;
      const executorTool = getToolSpec(executorToolName);
      if (!executorTool?.requiresApproval) {
        throw Errors.badRequest(`No approved executor is registered for ${action.actionType}`);
      }
      const parsedPayload = executorTool.inputSchema.safeParse(action.payload || {});
      if (!parsedPayload.success) {
        throw Errors.badRequest(
          `Invalid approval payload for ${action.actionType}: ${parsedPayload.error.issues.map((issue) => issue.message).join('; ')}`
        );
      }
      const payloadPolicy = evaluateCoderPolicy([
        { filePath: 'approval-payload.json', action: 'inspect', content: JSON.stringify(action.payload || {}) },
      ]);
      if (!payloadPolicy.passed) {
        throw Errors.badRequest(`SOC 2 policy gate blocked action execution: ${payloadPolicy.blockers[0]?.message || 'payload policy failed'}`);
      }

      if (action.actionType === 'workitem.create') {
        const targetProjectId = action.payload?.projectId;
        let projectQuery = { orgId: req.tenant.orgId, status: 'active' };
        if (targetProjectId) {
          if (!mongoose.isValidObjectId(targetProjectId)) throw Errors.badRequest('Invalid projectId for workitem.create');
          projectQuery = { ...projectQuery, _id: targetProjectId };
        } else if (action.workspaceId) {
          projectQuery.workspaceId = action.workspaceId;
        }
        const candidates = await Project.find(projectQuery).sort({ createdAt: 1 }).limit(2).lean();
        if (candidates.length === 0) {
          throw Errors.badRequest('No active project matches this approval; select an active project and create a new request');
        }
        if (candidates.length > 1) {
          throw Errors.badRequest('Project selection is ambiguous; select a project and create a new request');
        }
        const project = await Project.findOneAndUpdate(
          { _id: candidates[0]._id, orgId: req.tenant.orgId, status: 'active' },
          { $inc: { nextIssueNumber: 1 } },
          { returnDocument: 'before' }
        );

        if (!project) {
          throw Errors.badRequest('The selected project is no longer active; create a new approval request');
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
        executionResult = { workItemId: item._id, issueKey: item.issueKey, projectId: String(project._id) };
        nextStatus = 'executed';
      } else if (action.actionType === 'sprint.bulk_reassign') {
        if (!mongoose.isValidObjectId(action.payload?.sprintId)) throw Errors.badRequest('Invalid sprintId for bulk reassignment');
        const sprint = await Sprint.findOne({ _id: action.payload?.sprintId, orgId: req.tenant.orgId }).lean();
        if (!sprint) throw Errors.badRequest('The requested sprint is unavailable in this organization');
        const reassignments = action.payload?.reassignments || [];
        const workItemIds = reassignments.map((entry) => entry.workItemId);
        if (workItemIds.some((id) => !mongoose.isValidObjectId(id))) {
          throw Errors.badRequest('Every work item ID must be valid');
        }
        if (new Set(workItemIds).size !== workItemIds.length) {
          throw Errors.badRequest('Duplicate work item IDs are not allowed in a bulk reassignment');
        }
        const items = await WorkItem.find({
          _id: { $in: workItemIds },
          orgId: req.tenant.orgId,
          sprintId: sprint._id,
        }).select('_id').lean();
        if (items.length !== reassignments.length) {
          throw Errors.badRequest('Every reassigned work item must belong to the approved sprint and organization');
        }
        const memberIds = [...new Set(reassignments.map((entry) => entry.assigneeId).filter(Boolean))];
        if (memberIds.length) {
          if (memberIds.some((id) => !mongoose.isValidObjectId(id))) {
            throw Errors.badRequest('Every assignee ID must be valid');
          }
          const activeMembers = await Membership.find({
            orgId: req.tenant.orgId,
            userId: { $in: memberIds },
            status: 'active',
          }).select('userId').lean();
          if (activeMembers.length !== memberIds.length) {
            throw Errors.badRequest('Every assignee must be an active member of this organization');
          }
        }
        const updates = await WorkItem.bulkWrite(reassignments.map((entry) => ({
          updateOne: {
            filter: { _id: entry.workItemId, orgId: req.tenant.orgId, sprintId: sprint._id },
            update: { $set: { assigneeId: entry.assigneeId || null } },
          },
        })));
        executionResult = { sprintId: String(sprint._id), projectId: String(sprint.projectId), reassignedCount: updates.modifiedCount };
      } else if (action.actionType === 'github.create_comment') {
        const repoFullName = String(action.payload?.repoFullName || '');
        const [owner, repo] = repoFullName.split('/');
        const number = Number(action.payload?.number);
        const body = String(action.payload?.body || '').trim();
        if (!owner || !repo || !Number.isInteger(number) || number < 1 || !body) {
          throw Errors.badRequest('GitHub comment requires repoFullName, a positive issue/PR number, and comment body');
        }
        const repoDoc = await Repository.findOne({ orgId: req.tenant.orgId, fullName: repoFullName }).lean();
        if (!repoDoc) throw Errors.badRequest('The GitHub repository is not connected to this organization');
        const installation = repoDoc.installationId
          ? await GitHubInstallation.findOne({ orgId: req.tenant.orgId, installationId: repoDoc.installationId, status: 'active' }).lean()
          : null;
        if (!installation?.installationId) throw Errors.badRequest('No active GitHub App installation is connected to this repository');
        const comment = await createGitHubIssueComment(installation.installationId, owner, repo, number, body);
        executionResult = { repoFullName, issueNumber: number, commentId: comment.id, commentUrl: comment.htmlUrl };
      } else if (action.actionType === 'github.create_pr' && !action.payload?.codingSessionId) {
        const repoFullName = String(action.payload?.repoFullName || '');
        const [owner, repo] = repoFullName.split('/');
        const title = String(action.payload?.title || '').trim();
        const head = String(action.payload?.headBranch || '').trim();
        const base = String(action.payload?.baseBranch || 'main').trim();
        if (!owner || !repo || title.length < 2 || !head) {
          throw Errors.badRequest('GitHub PR requires a connected repo, title, and existing headBranch');
        }
        const repoDoc = await Repository.findOne({ orgId: req.tenant.orgId, fullName: repoFullName }).lean();
        if (!repoDoc) throw Errors.badRequest('The GitHub repository is not connected to this organization');
        const installation = repoDoc.installationId
          ? await GitHubInstallation.findOne({ orgId: req.tenant.orgId, installationId: repoDoc.installationId, status: 'active' }).lean()
          : null;
        if (!installation?.installationId) throw Errors.badRequest('No active GitHub App installation is connected to this repository');
        const pr = await createGitHubPullRequest(installation.installationId, owner, repo, {
          title,
          body: String(action.payload?.body || action.rationale || ''),
          head,
          base,
          draft: action.payload?.draft !== undefined ? Boolean(action.payload.draft) : true,
        });
        executionResult = { repoFullName, pullRequestNumber: pr.number, pullRequestUrl: pr.htmlUrl, draft: pr.draft };
      } else if (
        ['github.create_pull_request', 'github.create_pr'].includes(action.actionType) &&
        action.payload?.codingSessionId
      ) {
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
      } else if (action.actionType === 'incident.remediation_proposal') {
        const incidentId = action.payload?.incidentId;
        if (!incidentId || !mongoose.isValidObjectId(incidentId)) {
          throw Errors.badRequest('A valid incidentId is required to record this approved remediation proposal');
        }
        const incident = await Incident.findOneAndUpdate(
          { _id: incidentId, orgId: req.tenant.orgId },
          {
            $push: {
              timeline: {
                message: `Approved remediation proposal — ${action.payload?.title || action.title}: ${action.payload?.rationale || action.rationale}`.slice(0, 2000),
                authorId: req.auth.userId,
                createdAt: new Date(),
              },
            },
          },
          { returnDocument: 'after' }
        ).lean();
        if (!incident) throw Errors.badRequest('Incident was not found in this organization');
        executionResult = { incidentId: String(incident._id), timelineEntryAdded: true };
      } else if (action.actionType === 'release.rollback') {
        throw Errors.badRequest('Release rollback has no deployment-provider executor configured; no release was changed');
      } else if (action.actionType === 'project.delete') {
        throw Errors.badRequest('Project deletion is unavailable until a tenant-safe child-record archival policy is configured; no project data was changed');
      } else {
        throw Errors.badRequest(`No executor is available for approved action ${action.actionType}`);
      }
    } catch (execErr) {
      const errorMessage = execErr.message || 'Execution failed';
      action.status = 'failed';
      action.executionResult = { error: errorMessage };
      action.version = (action.version || 1) + 1;
      await action.save();

      if (['github.create_pull_request', 'github.create_pr'].includes(action.actionType) && action.payload?.codingSessionId) {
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

      await ToolExecution.findOneAndUpdate(
        { orgId: req.tenant.orgId, approvalRequestId: action._id, status: 'awaiting_approval' },
        { $set: { status: 'failed', error: errorMessage.slice(0, 240), resultSummary: { status: 'failed' } } }
      );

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
    await ToolExecution.findOneAndUpdate(
      { orgId: req.tenant.orgId, approvalRequestId: action._id, status: 'awaiting_approval' },
      { $set: { status: 'succeeded', resultSummary: { status: nextStatus, ...executionResult } } }
    );

    const mutationCategory = {
      'workitem.create': 'engineering',
      'sprint.bulk_reassign': 'engineering',
      'github.create_comment': 'github',
      'github.create_pr': 'github',
      'github.create_pull_request': 'github',
      'incident.remediation_proposal': 'incidents',
      'release.rollback': 'releases',
      'project.delete': 'projects',
    }[action.actionType];
    if (mutationCategory) {
      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.ENTITY_MUTATED, {
        category: mutationCategory,
        toolName: action.actionType,
        projectId: executionResult?.projectId || null,
        entityId: executionResult?.workItemId || executionResult?.incidentId || null,
        source: 'approval',
      });
    }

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

aiRouter.post('/actions/:actionId/reject', async (req, res, next) => {
  try {
    const existing = await AIActionRequest.findOne({ _id: req.params.actionId, orgId: req.tenant.orgId }).lean();
    if (!existing) throw Errors.notFound('AI action request');
    const isHighRisk = ['high_risk', 'high', 'critical'].includes(existing.riskLevel);
    const requiredPerm = isHighRisk ? 'ai:approve_high_risk' : 'ai:approve_standard';
    if (!hasPermission(req.tenant.role, requiredPerm)) {
      throw Errors.forbidden(`Missing required permission: ${requiredPerm}`);
    }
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

    if (['github.create_pull_request', 'github.create_pr'].includes(action.actionType) && action.payload?.codingSessionId) {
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
    await ToolExecution.findOneAndUpdate(
      { orgId: req.tenant.orgId, approvalRequestId: action._id, status: 'awaiting_approval' },
      { $set: { status: 'cancelled', error: 'Approval rejected by a reviewer', resultSummary: { status: 'rejected' } } }
    );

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
