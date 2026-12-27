import mongoose from 'mongoose';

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
