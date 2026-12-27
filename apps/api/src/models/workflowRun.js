import mongoose from 'mongoose';

const workflowRunSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', default: null },
    threadId: { type: String, default: null },
    source: { type: String, enum: ['text', 'voice', 'mcp', 'api'], default: 'api' },
    workflow: { type: String, required: true },
    idempotencyKey: { type: String, default: null },
    status: {
      type: String,
      enum: ['running', 'succeeded', 'partially_succeeded', 'planned', 'failed', 'cancelled'],
      default: 'running',
    },
    stepsCompleted: { type: Array, default: [] },
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
    timeoutMs: { type: Number, default: 30_000 },
    durationMs: { type: Number, default: 0 },
    cancelledAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

workflowRunSchema.index({ orgId: 1, createdAt: -1 });
workflowRunSchema.index(
  { orgId: 1, workflow: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const WorkflowRun =
  mongoose.models.WorkflowRun || mongoose.model('WorkflowRun', workflowRunSchema);
