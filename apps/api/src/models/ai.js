import mongoose from 'mongoose';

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
    toolResults: { type: Array, default: [] },
    evidence: { type: Array, default: [] },
    replanningCount: { type: Number, default: 0 },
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
