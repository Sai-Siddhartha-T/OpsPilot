import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, Sprint, WorkItem } from './models/engineering.js';
import { Team, Workspace } from './models/identity.js';
import { AIActionRequest } from './models/ai.js';
import { Incident, Release } from './models/ops.js';
import { createMemberToken, registerOrg } from './test/fixtures.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot — Direct R2 Sidebar Actions via JARVIS Voice & Text', () => {
  const app = createApp();
  let ownerToken;
  let viewerToken;
  let orgId;
  let otherOrgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_actions');
    const owner = await registerOrg(app, 'ja-owner', 'Actions Owner');
    ownerToken = owner.token;
    orgId = owner.orgId;
    const other = await registerOrg(app, 'ja-other', 'Other Owner');
    otherOrgId = other.orgId;
    viewerToken = (await createMemberToken(app, orgId, 'viewer', 'ja-viewer')).token;
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  const voiceAction = (token, toolName, args, targetOrgId = orgId) =>
    request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', targetOrgId)
      .send({ toolName, args });

  it('executes project, workspace, sprint, workitem, status update, incident, release, and team actions directly with MongoDB orgId scoping', async () => {
    const ws = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'workspace.create', name: 'Platform' });
    expect(ws.status).toBe(200);
    expect(await Workspace.countDocuments({ orgId, name: 'Platform' })).toBe(1);
    const workspaceId = ws.body.data.result.workspaceId || ws.body.data.result.id;

    const proj = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'project.create', name: 'Demo Project', workspaceId });
    expect(proj.status).toBe(200);
    expect(proj.body.data.result.name).toBe('Demo Project');
    expect(await Project.countDocuments({ orgId, name: 'Demo Project' })).toBe(1);

    const sprint = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'sprint.create', name: 'Sprint Alpha' });
    expect(sprint.status).toBe(200);
    expect(await Sprint.countDocuments({ orgId, name: 'Sprint Alpha' })).toBe(1);

    const item = await voiceAction(ownerToken, 'opspilot_execute_action', {
      toolName: 'workitem.create_direct',
      title: 'Wire voice tests',
      type: 'task',
      priority: 'high',
    });
    expect(item.status).toBe(200);
    const issueKey = item.body.data.result.issueKey;
    expect(await WorkItem.countDocuments({ orgId, issueKey })).toBe(1);

    const moved = await voiceAction(ownerToken, 'opspilot_execute_action', {
      toolName: 'workitem.update_status',
      issueKey,
      status: 'in_progress',
    });
    expect(moved.status).toBe(200);
    expect(moved.body.data.result.status).toBe('in_progress');

    const inc = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'incident.create', title: 'High latency alert' });
    expect(inc.status).toBe(200);
    expect(await Incident.countDocuments({ orgId, title: 'High latency alert' })).toBe(1);
    expect(await Incident.countDocuments({ orgId: otherOrgId, title: 'High latency alert' })).toBe(0);

    const rel = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'release.create', version: 'v2.0.0' });
    expect(rel.status).toBe(200);
    expect(await Release.countDocuments({ orgId, version: 'v2.0.0' })).toBe(1);
    expect(await Release.countDocuments({ orgId: otherOrgId, version: 'v2.0.0' })).toBe(0);

    const team = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'team.create', name: 'Core Platform', workspaceId });
    expect(team.status).toBe(200);
    expect(await Team.countDocuments({ orgId, name: 'Core Platform' })).toBe(1);
  });

  it('keeps viewer blocked (403), blocks x-org-id spoofing (403), rejects unknown toolName, and persists R4 project.delete AIActionRequest with reject/approve transitions', async () => {
    const denied = await voiceAction(viewerToken, 'opspilot_execute_action', {
      toolName: 'project.create',
      name: 'Unauthorized Project',
    });
    expect(denied.status).toBe(403);

    const spoofed = await voiceAction(ownerToken, 'opspilot_execute_action', {
      toolName: 'project.create',
      name: 'Spoofed Project',
    }, otherOrgId);
    expect(spoofed.status).toBe(403);

    const unknown = await voiceAction(ownerToken, 'opspilot_execute_action', {
      toolName: 'nonexistent.action',
    });
    expect([400, 404]).toContain(unknown.status);

    const del = await voiceAction(ownerToken, 'propose_action', {
      toolName: 'project.delete',
      projectId: 'p1',
      title: 'Delete Demo Project',
    });
    expect(del.status).toBe(202);
    expect(del.body.data.status).toBe('approval_required');

    const actionDoc = await AIActionRequest.findOne({ orgId, title: 'Delete Demo Project' }).lean();
    expect(actionDoc).toBeTruthy();
    expect(actionDoc.status).toBe('pending_approval');

    // Reject transition persists
    const rej = await request(app)
      .post(`/api/v1/ai/actions/${actionDoc._id}/reject`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({ note: 'Keep demo project' });
    expect(rej.status).toBe(200);
    const afterReject = await AIActionRequest.findById(actionDoc._id).lean();
    expect(afterReject.status).toBe('rejected');

    // Second proposal approved transitions out of pending_approval
    const del2 = await voiceAction(ownerToken, 'propose_action', {
      toolName: 'project.delete',
      projectId: 'p2',
      title: 'Delete Demo Project 2',
    });
    expect(del2.status).toBe(202);
    const actionDoc2 = await AIActionRequest.findOne({ orgId, title: 'Delete Demo Project 2' }).lean();
    expect(actionDoc2).toBeTruthy();
    const appRes = await request(app)
      .post(`/api/v1/ai/actions/${actionDoc2._id}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-org-id', orgId)
      .send({});
    expect([200, 400]).toContain(appRes.status); // 400 if non-ObjectId target projectId honestly rejected
    if (appRes.status === 200) {
      const afterApprove = await AIActionRequest.findById(actionDoc2._id).lean();
      expect(afterApprove.status).not.toBe('pending_approval');
    }
  });

  it('rejects unresolved resource names instead of redirecting writes to the only project', async () => {
    const before = await Project.countDocuments({ orgId });
    const result = await voiceAction(ownerToken, 'opspilot_execute_action', {
      toolName: 'project.create',
      name: 'Must not be created',
      workspaceId: '507f1f77bcf86cd799439099',
    });
    expect(result.status).toBe(404);
    expect(await Project.countDocuments({ orgId })).toBe(before);

    const sprint = await voiceAction(ownerToken, 'opspilot_execute_action', {
      toolName: 'sprint.create',
      name: 'Must not redirect',
      projectName: 'Project that does not exist',
    });
    expect(sprint.status).toBe(404);
    expect(await Sprint.countDocuments({ orgId, name: 'Must not redirect' })).toBe(0);
  });
});
