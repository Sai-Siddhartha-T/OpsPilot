import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { AIActionRequest } from './models/ai.js';
import { CodingSession } from './models/codingSession.js';
import { GitHubInstallation, Repository } from './models/github.js';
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

  it('routes coder_launch_session through RBAC, Zod validation, and CodingSession persistence', async () => {
    const owner = await registerOrg(app, 'voice-coder', 'Voice Coder Owner');
    const viewer = await createMemberToken(app, owner.orgId, 'viewer', 'voice-coder-viewer');

    const installationId = Date.now();
    await GitHubInstallation.create({
      orgId: owner.orgId,
      installationId,
      accountLogin: 'acme',
      accountType: 'Organization',
      repositorySelection: 'selected',
      status: 'active',
    });
    await Repository.create({
      orgId: owner.orgId,
      installationId,
      githubRepoId: Date.now(),
      fullName: 'acme/demo',
      name: 'demo',
      owner: 'acme',
      htmlUrl: 'https://github.com/acme/demo',
      defaultBranch: 'main',
    });

    const viewerLaunch = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${viewer.token}`)
      .set('x-org-id', owner.orgId)
      .send({
        toolName: 'coder_launch_session',
        args: { repoFullName: 'acme/demo', taskPrompt: 'Build a counter page' },
      });
    expect(viewerLaunch.status).toBe(403);

    const missingPrompt = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({
        toolName: 'coder_launch_session',
        args: { repoFullName: 'acme/demo' },
      });
    expect(missingPrompt.status).toBe(400);

    const beforeUnlinked = await CodingSession.countDocuments({ orgId: owner.orgId });
    const unlinkedRepo = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({
        toolName: 'coder_launch_session',
        args: { repoFullName: 'acme/not-connected', taskPrompt: 'Do not launch against a different repository' },
      });
    expect(unlinkedRepo.status).toBe(404);
    expect(await CodingSession.countDocuments({ orgId: owner.orgId })).toBe(beforeUnlinked);

    const directUnlinkedRepo = await request(app)
      .post('/api/v1/coder/sessions')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({ repoFullName: 'acme/other', taskPrompt: 'Do not launch against an unlinked repo' });
    expect(directUnlinkedRepo.status).toBe(404);
    expect(await CodingSession.countDocuments({ orgId: owner.orgId })).toBe(beforeUnlinked);

    const installationMissingOrg = await registerOrg(app, 'voice-coder-no-install', 'No GitHub Install');
    await Repository.create({
      orgId: installationMissingOrg.orgId,
      installationId: Date.now() + 1,
      githubRepoId: Date.now() + 1,
      fullName: 'acme/stale',
      name: 'stale',
      owner: 'acme',
      htmlUrl: 'https://github.com/acme/stale',
      defaultBranch: 'main',
    });
    const staleRepo = await request(app)
      .post('/api/v1/coder/sessions')
      .set('Authorization', `Bearer ${installationMissingOrg.token}`)
      .set('x-org-id', installationMissingOrg.orgId)
      .send({ repoFullName: 'acme/stale', taskPrompt: 'Do not launch without a live GitHub installation' });
    expect(staleRepo.status).toBe(409);
    expect(await CodingSession.countDocuments({ orgId: installationMissingOrg.orgId })).toBe(0);
    const staleVoiceRepo = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${installationMissingOrg.token}`)
      .set('x-org-id', installationMissingOrg.orgId)
      .send({
        toolName: 'coder_launch_session',
        args: { repoFullName: 'acme/stale', taskPrompt: 'Do not launch using a stale connection' },
      });
    expect(staleVoiceRepo.status).toBe(409);
    expect(await CodingSession.countDocuments({ orgId: installationMissingOrg.orgId })).toBe(0);

    const launched = await request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${owner.token}`)
      .set('x-org-id', owner.orgId)
      .send({
        toolName: 'coder_launch_session',
        args: {
          repoFullName: 'acme/demo',
          taskPrompt: 'Create a simple HTML hello page',
        },
      });
    expect(launched.status).toBe(200);
    expect(launched.body.data.status).toBe('succeeded');
    expect(launched.body.data.toolName).toBe('coder.launch_session');
    expect(launched.body.data.result.id).toBeTruthy();

    const session = await CodingSession.findOne({
      _id: launched.body.data.result.id,
      orgId: owner.orgId,
    }).lean();
    expect(session).toBeTruthy();
    expect(session.repoFullName).toBe('acme/demo');
    expect(session.taskPrompt).toBe('Create a simple HTML hello page');
  });

  it('supports autonomous project -> workitem -> sprint -> incident (SEV2) -> security -> service -> trace lifecycle via voice', async () => {
    const owner = await registerOrg(app, 'voice-auto', 'Voice Auto Owner');
    const headers = { Authorization: `Bearer ${owner.token}`, 'x-org-id': owner.orgId };

    // 1. Create project
    const proj = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({ toolName: 'opspilot_execute_action', args: { toolName: 'project.create', name: 'Apollo' } });
    expect(proj.status).toBe(200);
    expect(proj.body.data.status).toBe('succeeded');
    expect(proj.body.data.result.projectId).toBeTruthy();

    // 2. Create work item tied to Apollo
    const item = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'workitem.create_direct', projectName: 'Apollo', title: 'Wire realtime board', type: 'bug', priority: 'high' },
      });
    expect(item.status).toBe(200);
    const issueKey = item.body.data.result.issueKey;
    expect(item.body.data.result.projectId).toBe(proj.body.data.result.projectId);

    // 3. Edit work item
    const edited = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'workitem.update', issueKey, status: 'in_progress', storyPoints: 5 },
      });
    expect(edited.status).toBe(200);
    expect(edited.body.data.result.status).toBe('in_progress');
    expect(edited.body.data.result.storyPoints).toBe(5);

    // 4. Create & edit sprint
    const sp = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'sprint.create', projectName: 'Apollo', name: 'Sprint 1' },
      });
    expect(sp.status).toBe(200);
    const spUpd = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'sprint.update', sprintId: sp.body.data.result.id, status: 'active', goal: 'Ship live sync' },
      });
    expect(spUpd.status).toBe(200);
    expect(spUpd.body.data.result.status).toBe('active');

    // 5. Incident create accepts uppercase SEV2 (normalized to sev2) & resolve
    const inc = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'incident.create', title: 'Checkout latency spike', severity: 'SEV2' },
      });
    expect(inc.status).toBe(200);
    expect(inc.body.data.result.severity).toBe('sev2');

    const incRes = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'incident.update', incidentId: inc.body.data.result.id, status: 'resolved' },
      });
    expect(incRes.status).toBe(200);
    expect(incRes.body.data.result.status).toBe('resolved');

    // 6. Security finding & Service SLO & Trace read
    const sec = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'security.create_finding', title: 'Audit header check', severity: 'medium' },
      });
    expect(sec.status).toBe(200);

    const svc = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({
        toolName: 'opspilot_execute_action',
        args: { toolName: 'service.create', name: 'payments-api', tier: 'tier0', sloTargetPct: 99.95 },
      });
    expect(svc.status).toBe(200);

    const traces = await request(app)
      .post('/api/v1/voice/tool-call')
      .set(headers)
      .send({ toolName: 'opspilot_query', args: { toolName: 'trace.list', limit: 10 } });
    expect(traces.status).toBe(200);
    expect(traces.body.data.result.count).toBeGreaterThanOrEqual(7);
  });
});
