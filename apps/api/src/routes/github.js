import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { GitHubInstallation, PullRequest, Repository, WebhookEvent, } from '../models/github.js';
import { enqueueWebhookEvent, isRedisReady, syncInstallationForOrg } from '../queues/githubQueue.js';
import { writeAuditLog } from '../services/audit.js';
import { isGitHubAppConfigured, verifyWebhookSignature } from '../services/github.js';
import { AppError, Errors } from '../utils/errors.js';
export const githubWebhookRouter = Router();
export const githubRouter = Router();
// --- Public HMAC-Verified GitHub Webhook Endpoint ---
githubWebhookRouter.post('/github', async (req, res, next) => {
    try {
        const secret = env.GITHUB_WEBHOOK_SECRET;
        if (!secret) {
            throw new AppError(503, 'WEBHOOK_NOT_CONFIGURED', 'GITHUB_WEBHOOK_SECRET is not set');
        }
        const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
        const signature = req.header('x-hub-signature-256');
        if (!verifyWebhookSignature(rawBody, signature, secret)) {
            throw Errors.unauthorized('Invalid GitHub webhook signature');
        }
        const deliveryId = req.header('x-github-delivery');
        const event = req.header('x-github-event') || 'unknown';
        if (!deliveryId) {
            throw Errors.badRequest('Missing x-github-delivery header');
        }
        const existing = await WebhookEvent.exists({ deliveryId });
        if (existing) {
            res.status(200).json({ ok: true, duplicate: true, deliveryId });
            return;
        }
        const payload = (req.body ?? {});
        const installationObj = payload.installation;
        const repoObj = payload.repository;
        const action = typeof payload.action === 'string' ? payload.action : undefined;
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
        const mode = await enqueueWebhookEvent({
            deliveryId,
            event,
            action,
            installationId: installationObj?.id,
            payload,
        });
        res.status(202).json({ ok: true, deliveryId, event, dispatch: mode });
    }
    catch (err) {
        next(err);
    }
});
// --- Authenticated, Tenant-Scoped GitHub Intelligence APIs ---
githubRouter.use(requireAuth, requireTenant);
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
                defaultInstallationId: env.GITHUB_INSTALLATION_ID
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
        const installationId = Number.isFinite(bodyInstallationId) && bodyInstallationId > 0
            ? bodyInstallationId
            : Number(env.GITHUB_INSTALLATION_ID);
        if (!installationId || !Number.isFinite(installationId)) {
            throw Errors.badRequest('Valid installationId is required to sync GitHub repositories');
        }
        const result = await syncInstallationForOrg(req.tenant.orgId, installationId);
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'github.sync',
            resourceType: 'github_installation',
            resourceId: String(installationId),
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
        const events = await WebhookEvent.find({
            $or: [{ orgId: req.tenant.orgId }, { orgId: null }],
        })
            .sort({ receivedAt: -1 })
            .limit(50)
            .lean();
        res.json({ data: events });
    }
    catch (err) {
        next(err);
    }
});
