import mongoose from 'mongoose';

const knowledgeDocSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: String, default: null },
    docId: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    sourceType: {
      type: String,
      enum: ['doc', 'rfc', 'postmortem', 'runbook', 'github_pr', 'workitem'],
      default: 'doc',
    },
    sourceUrl: { type: String, default: null },
    chunksCount: { type: Number, default: 0 },
    embeddingProvider: { type: String, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
knowledgeDocSchema.index({ orgId: 1, createdAt: -1 });
knowledgeDocSchema.index({ orgId: 1, docId: 1 }, { unique: true });

export const KnowledgeDocument =
  mongoose.models.KnowledgeDocument || mongoose.model('KnowledgeDocument', knowledgeDocSchema);
