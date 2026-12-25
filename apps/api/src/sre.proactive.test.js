import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from './app.js';
import { sanitizeSandboxChunk } from './services/sandboxStream.js';

let mongod;
let app;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('OpsPilot — Proactive SRE Alert Triage & Sandbox Streaming', () => {
  it('strips ANSI escape codes and truncates oversized sandbox output', () => {
    const clean = sanitizeSandboxChunk('\u001B[32mPASS\u001B[0m tests ok');
    expect(clean).toBe('PASS tests ok');
    const truncated = sanitizeSandboxChunk('x'.repeat(5000));
    expect(truncated).toContain('[truncated]');
    expect(truncated.length).toBeLessThan(4150);
  });

  it('propagates W3C traceparent, deduplicates alerts, and creates observe-only HITL proposal', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `sre-pro-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'SRE Owner',
      orgName: `SRE Pro Org ${Date.now()}`,
    });
    expect(reg.status).toBe(201);
    const token = reg.body.accessToken;
    const orgId = reg.body.organization.id;
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';

    const first = await request(app)
      .post('/api/v1/sre/alerts/ingest')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', orgId)
      .set('traceparent', `00-${traceId}-00f067aa0ba902b7-01`)
      .send({
        fingerprint: 'fp-api-500-spike',
        serviceName: 'opspilot-api',
        severity: 'critical',
        message: '5xx error rate exceeded 5%',
      });

    expect(first.status).toBe(201);
    expect(first.headers['x-trace-id']).toBe(traceId);
    expect(first.body.data.deduplicated).toBe(false);
    expect(first.body.data.productionChangesApplied).toBe(false);
    expect(first.body.data.proposal?.status).toBe('pending_approval');

    const second = await request(app)
      .post('/api/v1/sre/alerts/ingest')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', orgId)
      .send({
        fingerprint: 'fp-api-500-spike',
        serviceName: 'opspilot-api',
        severity: 'critical',
        message: '5xx error rate exceeded 5%',
      });

    expect(second.status).toBe(201);
    expect(second.body.data.deduplicated).toBe(true);
    expect(second.body.data.alert.occurrences).toBe(2);
    expect(second.body.data.proposal).toBeNull();
  });
});
