import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, WorkItem } from './models/engineering.js';
import { Repository } from './models/github.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Phase 9 — Real Voice Tool-Call Aliases, Evidence & Anti-Hallucination', () => {
  const app = createApp();
  let ownerToken;
  let orgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_phase9');
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `p9-owner-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'P9 Owner',
      orgName: `P9 Org ${Date.now()}`,
    });
    ownerToken = reg.body.accessToken;
    orgId = reg.body.organization.id;
    const userId = reg.body.user.id;

    const proj = await Project.create({
      orgId,
      workspaceId: orgId,
      createdBy: userId,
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
      reporterId: userId,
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

  const voiceCall = (toolName, args = {}) =>
    request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ toolName, args });

  it('retrieves real GitHub repositories with syncState and evidence metadata', async () => {
    const res = await voiceCall('github_list_repositories');
    expect(res.status).toBe(200);
    expect(res.body.data.evidence.provenance).toBe('mongodb');
    expect(res.body.data.evidence.executionId).toBeTruthy();
    const repo = res.body.data.result.repositories[0];
    expect(repo.fullName).toBe('Sai-Siddhartha-T/OpsPilot');
    expect(repo.syncState).toBe('synced');
    expect(repo.lastSyncedAt).toBe('2026-12-25T20:58:50.847Z');
  });

  it('runs ops_analyze_risks without inventing P1 incidents when zero incidents exist', async () => {
    const res = await voiceCall('ops_analyze_risks');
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

  it('routes nav_open_route, opspilot_query, and blocks unknown tools', async () => {
    const nav = await voiceCall('nav_open_route', { route: '/github', repo: 'Sai-Siddhartha-T/OpsPilot' });
    expect(nav.status).toBe(200);
    expect(nav.body.data.evidence.provenance).toBe('router-intent');
    expect(nav.body.data.result.navigationIntent).toEqual({
      route: '/github',
      query: { repo: 'Sai-Siddhartha-T/OpsPilot' },
    });

    const query = await voiceCall('opspilot_query', { toolName: 'command.get_overview' });
    expect(query.status).toBe(200);
    expect(query.body.data.result.repos).toBe(1);

    const unknown = await voiceCall('opspilot_query', { toolName: 'secret.dump_db' });
    expect(unknown.status).toBe(404);

    const proposal = await voiceCall('propose_action', {
      toolName: 'release.rollback',
      title: 'Rollback v1.0',
    });
    expect(proposal.status).toBe(202);
    expect(proposal.body.data.status).toBe('approval_required');
  });
});
