import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { env } from './config/env.js';
import bcrypt from 'bcryptjs';
import { GitHubInstallation, GitHubOAuthState } from './models/github.js';
import { Membership, User } from './models/identity.js';
import { processWebhookEvent } from './queues/githubQueue.js';
import * as ghService from './services/github.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot — GitHub App Self-Service Installation & OAuth Security', () => {
  const app = createApp();
  let ownerToken;
  let ownerOrgId;
  let otherOrgId;
  let viewerToken;

  beforeAll(async () => {
    await connectIsolatedTestDb('github_install');
    env.GITHUB_APP_SLUG = 'opspilot-test-app';
    env.GITHUB_CLIENT_ID = 'Iv1.testclientid';
    env.GITHUB_CLIENT_SECRET = 'test-client-secret';
    env.WEB_URL = 'http://localhost:5173';

    vi.spyOn(ghService, 'isGitHubAppConfigured').mockReturnValue(true);
    vi.spyOn(ghService, 'fetchAppMetadata').mockResolvedValue({ slug: 'opspilot-test-app' });
    vi.spyOn(ghService, 'exchangeOAuthCode').mockResolvedValue('ghu_mock_user_token');
    vi.spyOn(ghService, 'fetchAuthenticatedGitHubUser').mockResolvedValue({ id: 1001, login: 'octo-owner' });
    vi.spyOn(ghService, 'fetchUserInstallations').mockResolvedValue([{ id: 777001 }]);
    vi.spyOn(ghService, 'fetchInstallationDetails').mockResolvedValue({
      id: 777001,
      account: { id: 5001, login: 'octo-org', type: 'Organization' },
      repository_selection: 'selected',
      suspended_at: null,
    });
    vi.spyOn(ghService, 'verifyUserCanAdministerInstallation').mockResolvedValue(true);
    vi.spyOn(ghService, 'fetchInstallationRepositories').mockResolvedValue([]);
    vi.spyOn(ghService, 'fetchRepositoryPullRequests').mockResolvedValue([]);

    const regA = await request(app).post('/api/v1/auth/register').send({
      email: `install-a-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner A',
      orgName: `Install Org A ${Date.now()}`,
    });
    ownerToken = regA.body.accessToken;
    ownerOrgId = regA.body.organization.id;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: `install-b-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Owner B',
      orgName: `Install Org B ${Date.now()}`,
    });
    otherOrgId = regB.body.organization.id;

    const viewerEmail = `install-viewer-${Date.now()}@opspilot.dev`;
    const viewerUser = await User.create({
      email: viewerEmail,
      name: 'Viewer User',
      passwordHash: await bcrypt.hash('Password123!', 8),
    });
    await Membership.create({ orgId: ownerOrgId, userId: viewerUser._id, role: 'viewer', status: 'active' });
    const viewerLogin = await request(app).post('/api/v1/auth/login').send({
      email: viewerEmail,
      password: 'Password123!',
    });
    viewerToken = viewerLogin.body.accessToken;
  });

  beforeEach(async () => {
    await GitHubOAuthState.deleteMany({});
    await GitHubInstallation.deleteMany({});
    vi.spyOn(ghService, 'fetchUserInstallations').mockResolvedValue([{ id: 777001 }]);
    vi.spyOn(ghService, 'fetchInstallationDetails').mockResolvedValue({
      id: 777001,
      account: { id: 5001, login: 'octo-org', type: 'Organization' },
      repository_selection: 'selected',
      suspended_at: null,
    });
    vi.spyOn(ghService, 'verifyUserCanAdministerInstallation').mockResolvedValue(true);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectIsolatedTestDb();
  });

  async function issueState() {
    const res = await request(app)
      .post('/api/v1/github/connect')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({});
    expect(res.status).toBe(201);
    const url = new URL(res.body.data.installUrl);
    return url.searchParams.get('state');
  }

  it('blocks unauthenticated and viewer OpsPilot users from initiating install (401/403)', async () => {
    const unauth = await request(app).post('/api/v1/github/connect').send({});
    expect(unauth.status).toBe(401);

    const viewer = await request(app)
      .post('/api/v1/github/connect')
      .set('Authorization', `Bearer ${viewerToken}`)
      .set('x-org-id', ownerOrgId)
      .send({});
    expect(viewer.status).toBe(403);
  });

  it('completes OAuth installation callback, links tenant from state, and blocks replay', async () => {
    const state = await issueState();
    const res = await request(app).get(
      `/api/v1/github/callback?installation_id=777001&setup_action=install&code=good_code&state=${state}`
    );
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('github_status=connected');

    const inst = await GitHubInstallation.findOne({ orgId: ownerOrgId, installationId: 777001 }).lean();
    expect(inst).toBeTruthy();
    expect(inst.status).toBe('active');
    expect(inst.accountLogin).toBe('octo-org');
    expect(inst.installedByGithubLogin).toBe('octo-owner');

    // Replayed state must be rejected
    const replay = await request(app).get(
      `/api/v1/github/callback?installation_id=777001&setup_action=install&code=good_code&state=${state}`
    );
    expect(replay.status).toBe(302);
    expect(replay.headers.location).toContain('reason=state_invalid_or_expired');
  });

  it('rejects invalid state, expired state, and invalid installation_id', async () => {
    const badState = await request(app).get(
      '/api/v1/github/callback?installation_id=777001&code=x&state=short'
    );
    expect(badState.headers.location).toContain('reason=invalid_state');

    const expiredState = crypto.randomBytes(32).toString('hex');
    await GitHubOAuthState.create({
      state: expiredState,
      orgId: ownerOrgId,
      userId: ownerOrgId,
      expiresAt: new Date(Date.now() - 60_000),
      usedAt: null,
    });
    const expRes = await request(app).get(
      `/api/v1/github/callback?installation_id=777001&code=x&state=${expiredState}`
    );
    expect(expRes.headers.location).toContain('reason=state_invalid_or_expired');

    const state = await issueState();
    const badId = await request(app).get(
      `/api/v1/github/callback?installation_id=not-a-number&code=x&state=${state}`
    );
    expect(badId.headers.location).toContain('reason=invalid_installation_id');
  });

  it('rejects forged installation_id and users who do not belong to the installation', async () => {
    vi.spyOn(ghService, 'fetchUserInstallations').mockResolvedValue([{ id: 12345 }]);
    const state = await issueState();
    const res = await request(app).get(
      `/api/v1/github/callback?installation_id=777001&code=x&state=${state}`
    );
    expect(res.headers.location).toContain('reason=installation_not_authorized_for_user');
    expect(await GitHubInstallation.countDocuments()).toBe(0);
  });

  it('rejects users without GitHub Organization admin privileges', async () => {
    vi.spyOn(ghService, 'verifyUserCanAdministerInstallation').mockResolvedValue(false);
    const state = await issueState();
    const res = await request(app).get(
      `/api/v1/github/callback?installation_id=777001&code=x&state=${state}`
    );
    expect(res.headers.location).toContain('reason=insufficient_github_privileges');
    expect(await GitHubInstallation.countDocuments()).toBe(0);
  });

  it('blocks cross-tenant installation hijacking', async () => {
    await GitHubInstallation.create({ orgId: otherOrgId, installationId: 777001, status: 'active' });
    const state = await issueState();
    const res = await request(app).get(
      `/api/v1/github/callback?installation_id=777001&code=x&state=${state}`
    );
    expect(res.headers.location).toContain('reason=installation_already_linked');
    const orgAInst = await GitHubInstallation.findOne({ orgId: ownerOrgId, installationId: 777001 }).lean();
    expect(orgAInst).toBeNull();
  });

  it('records pending_approval on setup_action=request and handles suspend/delete webhooks', async () => {
    const state = await issueState();
    const pendingRes = await request(app).get(
      `/api/v1/github/callback?installation_id=777001&setup_action=request&state=${state}`
    );
    expect(pendingRes.headers.location).toContain('github_status=pending_approval');

    const pending = await GitHubInstallation.findOne({ orgId: ownerOrgId, installationId: 777001 }).lean();
    expect(pending.status).toBe('pending_approval');

    await processWebhookEvent({
      deliveryId: 'del-susp-1',
      event: 'installation',
      action: 'suspend',
      installationId: 777001,
      payload: { installation: { id: 777001, repository_selection: 'selected' } },
    });
    expect((await GitHubInstallation.findOne({ orgId: ownerOrgId, installationId: 777001 }).lean()).status).toBe('suspended');

    await processWebhookEvent({
      deliveryId: 'del-del-1',
      event: 'installation',
      action: 'deleted',
      installationId: 777001,
      payload: { installation: { id: 777001, repository_selection: 'selected' } },
    });
    expect((await GitHubInstallation.findOne({ orgId: ownerOrgId, installationId: 777001 }).lean()).status).toBe('disconnected');
  });
});
