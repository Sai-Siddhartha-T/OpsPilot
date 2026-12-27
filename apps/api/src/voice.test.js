import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AIActionRequest } from './models/ai.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

let app;

beforeAll(async () => {
  await connectIsolatedTestDb('voice');
  app = createApp();
});

afterAll(async () => {
  await disconnectIsolatedTestDb();
});

describe('OpsPilot Voice API — Auth, RBAC & HITL Tool Authorization', () => {
  it('blocks unauthenticated requests and viewer role from voice session and tool-call endpoints', async () => {
    const unauth = await request(app).post('/api/v1/voice/session').send({});
    expect(unauth.status).toBe(401);

    const owner = await registerOrg(app, 'voice-owner', 'Voice Owner');
    const viewer = await createMemberToken(app, owner.orgId, 'viewer', 'voice-viewer');

    const viewerSession = await request(app)
      .post('/api/v1/voice/session')
      .set('Authorization', `Bearer ${viewer.token}`)
      .set('x-org-id', owner.orgId)
      .send({});
    expect(viewerSession.status).toBe(403);

    const viewerTool = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${viewer.token}`)
      .set('x-org-id', owner.orgId)
      .send({ toolName: 'project.summary', args: {} });
    expect(viewerTool.status).toBe(403);
  });

  it('enforces HITL persistence, blocks x-org-id spoofing (403), and rejects invalid/unknown toolName', async () => {
    const owner = await registerOrg(app, 'voice-tool', 'Voice Tool Owner');
    const other = await registerOrg(app, 'voice-other', 'Other Owner');

    const readRes = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({ toolName: 'project.summary', args: {} });
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.status).toBe('allowed_read');

    const spoofed = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', other.orgId)
      .send({ toolName: 'project.summary', args: {} });
    expect(spoofed.status).toBe(403);

    const unknown = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({ toolName: 'nonexistent.tool', args: {} });
    expect([400, 404]).toContain(unknown.status);

    const rollbackRes = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({
        toolName: 'release.rollback',
        args: { title: 'Rollback checkout v2.4', version: 'v2.4' },
      });
    expect(rollbackRes.status).toBe(202);
    expect(rollbackRes.body.data.status).toBe('approval_required');
    expect(rollbackRes.body.data.action.status).toBe('pending_approval');
    expect(rollbackRes.body.data.action.riskLevel).toBe('high_risk');

    const persisted = await AIActionRequest.findOne({
      orgId: owner.orgId,
      title: 'Rollback checkout v2.4',
    }).lean();
    expect(persisted).toBeTruthy();
    expect(persisted.status).toBe('pending_approval');
    expect(persisted.riskLevel).toBe('high_risk');
  });
});
