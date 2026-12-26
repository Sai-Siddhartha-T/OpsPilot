import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { Project, Sprint, WorkItem } from './models/engineering.js';
import { Membership, Team, User, Workspace } from './models/identity.js';
import { connectIsolatedTestDb, disconnectIsolatedTestDb } from './test/mongoHelper.js';

describe('OpsPilot — Direct R2 Sidebar Actions via JARVIS Voice & Text', () => {
  const app = createApp();
  let ownerToken;
  let viewerToken;
  let orgId;

  beforeAll(async () => {
    await connectIsolatedTestDb('jarvis_actions');
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: `ja-owner-${Date.now()}@opspilot.dev`,
      password: 'Password123!',
      name: 'Actions Owner',
      orgName: `JA Org ${Date.now()}`,
    });
    ownerToken = reg.body.accessToken;
    orgId = reg.body.organization.id;

    const viewerEmail = `ja-viewer-${Date.now()}@opspilot.dev`;
    const viewerUser = await User.create({
      email: viewerEmail,
      name: 'Viewer',
      passwordHash: await bcrypt.hash('Password123!', 8),
    });
    await Membership.create({ orgId, userId: viewerUser._id, role: 'viewer', status: 'active' });
    viewerToken = (await request(app).post('/api/v1/auth/login').send({ email: viewerEmail, password: 'Password123!' })).body.accessToken;
  });

  afterAll(async () => {
    await disconnectIsolatedTestDb();
  });

  const voiceAction = (token, toolName, args) =>
    request(app)
      .post('/api/v1/voice/tool-call')
      .set('Authorization', `Bearer ${token}`)
      .set('x-org-id', orgId)
      .send({ toolName, args });

  it('executes project, workspace, sprint, workitem, status update, incident, release, and team actions directly', async () => {
    const ws = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'workspace.create', name: 'Platform' });
    expect(ws.status).toBe(200);
    expect(await Workspace.countDocuments({ orgId, name: 'Platform' })).toBe(1);

    const proj = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'project.create', name: 'Demo Project' });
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

    const rel = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'release.create', version: 'v2.0.0' });
    expect(rel.status).toBe(200);

    const team = await voiceAction(ownerToken, 'opspilot_execute_action', { toolName: 'team.create', name: 'Core Platform' });
    expect(team.status).toBe(200);
    expect(await Team.countDocuments({ orgId, name: 'Core Platform' })).toBe(1);
  });

  it('keeps viewer blocked (403) and keeps R4 project.delete HITL-gated (202)', async () => {
    const denied = await voiceAction(viewerToken, 'opspilot_execute_action', {
      toolName: 'project.create',
      name: 'Unauthorized Project',
    });
    expect(denied.status).toBe(403);

    const del = await voiceAction(ownerToken, 'propose_action', {
      toolName: 'project.delete',
      projectId: 'p1',
      title: 'Delete Demo Project',
    });
    expect(del.status).toBe(202);
    expect(del.body.data.status).toBe('approval_required');
  });
});
