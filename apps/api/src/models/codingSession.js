import mongoose from 'mongoose';

const toolStepSchema = new mongoose.Schema(
  {
    tool: { type: String, required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} },
    resultSummary: { type: String, default: '' },
    status: { type: String, enum: ['ok', 'warning', 'error', 'approval_required', 'policy_only'], default: 'ok' },
    executedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const verificationRunSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['test', 'lint', 'typecheck', 'build'], required: true },
    command: { type: String, required: true },
    status: { type: String, enum: ['passed', 'failed', 'timed_out', 'skipped'], required: true },
    exitCode: { type: Number, default: null },
    testedCommit: { type: String, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    artifactRef: { type: String, default: null },
  },
  { _id: false }
);

const codingSessionSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    repoFullName: { type: String, required: true, trim: true },
    baseBranch: { type: String, default: 'main' },
    branchName: { type: String, default: null },
    taskPrompt: { type: String, required: true },
    status: {
      type: String,
      enum: [
        'planned',
        'running',
        'policy_blocked',
        'awaiting_approval',
        'pr_opened',
        'rejected',
        'completed',
        'failed',
      ],
      default: 'planned',
    },
    plan: { type: Array, default: [] },
    proposedEdits: { type: Array, default: [] },
    summary: { type: String, default: '' },
    policyReport: { type: mongoose.Schema.Types.Mixed, default: null },
    toolSteps: [toolStepSchema],
    approvalActionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AIActionRequest', default: null },
    approvalStatus: { type: String, default: null },
    pullRequestUrl: { type: String, default: null },
    pullRequestNumber: { type: Number, default: null },
    commitSha: { type: String, default: null },
    baseCommit: { type: String, default: null },
    verificationRuns: { type: [verificationRunSchema], default: [] },
    agentStages: {
      type: [{
        _id: false,
        agent: { type: String, required: true },
        status: { type: String, enum: ['completed', 'failed', 'incomplete'], required: true },
        durationMs: { type: Number, default: null },
      }],
      default: [],
    },
    executionStartedAt: { type: Date, default: null },
    executionCompletedAt: { type: Date, default: null },
    repairAttempts: { type: Number, default: 0, min: 0 },
    recoveredAfterFailure: { type: Boolean, default: null },
    humanIntervention: { type: Boolean, default: null },
    estimatedCostUsd: { type: Number, default: null, min: 0 },
    errorMessage: { type: String, default: null },
    provider: { type: String, default: null },
    model: { type: String, default: null },
    maxSteps: { type: Number, default: 12 },
  },
  { timestamps: true }
);

codingSessionSchema.index({ orgId: 1, createdAt: -1 });

export const CodingSession =
  mongoose.models.CodingSession || mongoose.model('CodingSession', codingSessionSchema);
