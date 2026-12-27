import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { CodingSession } from './models/codingSession.js';
import { Commit, PullRequest, Repository, WebhookEvent } from './models/github.js';
import { registerOrg, uniqueTag } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot — JARVIS Real Repository Inspection Report', () => {
  const app = createApp();
  let ownerToken;
  let otherToken;
  let orgId;
  let otherOrgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_repo_report');
    const reg = await registerOrg(app, 'rr-owner', 'Report Owner');
    ownerToken = reg.token;
    orgId = reg.orgId;

    const reg2 = await registerOrg(app, 'rr-other', 'Other Owner');
    otherToken = reg2.token;
    otherOrgId = reg2.orgId;

    const repo = await Repository.create({
      orgId,
      githubRepoId: 1001,
      fullName: 'acme/OpsPilot',
      name: 'OpsPilot',
      owner: 'acme',
      defaultBranch: 'main',
      language: 'JavaScript',
      openIssuesCount: 2,
      htmlUrl: 'https://github.com/acme/OpsPilot',
    });

    await Repository.create({
      orgId,
      githubRepoId: 1002,
      fullName: 'acme/Demo',
      name: 'Demo',
      owner: 'acme',
      defaultBranch: 'main',
      language: 'HTML',
      htmlUrl: 'https://github.com/acme/Demo',
    });

    await Commit.create({
      orgId,
      repositoryId: repo._id,
      repoFullName: 'acme/OpsPilot',
      sha: 'abcdef1234567890abcdef1234567890abcdef12',
      branch: 'main',
      message: 'feat: add SOC 2 policy gate',
      authorName: 'Sid',
      committedAt: new Date(),
    });

    await PullRequest.create({
      orgId,
      repositoryId: repo._id,
      repoFullName: 'acme/OpsPilot',
      githubPrId: 9001,
      number: 42,
      title: 'Harden webhook rate limiter',
      state: 'open',
      draft: true,
      authorLogin: 'sid',
      headBranch: 'fix/rate-limit',
      baseBranch: 'main',
      checksStatus: 'failure',
      htmlUrl: 'https://github.com/acme/OpsPilot/pull/42',
      updatedAtRemote: new Date(),
    });

    await WebhookEvent.create({
      orgId,
      deliveryId: uniqueTag('del'),
      event: 'workflow_run',
      action: 'completed',
      installationId: 123,
      repositoryFullName: 'acme/OpsPilot',
      status: 'failed',
      error: 'CI suite timed out',
    });

    await CodingSession.create({
      orgId,
      createdBy: reg.userId,
      repoFullName: 'acme/OpsPilot',
      branchName: 'opspilot/demo-fix',
      taskPrompt: 'Add welcome banner page',
      status: 'pr_opened',
      pullRequestNumber: 42,
      pullRequestUrl: 'https://github.com/acme/OpsPilot/pull/42',
    });
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  const execTool = (token, targetOrgId, toolName, args) =>
    request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', targetOrgId)
      .send({ toolName, args, source: 'text' });

  it('returns real tenant-scoped commits, PRs, webhook failures, exact repo matches, and unknown repo handling', async () => {
    // Fuzzy match
    const inspect = await execTool(ownerToken, orgId, 'github.inspect_repository', { repoFullName: 'OpsPilot' });
    expect(inspect.status).toBe(200);
    const insp = inspect.body.data.data;
    expect(insp.found).toBe(true);
    expect(insp.repository.fullName).toBe('acme/OpsPilot');
    expect(insp.counts.commits).toBe(1);
    expect(insp.counts.openPullRequests).toBe(1);
    expect(insp.counts.failingChecksPrs).toBe(1);
    expect(insp.counts.failedWebhookEvents).toBe(1);
    expect(insp.commits[0].sha).toBe('abcdef1');
    expect(insp.pullRequests[0].number).toBe(42);
    expect(inspect.body.data.executionId).toBeTruthy();

    // Exact owner/repo match
    const exact = await execTool(ownerToken, orgId, 'github.inspect_repository', { repoFullName: 'acme/OpsPilot' });
    expect(exact.status).toBe(200);
    expect(exact.body.data.data.found).toBe(true);
    expect(exact.body.data.data.repository.fullName).toBe('acme/OpsPilot');

    // Second repo in same org
    const second = await execTool(ownerToken, orgId, 'github.inspect_repository', { repoFullName: 'acme/Demo' });
    expect(second.status).toBe(200);
    expect(second.body.data.data.found).toBe(true);
    expect(second.body.data.data.repository.fullName).toBe('acme/Demo');

    // Unknown repo lists available repos for that org
    const missing = await execTool(ownerToken, orgId, 'github.inspect_repository', { repoFullName: 'acme/DoesNotExist' });
    expect(missing.status).toBe(200);
    expect(missing.body.data.data.found).toBe(false);
    expect(missing.body.data.data.availableRepositories).toEqual(
      expect.arrayContaining(['acme/OpsPilot', 'acme/Demo'])
    );

    const coder = await execTool(ownerToken, orgId, 'coder.list_sessions', { limit: 10 });
    expect(coder.status).toBe(200);
    const sessions = coder.body.data.data.sessions;
    expect(sessions[0].taskPrompt).toBe('Add welcome banner page');
    expect(sessions[0].branchName).toBe('opspilot/demo-fix');
    expect(sessions[0].pullRequestNumber).toBe(42);
  });

  it('prevents cross-tenant repo inspection, coder session leakage, and x-org-id spoofing (403)', async () => {
    const other = await execTool(otherToken, otherOrgId, 'github.inspect_repository', { repoFullName: 'OpsPilot' });
    expect(other.status).toBe(200);
    expect(other.body.data.data.found).toBe(false);
    expect(other.body.data.data.availableRepositories).toEqual([]);

    const otherSessions = await execTool(otherToken, otherOrgId, 'coder.list_sessions', { limit: 10 });
    expect(otherSessions.status).toBe(200);
    expect(otherSessions.body.data.data.sessions).toHaveLength(0);

    const spoofed = await execTool(otherToken, orgId, 'github.inspect_repository', { repoFullName: 'acme/OpsPilot' });
    expect(spoofed.status).toBe(403);
  });
});
