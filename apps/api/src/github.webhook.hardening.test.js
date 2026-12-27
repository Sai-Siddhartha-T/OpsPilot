import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { WebhookEvent } from './models/github.js';
import { ALLOWED_GITHUB_EVENTS } from './routes/github.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import { uniqueTag } from './test/fixtures.js';

function sign(rawBody, secret) {
  return `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

describe('Milestone 1 — Production GitHub Webhook Hardening', () => {
  const app = createApp();
  const prevSecret = env.GITHUB_WEBHOOK_SECRET;
  const SECRET = 'm1-prod-webhook-test-secret';

  beforeAll(async () => {
    await connectIsolatedTestDb('m1_webhook_hardening');
    env.GITHUB_WEBHOOK_SECRET = SECRET;
  });

  afterAll(async () => {
    env.GITHUB_WEBHOOK_SECRET = prevSecret;
    await disconnectIsolatedTestDb();
  });

  it('rejects missing and invalid HMAC signatures with 401', async () => {
    const body = JSON.stringify({ zen: 'Keep it logically awesome.' });
    const missing = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', uniqueTag('miss'))
      .set('x-github-event', 'ping')
      .send(body);
    expect(missing.status).toBe(401);

    const invalid = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', uniqueTag('bad'))
      .set('x-github-event', 'ping')
      .set('x-hub-signature-256', 'sha256=deadbeef')
      .send(body);
    expect(invalid.status).toBe(401);
  });

  it('rejects missing/malformed x-github-delivery and non-object payloads with 400', async () => {
    const body = JSON.stringify({ ok: true });
    const badHeader = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', 'bad header with spaces!')
      .set('x-github-event', 'ping')
      .set('x-hub-signature-256', sign(body, SECRET))
      .send(body);
    expect(badHeader.status).toBe(400);

    const arrBody = JSON.stringify([1, 2, 3]);
    const badPayload = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', uniqueTag('arr'))
      .set('x-github-event', 'ping')
      .set('x-hub-signature-256', sign(arrBody, SECRET))
      .send(arrBody);
    expect(badPayload.status).toBe(400);
  });

  it('safely ignores unsupported event types without persisting or queuing', async () => {
    expect(ALLOWED_GITHUB_EVENTS.has('push')).toBe(true);
    expect(ALLOWED_GITHUB_EVENTS.has('pull_request')).toBe(true);
    expect(ALLOWED_GITHUB_EVENTS.has('star')).toBe(false);

    const deliveryId = uniqueTag('unsup');
    const body = JSON.stringify({ action: 'created' });
    const res = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', deliveryId)
      .set('x-github-event', 'star')
      .set('x-hub-signature-256', sign(body, SECRET))
      .send(body);
    expect(res.status).toBe(202);
    expect(res.body.ignored).toBe(true);
    expect(await WebhookEvent.exists({ deliveryId })).toBeNull();
  });

  it('handles duplicate delivery replays idempotently (200 duplicate: true)', async () => {
    const deliveryId = uniqueTag('replay');
    const body = JSON.stringify({ zen: 'idempotent delivery' });
    const first = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', deliveryId)
      .set('x-github-event', 'ping')
      .set('x-hub-signature-256', sign(body, SECRET))
      .send(body);
    expect([200, 202]).toContain(first.status);

    const second = await request(app)
      .post('/api/v1/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('x-github-delivery', deliveryId)
      .set('x-github-event', 'ping')
      .set('x-hub-signature-256', sign(body, SECRET))
      .send(body);
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect(await WebhookEvent.countDocuments({ deliveryId })).toBe(1);
  });
});
