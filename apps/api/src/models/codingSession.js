import mongoose from 'mongoose';

const toolStepSchema = new mongoose.Schema(
  {
    tool: { type: String, required: true },
    args: { type: mongoose.Schema.Types.Mixed, default: {} },
    resultSummary: { type: String, default: '' },
    status: { type: String, enum: ['ok', 'error', 'approval_required'], default: 'ok' },
    executedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const codingSessionSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    repoFullName: { type: String, required: true, trim: true },
    branchName: { type: String, default: null },
    taskPrompt: { type: String, required: true },
    status: {
      type: String,
      enum: ['planned', 'running', 'awaiting_approval', 'completed', 'failed'],
      default: 'planned',
    },
    plan: { type: Array, default: [] },
    proposedEdits: { type: Array, default: [] },
    summary: { type: String, default: '' },
    toolSteps: [toolStepSchema],
    approvalActionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AIActionRequest', default: null },
    provider: { type: String, default: null },
    model: { type: String, default: null },
    maxSteps: { type: Number, default: 12 },
  },
  { timestamps: true }
);

codingSessionSchema.index({ orgId: 1, createdAt: -1 });

export const CodingSession =
  mongoose.models.CodingSession || mongoose.model('CodingSession', codingSessionSchema);
