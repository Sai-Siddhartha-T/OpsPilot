import mongoose from 'mongoose';

const proceduralPolicySchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', default: null },
    originatingActionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AIActionRequest', default: null },
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    approvedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ruleText: { type: String, required: true, trim: true, maxlength: 500 },
    contextTags: [{ type: String, trim: true }],
    status: {
      type: String,
      enum: ['candidate', 'active', 'archived'],
      default: 'candidate',
    },
    version: { type: Number, default: 1 },
    reviewedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true }
);
proceduralPolicySchema.index({ orgId: 1, workspaceId: 1, status: 1, createdAt: -1 });
proceduralPolicySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ProceduralPolicy =
  mongoose.models.ProceduralPolicy || mongoose.model('ProceduralPolicy', proceduralPolicySchema);

/** Heuristic classifier checking whether a rejection note describes a reusable policy rule. */
export function isReusablePolicyNote(note) {
  if (!note || typeof note !== 'string') return false;
  const trimmed = note.trim();
  if (trimmed.length < 18) return false;
  return /\b(never|always|avoid|do not|don't|must|require|only|policy|rule|hotfix|migration)\b/i.test(
    trimmed
  );
}
