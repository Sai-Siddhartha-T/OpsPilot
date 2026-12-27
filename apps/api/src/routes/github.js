import crypto from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { safeRateLimitKeyGenerator } from '../middleware/clientIp.js';
import { Commit, GitHubInstallation, GitHubOAuthState, PullRequest, Repository, WebhookEvent, } from '../models/github.js';
import { enqueueWebhookEvent, isRedisReady, syncInstallationForOrg } from '../queues/githubQueue.js';
import { writeAuditLog } from '../services/audit.js';
import {
    exchangeOAuthCode,
    fetchAppMetadata,
    fetchAuthenticatedGitHubUser,
    fetchInstallationDetails,
    fetchUserInstallations,
    isGitHubAppConfigured,
    verifyUserCanAdministerInstallation,
    verifyWebhookSignature,
} from '../services/github.js';
import { AppError, Errors } from '../utils/errors.js';
export const githubWebhookRouter = Router();
export const githubCallbackRouter = Router();
export const githubRouter = Router();
export const ALLOWED_GITHUB_EVENTS = new Set([
    'ping',
    'push',
    'pull_request',
    'issues',
    'check_run',
    'workflow_run',
    'workflow_job',
    'installation',
    'installation_repositories',
]);

const DELIVERY_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;

const webhookRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: env.NODE_ENV === 'production' ? 120 : 1000,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: safeRateLimitKeyGenerator,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many webhook requests' } },
});

// --- Public HMAC-Verified GitHub Webhook Endpoint ---
githubWebhookRouter.post('/github', webhookRateLimiter, async (req, res, next) => {
    try {
        const secret = env.GITHUB_WEBHOOK_SECRET;
        if (!secret) {
            throw new AppError(503, 'WEBHOOK_NOT_CONFIGURED', 'GITHUB_WEBHOOK_SECRET is not set');
        }
        const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
        const signature = req.header('x-hub-signature-256');
        if (!verifyWebhookSignature(rawBody, signature, secret)) {
            logger.warn({ ip: req.ip, event: req.header('x-github-event') }, 'Rejected GitHub webhook with invalid signature');
            throw Errors.unauthorized('Invalid GitHub webhook signature');
        }
        const deliveryId = req.header('x-github-delivery');
        const event = (req.header('x-github-event') || 'unknown').toLowerCase();
        if (!deliveryId || !DELIVERY_ID_RE.test(deliveryId)) {
            throw Errors.badRequest('Missing or malformed x-github-delivery header');
        }
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            throw Errors.badRequest('Webhook payload must be a JSON object');
        }
        if (!ALLOWED_GITHUB_EVENTS.has(event)) {
            logger.info({ deliveryId, event }, 'Ignored unsupported GitHub webhook event');
            res.status(202).json({ ok: true, ignored: true, deliveryId, event });
            return;
        }
        const existing = await WebhookEvent.exists({ deliveryId });
        if (existing) {
            res.status(200).json({ ok: true, duplicate: true, deliveryId });
            return;
        }
        const payload = req.body;
        const installationObj = payload.installation;
        const repoObj = payload.repository;
        const action = typeof payload.action === 'string' ? payload.action : undefined;
        try {
            await WebhookEvent.create({
                deliveryId,
                event,
                action,
                installationId: installationObj?.id,
                repositoryFullName: repoObj?.full_name,
                status: 'received',
                payloadSummary: {
                    sender: payload.sender?.login,
                    action,
                },
            });
        } catch (createErr) {
            if (createErr?.code === 11000) {
                res.status(200).json({ ok: true, duplicate: true, deliveryId });
                return;
            }
            throw createErr;
        }
        let mode;
        try {
            mode = await enqueueWebhookEvent({
                deliveryId,
                event,
                action,
                installationId: installationObj?.id,
                payload,
            });
        } catch (queueErr) {
            await WebhookEvent.updateOne(
                { deliveryId, status: 'received' },
                { $set: { status: 'failed', error: queueErr?.message || 'Queue enqueue failed', processedAt: new Date() } }
            ).catch(() => {});
            throw queueErr;
        }
        res.status(202).json({ ok: true, deliveryId, event, dispatch: mode });
    }
    catch (err) {
        next(err);
    }
});
// --- Public OAuth / Installation Callback Handler (CSRF state + GitHub identity verified) ---
function redirectToGitHubPage(res, status, extra = {}) {
    const base = (env.WEB_URL || 'http://localhost:5173').replace(/\/$/, '');
    const params = new URLSearchParams({ github_status: status, ...extra });
    res.redirect(302, `${base}/github?${params.toString()}`);
}

githubCallbackRouter.get('/callback', async (req, res) => {
    try {
        const state = typeof req.query.state === 'string' ? req.query.state : '';
        const setupAction = typeof req.query.setup_action === 'string' ? req.query.setup_action : '';
        const code = typeof req.query.code === 'string' ? req.query.code : '';
        const rawInstallationId = req.query.installation_id;

        if (!state || state.length < 32) {
            redirectToGitHubPage(res, 'error', { reason: 'invalid_state' });
            return;
        }

        // Atomic single-use state consumption prevents CSRF & replay attacks
        const stateDoc = await GitHubOAuthState.findOneAndUpdate(
            { state, usedAt: null, expiresAt: { $gt: new Date() } },
            { $set: { usedAt: new Date() } },
            { returnDocument: 'after' }
        ).lean();

        if (!stateDoc) {
            redirectToGitHubPage(res, 'error', { reason: 'state_invalid_or_expired' });
            return;
        }

        // Organization admin approval pending flow
        if (setupAction === 'request') {
            const pendingId = Number(rawInstallationId);
            if (Number.isFinite(pendingId) && pendingId > 0) {
                const conflict = await GitHubInstallation.findOne({
                    installationId: pendingId,
                    orgId: { $ne: stateDoc.orgId },
                    status: { $ne: 'disconnected' },
                }).lean();
                if (!conflict) {
                    await GitHubInstallation.findOneAndUpdate(
                        { orgId: stateDoc.orgId, installationId: pendingId },
                        {
                            $set: {
                                workspaceId: stateDoc.workspaceId || null,
                                status: 'pending_approval',
                            },
                        },
                        { upsert: true }
                    );
                }
            }
            await writeAuditLog({
                orgId: stateDoc.orgId,
                actorType: 'user',
                actorId: stateDoc.userId,
                action: 'github.installation.pending_approval',
                resourceType: 'github_installation',
                resourceId: String(rawInstallationId || 'pending'),
                traceId: req.requestId,
                ip: req.ip,
            });
            redirectToGitHubPage(res, 'pending_approval');
            return;
        }

        const installationId = Number(rawInstallationId);
        if (!Number.isFinite(installationId) || installationId <= 0 || !Number.isInteger(installationId)) {
            redirectToGitHubPage(res, 'error', { reason: 'invalid_installation_id' });
            return;
        }
        if (!code) {
            redirectToGitHubPage(res, 'error', { reason: 'missing_oauth_code' });
            return;
        }

        // Verify installing user identity & relationship via GitHub OAuth + App JWT
        const userAccessToken = await exchangeOAuthCode(code);
        const [ghUser, userInstallations, installationDetails] = await Promise.all([
            fetchAuthenticatedGitHubUser(userAccessToken),
            fetchUserInstallations(userAccessToken),
            fetchInstallationDetails(installationId),
        ]);

        const userHasAccess = userInstallations.some((inst) => Number(inst.id) === installationId);
        if (!userHasAccess) {
            redirectToGitHubPage(res, 'error', { reason: 'installation_not_authorized_for_user' });
            return;
        }

        const canAdminister = await verifyUserCanAdministerInstallation(userAccessToken, installationDetails);
        if (!canAdminister) {
            redirectToGitHubPage(res, 'error', { reason: 'insufficient_github_privileges' });
            return;
        }

        // Strict cross-tenant conflict protection — never silently transfer installations
        const existingOtherTenant = await GitHubInstallation.findOne({
            installationId,
            orgId: { $ne: stateDoc.orgId },
            status: { $ne: 'disconnected' },
        }).lean();
        if (existingOtherTenant) {
            redirectToGitHubPage(res, 'error', { reason: 'installation_already_linked' });
            return;
        }

        const nextStatus = installationDetails.suspended_at ? 'suspended' : 'active';
        await GitHubInstallation.findOneAndUpdate(
            { orgId: stateDoc.orgId, installationId },
            {
                $set: {
                    workspaceId: stateDoc.workspaceId || null,
                    accountLogin: installationDetails.account?.login,
                    accountType: installationDetails.account?.type,
                    githubAccountId: installationDetails.account?.id,
                    installedByGithubUserId: ghUser?.id,
                    installedByGithubLogin: ghUser?.login,
                    repositorySelection: installationDetails.repository_selection || 'unknown',
                    status: nextStatus,
                },
            },
            { upsert: true, returnDocument: 'after' }
        );

        await writeAuditLog({
            orgId: stateDoc.orgId,
            actorType: 'user',
            actorId: stateDoc.userId,
            action: 'github.installation.connected',
            resourceType: 'github_installation',
            resourceId: String(installationId),
            traceId: req.requestId,
            metadata: {
                accountLogin: installationDetails.account?.login,
                accountType: installationDetails.account?.type,
                installedBy: ghUser?.login,
                status: nextStatus,
            },
            ip: req.ip,
        });

        // Automatic repository synchronization (handles partial sync failure gracefully)
        if (nextStatus === 'active') {
            try {
                await syncInstallationForOrg(stateDoc.orgId, installationId);
            }
            catch {
                redirectToGitHubPage(res, 'sync_partial', { installation_id: String(installationId) });
                return;
            }
        }

        redirectToGitHubPage(res, nextStatus === 'suspended' ? 'suspended' : 'connected', {
            installation_id: String(installationId),
        });
    }
    catch {
        redirectToGitHubPage(res, 'error', { reason: 'verification_failed' });
    }
});

// --- Authenticated, Tenant-Scoped GitHub Intelligence APIs ---
githubRouter.use(requireAuth, requireTenant);

githubRouter.post('/connect', requirePermission('github:manage'), async (req, res, next) => {
    try {
        if (!isGitHubAppConfigured()) {
            throw new AppError(503, 'GITHUB_NOT_CONFIGURED', 'GitHub App ID or private key PEM file is not configured');
        }
        let slug = (env.GITHUB_APP_SLUG || '').trim();
        if (!slug) {
            const appMeta = await fetchAppMetadata();
            slug = String(appMeta?.slug || '').trim();
        }
        if (!slug) {
            throw new AppError(503, 'GITHUB_APP_SLUG_MISSING', 'Unable to determine GitHub App slug');
        }

        const state = crypto.randomBytes(32).toString('hex');
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await GitHubOAuthState.create({
            state,
            orgId: req.tenant.orgId,
            userId: req.auth.userId,
            workspaceId: req.body?.workspaceId || null,
            expiresAt,
            usedAt: null,
        });

        const installUrl = `https://github.com/apps/${encodeURIComponent(slug)}/installations/new?state=${encodeURIComponent(state)}`;
        res.status(201).json({ data: { installUrl, stateExpiresAt: expiresAt.toISOString() } });
    }
    catch (err) {
        next(err);
    }
});

githubRouter.get('/installations', requirePermission('github:read'), async (req, res, next) => {
    try {
        const installations = await GitHubInstallation.find({ orgId: req.tenant.orgId })
            .sort({ updatedAt: -1 })
            .lean();
        res.json({ data: installations });
    }
    catch (err) {
        next(err);
    }
});
githubRouter.get('/status', requirePermission('github:read'), async (req, res, next) => {
    try {
        const installations = await GitHubInstallation.find({ orgId: req.tenant.orgId }).lean();
        const repoCount = await Repository.countDocuments({ orgId: req.tenant.orgId });
        const openPrCount = await PullRequest.countDocuments({
            orgId: req.tenant.orgId,
            state: 'open',
        });
        res.json({
            data: {
                appConfigured: isGitHubAppConfigured(),
                webhookSecretConfigured: Boolean(env.GITHUB_WEBHOOK_SECRET),
                defaultInstallationId:
                    env.NODE_ENV !== 'production' && env.GITHUB_INSTALLATION_ID
                        ? Number(env.GITHUB_INSTALLATION_ID)
                        : null,
                redisReady: isRedisReady(),
                installations,
                repoCount,
                openPrCount,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
githubRouter.post('/sync', requirePermission('github:manage'), async (req, res, next) => {
    try {
        if (!isGitHubAppConfigured()) {
            throw new AppError(503, 'GITHUB_NOT_CONFIGURED', 'GitHub App ID or private key PEM file is not configured');
        }
        const bodyInstallationId = Number(req.body?.installationId);
        let installationIds = [];
        if (req.body?.installationId !== undefined) {
            if (!Number.isInteger(bodyInstallationId) || bodyInstallationId <= 0) {
                throw Errors.badRequest('installationId must be a positive integer');
            }
            // Strict ownership check prevents cross-tenant installation IDOR
            const owned = await GitHubInstallation.findOne({
                orgId: req.tenant.orgId,
                installationId: bodyInstallationId,
                status: 'active',
            }).lean();
            if (!owned) {
                throw Errors.forbidden('Installation does not belong to this organization or is not active');
            }
            installationIds = [owned.installationId];
        } else {
            const activeInsts = await GitHubInstallation.find({ orgId: req.tenant.orgId, status: 'active' }).lean();
            installationIds = activeInsts.map((i) => i.installationId);
            if (installationIds.length === 0 && env.NODE_ENV !== 'production' && env.GITHUB_INSTALLATION_ID) {
                installationIds = [Number(env.GITHUB_INSTALLATION_ID)];
            }
        }
        if (installationIds.length === 0) {
            throw Errors.badRequest('No active GitHub App installation found. Click Connect GitHub first.');
        }
        let reposSynced = 0;
        let prsSynced = 0;
        for (const id of installationIds) {
            const r = await syncInstallationForOrg(req.tenant.orgId, id);
            reposSynced += r.reposSynced;
            prsSynced += r.prsSynced;
        }
        const result = { reposSynced, prsSynced, installationsSynced: installationIds.length };
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'github.sync',
            resourceType: 'github_installation',
            resourceId: installationIds.join(','),
            traceId: req.requestId,
            metadata: result,
            ip: req.ip,
        });
        res.json({ data: result });
    }
    catch (err) {
        next(err);
    }
});
githubRouter.get('/repositories', requirePermission('github:read'), async (req, res, next) => {
    try {
        const repos = await Repository.find({ orgId: req.tenant.orgId })
            .sort({ lastSyncedAt: -1 })
            .lean();
        res.json({ data: repos });
    }
    catch (err) {
        next(err);
    }
});
githubRouter.get('/pull-requests', requirePermission('github:read'), async (req, res, next) => {
    try {
        const filter = { orgId: req.tenant.orgId };
        if (req.query.state)
            filter.state = req.query.state;
        const prs = await PullRequest.find(filter)
            .sort({ updatedAtRemote: -1 })
            .limit(100)
            .lean();
        res.json({ data: prs });
    }
    catch (err) {
        next(err);
    }
});
githubRouter.get('/webhooks', requirePermission('github:read'), async (req, res, next) => {
    try {
        // Strict tenant isolation — never expose unassigned (orgId: null) webhook events across tenants
        const events = await WebhookEvent.find({ orgId: req.tenant.orgId })
            .sort({ receivedAt: -1 })
            .limit(50)
            .lean();
        res.json({ data: events });
    }
    catch (err) {
        next(err);
    }
});

// --- Self-Service Multi-Tenant Installation Onboarding ---
githubRouter.post('/installations/link', requirePermission('github:manage'), async (req, res, next) => {
    try {
        if (env.NODE_ENV === 'production') {
            throw Errors.forbidden('Manual installation linking is disabled in production; use the verified OAuth Connect GitHub flow.');
        }
        const installationId = Number(req.body?.installationId);
        if (!Number.isInteger(installationId) || installationId <= 0) {
            throw Errors.badRequest('Valid positive integer installationId is required');
        }
        const existingOtherTenant = await GitHubInstallation.findOne({
            installationId,
            orgId: { $ne: req.tenant.orgId },
            status: { $ne: 'disconnected' },
        }).lean();
        if (existingOtherTenant) {
            throw Errors.conflict('This GitHub App installation is already linked to another organization');
        }

        const installation = await GitHubInstallation.findOneAndUpdate(
            { orgId: req.tenant.orgId, installationId },
            {
                $set: {
                    workspaceId: req.body?.workspaceId || null,
                    accountLogin: req.body?.accountLogin || undefined,
                    accountType: req.body?.accountType || undefined,
                    repositorySelection: req.body?.repositorySelection || 'unknown',
                    status: 'active',
                },
            },
            { upsert: true, returnDocument: 'after' }
        );

        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'github.installation.linked',
            resourceType: 'github_installation',
            resourceId: String(installationId),
            traceId: req.requestId,
            metadata: { workspaceId: req.body?.workspaceId || null },
            ip: req.ip,
        });
        res.status(201).json({ data: installation });
    }
    catch (err) {
        next(err);
    }
});

githubRouter.delete('/installations/:installationId', requirePermission('github:manage'), async (req, res, next) => {
    try {
        const installationId = Number(req.params.installationId);
        const installation = await GitHubInstallation.findOneAndUpdate(
            { orgId: req.tenant.orgId, installationId },
            { $set: { status: 'disconnected' } },
            { returnDocument: 'after' }
        );
        if (!installation) {
            throw Errors.notFound('GitHub installation');
        }
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'github.installation.disconnected',
            resourceType: 'github_installation',
            resourceId: String(installationId),
            traceId: req.requestId,
            ip: req.ip,
        });
        res.json({ data: installation });
    }
    catch (err) {
        next(err);
    }
});

githubRouter.get('/commits', requirePermission('github:read'), async (req, res, next) => {
    try {
        const filter = { orgId: req.tenant.orgId };
        if (req.query.repositoryId) filter.repositoryId = req.query.repositoryId;
        if (req.query.branch) filter.branch = req.query.branch;
        const commits = await Commit.find(filter)
            .sort({ committedAt: -1 })
            .limit(100)
            .lean();
        res.json({ data: commits });
    }
    catch (err) {
        next(err);
    }
});
