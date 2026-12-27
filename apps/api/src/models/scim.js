import mongoose from 'mongoose';

const scimTokenSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    prefix: { type: String, required: true },
    tokenHash: { type: String, required: true, unique: true },
    revokedAt: { type: Date, default: null },
    lastUsedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
scimTokenSchema.index({ orgId: 1, createdAt: -1 });

const scimGroupSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    displayName: { type: String, required: true, trim: true },
    externalId: { type: String, default: null, trim: true },
    // Least-privilege guardrail: SCIM groups may never auto-grant 'owner'
    mappedRole: {
      type: String,
      enum: ['viewer', 'developer', 'pm', 'admin'],
      default: 'viewer',
    },
    memberIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);
scimGroupSchema.index({ orgId: 1, displayName: 1 }, { unique: true });

const ssoAuthStateSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    state: { type: String, required: true, unique: true },
    nonce: { type: String, required: true },
    codeVerifier: { type: String, required: true },
    usedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);
ssoAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ScimToken =
  mongoose.models.ScimToken || mongoose.model('ScimToken', scimTokenSchema);
export const ScimGroup =
  mongoose.models.ScimGroup || mongoose.model('ScimGroup', scimGroupSchema);
export const SsoAuthState =
  mongoose.models.SsoAuthState || mongoose.model('SsoAuthState', ssoAuthStateSchema);
