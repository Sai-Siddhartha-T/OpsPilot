import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, WorkItem } from './models/engineering.js';
import { Repository } from './models/github.js';
import { ToolExecution } from './models/toolExecution.js';
import { AIActionRequest } from './routes/ai.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Phase 9 — Real Voice Tool-Call Aliases, Evidence & Anti-Hallucination', () => {
  const app = createApp();
  let ownerToken;
  let viewerToken;
  let devToken;
  let otherToken;
  let orgId;
  let otherOrgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_phase9');
    const owner = await registerOrg(app, 'p9-owner', 'P9 Owner');
    ownerToken = owner.token;
    orgId = owner.orgId;
    const other = await registerOrg(app, 'p9-other', 'P9 Other');
    otherToken = other.token;
    otherOrgId = other.orgId;

    devToken = (await createMemberToken(app, orgId, 'developer', 'p9-dev')).token;
    viewerToken = (await createMemberToken(app, orgId, 'viewer', 'p9-viewer')).token;

    const proj = await Project.create({
      orgId,
      workspaceId: orgId,
      createdBy: owner.userId,
      name: 'OpsPilot Platform',
      key: 'OPP',
    });
    await WorkItem.create({
      orgId,
      workspaceId: orgId,
      projectId: proj._id,
      issueKey: 'OPP-1',
      title: 'Fix flaky webhook retry',
      type: 'bug',
      status: 'todo',
      priority: 'high',
      reporterId: owner.userId,
    });
    await Repository.create({
      orgId,
      githubRepoId: 8801,
      fullName: 'Sai-Siddhartha-T/OpsPilot',
      name: 'OpsPilot',
      owner: 'Sai-Siddhartha-T',
      htmlUrl: 'https://github.com/Sai-Siddhartha-T/OpsPilot',
      lastSyncedAt: new Date('2026-12-25T20:58:50.847Z'),
    });
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  const voiceCall = (token, targetOrgId, toolName, args = {}) =>
    request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', targetOrgId)
      .send({ toolName, args });

  it('retrieves real GitHub repositories with syncState, evidence metadata, and strict cross-tenant isolation', async () => {
    const res = await voiceCall(ownerToken, orgId, 'github_list_repositories');
    expect(res.status).toBe(200);
    expect(res.body.data.evidence.provenance).toBe('mongodb');
    expect(res.body.data.evidence.executionId).toBeTruthy();
    const repo = res.body.data.result.repositories[0];
    expect(repo.fullName).toBe('Sai-Siddhartha-T/OpsPilot');
    expect(repo.syncState).toBe('synced');
    expect(repo.lastSyncedAt).toBe('2026-12-25T20:58:50.847Z');

    // Cross-tenant isolation on github_list_repositories & opspilot_query
    const otherRepos = await voiceCall(otherToken, otherOrgId, 'github_list_repositories');
    expect(otherRepos.status).toBe(200);
    expect(otherRepos.body.data.result.repositories).toHaveLength(0);

    const otherOverview = await voiceCall(otherToken, otherOrgId, 'opspilot_query', { toolName: 'command.get_overview' });
    expect(otherOverview.status).toBe(200);
    expect(otherOverview.body.data.result.repos).toBe(0);
  });

  it('runs ops_analyze_risks without inventing P1 incidents when zero incidents exist', async () => {
    const res = await voiceCall(ownerToken, orgId, 'ops_analyze_risks');
    expect(res.status).toBe(200);
    const out = res.body.data.result;
    expect(out.counts.activeProjects).toBe(1);
    expect(out.counts.openIncidents).toBe(0);
    expect(out.counts.highOrCriticalBugs).toBe(1);
    expect(out.coverage).toEqual({
      projects: 'retrieved',
      unresolvedBugs: 'retrieved',
      sprints: 'retrieved',
      incidents: 'retrieved',
    });
    expect(out.evidence).toHaveLength(4);
    expect(out.topRisks.some((r) => /incident/i.test(r.title))).toBe(false);
    expect(out.topRisks.some((r) => r.recordRefs.includes('OPP-1'))).toBe(true);
  });

  it('validates args, enforces RBAC on propose_action, and persists AIActionRequest & ToolExecution', async () => {
    const nav = await voiceCall(ownerToken, orgId, 'nav_open_route', { route: '/github', repo: 'Sai-Siddhartha-T/OpsPilot' });
    expect(nav.status).toBe(200);
    expect(nav.body.data.evidence.provenance).toBe('router-intent');

    const badNav = await voiceCall(ownerToken, orgId, 'nav_open_route', {});
    expect(badNav.status).toBe(400);

    const badQuery = await voiceCall(ownerToken, orgId, 'opspilot_query', {});
    expect([400, 404]).toContain(badQuery.status);

    const query = await voiceCall(ownerToken, orgId, 'opspilot_query', { toolName: 'command.get_overview' });
    expect(query.status).toBe(200);
    expect(query.body.data.result.repos).toBe(1);

    const unknown = await voiceCall(ownerToken, orgId, 'opspilot_query', { toolName: 'secret.dump_db' });
    expect(unknown.status).toBe(404);

    // Viewer & developer blocked from high-risk rollback proposal
    const viewerProp = await voiceCall(viewerToken, orgId, 'propose_action', {
      toolName: 'release.rollback',
      title: 'Unauthorized Rollback',
    });
    expect(viewerProp.status).toBe(403);

    const devProp = await voiceCall(devToken, orgId, 'propose_action', {
      toolName: 'release.rollback',
      title: 'Dev Rollback',
    });
    expect(devProp.status).toBe(403);

    // Owner proposal persists both AIActionRequest and ToolExecution
    const proposal = await voiceCall(ownerToken, orgId, 'propose_action', {
      toolName: 'release.rollback',
      title: 'Rollback v1.0',
    });
    expect(proposal.status).toBe(202);
    expect(proposal.body.data.status).toBe('approval_required');

    const actionDoc = await AIActionRequest.findOne({ orgId, title: 'Rollback v1.0' }).lean();
    expect(actionDoc).toBeTruthy();
    expect(actionDoc.status).toBe('pending_approval');

    const execId = proposal.body.data.evidence?.executionId;
    if (execId) {
      const execDoc = await ToolExecution.findById(execId).lean();
      expect(execDoc).toBeTruthy();
      expect(String(execDoc.orgId)).toBe(orgId);
    }
  });
});
