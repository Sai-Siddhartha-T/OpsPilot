import mongoose, { Schema } from 'mongoose';
import { ROLES } from '@opspilot/shared';
const userSchema = new Schema({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, select: false },
    name: { type: String, required: true, trim: true },
    avatarUrl: { type: String },
    githubId: { type: String, sparse: true, unique: true },
    githubLogin: { type: String },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
}, { timestamps: true });
export const User = mongoose.model('User', userSchema);
const refreshTokenSchema = new Schema({
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null, index: true },
    familyId: { type: String, default: null, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    revokedAt: { type: Date, default: null },
    replacedByHash: { type: String },
    userAgent: { type: String },
    ip: { type: String },
}, { timestamps: { createdAt: true, updatedAt: false } });
export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);
const organizationSchema = new Schema({
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plan: { type: String, enum: ['free', 'pro', 'enterprise'], default: 'free' },
    settings: {
        defaultLlmProvider: {
            type: String,
            enum: ['gemini', 'openai', 'anthropic', 'ollama'],
            default: 'gemini',
        },
        requireApprovalForAiWrites: { type: Boolean, default: true },
    },
}, { timestamps: true });
export const Organization = mongoose.model('Organization', organizationSchema);
const membershipSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true, default: 'developer' },
    status: { type: String, enum: ['active', 'invited', 'suspended'], default: 'active' },
}, { timestamps: true });
membershipSchema.index({ orgId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1, status: 1 });
export const Membership = mongoose.model('Membership', membershipSchema);
const workspaceSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
workspaceSchema.index({ orgId: 1, slug: 1 }, { unique: true });
export const Workspace = mongoose.model('Workspace', workspaceSchema);
const teamSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    leadUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    memberUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
}, { timestamps: true });
teamSchema.index({ orgId: 1, workspaceId: 1, name: 1 }, { unique: true });
export const Team = mongoose.model('Team', teamSchema);
const auditLogSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    actorType: { type: String, enum: ['user', 'agent', 'system'], required: true },
    actorId: { type: String, required: true },
    action: { type: String, required: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, required: true },
    traceId: { type: String },
    metadata: { type: Schema.Types.Mixed },
    ip: { type: String },
}, { timestamps: { createdAt: true, updatedAt: false } });
auditLogSchema.index({ orgId: 1, createdAt: -1 });
auditLogSchema.index({ orgId: 1, resourceType: 1, resourceId: 1 });
export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
