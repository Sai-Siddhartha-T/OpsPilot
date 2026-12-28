import mongoose, { Schema } from 'mongoose';
const installationSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', default: null },
    installationId: { type: Number, required: true },
    accountLogin: { type: String },
    accountType: { type: String },
    githubAccountId: { type: Number },
    installedByGithubUserId: { type: Number },
    installedByGithubLogin: { type: String },
    repositorySelection: { type: String, enum: ['all', 'selected', 'unknown'], default: 'unknown' },
    status: { type: String, enum: ['active', 'pending_approval', 'suspended', 'disconnected'], default: 'active' },
    lastSyncedAt: { type: Date },
}, { timestamps: true });
installationSchema.index({ orgId: 1, installationId: 1 }, { unique: true });
installationSchema.index({ installationId: 1 });
// DB-level guarantee: only one non-disconnected tenant can own a given GitHub installationId
installationSchema.index(
  { installationId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['active', 'pending_approval', 'suspended'] } }, name: 'uniq_active_installation' }
);
export const GitHubInstallation = mongoose.model('GitHubInstallation', installationSchema);
const repositorySchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    installationId: { type: Number, default: null, index: true },
    githubRepoId: { type: Number, required: true },
    fullName: { type: String, required: true },
    name: { type: String, required: true },
    owner: { type: String, required: true },
    isPrivate: { type: Boolean, default: false },
    defaultBranch: { type: String, default: 'main' },
    language: { type: String, default: null },
    description: { type: String, default: null },
    openIssuesCount: { type: Number, default: 0 },
    stars: { type: Number, default: 0 },
    htmlUrl: { type: String, required: true },
    lastSyncedAt: { type: Date, default: Date.now },
}, { timestamps: true });
repositorySchema.index({ orgId: 1, githubRepoId: 1 }, { unique: true });
repositorySchema.index({ orgId: 1, fullName: 1 });
repositorySchema.index({ orgId: 1, installationId: 1, fullName: 1 });
export const Repository = mongoose.model('Repository', repositorySchema);
const pullRequestSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    repositoryId: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    repoFullName: { type: String, required: true },
    githubPrId: { type: Number, required: true },
    number: { type: Number, required: true },
    title: { type: String, required: true },
    state: { type: String, enum: ['open', 'closed', 'merged'], default: 'open' },
    draft: { type: Boolean, default: false },
    authorLogin: { type: String, required: true },
    headBranch: { type: String, required: true },
    baseBranch: { type: String, required: true },
    htmlUrl: { type: String, required: true },
    checksStatus: {
        type: String,
        enum: ['pending', 'success', 'failure', 'unknown'],
        default: 'unknown',
    },
    mergedAt: { type: Date, default: null },
    updatedAtRemote: { type: Date, required: true },
}, { timestamps: true });
pullRequestSchema.index({ orgId: 1, repositoryId: 1, number: 1 }, { unique: true });
pullRequestSchema.index({ orgId: 1, state: 1, updatedAtRemote: -1 });
export const PullRequest = mongoose.model('PullRequest', pullRequestSchema);
const webhookEventSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    deliveryId: { type: String, required: true, unique: true, index: true },
    event: { type: String, required: true },
    action: { type: String },
    installationId: { type: Number, index: true },
    repositoryFullName: { type: String },
    status: {
        type: String,
        enum: ['received', 'queued', 'processed', 'failed'],
        default: 'received',
    },
    error: { type: String },
    payloadSummary: { type: Schema.Types.Mixed },
    receivedAt: { type: Date, default: Date.now },
    processedAt: { type: Date },
}, { timestamps: false });
webhookEventSchema.index({ orgId: 1, receivedAt: -1 });
export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
const commitSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    repositoryId: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    repoFullName: { type: String, required: true },
    sha: { type: String, required: true },
    parentShas: [{ type: String }],
    branch: { type: String, default: '' },
    message: { type: String, default: '' },
    authorName: { type: String, default: 'unknown' },
    authorEmail: { type: String, default: null },
    compareUrl: { type: String, default: null },
    htmlUrl: { type: String, default: null },
    committedAt: { type: Date, default: Date.now },
}, { timestamps: true });
commitSchema.index({ orgId: 1, repositoryId: 1, sha: 1 }, { unique: true });
commitSchema.index({ orgId: 1, committedAt: -1 });
export const Commit = mongoose.models.Commit || mongoose.model('Commit', commitSchema);

const oauthStateSchema = new Schema({
    state: { type: String, required: true, unique: true, index: true },
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', default: null },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
}, { timestamps: true });
oauthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const GitHubOAuthState = mongoose.models.GitHubOAuthState || mongoose.model('GitHubOAuthState', oauthStateSchema);
