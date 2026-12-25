import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
function sign(raw, secret) {
    return 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
}
describe('OpsPilot API — Phase 3 (GitHub Webhooks & Idempotency)', () => {
    let mongoServer;
    const app = createApp();
    const originalSecret = env.GITHUB_WEBHOOK_SECRET;
    beforeAll(async () => {
        mongoServer = await MongoMemoryServer.create();
        await connectDatabase(mongoServer.getUri());
        env.GITHUB_WEBHOOK_SECRET = 'test-webhook-secret-12345';
    });
    afterAll(async () => {
        env.GITHUB_WEBHOOK_SECRET = originalSecret;
        await disconnectDatabase();
        if (mongoServer) {
            await mongoServer.stop();
        }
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
});
