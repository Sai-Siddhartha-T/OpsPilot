import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { env } from '../config/env.js';
import { CodingSession } from '../models/codingSession.js';
import { Project, Sprint, WorkItem } from '../models/engineering.js';
import { GitHubInstallation, Repository } from '../models/github.js';
import { Team, Workspace } from '../models/identity.js';
import { AgentRun, AIActionRequest } from '../models/ai.js';
import { syncInstallationForOrg } from '../queues/githubQueue.js';
import { emitToRoom } from '../realtime/socket.js';
import { evaluateCoderPolicy } from '../services/coderPolicy.js';
import { isGitHubAppConfigured } from '../services/github.js';
import { Errors } from '../utils/errors.js';
import { computePayloadHash } from '../utils/hash.js';
import { signAgentDelegationToken } from '../utils/jwt.js';
import { getToolSpec } from './toolRegistry.js';

const getModel = (name) => mongoose.models[name] || null;

function slugify(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || `ws-${Date.now()}`;
}

function makeProjectKey(name) {
  const letters = String(name || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4);
  return letters.length >= 2 ? letters : `PRJ${Math.floor(10 + Math.random() * 89)}`;
}

async function resolveWorkspace(orgId, userId, requestedWorkspaceId) {
  if (requestedWorkspaceId) {
    if (!mongoose.isValidObjectId(requestedWorkspaceId)) throw Errors.badRequest('Invalid workspace ID');
    const found = await Workspace.findOne({ _id: requestedWorkspaceId, orgId }).lean();
    if (!found) throw Errors.notFound('Workspace in the active organization');
    return found;
  }
  const existing = await Workspace.find({ orgId }).sort({ createdAt: 1 }).limit(2).lean();
  if (existing.length === 1) return existing[0];
  if (existing.length > 1) throw Errors.badRequest('Workspace is ambiguous; provide workspaceId.');
  return Workspace.create({
    orgId,
    name: 'Default Workspace',
    slug: 'default',
    description: 'Auto-created default workspace',
    createdBy: userId,
  });
}

async function resolveProject(orgId, projectId, projectName) {
  if (projectId) {
    if (!mongoose.isValidObjectId(projectId)) throw Errors.badRequest('Invalid project ID');
    const found = await Project.findOne({ _id: projectId, orgId }).lean();
    if (!found) throw Errors.notFound('Project in the active organization');
    return found;
  }
  if (projectName) {
    const byName = await Project.find({
      orgId,
      name: new RegExp(`^${String(projectName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    }).limit(2).lean();
    if (byName.length > 1) throw Errors.badRequest('Project name is ambiguous; provide projectId.');
    if (!byName.length) throw Errors.notFound('Project');
    return byName[0];
  }
  const active = await Project.find({ orgId, status: 'active' }).sort({ createdAt: -1 }).limit(2).lean();
  if (active.length > 1) throw Errors.badRequest('Project is ambiguous; provide projectId or projectName.');
  return active[0] || null;
}

async function resolveNamedResource(Model, query, label) {
  const matches = await Model.find(query).limit(2).lean();
  if (matches.length > 1) throw Errors.badRequest(`${label} is ambiguous; provide its ID.`);
  if (!matches.length) throw Errors.notFound(label);
  return matches[0];
}

/**
 * Direct R2 reversible sidebar action tools.
 * Every tool enforces the authenticated user's exact RBAC permissions and tenant scope (`orgId`).
 * Critical/destructive operations (R4: project.delete, RBAC changes, credential revocation)
 * remain strictly HITL-gated.
 */
export const ACTION_TOOLS = [
  {
    name: 'workspace.create',
    description: 'Directly create a new workspace inside the authenticated organization.',
    category: 'projects',
    operation: 'write',
    permissions: ['workspace:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 6000,
    inputSchema: z.object({
      name: z.string().min(2).max(80),
      description: z.string().max(400).optional(),
    }),
    async handler({ args, context }) {
      const baseSlug = slugify(args.name);
      const exists = await Workspace.exists({ orgId: context.orgId, slug: baseSlug });
      const slug = exists ? `${baseSlug}-${Math.floor(100 + Math.random() * 899)}` : baseSlug;
      const ws = await Workspace.create({
        orgId: context.orgId,
        name: args.name.trim(),
        slug,
        description: args.description?.trim() || '',
        createdBy: context.userId,
      });
      return { id: String(ws._id), name: ws.name, slug: ws.slug, status: 'created' };
    },
  },
  {
    name: 'project.create',
    description: 'Directly create a new engineering project inside the user organization & workspace.',
    category: 'projects',
    operation: 'write',
    permissions: ['project:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 6000,
    inputSchema: z.object({
      name: z.string().min(2).max(100),
      key: z.string().min(2).max(10).optional(),
      description: z.string().max(500).optional(),
      workspaceId: z.string().optional(),
      defaultBranch: z.string().min(1).max(80).optional(),
    }),
    async handler({ args, context }) {
      const ws = await resolveWorkspace(context.orgId, context.userId, args.workspaceId);
      const baseKey = (args.key || makeProjectKey(args.name)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'PRJ';
      const exists = await Project.exists({ orgId: context.orgId, key: baseKey });
      const key = exists ? `${baseKey}${Math.floor(10 + Math.random() * 89)}` : baseKey;
      const project = await Project.create({
        orgId: context.orgId,
        workspaceId: ws._id,
        name: args.name.trim(),
        key,
        description: args.description?.trim() || '',
        defaultBranch: args.defaultBranch || 'main',
        status: 'active',
        createdBy: context.userId,
      });
      return {
        id: String(project._id),
        projectId: String(project._id),
        name: project.name,
        key: project.key,
        workspaceId: String(ws._id),
        workspaceName: ws.name,
        status: 'created',
      };
    },
  },
  {
    name: 'sprint.create',
    description: 'Directly create a new sprint inside a project.',
    category: 'sprints',
    operation: 'write',
    permissions: ['sprint:manage'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 6000,
    inputSchema: z.object({
      name: z.string().min(2).max(100),
      goal: z.string().max(400).optional(),
      projectId: z.string().optional(),
      projectName: z.string().optional(),
      status: z.enum(['planned', 'active', 'completed']).optional(),
    }),
    async handler({ args, context }) {
      const project = await resolveProject(context.orgId, args.projectId, args.projectName);
      if (!project) {
        throw Errors.badRequest('No active project found. Create a project first.');
      }
      const sprint = await Sprint.create({
        orgId: context.orgId,
        workspaceId: project.workspaceId,
        projectId: project._id,
        name: args.name.trim(),
        goal: args.goal?.trim() || '',
        status: args.status || 'planned',
        createdBy: context.userId,
      });
      return {
        id: String(sprint._id),
        name: sprint.name,
        status: sprint.status,
        projectId: String(project._id),
        projectName: project.name,
      };
    },
  },
  {
    name: 'workitem.create_direct',
    description: 'Directly create a task, bug, or story in the active project.',
    category: 'engineering',
    operation: 'write',
    permissions: ['workitem:create'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 6000,
    inputSchema: z.object({
      title: z.string().min(2).max(200),
      type: z.enum(['task', 'bug', 'story', 'epic']).optional(),
      priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
      status: z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done']).optional(),
      description: z.string().max(2000).optional(),
      projectId: z.string().optional(),
      projectName: z.string().optional(),
    }),
    async handler({ args, context }) {
      const project = await resolveProject(context.orgId, args.projectId, args.projectName);
      if (!project) {
        throw Errors.badRequest('No active project found. Create a project first.');
      }
      const updated = await Project.findOneAndUpdate(
        { _id: project._id, orgId: context.orgId },
        { $inc: { nextIssueNumber: 1 } },
        { returnDocument: 'before' }
      ).lean();
      const issueNum = updated?.nextIssueNumber || 1;
      const issueKey = `${project.key}-${issueNum}`;
      const item = await WorkItem.create({
        orgId: context.orgId,
        workspaceId: project.workspaceId,
        projectId: project._id,
        issueKey,
        title: args.title.trim(),
        type: args.type || 'task',
        priority: args.priority || 'medium',
        status: args.status || 'todo',
        description: args.description || '',
        reporterId: context.userId,
      });
      return {
        id: String(item._id),
        projectId: String(project._id),
        issueKey: item.issueKey,
        title: item.title,
        type: item.type,
        priority: item.priority,
        status: item.status,
        projectName: project.name,
      };
    },
  },
  {
    name: 'workitem.update_status',
    description: 'Directly move a work item (by issueKey or id) to a new Kanban status.',
    category: 'engineering',
    operation: 'write',
    permissions: ['workitem:update'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R2',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      issueKey: z.string().min(2),
      status: z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done']),
    }),
    async handler({ args, context }) {
      const item = await WorkItem.findOneAndUpdate(
        { orgId: context.orgId, issueKey: args.issueKey.toUpperCase() },
        { $set: { status: args.status } },
        { returnDocument: 'after' }
      ).lean();
      if (!item) throw Errors.notFound(`WorkItem ${args.issueKey}`);
      return {
        id: String(item._id),
        projectId: String(item.projectId),
        issueKey: item.issueKey,
        status: item.status,
      };
    },
  },
  {
    name: 'workitem.update',
    description: 'Edit a Kanban work item, task, story, or bug (title, description, type, priority, status, storyPoints, or sprint) by issueKey.',
    category: 'engineering',
    operation: 'write',
    permissions: ['workitem:update'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R2',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 6000,
    inputSchema: z.object({
      issueKey: z.string().min(2),
      title: z.string().min(2).max(200).optional(),
      description: z.string().max(2000).optional(),
      type: z.enum(['task', 'bug', 'story', 'epic']).optional(),
      priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
      status: z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done']).optional(),
      storyPoints: z.number().min(0).max(100).nullable().optional(),
      sprintName: z.string().max(100).optional(),
    }),
    async handler({ args, context }) {
      const update = {};
      if (args.title !== undefined) update.title = args.title.trim();
      if (args.description !== undefined) update.description = args.description;
      if (args.type !== undefined) update.type = args.type;
      if (args.priority !== undefined) update.priority = args.priority;
      if (args.status !== undefined) update.status = args.status;
      if (args.storyPoints !== undefined) update.storyPoints = args.storyPoints;
      if (args.sprintName) {
        const escaped = args.sprintName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const matches = await Sprint.find({
          orgId: context.orgId,
          name: new RegExp(`^${escaped}$`, 'i'),
        }).limit(2).lean();
        if (matches.length > 1) throw Errors.badRequest('Sprint name is ambiguous; provide a unique sprint name.');
        const sprint = matches[0];
        if (!sprint) throw Errors.notFound('Sprint');
        const targetItem = await WorkItem.findOne({ orgId: context.orgId, issueKey: args.issueKey.toUpperCase() }).select('projectId').lean();
        if (!targetItem) throw Errors.notFound(`WorkItem ${args.issueKey}`);
        if (String(sprint.projectId) !== String(targetItem.projectId)) {
          throw Errors.badRequest('Sprint must belong to the work item project.');
        }
        update.sprintId = sprint._id;
      }
      if (Object.keys(update).length === 0) {
        throw Errors.badRequest('Provide at least one field to update.');
      }
      const item = await WorkItem.findOneAndUpdate(
        { orgId: context.orgId, issueKey: args.issueKey.toUpperCase() },
        { $set: update },
        { returnDocument: 'after' }
      ).lean();
      if (!item) throw Errors.notFound(`WorkItem ${args.issueKey}`);
      return {
        id: String(item._id),
        projectId: String(item.projectId),
        issueKey: item.issueKey,
        title: item.title,
        type: item.type,
        priority: item.priority,
        status: item.status,
        storyPoints: item.storyPoints ?? null,
      };
    },
  },
  {
    name: 'sprint.update',
    description: 'Edit an existing sprint (rename, update goal, or change status to planned/active/completed).',
    category: 'sprints',
    operation: 'write',
    permissions: ['sprint:manage'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R2',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 6000,
    inputSchema: z.object({
      sprintId: z.string().optional(),
      sprintName: z.string().min(1).max(100).optional(),
      name: z.string().min(2).max(100).optional(),
      goal: z.string().max(400).optional(),
      status: z.enum(['planned', 'active', 'completed']).optional(),
    }),
    async handler({ args, context }) {
      let query = null;
      if (args.sprintId) {
        if (!mongoose.isValidObjectId(args.sprintId)) throw Errors.badRequest('Invalid sprint ID');
        query = { _id: args.sprintId, orgId: context.orgId };
      } else if (args.sprintName || args.name) {
        const lookup = String(args.sprintName || args.name).trim();
        const escaped = lookup.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const sprint = await resolveNamedResource(Sprint, { orgId: context.orgId, name: new RegExp(`^${escaped}$`, 'i') }, 'Sprint');
        query = { _id: sprint._id, orgId: context.orgId };
      } else {
        throw Errors.badRequest('Provide sprintId or sprintName to select a sprint.');
      }
      const update = {};
      if (args.name !== undefined && args.sprintName !== undefined) update.name = args.name.trim();
      else if (args.name !== undefined && args.sprintId) update.name = args.name.trim();
      if (args.goal !== undefined) update.goal = args.goal.trim();
      if (args.status !== undefined) update.status = args.status;
      if (Object.keys(update).length === 0) {
        throw Errors.badRequest('Provide goal, status, or new name to update.');
      }
      const sprint = await Sprint.findOneAndUpdate(query, { $set: update }, { returnDocument: 'after' }).lean();
      if (!sprint) throw Errors.notFound('Sprint');
      return {
        id: String(sprint._id),
        projectId: String(sprint.projectId),
        name: sprint.name,
        goal: sprint.goal,
        status: sprint.status,
      };
    },
  },
  {
    name: 'incident.create',
    description: 'Directly log a new operational incident inside Incidents & SRE.',
    category: 'incidents',
    operation: 'write',
    permissions: ['incident:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200),
      severity: z.string().optional(),
      summary: z.string().max(1000).optional(),
    }),
    async handler({ args, context }) {
      const Incident = getModel('Incident');
      if (!Incident) throw Errors.notFound('Incident model');
      const requestedSeverity = String(args.severity || 'sev2').trim().toLowerCase();
      const severity = ['sev1', 'sev2', 'sev3', 'sev4'].includes(requestedSeverity) ? requestedSeverity : 'sev2';
      const inc = await Incident.create({
        orgId: context.orgId,
        title: args.title.trim(),
        severity,
        status: 'investigating',
        summary: args.summary || '',
        timeline: [{ message: 'Incident opened via JARVIS', authorId: context.userId }],
        createdBy: context.userId,
      });
      return { id: String(inc._id), title: inc.title, severity: inc.severity, status: inc.status };
    },
  },
  {
    name: 'incident.update',
    description: 'Update an incident status (investigating/identified/monitoring/resolved), severity, or postmortem.',
    category: 'incidents',
    operation: 'write',
    permissions: ['incident:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      incidentId: z.string().optional(),
      title: z.string().min(2).max(200).optional(),
      status: z.enum(['investigating', 'identified', 'monitoring', 'resolved']).optional(),
      severity: z.string().optional(),
      postmortem: z.string().max(4000).optional(),
    }),
    async handler({ args, context }) {
      const Incident = getModel('Incident');
      if (!Incident) throw Errors.notFound('Incident model');
      let query;
      if (args.incidentId) {
        if (!mongoose.isValidObjectId(args.incidentId)) throw Errors.badRequest('Invalid incident ID');
        query = { _id: args.incidentId, orgId: context.orgId };
      } else if (args.title) {
        const escaped = args.title.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const incident = await resolveNamedResource(Incident, { orgId: context.orgId, title: new RegExp(`^${escaped}$`, 'i') }, 'Incident');
        query = { _id: incident._id, orgId: context.orgId };
      } else {
        throw Errors.badRequest('Provide incidentId or exact title to select an incident.');
      }
      const update = {};
      if (args.status) {
        update.status = args.status;
        update.resolvedAt = args.status === 'resolved' ? new Date() : null;
      }
      if (args.severity) {
        const sev = args.severity.trim().toLowerCase();
        if (['sev1', 'sev2', 'sev3', 'sev4'].includes(sev)) update.severity = sev;
      }
      if (args.postmortem !== undefined) update.postmortem = args.postmortem;
      if (Object.keys(update).length === 0) throw Errors.badRequest('Provide status, severity, or postmortem to update.');
      const inc = await Incident.findOneAndUpdate(query, { $set: update }, { returnDocument: 'after' }).lean();
      if (!inc) throw Errors.notFound('Incident');
      return { id: String(inc._id), title: inc.title, severity: inc.severity, status: inc.status };
    },
  },
  {
    name: 'release.update',
    description: 'Update a release status (draft/ready/deployed/rolled_back), environment, or notes by version.',
    category: 'releases',
    operation: 'write',
    permissions: ['release:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      releaseId: z.string().optional(),
      version: z.string().min(1).max(60).optional(),
      environment: z.enum(['dev', 'staging', 'production']).optional(),
      status: z.enum(['draft', 'ready', 'deployed']).optional(),
      notes: z.string().max(1000).optional(),
    }),
    async handler({ args, context }) {
      const Release = getModel('Release');
      if (!Release) throw Errors.notFound('Release model');
      let query;
      if (args.releaseId) {
        if (!mongoose.isValidObjectId(args.releaseId)) throw Errors.badRequest('Invalid release ID');
        query = { _id: args.releaseId, orgId: context.orgId };
      } else if (args.version) {
        query = { orgId: context.orgId, version: args.version.trim() };
      } else {
        throw Errors.badRequest('Provide releaseId or version to select a release.');
      }
      const update = {};
      if (args.environment) update.environment = args.environment;
      if (args.status) {
        update.status = args.status;
        if (args.status === 'deployed') update.deployedAt = new Date();
      }
      if (args.notes !== undefined) update.notes = args.notes;
      if (Object.keys(update).length === 0) throw Errors.badRequest('Provide status, environment, or notes to update.');
      const rel = await Release.findOneAndUpdate(query, { $set: update }, { returnDocument: 'after' }).lean();
      if (!rel) throw Errors.notFound('Release');
      return { id: String(rel._id), version: rel.version, environment: rel.environment, status: rel.status };
    },
  },
  {
    name: 'security.create_finding',
    description: 'Log a new security finding inside the Security Center.',
    category: 'security',
    operation: 'write',
    permissions: ['security:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200),
      severity: z.enum(['critical', 'high', 'medium', 'low']).optional(),
      source: z.enum(['sast', 'dependency', 'secret', 'rbac', 'manual']).optional(),
      remediation: z.string().max(1000).optional(),
    }),
    async handler({ args, context }) {
      const SecurityFinding = getModel('SecurityFinding');
      if (!SecurityFinding) throw Errors.notFound('SecurityFinding model');
      const doc = await SecurityFinding.create({
        orgId: context.orgId,
        title: args.title.trim(),
        severity: args.severity || 'high',
        source: args.source || 'manual',
        status: 'open',
        remediation: args.remediation || '',
        createdBy: context.userId,
      });
      return { id: String(doc._id), title: doc.title, severity: doc.severity, status: doc.status };
    },
  },
  {
    name: 'security.update_finding',
    description: 'Update status or remediation guidance on an existing security finding.',
    category: 'security',
    operation: 'write',
    permissions: ['security:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      findingId: z.string().optional(),
      title: z.string().min(2).max(200).optional(),
      status: z.enum(['open', 'in_remediation', 'mitigated', 'accepted']).optional(),
      remediation: z.string().max(1000).optional(),
    }),
    async handler({ args, context }) {
      const SecurityFinding = getModel('SecurityFinding');
      if (!SecurityFinding) throw Errors.notFound('SecurityFinding model');
      let query;
      if (args.findingId && mongoose.isValidObjectId(args.findingId)) {
        query = { _id: args.findingId, orgId: context.orgId };
      } else if (args.title) {
        const escaped = args.title.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query = { orgId: context.orgId, title: new RegExp(escaped, 'i') };
      } else {
        throw Errors.badRequest('Provide findingId or title.');
      }
      const update = {};
      if (args.status) update.status = args.status;
      if (args.remediation !== undefined) update.remediation = args.remediation;
      const doc = await SecurityFinding.findOneAndUpdate(query, { $set: update }, { returnDocument: 'after' }).lean();
      if (!doc) throw Errors.notFound('Security finding');
      return { id: String(doc._id), title: doc.title, status: doc.status, severity: doc.severity };
    },
  },
  {
    name: 'service.create',
    description: 'Register a new microservice & SLO target inside Services & SLOs.',
    category: 'services',
    operation: 'write',
    permissions: ['incident:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      name: z.string().min(2).max(100),
      owner: z.string().max(80).optional(),
      tier: z.enum(['tier0', 'tier1', 'tier2', 'tier3']).optional(),
      sloTargetPct: z.number().min(90).max(100).optional(),
    }),
    async handler({ args, context }) {
      const Service = getModel('Service');
      if (!Service) throw Errors.notFound('Service model');
      const svc = await Service.findOneAndUpdate(
        { orgId: context.orgId, name: args.name.trim() },
        {
          $setOnInsert: {
            orgId: context.orgId,
            name: args.name.trim(),
            owner: args.owner?.trim() || 'platform',
            tier: args.tier || 'tier1',
            sloTargetPct: args.sloTargetPct ?? 99.9,
            health: 'healthy',
          },
        },
        { upsert: true, returnDocument: 'after' }
      ).lean();
      return { id: String(svc._id), name: svc.name, tier: svc.tier, health: svc.health, sloTargetPct: svc.sloTargetPct };
    },
  },
  {
    name: 'service.update',
    description: 'Update health status, owner, tier, or SLO target for a registered service.',
    category: 'services',
    operation: 'write',
    permissions: ['incident:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      name: z.string().min(2).max(100),
      health: z.enum(['healthy', 'degraded', 'down']).optional(),
      tier: z.enum(['tier0', 'tier1', 'tier2', 'tier3']).optional(),
      owner: z.string().max(80).optional(),
      sloTargetPct: z.number().min(90).max(100).optional(),
    }),
    async handler({ args, context }) {
      const Service = getModel('Service');
      if (!Service) throw Errors.notFound('Service model');
      const update = {};
      if (args.health) update.health = args.health;
      if (args.tier) update.tier = args.tier;
      if (args.owner) update.owner = args.owner.trim();
      if (args.sloTargetPct !== undefined) update.sloTargetPct = args.sloTargetPct;
      if (Object.keys(update).length === 0) throw Errors.badRequest('Provide at least one field to update.');
      const escaped = args.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const svc = await Service.findOneAndUpdate(
        { orgId: context.orgId, name: new RegExp(`^${escaped}$`, 'i') },
        { $set: update },
        { returnDocument: 'after' }
      ).lean();
      if (!svc) throw Errors.notFound(`Service "${args.name}"`);
      return { id: String(svc._id), name: svc.name, health: svc.health, tier: svc.tier, sloTargetPct: svc.sloTargetPct };
    },
  },
  {
    name: 'github.sync_now',
    description: 'Trigger a live repository and pull-request sync for the organization active GitHub App installation.',
    category: 'github',
    operation: 'write',
    permissions: ['github:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 30_000,
    inputSchema: z.object({}).default({}),
    async handler({ context }) {
      if (!isGitHubAppConfigured()) {
        throw Errors.badRequest('GitHub App is not configured on this server.');
      }
      const activeInsts = await GitHubInstallation.find({ orgId: context.orgId, status: 'active' }).lean();
      if (activeInsts.length === 0) {
        throw Errors.badRequest('No active GitHub App installation connected.');
      }
      let reposSynced = 0;
      let prsSynced = 0;
      for (const inst of activeInsts) {
        const r = await syncInstallationForOrg(context.orgId, inst.installationId);
        reposSynced += r.reposSynced;
        prsSynced += r.prsSynced;
      }
      return { reposSynced, prsSynced, installationsSynced: activeInsts.length, status: 'synced' };
    },
  },
  {
    name: 'agents.dispatch_run',
    description: 'Dispatch a multi-agent engineering collaboration run inside Agent Monitor.',
    category: 'agents',
    operation: 'write',
    permissions: ['ai:invoke'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 45_000,
    inputSchema: z.object({
      prompt: z.string().min(4).max(3000),
      collaborative: z.boolean().optional(),
      llmProvider: z.enum(['gemini', 'openai', 'anthropic', 'ollama']).optional(),
    }),
    async handler({ args, context }) {
      const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/agents/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': env.AI_SERVICE_TOKEN,
        },
        body: JSON.stringify({
          org_id: context.orgId,
          user_id: context.userId,
          delegation_token: signAgentDelegationToken({ userId: context.userId, orgId: context.orgId }),
          run_id: `run_${crypto.randomBytes(6).toString('hex')}`,
          prompt: args.prompt.trim(),
          collaborative: args.collaborative !== undefined ? Boolean(args.collaborative) : true,
          llm_provider: args.llmProvider || 'gemini',
        }),
        signal: AbortSignal.timeout(40_000),
      });
      if (!aiRes.ok) {
        throw Errors.badRequest(`Agent orchestration returned HTTP ${aiRes.status}`);
      }
      const out = await aiRes.json();
      const run = await AgentRun.create({
        orgId: context.orgId,
        userId: context.userId,
        prompt: args.prompt.trim(),
        selectedAgent: out.selectedAgent || 'supervisor',
        targetAgents: out.targetAgents || [],
        agentTitle: out.agentTitle || 'Multi-Agent Workforce',
        agentMessages: out.agentMessages || [],
        response: out.response || '',
        provider: out.provider || 'gemini',
        model: out.model || null,
        totalLatencyMs: out.totalLatencyMs || 0,
        totalTokens: out.totalTokens || 0,
        estimatedCostUsd: out.estimatedCostUsd || 0,
        events: out.events || [],
        toolResults: out.toolResults || [],
        evidence: out.evidence || [],
        replanningCount: out.replanningCount || 0,
      });
      const createdActions = [];
      for (const proposed of out.proposedActions || []) {
        const actionType = String(proposed?.actionType || '');
        const spec = getToolSpec(actionType);
        if (!spec?.requiresApproval) {
          throw Errors.badRequest(`Agent proposed unregistered or non-approval tool: ${actionType || '(empty)'}`);
        }
        const rawPayload = proposed?.payload && typeof proposed.payload === 'object' ? proposed.payload : {};
        const parsedPayload = spec.inputSchema.safeParse(rawPayload);
        if (!parsedPayload.success) {
          throw Errors.badRequest(
            `Invalid payload for proposed ${actionType}: ${parsedPayload.error.issues.map((issue) => issue.message).join('; ')}`
          );
        }
        const payload = { ...parsedPayload.data };
        if (actionType === 'workitem.create' && rawPayload.status === 'todo') payload.status = 'todo';
        const action = await AIActionRequest.create({
          orgId: context.orgId,
          workspaceId: context.workspaceId || null,
          runId: run._id,
          threadId: context.threadId || null,
          requestedByUserId: context.userId,
          requestedByAgent: proposed.agent || out.selectedAgent || null,
          actionType,
          riskLevel: spec.approvalRiskLevel || (spec.risk === 'R4' ? 'high_risk' : 'standard'),
          title: String(proposed.title || payload.title || `Approved ${actionType}`).slice(0, 140),
          rationale: String(proposed.rationale || '').slice(0, 2000),
          targetResource: proposed.targetResource || null,
          payload,
          payloadVersion: 1,
          payloadHash: computePayloadHash(payload),
          status: 'pending_approval',
        });
        createdActions.push(action);
        emitToRoom(`org:${context.orgId}`, SOCKET_EVENTS.AI_ACTION_REQUESTED, action);
        emitToRoom(`org:${context.orgId}`, SOCKET_EVENTS.AI_APPROVAL_REQUESTED, action);
      }
      return {
        id: String(run._id),
        selectedAgent: run.selectedAgent,
        agentTitle: run.agentTitle,
        model: run.model,
        responsePreview: String(run.response || '').slice(0, 400),
        approvalActionIds: createdActions.map((action) => String(action._id)),
      };
    },
  },
  {
    name: 'release.create',
    description: 'Directly create a new release record inside Releases.',
    category: 'releases',
    operation: 'write',
    permissions: ['release:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      version: z.string().min(1).max(60),
      environment: z.enum(['dev', 'staging', 'production']).optional(),
      notes: z.string().max(1000).optional(),
    }),
    async handler({ args, context }) {
      const Release = getModel('Release');
      if (!Release) throw Errors.notFound('Release model');
      const rel = await Release.create({
        orgId: context.orgId,
        version: args.version.trim(),
        environment: args.environment || 'staging',
        status: 'draft',
        notes: args.notes || '',
        createdBy: context.userId,
      });
      return { id: String(rel._id), version: rel.version, environment: rel.environment, status: rel.status };
    },
  },
  {
    name: 'team.create',
    description: 'Directly create a new engineering team inside the organization.',
    category: 'team',
    operation: 'write',
    permissions: ['team:manage'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      name: z.string().min(2).max(80),
      description: z.string().max(400).optional(),
      workspaceId: z.string().optional(),
    }),
    async handler({ args, context }) {
      const ws = await resolveWorkspace(context.orgId, context.userId, args.workspaceId);
      const team = await Team.create({
        orgId: context.orgId,
        workspaceId: ws._id,
        name: args.name.trim(),
        description: args.description?.trim() || '',
        leadUserId: context.userId,
        memberUserIds: [context.userId],
      });
      return { id: String(team._id), name: team.name, workspaceId: String(ws._id), status: 'created' };
    },
  },
  {
    name: 'coder.launch_session',
    description:
      'Autonomously launch a Dev Workforce coding session against a connected GitHub repository, generate real reviewable source code, run the SOC 2 CC6.8 policy gate, and optionally queue a Draft PR HITL approval request.',
    category: 'coder',
    operation: 'write',
    permissions: ['ai:invoke'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R2',
    requiresApproval: false,
    idempotent: false,
    timeoutMs: 55_000,
    inputSchema: z.object({
      repoFullName: z.string().min(2).max(160),
      taskPrompt: z.string().min(4).max(4000),
      baseBranch: z.string().min(1).max(80).optional(),
      llmProvider: z.string().optional(),
      llmModel: z.string().optional(),
      requestPr: z.boolean().optional(),
      draft: z.boolean().optional(),
    }),
    async handler({ args, context }) {
      const requested = String(args.repoFullName).trim();
      const escaped = requested.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const activeInstallations = await GitHubInstallation.find({ orgId: context.orgId, status: 'active' })
        .select('installationId')
        .lean();
      const activeInstallationIds = activeInstallations.map((item) => item.installationId);
      if (!activeInstallationIds.length) throw Errors.conflict('An active GitHub App installation is required for coding sessions.');
      const matches = await Repository.find({
        orgId: context.orgId,
        installationId: { $in: activeInstallationIds },
        fullName: new RegExp(`^${escaped}$`, 'i'),
      }).limit(2).select('fullName defaultBranch').lean();
      if (!matches.length) throw Errors.notFound('Connected repository in the active organization');
      if (matches.length > 1) throw Errors.badRequest('Repository name is ambiguous; use its exact connected name.');
      const matched = matches[0];
      const repoFullName = matched.fullName;
      const baseBranch = args.baseBranch || matched.defaultBranch || 'main';
      const taskPrompt = args.taskPrompt.trim();
      const llmProvider = args.llmProvider || 'gemini';
      const llmModel = args.llmModel ? String(args.llmModel).trim() : undefined;

      const branchSlug = taskPrompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32);
      const branchName = `opspilot/${branchSlug || 'task'}-${Date.now().toString(36)}`;

      let aiPlan = {
        plan: ['Inspect repository', 'Generate source edits', 'Run SOC 2 policy gate', 'Request Draft PR approval'],
        proposedEdits: [],
        summary: 'Fallback plan created (AI service unavailable).',
        toolSteps: [],
        provider: null,
        model: null,
      };

      try {
        const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/coder/plan`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-service-token': env.AI_SERVICE_TOKEN,
          },
          body: JSON.stringify({
            org_id: context.orgId,
            repo_full_name: repoFullName,
            task_prompt: taskPrompt,
            base_branch: baseBranch,
            llm_provider: llmProvider,
            ...(llmModel ? { llm_model: llmModel } : {}),
          }),
          signal: AbortSignal.timeout(45_000),
        });
        if (aiRes.ok) {
          aiPlan = await aiRes.json();
        }
      } catch {
        // keep honest fallback
      }

      const policyReport = evaluateCoderPolicy(aiPlan.proposedEdits || []);
      const toolSteps = [...(aiPlan.toolSteps || [])];
      const hasNoFiles = policyReport.checkedFiles === 0 || policyReport.filesWithContent === 0;
      toolSteps.push({
        tool: 'soc2_policy_gate',
        args: { checkedFiles: policyReport.checkedFiles, sha256: policyReport.sha256Digest.slice(0, 12) },
        resultSummary: !policyReport.passed
          ? `Blocked: ${policyReport.blockers.map((b) => b.message).join('; ').slice(0, 180)}`
          : hasNoFiles
            ? 'Skipped — no generated files to scan (LLM fallback)'
            : `Passed (${policyReport.filesWithContent}/${policyReport.checkedFiles} files with code, ${policyReport.warnings.length} warnings)`,
        status: !policyReport.passed ? 'error' : hasNoFiles ? 'warning' : 'ok',
      });

      const session = await CodingSession.create({
        orgId: context.orgId,
        createdBy: context.userId,
        repoFullName,
        baseBranch,
        branchName,
        taskPrompt,
        status: policyReport.passed ? 'planned' : 'policy_blocked',
        plan: aiPlan.plan || [],
        proposedEdits: aiPlan.proposedEdits || [],
        summary: aiPlan.summary || '',
        policyReport,
        toolSteps,
        provider: aiPlan.provider || null,
        model: aiPlan.model || null,
      });

      let approvalAction = null;
      if (args.requestPr && policyReport.passed && policyReport.filesWithContent > 0) {
        const draft = args.draft !== undefined ? Boolean(args.draft) : true;
        const payload = {
          codingSessionId: session._id.toString(),
          repoFullName: session.repoFullName,
          headBranch: session.branchName,
          baseBranch: session.baseBranch,
          draft,
          summary: session.summary,
          editsCount: session.proposedEdits.length,
          filesWithContent: policyReport.filesWithContent,
          policyDigest: policyReport.sha256Digest,
        };
        approvalAction = await AIActionRequest.create({
          orgId: context.orgId,
          requestedByUserId: context.userId,
          requestedByAgent: 'developer_agent',
          actionType: 'github.create_pr',
          riskLevel: 'high_risk',
          title: `Open ${draft ? 'Draft ' : ''}PR on ${session.repoFullName}: ${taskPrompt.slice(0, 80)}`,
          rationale:
            'Launched autonomously via JARVIS Command Center; explicit human approval is required before pushing a branch or opening a PR (SOC 2 CC8.1).',
          targetResource: `${session.repoFullName}@${session.branchName}`,
          payload,
          payloadVersion: 1,
          payloadHash: computePayloadHash(payload),
          status: 'pending_approval',
        });

        session.status = 'awaiting_approval';
        session.approvalActionId = approvalAction._id;
        session.approvalStatus = 'pending_approval';
        session.toolSteps.push({
          tool: 'create_pull_request',
          args: { repoFullName: session.repoFullName, headBranch: session.branchName, draft },
          resultSummary: `Paused for HITL approval (${approvalAction._id})`,
          status: 'approval_required',
        });
        await session.save();
      }

      return {
        id: String(session._id),
        repoFullName: session.repoFullName,
        baseBranch: session.baseBranch,
        branchName: session.branchName,
        status: session.status,
        model: session.model,
        filesCount: session.proposedEdits.length,
        files: session.proposedEdits.map((e) => ({ filePath: e.filePath, action: e.action, language: e.language || 'text' })),
        policyPassed: policyReport.passed,
        policyDigest: policyReport.sha256Digest,
        approvalActionId: approvalAction ? String(approvalAction._id) : null,
        approvalStatus: approvalAction ? approvalAction.status : null,
        payloadVersion: approvalAction ? approvalAction.payloadVersion : null,
        payloadHash: approvalAction ? approvalAction.payloadHash : null,
      };
    },
  },
];
