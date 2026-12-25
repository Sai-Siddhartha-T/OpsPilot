import crypto from 'node:crypto';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { GitHubInstallation, WebhookEvent } from './models/github.js';
import { AIActionRequest } from './routes/ai.js';
import { Alert } from './routes/sre.js';
import { processWebhookEvent } from './queues/githubQueue.js';
function sign(raw, secret) {
    return 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
}
describe('OpsPilot API — Phase 3 (GitHub Webhooks & Idempotency)', () => {
    const app = createApp();
    const originalSecret = env.GITHUB_WEBHOOK_SECRET;
    beforeAll(async () => {
        await connectIsolatedTestDb('github');
        env.GITHUB_WEBHOOK_SECRET = 'test-webhook-secret-12345';
    });
    afterAll(async () => {
        env.GITHUB_WEBHOOK_SECRET = originalSecret;
        await disconnectIsolatedTestDb();
    });
    it('rejects invalid or missing HMAC signatures with 401', async () => {
        const res = await request(app)
            .post('/api/v1/webhooks/github')
            .set('x-github-event', 'ping')
            .set('x-github-delivery', 'del-bad-1')
            .set('x-hub-signature-256', 'sha256=deadbeef')
            .send({ zen: 'Keep it logically awesome.' });
        expect(res.status).toBe(401);
    });
    it('accepts valid signed webhook and deduplicates repeat deliveryId', async () => {
        const payload = { action: 'opened', repository: { full_name: 'acme/opspilot' } };
        const raw = JSON.stringify(payload);
        const sig = sign(raw, env.GITHUB_WEBHOOK_SECRET);
        const first = await request(app)
            .post('/api/v1/webhooks/github')
            .set('Content-Type', 'application/json')
            .set('x-github-event', 'pull_request')
            .set('x-github-delivery', 'del-unique-001')
            .set('x-hub-signature-256', sig)
            .send(raw);
        expect(first.status).toBe(202);
        expect(first.body.ok).toBe(true);
        const dup = await request(app)
            .post('/api/v1/webhooks/github')
            .set('Content-Type', 'application/json')
            .set('x-github-event', 'pull_request')
            .set('x-github-delivery', 'del-unique-001')
            .set('x-hub-signature-256', sig)
            .send(raw);
        expect(dup.status).toBe(200);
        expect(dup.body.duplicate).toBe(true);
    });

    it('creates a single deduplicated alert and HITL proposal on failed workflow_run', async () => {
        const reg = await request(app).post('/api/v1/auth/register').send({
            email: `gh-ci-${Date.now()}@opspilot.dev`,
            password: 'Password123!',
            name: 'GH Owner',
            orgName: `GH Org ${Date.now()}`,
        });
        const orgId = reg.body.organization.id;
        await GitHubInstallation.create({ orgId, installationId: 987654, status: 'active' });

        const job = {
            deliveryId: 'del-wf-fail-1',
            event: 'workflow_run',
            action: 'completed',
            installationId: 987654,
            payload: {
                repository: { full_name: 'acme/opspilot', id: 42 },
                workflow_run: {
                    name: 'CI Build',
                    conclusion: 'failure',
                    head_sha: 'abc123def456789',
                    head_branch: 'main',
                    html_url: 'https://github.com/acme/opspilot/actions/runs/1',
                },
            },
        };

        await processWebhookEvent(job);
        await processWebhookEvent({ ...job, deliveryId: 'del-wf-fail-2' });

        const alerts = await Alert.find({ orgId, fingerprint: 'gh-ci:acme/opspilot:CI Build:abc123def456' }).lean();
        expect(alerts).toHaveLength(1);
        expect(alerts[0].occurrences).toBe(2);

        const proposals = await AIActionRequest.find({ orgId, actionType: 'incident.remediation_proposal' }).lean();
        expect(proposals).toHaveLength(1);
        expect(proposals[0].status).toBe('pending_approval');
    });

    it('marks unmapped tenant-scoped webhook events as failed instead of falsely processed', async () => {
        await WebhookEvent.create({
            deliveryId: 'del-unmapped-001',
            event: 'push',
            installationId: 111222333,
            repositoryFullName: 'unknown/repo',
            status: 'received',
        });
        await processWebhookEvent({
            deliveryId: 'del-unmapped-001',
            event: 'push',
            installationId: 111222333,
            payload: { repository: { full_name: 'unknown/repo', id: 99 }, commits: [] },
        });
        const evt = await WebhookEvent.findOne({ deliveryId: 'del-unmapped-001' }).lean();
        expect(evt.status).toBe('failed');
        expect(evt.orgId).toBeNull();
        expect(evt.error).toMatch(/No active organization linked/i);
    });
});
