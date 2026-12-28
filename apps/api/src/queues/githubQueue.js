import mongoose from 'mongoose';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Commit, GitHubInstallation, PullRequest, Repository, WebhookEvent, } from '../models/github.js';
import { Organization } from '../models/identity.js';
import { emitToRoom } from '../realtime/socket.js';
import { AIActionRequest } from '../models/ai.js';
import { Alert } from '../models/sre.js';
import { fetchInstallationRepositories, fetchRepositoryPullRequests, } from '../services/github.js';
import { computePayloadHash } from '../utils/hash.js';
let queueRedisConnection = null;
let workerRedisConnection = null;
let githubQueue = null;
let githubWorker = null;
let redisReady = false;
export function isRedisReady() {
    return redisReady;
}
export async function processWebhookEvent(jobData, options = {}) {
    const { deliveryId, event, action, installationId, payload } = jobData;
    if (mongoose.connection.readyState !== 1) {
        return;
    }
    const installation = installationId
        ? await GitHubInstallation.findOne({ installationId }).lean()
        : null;
    const orgId = installation?.orgId ?? null;
    try {
        if (orgId && event === 'pull_request' && payload.pull_request && payload.repository) {
            const repo = payload.repository;
            const pr = payload.pull_request;
            const head = pr.head;
            const base = pr.base;
            const user = pr.user;
            const ownerObj = repo.owner;
            const savedRepo = await Repository.findOneAndUpdate({ orgId, githubRepoId: Number(repo.id) }, {
                $set: {
                    installationId: Number(installationId),
                    fullName: String(repo.full_name),
                    name: String(repo.name),
                    owner: String(ownerObj?.login ?? ''),
                    isPrivate: Boolean(repo.private),
                    defaultBranch: String(repo.default_branch ?? 'main'),
                    htmlUrl: String(repo.html_url ?? ''),
                    lastSyncedAt: new Date(),
                },
            }, { upsert: true, returnDocument: 'after' });
            const mergedAt = pr.merged_at ? new Date(String(pr.merged_at)) : null;
            const state = mergedAt ? 'merged' : pr.state === 'closed' ? 'closed' : 'open';
            const savedPr = await PullRequest.findOneAndUpdate({ orgId, repositoryId: savedRepo._id, number: Number(pr.number) }, {
                $set: {
                    repoFullName: savedRepo.fullName,
                    githubPrId: Number(pr.id),
                    title: String(pr.title),
                    state,
                    draft: Boolean(pr.draft),
                    authorLogin: String(user?.login ?? 'unknown'),
                    headBranch: String(head?.ref ?? ''),
                    baseBranch: String(base?.ref ?? ''),
                    htmlUrl: String(pr.html_url ?? ''),
                    mergedAt,
                    updatedAtRemote: pr.updated_at ? new Date(String(pr.updated_at)) : new Date(),
                },
            }, { upsert: true, returnDocument: 'after' });
            emitToRoom(`org:${orgId}`, SOCKET_EVENTS.GITHUB_PR_UPDATED, savedPr);
        }
        else if (orgId && event === 'push' && payload.repository) {
            const repo = payload.repository;
            const savedRepo = await Repository.findOneAndUpdate(
                { orgId, githubRepoId: Number(repo.id) },
                {
                    $set: {
                        installationId: Number(installationId),
                        fullName: String(repo.full_name),
                        name: String(repo.name),
                        owner: String(repo.owner?.login ?? repo.owner?.name ?? ''),
                        isPrivate: Boolean(repo.private),
                        defaultBranch: String(repo.default_branch ?? 'main'),
                        htmlUrl: String(repo.html_url ?? ''),
                        lastSyncedAt: new Date(),
                    },
                },
                { upsert: true, returnDocument: 'after' }
            );
            const branch = String(payload.ref || '').replace(/^refs\/heads\//, '');
            const commits = Array.isArray(payload.commits) ? payload.commits : [];
            for (const c of commits) {
                const sha = String(c.id || c.sha || '');
                if (!sha) continue;
                await Commit.findOneAndUpdate(
                    { orgId, repositoryId: savedRepo._id, sha },
                    {
                        $set: {
                            repoFullName: savedRepo.fullName,
                            branch,
                            message: String(c.message || ''),
                            authorName: String(c.author?.name || c.author?.username || 'unknown'),
                            authorEmail: c.author?.email ? String(c.author.email) : null,
                            compareUrl: payload.compare ? String(payload.compare) : null,
                            htmlUrl: c.url ? String(c.url) : null,
                            parentShas: Array.isArray(c.parents) ? c.parents.map(String) : [],
                            committedAt: c.timestamp ? new Date(String(c.timestamp)) : new Date(),
                        },
                    },
                    { upsert: true }
                );
            }
            // Intentionally NO expensive AI investigation on normal pushes
        }
        else if (orgId && event === 'installation' && installationId) {
            const nextStatus =
                action === 'deleted'
                    ? 'disconnected'
                    : action === 'suspend'
                        ? 'suspended'
                        : 'active';
            await GitHubInstallation.findOneAndUpdate(
                { orgId, installationId },
                {
                    $set: {
                        status: nextStatus,
                        repositorySelection: payload.installation?.repository_selection || 'unknown',
                        accountLogin: payload.installation?.account?.login || undefined,
                        accountType: payload.installation?.account?.type || undefined,
                    },
                }
            );
        }
        else if (orgId && event === 'installation_repositories') {
            const added = Array.isArray(payload.repositories_added) ? payload.repositories_added : [];
            const removed = Array.isArray(payload.repositories_removed) ? payload.repositories_removed : [];
            for (const r of added) {
                await Repository.findOneAndUpdate(
                    { orgId, githubRepoId: Number(r.id) },
                    {
                        $set: {
                            installationId: Number(installationId),
                            fullName: String(r.full_name),
                            name: String(r.name),
                            owner: String(String(r.full_name || '').split('/')[0] || ''),
                            isPrivate: Boolean(r.private),
                            htmlUrl: `https://github.com/${r.full_name}`,
                            lastSyncedAt: new Date(),
                        },
                    },
                    { upsert: true }
                );
            }
            if (removed.length > 0) {
                await Repository.deleteMany({
                    orgId,
                    githubRepoId: { $in: removed.map((r) => Number(r.id)) },
                });
            }
        }
        else if (
            orgId &&
            (event === 'workflow_run' || event === 'check_run' || event === 'check_suite') &&
            payload.repository
        ) {
            const repoFullName = String(payload.repository.full_name || 'unknown/repo');
            const record = payload.workflow_run || payload.check_run || payload.check_suite || {};
            const conclusion = String(record.conclusion || '').toLowerCase();
            const isFailure = ['failure', 'timed_out', 'startup_failure', 'action_required'].includes(conclusion);

            if (isFailure) {
                const name = String(record.name || event);
                const headSha = String(record.head_sha || 'unknown').slice(0, 12);
                const branch = String(record.head_branch || '');
                const fingerprint = `gh-ci:${repoFullName}:${name}:${headSha}`;
                const relatedPr = branch
                    ? await PullRequest.findOne({ orgId, repoFullName, headBranch: branch, state: 'open' }).lean()
                    : null;

                const alert = await Alert.findOneAndUpdate(
                    { orgId, fingerprint },
                    {
                        $set: {
                            serviceName: repoFullName,
                            severity: 'critical',
                            message: `${event} "${name}" ended with ${conclusion}${branch ? ` on ${branch}` : ''} (${headSha})`,
                            status: 'firing',
                            lastSeenAt: new Date(),
                        },
                        $inc: { occurrences: 1 },
                    },
                    { upsert: true, returnDocument: 'after' }
                );

                // Create HITL remediation proposal ONLY on first occurrence (no duplicate proposals on retry)
                if (alert.occurrences === 1) {
                    const proposalPayload = {
                        source: `github:${event}`,
                        repoFullName,
                        workflowName: name,
                        branch,
                        headSha,
                        conclusion,
                        prNumber: relatedPr?.number || null,
                        htmlUrl: record.html_url || null,
                        mode: 'observe_and_recommend',
                    };
                    const orgDoc = await Organization.findById(orgId).select('ownerId').lean();
                    const proposal = await AIActionRequest.create({
                        orgId,
                        requestedByUserId: orgDoc?.ownerId || orgId,
                        requestedByAgent: 'devops',
                        actionType: 'incident.remediation_proposal',
                        riskLevel: 'high',
                        title: `Investigate failed ${event}: ${name} (${repoFullName})`,
                        rationale: `GitHub ${event} concluded with "${conclusion}" at commit ${headSha}${relatedPr ? ` (PR #${relatedPr.number})` : ''}. Awaiting human approval before creating any fix branch or PR.`,
                        targetResource: `repo:${repoFullName}`,
                        payload: proposalPayload,
                        payloadVersion: 1,
                        payloadHash: computePayloadHash(proposalPayload),
                        status: 'pending_approval',
                    });
                    emitToRoom(`org:${orgId}`, SOCKET_EVENTS.AI_APPROVAL_REQUESTED, proposal);
                    emitToRoom(`org:${orgId}`, SOCKET_EVENTS.AI_ACTION_REQUESTED, proposal);
                }
            }
        }
        const isTenantScopedEvent = event !== 'ping';
        if (isTenantScopedEvent && !orgId) {
            const reason = installationId
                ? `No active organization linked for GitHub installation ${installationId}`
                : `Missing installationId for tenant-scoped GitHub event "${event}"`;
            await WebhookEvent.updateOne(
                { deliveryId },
                { $set: { orgId: null, status: 'failed', error: reason, processedAt: new Date() } }
            );
            logger.warn({ deliveryId, event, installationId }, reason);
            return;
        }
        await WebhookEvent.updateOne({ deliveryId }, { $set: { orgId, status: 'processed', processedAt: new Date() } });
        if (orgId) {
            emitToRoom(`org:${orgId}`, SOCKET_EVENTS.GITHUB_WEBHOOK_RECEIVED, {
                deliveryId,
                event,
                action,
                status: 'processed',
            });
        }
    }
    catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown processing error';
        if (mongoose.connection.readyState === 1) {
            await WebhookEvent.updateOne(
                { deliveryId },
                { $set: { orgId, status: 'failed', error: message, processedAt: new Date() } }
            ).catch(() => {});
        }
        logger.error({ err, deliveryId, event }, 'Failed to process GitHub webhook event');
        // Rethrow inside BullMQ worker so configured attempts/backoff retries actually execute
        if (options.rethrowOnError) {
            throw err;
        }
    }
}
export async function syncInstallationForOrg(orgId, installationId) {
    const repos = await fetchInstallationRepositories(installationId);
    let prsSynced = 0;
    for (const r of repos) {
        const savedRepo = await Repository.findOneAndUpdate({ orgId, githubRepoId: r.id }, {
            $set: {
                installationId: Number(installationId),
                fullName: r.full_name,
                name: r.name,
                owner: r.owner.login,
                isPrivate: r.private,
                defaultBranch: r.default_branch,
                language: r.language,
                description: r.description,
                openIssuesCount: r.open_issues_count,
                stars: r.stargazers_count,
                htmlUrl: r.html_url,
                lastSyncedAt: new Date(),
            },
        }, { upsert: true, returnDocument: 'after' });
        const prs = await fetchRepositoryPullRequests(installationId, r.owner.login, r.name);
        for (const pr of prs) {
            const mergedAt = pr.merged_at ? new Date(pr.merged_at) : null;
            const state = mergedAt ? 'merged' : pr.state === 'closed' ? 'closed' : 'open';
            await PullRequest.findOneAndUpdate({ orgId, repositoryId: savedRepo._id, number: pr.number }, {
                $set: {
                    repoFullName: r.full_name,
                    githubPrId: pr.id,
                    title: pr.title,
                    state,
                    draft: pr.draft,
                    authorLogin: pr.user?.login ?? 'unknown',
                    headBranch: pr.head.ref,
                    baseBranch: pr.base.ref,
                    htmlUrl: pr.html_url,
                    mergedAt,
                    updatedAtRemote: new Date(pr.updated_at),
                },
            }, { upsert: true });
            prsSynced += 1;
        }
    }
    await GitHubInstallation.findOneAndUpdate({ orgId, installationId }, { $set: { status: 'active', lastSyncedAt: new Date() } }, { upsert: true });
    emitToRoom(`org:${orgId}`, SOCKET_EVENTS.GITHUB_SYNCED, {
        reposSynced: repos.length,
        prsSynced,
    });
    return { reposSynced: repos.length, prsSynced };
}
export async function initGitHubQueue() {
    if (env.NODE_ENV === 'test')
        return;
    try {
        const redisOpts = {
            maxRetriesPerRequest: null,
            lazyConnect: true,
            retryStrategy: (times) => (times > 3 ? null : Math.min(times * 500, 2000)),
        };
        queueRedisConnection = new Redis(env.REDIS_URL, redisOpts);
        workerRedisConnection = new Redis(env.REDIS_URL, redisOpts);
        queueRedisConnection.on('ready', () => {
            redisReady = true;
            logger.info('Redis connected for BullMQ queue');
        });
        queueRedisConnection.on('error', (err) => {
            redisReady = false;
            logger.warn({ err: err.message }, 'Redis queue unavailable — webhook jobs will run inline');
        });
        workerRedisConnection.on('error', (err) => {
            logger.warn({ err: err.message }, 'Redis worker connection error');
        });
        await Promise.all([queueRedisConnection.connect(), workerRedisConnection.connect()]);
        githubQueue = new Queue('github-events', {
            connection: queueRedisConnection,
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 2000 },
                removeOnComplete: 100,
                removeOnFail: 200,
            },
        });
        githubWorker = new Worker('github-events', async (job) => {
            await processWebhookEvent(job.data, { rethrowOnError: true });
        }, { connection: workerRedisConnection, concurrency: 5 });
    }
    catch (err) {
        redisReady = false;
        logger.warn({ err: err instanceof Error ? err.message : err }, 'BullMQ initialization skipped (Redis not running)');
    }
}
export async function enqueueWebhookEvent(job) {
    if (githubQueue && redisReady) {
        await githubQueue.add(job.event, job);
        // Only transition received -> queued so fast workers are never clobbered back to queued
        await WebhookEvent.updateOne(
            { deliveryId: job.deliveryId, status: 'received' },
            { $set: { status: 'queued' } }
        );
        return 'queued';
    }
    // Resilient fallback when Redis is not running locally
    setImmediate(() => {
        void processWebhookEvent(job).catch((err) => {
            logger.warn({ err: err?.message, deliveryId: job.deliveryId }, 'Inline webhook fallback skipped');
        });
    });
    return 'inline';
}
export async function closeGitHubQueue() {
    await githubWorker?.close();
    await githubQueue?.close();
    await Promise.allSettled([
        queueRedisConnection?.quit(),
        workerRedisConnection?.quit(),
    ]);
    githubWorker = null;
    githubQueue = null;
    queueRedisConnection = null;
    workerRedisConnection = null;
    redisReady = false;
}
