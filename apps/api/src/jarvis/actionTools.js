import mongoose from 'mongoose';
import { z } from 'zod';
import { Project, Sprint, WorkItem } from '../models/engineering.js';
import { Team, Workspace } from '../models/identity.js';
import { Errors } from '../utils/errors.js';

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
  if (requestedWorkspaceId && mongoose.isValidObjectId(requestedWorkspaceId)) {
    const found = await Workspace.findOne({ _id: requestedWorkspaceId, orgId }).lean();
    if (found) return found;
  }
  const existing = await Workspace.findOne({ orgId }).sort({ createdAt: 1 }).lean();
  if (existing) return existing;
  return Workspace.create({
    orgId,
    name: 'Default Workspace',
    slug: 'default',
    description: 'Auto-created default workspace',
    createdBy: userId,
  });
}

async function resolveProject(orgId, projectId, projectName) {
  if (projectId && mongoose.isValidObjectId(projectId)) {
    const found = await Project.findOne({ _id: projectId, orgId }).lean();
    if (found) return found;
  }
  if (projectName) {
    const byName = await Project.findOne({
      orgId,
      name: new RegExp(`^${String(projectName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    }).lean();
    if (byName) return byName;
  }
  return Project.findOne({ orgId, status: 'active' }).sort({ createdAt: -1 }).lean();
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
      return { id: String(item._id), issueKey: item.issueKey, status: item.status };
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
      severity: z.enum(['sev1', 'sev2', 'sev3', 'sev4']).optional(),
      summary: z.string().max(1000).optional(),
    }),
    async handler({ args, context }) {
      const Incident = getModel('Incident');
      if (!Incident) throw Errors.notFound('Incident model');
      const inc = await Incident.create({
        orgId: context.orgId,
        title: args.title.trim(),
        severity: args.severity || 'sev2',
        status: 'investigating',
        summary: args.summary || '',
        createdBy: context.userId,
      });
      return { id: String(inc._id), title: inc.title, severity: inc.severity, status: inc.status };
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
];
