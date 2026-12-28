import mongoose, { Schema } from 'mongoose';

const toolExecutionSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', default: null },
    threadId: { type: String, default: null },
    toolName: { type: String, required: true, index: true },
    category: { type: String, required: true },
    operation: { type: String, enum: ['read', 'navigate', 'write'], required: true },
    risk: { type: String, enum: ['R0', 'R1', 'R2', 'R3', 'R4'], required: true },
    status: {
      type: String,
      enum: ['pending', 'running', 'succeeded', 'awaiting_approval', 'failed', 'denied', 'cancelled', 'timed_out', 'ambiguous'],
      required: true,
    },
    source: { type: String, enum: ['text', 'voice', 'mcp', 'api'], default: 'api' },
    idempotencyKey: { type: String, default: null },
    requestHash: { type: String, default: null },
    leaseOwner: { type: String, default: null },
    leaseExpiresAt: { type: Date, default: null },
    heartbeatAt: { type: Date, default: null },
    approvalRequestId: { type: Schema.Types.ObjectId, ref: 'AIActionRequest', default: null },
    argsSummary: { type: Schema.Types.Mixed, default: {} },
    resultSummary: { type: Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
    reconciliation: {
      state: { type: String, enum: ['pending', 'applied', 'not_applied', 'indeterminate'], default: null },
      reconciledAt: { type: Date, default: null },
      reconciledBy: { type: String, default: null },
      externalRef: { type: String, default: null },
      retryAllowed: { type: Boolean, default: false },
      note: { type: String, default: null },
    },
    durationMs: { type: Number, default: 0 },
    traceId: { type: String, default: null },
  },
  { timestamps: true }
);

toolExecutionSchema.index({ orgId: 1, createdAt: -1 });
toolExecutionSchema.index(
  { orgId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const ToolExecution =
  mongoose.models.ToolExecution || mongoose.model('ToolExecution', toolExecutionSchema);
