import mongoose from 'mongoose';
import { Router } from 'express';
import { hasPermission } from '@opspilot/shared';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { AIActionRequest } from './ai.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';

const workflowDefSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    triggerType: { type: String, enum: ['event', 'schedule', 'manual'], default: 'manual' },
    triggerEvent: { type: String, default: null },
    cron: { type: String, default: null },
    enabled: { type: Boolean, default: true },
    nodes: [
      {
        id: { type: String, required: true },
        type: {
          type: String,
          enum: ['trigger', 'agent', 'condition', 'approval', 'action'],
          required: true,
        },
        label: { type: String, required: true },
        config: { type: mongoose.Schema.Types.Mixed, default: {} },
      },
    ],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
workflowDefSchema.index({ orgId: 1, createdAt: -1 });

const workflowExecSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    workflowId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorkflowDefinition', required: true },
    workflowName: { type: String, required: true },
    status: {
      type: String,
      enum: ['running', 'awaiting_approval', 'completed', 'failed', 'rejected'],
      default: 'running',
    },
    currentStepIndex: { type: Number, default: 0 },
    pausedAtNode: { type: String, default: null },
    approvalActionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AIActionRequest', default: null },
    idempotencyKey: { type: String, default: null },
    stepLogs: [
      {
        nodeId: String,
        nodeType: String,
        label: String,
        status: String,
        note: String,
        at: { type: Date, default: Date.now },
      },
    ],
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
workflowExecSchema.index({ orgId: 1, createdAt: -1 });
workflowExecSchema.index(
  { orgId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const WorkflowDefinition =
  mongoose.models.WorkflowDefinition || mongoose.model('WorkflowDefinition', workflowDefSchema);
export const WorkflowExecution =
  mongoose.models.WorkflowExecution || mongoose.model('WorkflowExecution', workflowExecSchema);

export const WORKFLOW_TEMPLATES = [
  {
    id: 'sec-auto-remediate',
    name: 'Security Vulnerability Auto-Remediation',
    description:
      'Security Agent investigates → Developer Agent prepares fix → QA Agent tests → Human approves → GitHub PR created.',
    triggerType: 'event',
    triggerEvent: 'security_finding.created',
    nodes: [
      { id: 'n1', type: 'trigger', label: 'Security Finding Detected', config: { event: 'security_finding.created' } },
      { id: 'n2', type: 'agent', label: 'Security Agent Investigates', config: { agent: 'security' } },
      { id: 'n3', type: 'agent', label: 'Developer Agent Prepares Fix', config: { agent: 'developer' } },
      { id: 'n4', type: 'agent', label: 'QA Agent Validates Tests', config: { agent: 'qa' } },
      { id: 'n5', type: 'approval', label: 'Human Approval Gate', config: { riskLevel: 'high_risk' } },
      { id: 'n6', type: 'action', label: 'Create GitHub Pull Request', config: { action: 'github.create_pull_request' } },
    ],
  },
  {
    id: 'incident-triage',
    name: 'Automated Incident Triage',
    description: 'Incident declared → SRE Agent correlates → Documentation Agent drafts postmortem → Approval.',
    triggerType: 'event',
    triggerEvent: 'incident.created',
    nodes: [
      { id: 'n1', type: 'trigger', label: 'Incident Declared', config: { event: 'incident.created' } },
      { id: 'n2', type: 'agent', label: 'SRE Agent Correlates Cause', config: { agent: 'sre' } },
      { id: 'n3', type: 'agent', label: 'Docs Agent Drafts Postmortem', config: { agent: 'documentation' } },
      { id: 'n4', type: 'approval', label: 'SRE Sign-off', config: { riskLevel: 'standard' } },
    ],
  },
];

async function advanceExecution(exec, workflow, startIndex) {
  const nodes = workflow.nodes || [];
  for (let i = startIndex; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node.type === 'approval') {
      const riskLevel = node.config?.riskLevel || 'standard';
      const actionDoc = await AIActionRequest.create({
        orgId: exec.orgId,
        requestedByUserId: exec.triggeredBy,
        actionType: `workflow.approval`,
        riskLevel,
        title: `Workflow Approval: ${workflow.name} (${node.label})`,
        rationale: `Execution paused at approval node "${node.label}" before continuing downstream actions.`,
        payload: { workflowExecutionId: exec._id.toString(), nodeId: node.id },
        status: 'pending_approval',
      });
      exec.status = 'awaiting_approval';
      exec.currentStepIndex = i;
      exec.pausedAtNode = node.label;
      exec.approvalActionId = actionDoc._id;
      exec.stepLogs.push({
        nodeId: node.id,
        nodeType: node.type,
        label: node.label,
        status: 'awaiting_approval',
        note: `Paused for HITL approval (${actionDoc._id})`,
      });
      await exec.save();
      return exec;
    }

    exec.stepLogs.push({
      nodeId: node.id,
      nodeType: node.type,
      label: node.label,
      status: 'completed',
      note:
        node.type === 'agent'
          ? `Dispatched ${node.config?.agent || 'supervisor'} agent step`
          : `Executed ${node.type} step`,
    });
    exec.currentStepIndex = i + 1;
  }

  exec.status = 'completed';
  exec.pausedAtNode = null;
  await exec.save();
  return exec;
}

export const workflowsRouter = Router();
workflowsRouter.use(requireAuth, requireTenant);

workflowsRouter.get('/templates', requirePermission('project:read'), (_req, res) => {
  res.json({ data: WORKFLOW_TEMPLATES });
});

workflowsRouter.get('/', requirePermission('project:read'), async (req, res, next) => {
  try {
    const list = await WorkflowDefinition.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ data: list });
  } catch (err) {
    next(err);
  }
});

workflowsRouter.get('/executions', requirePermission('project:read'), async (req, res, next) => {
  try {
    const executions = await WorkflowExecution.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ data: executions });
  } catch (err) {
    next(err);
  }
});

workflowsRouter.post('/', requirePermission('project:manage'), async (req, res, next) => {
  try {
    const {
      name,
      description = '',
      triggerType = 'manual',
      triggerEvent = null,
      cron = null,
      nodes = [],
    } = req.body ?? {};
    if (!name || !String(name).trim()) throw Errors.badRequest('Workflow name is required');
    if (!Array.isArray(nodes) || nodes.length === 0) {
      throw Errors.badRequest('Workflow must include at least one node');
    }

    const workflow = await WorkflowDefinition.create({
      orgId: req.tenant.orgId,
      name: String(name).trim(),
      description,
      triggerType,
      triggerEvent,
      cron,
      nodes,
      createdBy: req.auth.userId,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'workflow.create',
      resourceType: 'workflow',
      resourceId: workflow._id.toString(),
      traceId: req.requestId,
      metadata: { name: workflow.name, nodeCount: workflow.nodes.length },
      ip: req.ip,
    });

    res.status(201).json({ data: workflow });
  } catch (err) {
    next(err);
  }
});

workflowsRouter.post('/trigger-event', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const { event, idempotencyKey } = req.body ?? {};
    if (!event || !String(event).trim()) throw Errors.badRequest('event is required');

    if (idempotencyKey) {
      const existing = await WorkflowExecution.findOne({
        orgId: req.tenant.orgId,
        idempotencyKey: String(idempotencyKey),
      }).lean();
      if (existing) {
        res.status(200).json({ data: existing, duplicate: true });
        return;
      }
    }

    const workflows = await WorkflowDefinition.find({
      orgId: req.tenant.orgId,
      enabled: true,
      triggerType: 'event',
      triggerEvent: String(event).trim(),
    }).lean();

    const executions = [];
    for (const wf of workflows) {
      const execKey = idempotencyKey ? `${idempotencyKey}:${wf._id}` : null;
      const exec = await WorkflowExecution.create({
        orgId: req.tenant.orgId,
        workflowId: wf._id,
        workflowName: wf.name,
        status: 'running',
        currentStepIndex: 0,
        idempotencyKey: execKey,
        stepLogs: [],
        triggeredBy: req.auth.userId,
      });
      executions.push(await advanceExecution(exec, wf, 0));
    }

    res.status(202).json({ data: executions, triggeredCount: executions.length });
  } catch (err) {
    next(err);
  }
});

workflowsRouter.post('/:id/run', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const idempotencyKey = req.body?.idempotencyKey ? String(req.body.idempotencyKey) : null;
    if (idempotencyKey) {
      const existing = await WorkflowExecution.findOne({
        orgId: req.tenant.orgId,
        idempotencyKey,
      }).lean();
      if (existing) {
        res.status(200).json({ data: existing, duplicate: true });
        return;
      }
    }

    const workflow = await WorkflowDefinition.findOne({
      _id: req.params.id,
      orgId: req.tenant.orgId,
    }).lean();
    if (!workflow) throw Errors.notFound('Workflow');

    const exec = await WorkflowExecution.create({
      orgId: req.tenant.orgId,
      workflowId: workflow._id,
      workflowName: workflow.name,
      status: 'running',
      currentStepIndex: 0,
      idempotencyKey,
      stepLogs: [],
      triggeredBy: req.auth.userId,
    });

    const updated = await advanceExecution(exec, workflow, 0);
    res.status(201).json({ data: updated });
  } catch (err) {
    next(err);
  }
});

workflowsRouter.post('/executions/:execId/resume', async (req, res, next) => {
  try {
    const exec = await WorkflowExecution.findOne({
      _id: req.params.execId,
      orgId: req.tenant.orgId,
    });
    if (!exec) throw Errors.notFound('Workflow execution');
    if (exec.status !== 'awaiting_approval') {
      throw Errors.conflict(`Execution is not awaiting approval (status: ${exec.status})`);
    }
    if (!hasPermission(req.tenant.role, 'ai:approve_standard')) {
      throw Errors.forbidden('Missing required permission: ai:approve_standard');
    }

    const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
    const workflow = await WorkflowDefinition.findById(exec.workflowId).lean();
    if (!workflow) throw Errors.notFound('Workflow definition');

    if (decision === 'reject') {
      exec.status = 'rejected';
      exec.stepLogs.push({
        nodeId: workflow.nodes[exec.currentStepIndex]?.id || 'approval',
        nodeType: 'approval',
        label: exec.pausedAtNode || 'Approval Gate',
        status: 'rejected',
        note: 'Rejected by human reviewer',
      });
      await exec.save();
      if (exec.approvalActionId) {
        await AIActionRequest.updateOne(
          { _id: exec.approvalActionId },
          { $set: { status: 'rejected', reviewedByUserId: req.auth.userId, reviewedAt: new Date() } }
        );
      }
      res.json({ data: exec });
      return;
    }

    if (exec.approvalActionId) {
      await AIActionRequest.updateOne(
        { _id: exec.approvalActionId },
        { $set: { status: 'approved', reviewedByUserId: req.auth.userId, reviewedAt: new Date() } }
      );
    }

    exec.stepLogs.push({
      nodeId: workflow.nodes[exec.currentStepIndex]?.id || 'approval',
      nodeType: 'approval',
      label: exec.pausedAtNode || 'Approval Gate',
      status: 'approved',
      note: 'Approved by human reviewer — resuming',
    });
    exec.status = 'running';
    exec.pausedAtNode = null;

    const updated = await advanceExecution(exec, workflow, exec.currentStepIndex + 1);
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
});
