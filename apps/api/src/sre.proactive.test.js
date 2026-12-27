import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AIActionRequest } from './models/ai.js';
import { sanitizeSandboxChunk } from './services/sandboxStream.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

let app;

beforeAll(async () => {
  await connectIsolatedTestDb('sre.proactive');
  app = createApp();
});

afterAll(async () => {
  await disconnectIsolatedTestDb();
});

describe('OpsPilot — Proactive SRE Alert Triage & Sandbox Streaming', () => {
  it('strips ANSI CSI/OSC escapes, control chars, and enforces exact truncation boundary', () => {
    expect(sanitizeSandboxChunk('\u001B[32mPASS\u001B[0m tests ok')).toBe('PASS tests ok');
    expect(sanitizeSandboxChunk('\u001B]0;evil-title\u0007ok\u0000\u0008!')).toBe('ok!');
    const exact = sanitizeSandboxChunk('a'.repeat(4096));
    expect(exact).toHaveLength(4096);
    expect(exact).not.toContain('[truncated]');
    const truncated = sanitizeSandboxChunk('x'.repeat(5000));
    expect(truncated).toContain('[truncated]');
    expect(truncated.length).toBeLessThan(4150);
  });

  it('propagates W3C traceparent, handles malformed header, persists org-scoped Alert/AIActionRequest, enforces RBAC & spoofing', async () => {
    const owner = await registerOrg(app, 'sre-pro', 'SRE Owner');
    const other = await registerOrg(app, 'sre-pro-other', 'Other Owner');
    const viewer = await createMemberToken(app, owner.orgId, 'viewer', 'sre-pro-viewer');
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';

    // Viewer blocked
    const denied = await request(app)
      .post('/api/v1/sre/alerts/ingest')
      .set('Authorization', `Bearer ${viewer.token}`)
      .set('x-org-id', owner.orgId)
      .send({ fingerprint: 'fp-denied', serviceName: 'api', severity: 'critical', message: 'denied' });
    expect(denied.status).toBe(403);

    // Cross-tenant x-org-id spoofing blocked
    const spoofed = await request(app)
      .post('/api/v1/sre/alerts/ingest')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', other.orgId)
      .send({ fingerprint: 'fp-spoof', serviceName: 'api', severity: 'critical', message: 'spoof' });
    expect(spoofed.status).toBe(403);

    const first = await request(app)
      .post('/api/v1/sre/alerts/ingest')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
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

    const proposalDoc = await AIActionRequest.findById(first.body.data.proposal._id).lean();
    expect(proposalDoc).toBeTruthy();
    expect(String(proposalDoc.orgId)).toBe(owner.orgId);

    // Rejection transition updates proposal
    const rej = await request(app)
      .post(`/api/v1/ai/actions/${proposalDoc._id}/reject`)
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({ note: 'False spike during deploy' });
    expect(rej.status).toBe(200);
    expect((await AIActionRequest.findById(proposalDoc._id).lean()).status).toBe('rejected');

    // Malformed traceparent still succeeds with generated traceId
    const second = await request(app)
      .post('/api/v1/sre/alerts/ingest')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .set('traceparent', 'not-a-valid-traceparent')
      .send({
        fingerprint: 'fp-api-500-spike',
        serviceName: 'opspilot-api',
        severity: 'critical',
        message: '5xx error rate exceeded 5%',
      });

    expect(second.status).toBe(201);
    expect(second.headers['x-trace-id']).toBeTruthy();
    expect(second.body.data.deduplicated).toBe(true);
    expect(second.body.data.alert.occurrences).toBe(2);
    expect(second.body.data.proposal).toBeNull();
  });
});
