import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, Sprint, WorkItem } from './models/engineering.js';
import { Commit, GitHubInstallation, Repository, WebhookEvent } from './models/github.js';
import { Membership, User } from './models/identity.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot Phase 4 — Complete 21-Module JARVIS Application Intelligence', () => {
  const app = createApp();
  let ownerAToken;
  let ownerAOrgId;
  let devAToken;
  let ownerBToken;
  let ownerBOrgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_modules');

    const regA = await request(app).post('/api/v1/auth/register').send({
      email: `jm-owner-a-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner A',
      orgName: `JM Org A ${Date.now()}`,
    });
    ownerAToken = regA.body.accessToken;
    ownerAOrgId = regA.body.organization.id;
    const ownerAUserId = regA.body.user.id;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: `jm-owner-b-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner B',
      orgName: `JM Org B ${Date.now()}`,
    });
    ownerBToken = regB.body.accessToken;
    ownerBOrgId = regB.body.organization.id;

    const devEmail = `jm-dev-${Date.now()}@opspilot.dev`;
    const devUser = await User.create({
      email: devEmail,
      name: 'Dev A',
      passwordHash: await bcrypt.hash('Password123!', 8),
    });
    await Membership.create({ orgId: ownerAOrgId, userId: devUser._id, role: 'developer', status: 'active' });
    devAToken = (await request(app).post('/api/v1/auth/login').send({ email: devEmail, password: 'Password123!' })).body.accessToken;

    const projA = await Project.create({
      orgId: ownerAOrgId,
      workspaceId: ownerAOrgId,
      createdBy: ownerAUserId,
      name: 'OpsPilot Core',
      key: 'OPC',
    });
    await Sprint.create({
      orgId: ownerAOrgId,
      workspaceId: ownerAOrgId,
      projectId: projA._id,
      name: 'Sprint 1',
      status: 'active',
      createdBy: ownerAUserId,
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
      reporterId: ownerAUserId,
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

  it('retrieves real data across all 21 OpsPilot modules for Owner A', async () => {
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

    const commits = await execTool(ownerAToken, ownerAOrgId, 'github.list_commits');
    expect(commits.body.data.data.commits[0].sha).toBe('deadbeef1234');

    const forecast = await execTool(ownerAToken, ownerAOrgId, 'predictions.get_status');
    expect(forecast.body.data.data.forecastReady).toBe(false);
    expect(forecast.body.data.data.note).toMatch(/Insufficient historical/i);
  });

  it('enforces RBAC on audit.list_logs and strict cross-tenant isolation', async () => {
    const devAudit = await execTool(devAToken, ownerAOrgId, 'audit.list_logs');
    expect(devAudit.status).toBe(403);

    const bCommits = await execTool(ownerBToken, ownerBOrgId, 'github.list_commits');
    expect(bCommits.status).toBe(200);
    expect(bCommits.body.data.data.count).toBe(0);

    const bOverview = await execTool(ownerBToken, ownerBOrgId, 'command.get_overview');
    expect(bOverview.body.data.data.projects).toBe(0);
    expect(bOverview.body.data.data.repos).toBe(0);
  });
});
