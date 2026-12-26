import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project } from './models/engineering.js';
import { Repository } from './models/github.js';
import { Membership, User } from './models/identity.js';
import { ToolExecution } from './models/toolExecution.js';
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

    const regA = await request(app).post('/api/v1/auth/register').send({
      email: `jf-owner-a-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner A',
      orgName: `JF Org A ${Date.now()}`,
    });
    ownerAToken = regA.body.accessToken;
    ownerAOrgId = regA.body.organization.id;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: `jf-owner-b-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner B',
      orgName: `JF Org B ${Date.now()}`,
    });
    ownerBToken = regB.body.accessToken;
    ownerBOrgId = regB.body.organization.id;

    const devEmail = `jf-dev-${Date.now()}@opspilot.dev`;
    const devUser = await User.create({
      email: devEmail,
      name: 'Dev A',
      passwordHash: await bcrypt.hash('Password123!', 8),
    });
    await Membership.create({ orgId: ownerAOrgId, userId: devUser._id, role: 'developer', status: 'active' });
    devAToken = (await request(app).post('/api/v1/auth/login').send({ email: devEmail, password: 'Password123!' })).body.accessToken;

    const viewerEmail = `jf-viewer-${Date.now()}@opspilot.dev`;
    const viewerUser = await User.create({
      email: viewerEmail,
      name: 'Viewer A',
      passwordHash: await bcrypt.hash('Password123!', 8),
    });
    await Membership.create({ orgId: ownerAOrgId, userId: viewerUser._id, role: 'viewer', status: 'active' });
    viewerAToken = (await request(app).post('/api/v1/auth/login').send({ email: viewerEmail, password: 'Password123!' })).body.accessToken;

    await Project.create({
      orgId: ownerAOrgId,
      workspaceId: ownerAOrgId,
      createdBy: regA.body.user.id,
      name: 'Alpha Project',
      key: 'ALP',
    });
    await Project.create({
      orgId: ownerBOrgId,
      workspaceId: ownerBOrgId,
      createdBy: regB.body.user.id,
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

  it('executes R0 reads with strict tenant isolation and persists ToolExecution', async () => {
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
  });

  it('validates R1 navigation routes and rejects unregistered routes and malformed args', async () => {
    const okNav = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'nav.open_route', args: { route: '/github' } });
    expect(okNav.status).toBe(200);
    expect(okNav.body.data.data.navigationIntent.route).toBe('/github');

    const badNav = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('x-org-id', ownerAOrgId)
      .send({ toolName: 'nav.open_route', args: { route: 'javascript:alert(1)' } });
    expect(badNav.status).toBe(400);
  });

  it('rejects unknown tools (no denylist fallthrough) and enforces R3/R4 HITL gating on voice & API', async () => {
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

    // Cross-tenant executions list isolation
    const bExecs = await request(app)
      .get('/api/v1/jarvis/executions')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .set('x-org-id', ownerBOrgId);
    expect(bExecs.status).toBe(200);
    expect(bExecs.body.data).toHaveLength(0);
  });
});
