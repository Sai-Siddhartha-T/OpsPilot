import mongoose from 'mongoose';

const cloudCostSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    provider: { type: String, enum: ['aws', 'gcp', 'azure', 'openai', 'gemini', 'other'], default: 'aws' },
    projectKey: { type: String, default: 'GLOBAL', uppercase: true, trim: true },
    resource: { type: String, required: true, trim: true },
    amountUsd: { type: Number, required: true, min: 0 },
    period: { type: String, required: true }, // e.g., 2026-12
    utilizationPct: { type: Number, default: 50, min: 0, max: 100 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
cloudCostSchema.index({ orgId: 1, period: -1 });

const meetingSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true },
    participantConsent: { type: Boolean, required: true },
    transcript: { type: String, required: true },
    summary: { type: String, default: '' },
    actionItems: [{ type: String }],
    decisions: [{ type: String }],
    adrDraft: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
meetingSchema.index({ orgId: 1, createdAt: -1 });

const apiKeySchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    prefix: { type: String, required: true },
    keyHash: { type: String, required: true, unique: true },
    scopes: [{ type: String }],
    lastUsedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
apiKeySchema.index({ orgId: 1, createdAt: -1 });

const governancePolicySchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, unique: true },
    dataRetentionDays: { type: Number, default: 365, min: 7, max: 3650 },
    requireHumanApprovalForAiWrites: { type: Boolean, default: true },
    allowedAiProviders: [{ type: String }],
    ssoEnabled: { type: Boolean, default: false },
    ssoProvider: { type: String, enum: ['none', 'oidc', 'saml'], default: 'none' },
    ssoIssuerUrl: { type: String, default: '' },
    scimEnabled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const CloudCostEntry =
  mongoose.models.CloudCostEntry || mongoose.model('CloudCostEntry', cloudCostSchema);
export const MeetingRecord =
  mongoose.models.MeetingRecord || mongoose.model('MeetingRecord', meetingSchema);
export const ScopedApiKey =
  mongoose.models.ScopedApiKey || mongoose.model('ScopedApiKey', apiKeySchema);
export const GovernancePolicy =
  mongoose.models.GovernancePolicy || mongoose.model('GovernancePolicy', governancePolicySchema);
