import mongoose from 'mongoose';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { hasAllPermissions } from '@opspilot/shared';
import { env } from '../config/env.js';
import { generateProactiveInsights } from '../jarvis/insights.js';
import { buildExecutionPlan } from '../jarvis/planner.js';
import { dispatchTool } from '../jarvis/toolDispatcher.js';
import { RISK_CLASSES, listToolsForRole } from '../jarvis/toolRegistry.js';
import {
  ENGINEERING_WORKFLOWS,
  cancelWorkflowRun,
  runEngineeringWorkflow,
} from '../jarvis/workflows.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { safeRateLimitKeyGenerator } from '../middleware/clientIp.js';
import { ToolExecution } from '../models/toolExecution.js';
import { WorkflowRun } from '../models/workflowRun.js';
import { reconcileAmbiguousExecution } from '../services/reconciliation.js';
import { Errors } from '../utils/errors.js';

export const jarvisRouter = Router();
jarvisRouter.use(requireAuth, requireTenant);

const toolExecLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'production' ? 60 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: safeRateLimitKeyGenerator,
});

jarvisRouter.get('/tools', requirePermission('ai:invoke'), (req, res) => {
  res.json({
    data: {
      riskClasses: RISK_CLASSES,
      tools: listToolsForRole(req.tenant.role, hasAllPermissions),
    },
  });
});

jarvisRouter.post('/tools/execute', toolExecLimiter, requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const {
      toolName,
      args = {},
      idempotencyKey = null,
      source = 'api',
      threadId = null,
      workspaceId = null,
    } = req.body ?? {};

    if (!toolName || typeof toolName !== 'string') {
      throw Errors.badRequest('toolName is required');
    }

    const result = await dispatchTool({
      name: toolName,
      args,
      idempotencyKey: typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim() : null,
      source: ['text', 'voice', 'mcp', 'api'].includes(source) ? source : 'api',
      threadId: threadId || null,
      workspaceId: workspaceId || null,
      tenant: req.tenant,
      auth: req.auth,
      requestId: req.requestId,
      ip: req.ip,
    });

    res.status(result.httpStatus).json({ data: result });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.post('/plan', toolExecLimiter, requirePermission('ai:invoke'), (req, res, next) => {
  try {
    const { prompt, context = {} } = req.body ?? {};
    if (typeof prompt !== 'string') {
      throw Errors.badRequest('prompt string is required');
    }
    const plan = buildExecutionPlan({ prompt, role: req.tenant.role, context });
    res.json({ data: plan });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.post('/workflows/run', toolExecLimiter, requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const {
      workflow,
      args = {},
      source = 'api',
      threadId = null,
      workspaceId = null,
      idempotencyKey = null,
      timeoutMs = 30_000,
    } = req.body ?? {};
    if (!workflow || typeof workflow !== 'string') {
      throw Errors.badRequest('workflow is required');
    }
    const result = await runEngineeringWorkflow({
      workflow,
      args,
      idempotencyKey,
      timeoutMs,
      ctx: {
        source: ['text', 'voice', 'mcp', 'api'].includes(source) ? source : 'api',
        threadId,
        workspaceId,
        tenant: req.tenant,
        auth: req.auth,
        requestId: req.requestId,
        ip: req.ip,
      },
    });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.get('/workflows/runs', requirePermission('project:read'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
    const runs = await WorkflowRun.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({ data: runs });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.get('/workflows/runs/:id', requirePermission('project:read'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw Errors.badRequest('Invalid workflow run ID');
    }
    const run = await WorkflowRun.findOne({ _id: req.params.id, orgId: req.tenant.orgId }).lean();
    if (!run) throw Errors.notFound('Workflow run');
    res.json({ data: run });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.post('/workflows/runs/:id/cancel', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw Errors.badRequest('Invalid workflow run ID');
    }
    const run = await cancelWorkflowRun({
      orgId: req.tenant.orgId,
      runId: req.params.id,
      actorId: req.auth.userId,
      requestId: req.requestId,
      ip: req.ip,
    });
    res.json({ data: run });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.get('/workflows', requirePermission('ai:invoke'), (_req, res) => {
  res.json({ data: { workflows: Object.keys(ENGINEERING_WORKFLOWS) } });
});

jarvisRouter.get('/insights', requirePermission('project:read'), async (req, res, next) => {
  try {
    const result = await generateProactiveInsights({
      tenant: req.tenant,
      auth: req.auth,
      requestId: req.requestId,
      ip: req.ip,
      source: 'api',
    });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.get('/executions', requirePermission('project:read'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const filter = { orgId: req.tenant.orgId };
    if (req.query.toolName) filter.toolName = String(req.query.toolName);
    if (req.query.status) filter.status = String(req.query.status);

    const executions = await ToolExecution.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    res.json({ data: executions });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.get('/executions/ambiguous', requirePermission('ai:approve_standard'), async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const executions = await ToolExecution.find({ orgId: req.tenant.orgId, status: 'ambiguous' })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({ data: executions });
  } catch (err) {
    next(err);
  }
});

jarvisRouter.post('/executions/:executionId/reconcile', requirePermission('ai:approve_standard'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.executionId)) {
      throw Errors.badRequest('Invalid execution ID');
    }
    const manualResolution = req.body?.outcome
      ? {
          outcome: req.body.outcome,
          externalRef: req.body.externalRef || null,
          note: req.body.note || null,
        }
      : null;
    const updated = await reconcileAmbiguousExecution({
      orgId: req.tenant.orgId,
      executionId: req.params.executionId,
      actorId: req.auth.userId,
      requestId: req.requestId,
      ip: req.ip,
      manualResolution,
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});
