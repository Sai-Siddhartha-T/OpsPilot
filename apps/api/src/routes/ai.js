import mongoose from 'mongoose';
import { Router } from 'express';
import { SOCKET_EVENTS, hasPermission } from '@opspilot/shared';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { Project, WorkItem } from '../models/engineering.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { AppError, Errors } from '../utils/errors.js';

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
    runId: { type: mongoose.Schema.Types.ObjectId, ref: 'AgentRun', default: null },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actionType: { type: String, required: true },
    riskLevel: { type: String, enum: ['standard', 'high_risk'], default: 'standard' },
    title: { type: String, required: true },
    rationale: { type: String, default: '' },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ['pending_approval', 'approved', 'rejected', 'executed', 'failed'],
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
    const actions = await AIActionRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ data: actions });
  } catch (err) {
    next(err);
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
    const action = await AIActionRequest.findOne({
      _id: req.params.actionId,
      orgId: req.tenant.orgId,
    });
    if (!action) throw Errors.notFound('AI action request');
    if (action.status !== 'pending_approval') {
      throw Errors.conflict(`Action is already ${action.status}`);
    }

    const requiredPerm =
      action.riskLevel === 'high_risk' ? 'ai:approve_high_risk' : 'ai:approve_standard';
    if (!hasPermission(req.tenant.role, requiredPerm)) {
      throw Errors.forbidden(`Missing required permission: ${requiredPerm}`);
    }

    let executionResult = { note: 'Approved; external executor pending' };
    let nextStatus = 'approved';

    if (action.actionType === 'workitem.create') {
      const targetProjectId = action.payload?.projectId;
      const project = targetProjectId
        ? await Project.findOneAndUpdate(
            { _id: targetProjectId, orgId: req.tenant.orgId },
            { $inc: { nextIssueNumber: 1 } },
            { new: false }
          )
        : await Project.findOneAndUpdate(
            { orgId: req.tenant.orgId },
            { $inc: { nextIssueNumber: 1 } },
            { new: false }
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
    }

    action.status = nextStatus;
    action.reviewedByUserId = req.auth.userId;
    action.reviewedAt = new Date();
    action.reviewNote = req.body?.note || null;
    action.executionResult = executionResult;
    await action.save();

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
      },
      { new: true }
    );
    if (!action) throw Errors.notFound('Pending AI action request');

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'ai.action.rejected',
      resourceType: 'ai_action_request',
      resourceId: action._id.toString(),
      traceId: req.requestId,
      ip: req.ip,
    });

    emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_UPDATED, action);
    res.json({ data: action });
  } catch (err) {
    next(err);
  }
});
