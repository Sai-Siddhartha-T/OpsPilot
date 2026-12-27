import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project } from './models/engineering.js';
import { Repository } from './models/github.js';
import { ToolExecution } from './models/toolExecution.js';
import { AIActionRequest } from './models/ai.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Phase 3 — JARVIS Tool Registry, Dispatcher & Unified Voice Gate', () => {
  const app = createApp();
  let ownerAToken;
  let ownerAOrgId;
  let devAToken;
  let viewerAToken;
  let ownerBToken;
  let ownerBOrgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_foundation');
    await ToolExecution.init();

    const regA = await registerOrg(app, 'jf-owner-a', 'Owner A');
    ownerAToken = regA.token;
    ownerAOrgId = regA.orgId;

    const regB = await registerOrg(app, 'jf-owner-b', 'Owner B');
    ownerBToken = regB.token;
    ownerBOrgId = regB.orgId;

    devAToken = (await createMemberToken(app, ownerAOrgId, 'developer', 'jf-dev')).token;
    viewerAToken = (await createMemberToken(app, ownerAOrgId, 'viewer', 'jf-viewer')).token;

    await Project.create({
      orgId: ownerAOrgId,
      workspaceId: ownerAOrgId,
      createdBy: regA.userId,
      name: 'Alpha Project',
      key: 'ALP',
    });
    await Project.create({
      orgId: ownerBOrgId,
      workspaceId: ownerBOrgId,
      createdBy: regB.userId,
      name: 'Beta Secret Project',
      key: 'BET',
    });
    await Repository.create({
      orgId: ownerAOrgId,
      githubRepoId: 101,
      fullName: 'org-a/alpha-repo',
      name: 'alpha-repo',
      owner: 'org-a',
      htmlUrl: 'https://github.com/org-a/alpha-repo',
    });
    await Repository.create({
      orgId: ownerBOrgId,
      githubRepoId: 202,
      fullName: 'org-b/beta-secret',
      name: 'beta-secret',
      owner: 'org-b',
      htmlUrl: 'https://github.com/org-b/beta-secret',
    });
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  it('filters tool catalog by RBAC role and blocks viewer', async () => {
    const viewerRes = await request(app)
      .get('/api/v1/jarvis/tools')
      .set('Authorization', `Bearer ${viewerAToken}`)
      .set('x-org-id', ownerAOrgId);
    expect(viewerRes.status).toBe(403);

    const devRes = await request(app)
      .get('/api/v1/jarvis/tools')
      .set('Authorization', `Bearer ${devAToken}`)
      .set('x-org-id', ownerAOrgId);
    expect(devRes.status).toBe(200);
    const devNames = devRes.body.data.tools.map((t) => t.name);
    expect(devNames).toContain('github.list_repositories');
    expect(devNames).not.toContain('project.delete');

    const ownerRes = await request(app)
      .get('/api/v1/jarvis/tools')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId);
    const ownerNames = ownerRes.body.data.tools.map((t) => t.name);
    expect(ownerNames).toContain('project.delete');
  });

  it('executes R0 reads with strict tenant isolation, persists ToolExecution, and blocks cross-tenant GET/spoofing', async () => {
    const res = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'github.list_repositories', args: {}, idempotencyKey: 'idem-repo-1' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('succeeded');
    expect(res.body.data.data.repositories.map((r) => r.fullName)).toEqual(['org-a/alpha-repo']);

    // Idempotent replay
    const replay = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'github.list_repositories', args: {}, idempotencyKey: 'idem-repo-1' });
    expect(replay.status).toBe(200);
    expect(replay.body.data.deduplicated).toBe(true);
    expect(replay.body.data.executionId).toBe(res.body.data.executionId);

    const exec = await ToolExecution.findById(res.body.data.executionId).lean();
    expect(exec.status).toBe('succeeded');
    expect(String(exec.orgId)).toBe(ownerAOrgId);

    // Mismatched x-org-id returns 403
    const spoofed = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerBOrgId)
      .send({ toolName: 'github.list_repositories', args: {} });
    expect(spoofed.status).toBe(403);

    // Cross-tenant GET by executionId cannot leak Org A record
    const crossGet = await request(app)
      .get(`/api/v1/jarvis/executions/${res.body.data.executionId}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .set('x-org-id', ownerBOrgId);
    expect([403, 404]).toContain(crossGet.status);
  });

  it('validates R1 navigation routes and rejects unregistered internal routes, javascript URIs, and missing args', async () => {
    const okNav = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'nav.open_route', args: { route: '/github' } });
    expect(okNav.status).toBe(200);
    expect(okNav.body.data.data.navigationIntent.route).toBe('/github');

    for (const badArgs of [
      { route: 'javascript:alert(1)' },
      { route: '/admin' },
      { route: '/settings' },
      {},
    ]) {
      const badNav = await request(app)
        .post('/api/v1/jarvis/tools/execute')
        .set('Authorization', `Bearer ${ownerAToken}`)
        .set('x-org-id', ownerAOrgId)
        .send({ toolName: 'nav.open_route', args: badArgs });
      expect(badNav.status, `nav args ${JSON.stringify(badArgs)}`).toBe(400);
    }
  });

  it('rejects unknown tools, enforces R3/R4 HITL gating with persisted AIActionRequest & state transition', async () => {
    const unknownVoice = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'nonexistent.dangerous_op', args: {} });
    expect(unknownVoice.status).toBe(404);

    const devDelete = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${devAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'project.delete', args: { projectId: '123' } });
    expect(devDelete.status).toBe(403);

    const ownerDelete = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'project.delete', args: { projectId: '123', title: 'Delete Alpha' } });
    expect(ownerDelete.status).toBe(202);
    expect(ownerDelete.body.data.status).toBe('awaiting_approval');
    expect(ownerDelete.body.data.risk).toBe('R4');

    const storedExec = await ToolExecution.findById(ownerDelete.body.data.executionId).lean();
    expect(storedExec.status).toBe('awaiting_approval');

    const reqDoc = await AIActionRequest.findOne({ orgId: ownerAOrgId, title: 'Delete Alpha' }).lean();
    expect(reqDoc).toBeTruthy();

    const rejectRes = await request(app)
      .post(`/api/v1/ai/actions/${reqDoc._id}/reject`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ note: 'Do not delete Alpha' });
    expect(rejectRes.status).toBe(200);
    expect((await AIActionRequest.findById(reqDoc._id).lean()).status).toBe('rejected');

    // Cross-tenant executions list isolation
    const bExecs = await request(app)
      .get('/api/v1/jarvis/executions')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .set('x-org-id', ownerBOrgId);
    expect(bExecs.status).toBe(200);
    expect(bExecs.body.data).toHaveLength(0);
  });
});
