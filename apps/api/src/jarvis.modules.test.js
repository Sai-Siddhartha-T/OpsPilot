import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, Sprint, WorkItem } from './models/engineering.js';
import { Commit, GitHubInstallation, Repository, WebhookEvent } from './models/github.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Phase 4 — Complete 21-Module JARVIS Application Intelligence', () => {
  const app = createApp();
  let ownerAToken;
  let ownerAOrgId;
  let devAToken;
  let viewerAToken;
  let ownerBToken;
  let ownerBOrgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_modules');

    const regA = await registerOrg(app, 'jm-owner-a', 'Owner A');
    ownerAToken = regA.token;
    ownerAOrgId = regA.orgId;

    const regB = await registerOrg(app, 'jm-owner-b', 'Owner B');
    ownerBToken = regB.token;
    ownerBOrgId = regB.orgId;

    devAToken = (await createMemberToken(app, ownerAOrgId, 'developer', 'jm-dev')).token;
    viewerAToken = (await createMemberToken(app, ownerAOrgId, 'viewer', 'jm-viewer')).token;

    const projA = await Project.create({
      orgId: ownerAOrgId,
      workspaceId: ownerAOrgId,
      createdBy: regA.userId,
      name: 'OpsPilot Core',
      key: 'OPC',
    });
    await Sprint.create({
      orgId: ownerAOrgId,
      workspaceId: ownerAOrgId,
      projectId: projA._id,
      name: 'Sprint 1',
      status: 'active',
      createdBy: regA.userId,
    });
    await WorkItem.create({
      orgId: ownerAOrgId,
      workspaceId: ownerAOrgId,
      projectId: projA._id,
      issueKey: 'OPC-1',
      title: 'Fix auth timeout',
      type: 'bug',
      status: 'todo',
      priority: 'high',
      reporterId: regA.userId,
    });
    const repoA = await Repository.create({
      orgId: ownerAOrgId,
      githubRepoId: 5001,
      fullName: 'org-a/core',
      name: 'core',
      owner: 'org-a',
      htmlUrl: 'https://github.com/org-a/core',
    });
    await Commit.create({
      orgId: ownerAOrgId,
      repositoryId: repoA._id,
      repoFullName: 'org-a/core',
      sha: 'deadbeef1234',
      branch: 'main',
      message: 'feat: initial core',
      authorName: 'Owner A',
    });
    await GitHubInstallation.create({ orgId: ownerAOrgId, installationId: 90001, status: 'active', accountLogin: 'org-a' });
    await WebhookEvent.create({
      orgId: ownerAOrgId,
      deliveryId: 'jm-del-1',
      event: 'push',
      installationId: 90001,
      repositoryFullName: 'org-a/core',
      status: 'processed',
    });
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  const execTool = (token, orgId, toolName, args = {}) =>
    request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', orgId)
      .send({ toolName, args });

  it('retrieves seeded org-scoped records across all 21 OpsPilot modules for Owner A', async () => {
    const toolsToCheck = [
      'command.get_overview',
      'sprint.list',
      'team.list_members',
      'audit.list_logs',
      'system.get_status',
      'github.list_commits',
      'github.list_webhook_events',
      'github.list_installations',
      'brain.list_documents',
      'approvals.list',
      'coder.list_sessions',
      'agents.list_runs',
      'incident.list',
      'service.list',
      'alert.list',
      'workflow.list',
      'enterprise.get_summary',
      'release.list',
      'security.list_findings',
      'analytics.get_summary',
      'predictions.get_status',
    ];

    for (const toolName of toolsToCheck) {
      const res = await execTool(ownerAToken, ownerAOrgId, toolName);
      expect(res.status, `tool ${toolName} status`).toBe(200);
      expect(res.body.data.status, `tool ${toolName} exec status`).toBe('succeeded');
    }

    const overview = await execTool(ownerAToken, ownerAOrgId, 'command.get_overview');
    expect(overview.body.data.data.projects).toBe(1);
    expect(overview.body.data.data.unresolvedBugs).toBe(1);
    expect(overview.body.data.data.repos).toBe(1);

    const sprints = await execTool(ownerAToken, ownerAOrgId, 'sprint.list');
    expect(sprints.body.data.data.sprints[0].name).toBe('Sprint 1');

    const workItems = await execTool(ownerAToken, ownerAOrgId, 'workitem.list');
    expect(workItems.body.data.data.items[0].issueKey).toBe('OPC-1');

    const installs = await execTool(ownerAToken, ownerAOrgId, 'github.list_installations');
    expect(installs.body.data.data.installations[0].installationId).toBe(90001);

    const webhooks = await execTool(ownerAToken, ownerAOrgId, 'github.list_webhook_events');
    expect(webhooks.body.data.data.events[0].deliveryId).toBe('jm-del-1');

    const commits = await execTool(ownerAToken, ownerAOrgId, 'github.list_commits');
    expect(commits.body.data.data.commits[0].sha).toBe('deadbeef1234');

    const forecast = await execTool(ownerAToken, ownerAOrgId, 'predictions.get_status');
    expect(forecast.body.data.data.forecastReady).toBe(false);
    expect(forecast.body.data.data.note).toMatch(/Insufficient historical/i);
  });

  it('enforces RBAC, blocks x-org-id spoofing (403), and enforces strict cross-tenant isolation across seeded models', async () => {
    const devAudit = await execTool(devAToken, ownerAOrgId, 'audit.list_logs');
    expect(devAudit.status).toBe(403);

    const viewerAudit = await execTool(viewerAToken, ownerAOrgId, 'audit.list_logs');
    expect(viewerAudit.status).toBe(403);

    const viewerRead = await execTool(viewerAToken, ownerAOrgId, 'sprint.list');
    expect(viewerRead.status).toBe(403);

    const spoofed = await execTool(ownerAToken, ownerBOrgId, 'sprint.list');
    expect(spoofed.status).toBe(403);

    expect((await execTool(ownerBToken, ownerBOrgId, 'github.list_commits')).body.data.data.count).toBe(0);
    expect((await execTool(ownerBToken, ownerBOrgId, 'sprint.list')).body.data.data.sprints).toHaveLength(0);
    expect((await execTool(ownerBToken, ownerBOrgId, 'github.list_installations')).body.data.data.installations).toHaveLength(0);
    expect((await execTool(ownerBToken, ownerBOrgId, 'github.list_webhook_events')).body.data.data.events).toHaveLength(0);
    expect((await execTool(ownerBToken, ownerBOrgId, 'workitem.list')).body.data.data.items).toHaveLength(0);

    const bOverview = await execTool(ownerBToken, ownerBOrgId, 'command.get_overview');
    expect(bOverview.body.data.data.projects).toBe(0);
    expect(bOverview.body.data.data.repos).toBe(0);
  });
});
