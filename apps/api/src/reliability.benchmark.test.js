import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createMemberToken, registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';
import { AIActionRequest } from './models/ai.js';
import { Project } from './models/engineering.js';
import { WebhookEvent } from './models/github.js';
import {
  CircuitBreaker,
  CircuitOpenError,
  computePercentiles,
  isTransientError,
  retryWithBackoff,
  withTimeout,
} from './utils/resilience.js';
import { computePayloadHash } from './utils/hash.js';

let app;

beforeAll(async () => {
  process.env.GITHUB_WEBHOOK_SECRET = 'reliability-test-webhook-secret';
  env.GITHUB_WEBHOOK_SECRET = 'reliability-test-webhook-secret';
  await connectIsolatedTestDb('reliability-benchmark');
  await WebhookEvent.init();
  app = createApp();
});

afterAll(async () => {
  await disconnectIsolatedTestDb();
});

describe('Reliability Engineering — Resilience, Fault Injection & Concurrency Benchmarks', () => {
  it('recovers from transient 429/503/network faults with bounded exponential backoff and refuses 400/403 retries', async () => {
    let attempts = 0;
    const retryDelays = [];

    const result = await retryWithBackoff(
      async () => {
        attempts += 1;
        if (attempts === 1) throw Object.assign(new Error('Rate limit'), { statusCode: 429 });
        if (attempts === 2) throw Object.assign(new Error('Service unavailable'), { statusCode: 503 });
        if (attempts === 3) throw Object.assign(new Error('socket reset'), { code: 'ECONNRESET' });
        return { ok: true, attempts };
      },
      {
        retries: 4,
        baseDelayMs: 5,
        maxDelayMs: 40,
        jitter: true,
        onRetry: ({ delayMs }) => retryDelays.push(delayMs),
      }
    );

    expect(result).toEqual({ ok: true, attempts: 4 });
    expect(retryDelays.length).toBe(3);
    expect(isTransientError({ statusCode: 400 })).toBe(false);
    expect(isTransientError({ statusCode: 403 })).toBe(false);
    expect(isTransientError({ statusCode: 404 })).toBe(false);

    let permanentAttempts = 0;
    await expect(
      retryWithBackoff(
        async () => {
          permanentAttempts += 1;
          throw Object.assign(new Error('Forbidden'), { statusCode: 403 });
        },
        { retries: 3, baseDelayMs: 1 }
      )
    ).rejects.toThrow('Forbidden');
    expect(permanentAttempts).toBe(1);
  });

  it('transitions CircuitBreaker closed -> open -> half_open -> closed and enforces timeouts', async () => {
    let clock = 1_000;
    const breaker = new CircuitBreaker({
      name: 'ai-service-probe',
      failureThreshold: 3,
      resetTimeoutMs: 500,
      halfOpenSuccessThreshold: 1,
      now: () => clock,
    });

    for (let i = 0; i < 3; i++) {
      await expect(
        breaker.execute(async () => {
          throw new Error(`fault-${i}`);
        })
      ).rejects.toThrow(`fault-${i}`);
    }
    expect(breaker.getState()).toBe('open');

    // Fast-fail while open without calling downstream
    let calledWhileOpen = false;
    await expect(
      breaker.execute(async () => {
        calledWhileOpen = true;
        return 'should-not-run';
      })
    ).rejects.toBeInstanceOf(CircuitOpenError);
    expect(calledWhileOpen).toBe(false);

    // Advance past resetTimeout -> half_open probe succeeds -> closed
    clock += 600;
    expect(breaker.getState()).toBe('half_open');
    const recovered = await breaker.execute(async () => 'recovered');
    expect(recovered).toBe('recovered');
    expect(breaker.getState()).toBe('closed');

    // Verify timeout guard
    await expect(
      withTimeout(new Promise((resolve) => setTimeout(() => resolve('late'), 200)), 20, 'slow-call')
    ).rejects.toThrow(/timed out/i);

    const snap = breaker.getSnapshot();
    expect(snap.shortCircuits).toBe(1);
    expect(snap.transitions).toBe(3); // closed->open->half_open->closed
  });

  it('survives a 10-way concurrent HITL approval race with strictly 1 winner (200) and 9 conflicts (409)', async () => {
    const tag = uniqueTag('hitl-race');
    const owner = await registerOrg(app, tag);

    // Seed workspace/project so workitem.create executes deterministically
    const wsRes = await request(app)
      .post('/api/v1/orgs/workspaces')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({ name: `WS ${tag}`, slug: `ws-${tag}` });
    expect(wsRes.status).toBe(201);

    const proj = await Project.create({
      orgId: owner.orgId,
      workspaceId: wsRes.body.data._id,
      name: `Proj ${tag}`,
      key: `RC${crypto.randomInt(10, 99)}`,
      status: 'active',
      createdBy: owner.userId,
    });

    const payload = {
      title: `Concurrent task ${tag}`,
      type: 'task',
      priority: 'high',
      projectId: String(proj._id),
    };
    const action = await AIActionRequest.create({
      orgId: owner.orgId,
      workspaceId: wsRes.body.data._id,
      requestedByUserId: owner.userId,
      requestedByAgent: 'developer_agent',
      actionType: 'workitem.create',
      riskLevel: 'standard',
      title: `Race action ${tag}`,
      rationale: '10-way distributed concurrency race benchmark',
      payload,
      payloadVersion: 1,
      payloadHash: computePayloadHash(payload),
      status: 'pending_approval',
    });

    const actors = [owner.token];
    for (let i = 0; i < 9; i++) {
      const admin = await createMemberToken(app, owner.orgId, 'admin', `${tag}-admin-${i}`);
      actors.push(admin.token);
    }

    const latencies = [];
    const statuses = await Promise.all(
      actors.map(async (token) => {
        const t0 = performance.now();
        const res = await request(app)
          .post(`/api/v1/ai/actions/${action._id}/approve`)
          .set('Authorization', `Bearer ${token}`)
          .set('x-org-id', owner.orgId)
          .send({ payloadVersion: 1, payloadHash: action.payloadHash });
        latencies.push(performance.now() - t0);
        return res.status;
      })
    );

    const winners = statuses.filter((s) => s === 200).length;
    const conflicts = statuses.filter((s) => s === 409).length;
    const metrics = computePercentiles(latencies);
    console.info('[BENCHMARK:HITL_10WAY_RACE]', JSON.stringify({ winners, conflicts, ...metrics }));

    expect(winners).toBe(1);
    expect(conflicts).toBe(9);
  });

  it('deduplicates a 10-way concurrent GitHub webhook replay storm cleanly (1 persisted delivery)', async () => {
    const deliveryId = `storm-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const rawBody = JSON.stringify({
      ref: 'refs/heads/main',
      repository: { full_name: 'org/storm-repo' },
      commits: [{ id: crypto.randomBytes(20).toString('hex'), message: 'storm test' }],
    });
    const webhookSecret = env.GITHUB_WEBHOOK_SECRET || process.env.GITHUB_WEBHOOK_SECRET;
    env.GITHUB_WEBHOOK_SECRET = webhookSecret;
    const sig =
      'sha256=' +
      crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody)
        .digest('hex');

    const latencies = [];
    const statuses = await Promise.all(
      Array.from({ length: 10 }, async () => {
        const t0 = performance.now();
        const res = await request(app)
          .post('/api/v1/webhooks/github')
          .set('Content-Type', 'application/json')
          .set('x-github-event', 'push')
          .set('x-github-delivery', deliveryId)
          .set('x-hub-signature-256', sig)
          .send(rawBody);
        latencies.push(performance.now() - t0);
        return res.status;
      })
    );

    const count = await WebhookEvent.countDocuments({ deliveryId });
    const metrics = computePercentiles(latencies);
    console.info('[BENCHMARK:WEBHOOK_10WAY_STORM]', JSON.stringify({ count, statuses, ...metrics }));

    expect(statuses.every((s) => s >= 200 && s < 300)).toBe(true);
    expect(count).toBe(1);
  });
});
