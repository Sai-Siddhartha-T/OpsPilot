import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { CodingSession } from './models/codingSession.js';
import { Commit, PullRequest, Repository, WebhookEvent } from './models/github.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot — JARVIS Real Repository Inspection Report', () => {
  const app = createApp();
  let ownerToken;
  let otherToken;
  let orgId;
  let otherOrgId;
  let userId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_repo_report');
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `rr-owner-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Report Owner',
      orgName: `RR Org ${Date.now()}`,
    });
    ownerToken = reg.body.accessToken;
    orgId = reg.body.organization.id;
    userId = reg.body.user.id;

    const reg2 = await request(app).post('/api/v1/auth/register').send({
      email: `rr-other-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Other Owner',
      orgName: `Other Org ${Date.now()}`,
    });
    otherToken = reg2.body.accessToken;
    otherOrgId = reg2.body.organization.id;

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
      deliveryId: `del-${Date.now()}`,
      event: 'workflow_run',
      action: 'completed',
      installationId: 123,
      repositoryFullName: 'acme/OpsPilot',
      status: 'failed',
      error: 'CI suite timed out',
    });

    await CodingSession.create({
      orgId,
      createdBy: userId,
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

  it('returns real tenant-scoped commits, PRs, webhook failures, and coder sessions', async () => {
    const inspect = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ toolName: 'github.inspect_repository', args: { repoFullName: 'OpsPilot' }, source: 'text' });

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

    const coder = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ toolName: 'coder.list_sessions', args: { limit: 10 }, source: 'text' });

    expect(coder.status).toBe(200);
    const sessions = coder.body.data.data.sessions;
    expect(sessions[0].taskPrompt).toBe('Add welcome banner page');
    expect(sessions[0].branchName).toBe('opspilot/demo-fix');
    expect(sessions[0].pullRequestNumber).toBe(42);
  });

  it('prevents cross-tenant repository inspection leakage', async () => {
    const other = await request(app)
      .post('/api/v1/jarvis/tools/execute')
      .set('Authorization', `Bearer ${otherToken}`)
      .set('x-org-id', otherOrgId)
      .send({ toolName: 'github.inspect_repository', args: { repoFullName: 'OpsPilot' }, source: 'text' });

    expect(other.status).toBe(200);
    expect(other.body.data.data.found).toBe(false);
    expect(other.body.data.data.availableRepositories).toEqual([]);
  });
});
