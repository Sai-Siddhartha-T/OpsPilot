import { z } from 'zod';
import { Project, WorkItem } from '../models/engineering.js';
import { PullRequest, Repository } from '../models/github.js';
import { Incident, Release } from '../models/ops.js';
import { ACTION_TOOLS } from './actionTools.js';
import { PHASE4_MODULE_TOOLS } from './moduleTools.js';

export const RISK_CLASSES = {
  R0: { label: 'Read', requiresApproval: false, description: 'Read-only operations; automatic when authorized.' },
  R1: { label: 'Navigation', requiresApproval: false, description: 'Validated navigation intents; automatic when authorized.' },
  R2: { label: 'Reversible Write', requiresApproval: false, description: 'Ordinary reversible writes permitted by policy.' },
  R3: { label: 'Consequential', requiresApproval: true, description: 'Consequential operations; requires HITL approval.' },
  R4: { label: 'Critical', requiresApproval: true, description: 'Critical/destructive operations; requires elevated HITL approval.' },
};

export const REGISTERED_ROUTES = new Set([
  '/',
  '/projects',
  '/board',
  '/sprints',
  '/issues',
  '/team',
  '/audit',
  '/status',
  '/github',
  '/brain',
  '/approvals',
  '/coder',
  '/agents',
  '/incidents',
  '/services',
  '/workflows',
  '/enterprise',
  '/releases',
  '/security',
  '/analytics',
  '/predictions',
  '/traces',
]);

/**
 * Centralized, Zod-validated, RBAC-scoped JARVIS Tool Registry (Phase 3 Foundation).
 * All permissions match packages/shared/src/rbac.js exactly.
 * AI service may propose invocations, never authorize or execute them directly.
 */
export const JARVIS_TOOLS = [
  {
    name: 'project.list',
    description: 'List engineering projects in the authenticated organization.',
    category: 'projects',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const limit = args.limit ?? 25;
      const projects = await Project.find({ orgId: context.orgId })
        .select('name key status defaultBranch nextIssueNumber updatedAt')
        .sort({ updatedAt: -1 })
        .limit(limit)
        .lean();
      return { count: projects.length, projects };
    },
  },
  {
    name: 'project.summary',
    description: 'Return high-level summary counts for projects and open work items.',
    category: 'projects',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({}).default({}),
    async handler({ context }) {
      const [projectCount, openWorkItems] = await Promise.all([
        Project.countDocuments({ orgId: context.orgId }),
        WorkItem.countDocuments({ orgId: context.orgId, status: { $ne: 'done' } }),
      ]);
      return { projectCount, openWorkItems };
    },
  },
  {
    name: 'workitem.list',
    description: 'List scoped Kanban work items filtered by status, type, or priority.',
    category: 'engineering',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      status: z.enum(['backlog', 'todo', 'in_progress', 'in_review', 'done']).optional(),
      type: z.enum(['epic', 'story', 'task', 'bug']).optional(),
      priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const filter = { orgId: context.orgId };
      if (args.status) filter.status = args.status;
      if (args.type) filter.type = args.type;
      if (args.priority) filter.priority = args.priority;
      const items = await WorkItem.find(filter)
        .select('issueKey title type status priority storyPoints projectId updatedAt')
        .sort({ updatedAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: items.length, items };
    },
  },
  {
    name: 'github.list_repositories',
    description: 'List connected GitHub repositories inside the authenticated organization.',
    category: 'github',
    operation: 'read',
    permissions: ['github:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const rows = await Repository.find({ orgId: context.orgId })
        .select('fullName name owner isPrivate defaultBranch language stars htmlUrl lastSyncedAt')
        .sort({ lastSyncedAt: -1 })
        .limit(args.limit ?? 50)
        .lean();
      const repositories = rows.map((r) => ({
        ...r,
        syncState: r.lastSyncedAt ? 'synced' : 'unknown',
        lastSyncedAt: r.lastSyncedAt ? new Date(r.lastSyncedAt).toISOString() : null,
      }));
      return { count: repositories.length, repositories };
    },
  },
  {
    name: 'github.list_pull_requests',
    description: 'List pull requests synced for the authenticated organization.',
    category: 'github',
    operation: 'read',
    permissions: ['github:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      state: z.enum(['open', 'closed', 'merged']).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const filter = { orgId: context.orgId };
      if (args.state) filter.state = args.state;
      const pullRequests = await PullRequest.find(filter)
        .select('repoFullName number title state draft authorLogin headBranch baseBranch htmlUrl updatedAtRemote')
        .sort({ updatedAtRemote: -1 })
        .limit(args.limit ?? 50)
        .lean();
      return { count: pullRequests.length, pullRequests };
    },
  },
  {
    name: 'sre.get_summary',
    description: 'Return live open incidents and recent releases for the organization.',
    category: 'sre',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({}).default({}),
    async handler({ context }) {
      const [openIncidents, recentReleases] = await Promise.all([
        Incident.find({ orgId: context.orgId, status: { $ne: 'resolved' } })
          .select('title severity status createdAt')
          .limit(25)
          .lean(),
        Release.find({ orgId: context.orgId })
          .select('version environment status deployedAt')
          .sort({ createdAt: -1 })
          .limit(5)
          .lean(),
      ]);
      return { openIncidentsCount: openIncidents.length, openIncidents, recentReleases };
    },
  },
  {
    name: 'nav.open_route',
    description: 'Return a validated frontend navigation intent for a registered OpsPilot route.',
    category: 'navigation',
    operation: 'navigate',
    permissions: ['org:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R1',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 2000,
    inputSchema: z.object({
      route: z.string().min(1).refine((r) => REGISTERED_ROUTES.has(r), {
        message: 'Unregistered OpsPilot route',
      }),
      query: z.record(z.string(), z.string()).optional(),
    }),
    async handler({ args }) {
      return {
        navigationIntent: {
          route: args.route,
          query: args.query || {},
        },
      };
    },
  },
  {
    name: 'workitem.create',
    description: 'Create or propose creating a work item (HITL-gated when requested or via voice).',
    category: 'engineering',
    operation: 'write',
    permissions: ['workitem:create'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R2',
    requiresApproval: true,
    approvalRiskLevel: 'standard',
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200),
      type: z.enum(['task', 'bug', 'story']).optional(),
      priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
      rationale: z.string().max(1000).optional(),
      targetResource: z.string().max(200).optional(),
    }),
    handler: null, // Executed via approved AIActionRequest flow
  },
  {
    name: 'sprint.bulk_reassign',
    description: 'Propose bulk reassignment of tasks across a sprint (ALWAYS requires HITL approval).',
    category: 'sprints',
    operation: 'write',
    permissions: ['sprint:manage'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R3',
    requiresApproval: true,
    approvalRiskLevel: 'high_risk',
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200).optional(),
      sprintId: z.string().min(1),
      reassignments: z.array(z.object({ workItemId: z.string(), assigneeId: z.string().nullable() })).min(1).max(50),
      rationale: z.string().max(1000).optional(),
    }),
    handler: null,
  },
  {
    name: 'github.create_comment',
    description: 'Propose posting a comment on a GitHub PR or issue (ALWAYS requires HITL approval).',
    category: 'github',
    operation: 'write',
    permissions: ['github:manage'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R3',
    requiresApproval: true,
    approvalRiskLevel: 'high_risk',
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200).optional(),
      repoFullName: z.string().min(3),
      number: z.number().int().positive(),
      body: z.string().min(1).max(4000),
      rationale: z.string().max(1000).optional(),
    }),
    handler: null,
  },
  {
    name: 'github.create_pr',
    description: 'Propose creating a GitHub pull request (ALWAYS requires HITL approval).',
    category: 'github',
    operation: 'write',
    permissions: ['github:manage'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R3',
    requiresApproval: true,
    approvalRiskLevel: 'high_risk',
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200).optional(),
      codingSessionId: z.string().min(1).optional(),
      repoFullName: z.string().min(3).optional(),
      body: z.string().max(4000).optional(),
      headBranch: z.string().min(1).optional(),
      baseBranch: z.string().min(1).optional(),
      rationale: z.string().max(1000).optional(),
      draft: z.boolean().optional(),
    }),
    handler: null,
  },
  {
    name: 'release.rollback',
    description: 'Propose rolling back a release (ALWAYS requires HITL approval).',
    category: 'releases',
    operation: 'write',
    permissions: ['release:manage'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R3',
    requiresApproval: true,
    approvalRiskLevel: 'high_risk',
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200),
      version: z.string().min(1).optional(),
      environment: z.string().min(1).optional(),
      rationale: z.string().max(1000).optional(),
      targetResource: z.string().max(200).optional(),
    }),
    handler: null,
  },
  {
    name: 'incident.remediation_proposal',
    description: 'Propose an incident remediation plan (ALWAYS requires HITL approval).',
    category: 'incidents',
    operation: 'write',
    permissions: ['incident:manage'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R3',
    requiresApproval: true,
    approvalRiskLevel: 'high_risk',
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200),
      incidentId: z.string().optional(),
      rationale: z.string().max(1000).optional(),
      targetResource: z.string().max(200).optional(),
    }),
    handler: null,
  },
  {
    name: 'project.delete',
    description: 'Propose deleting a project (CRITICAL R4 — ALWAYS requires elevated HITL approval).',
    category: 'projects',
    operation: 'write',
    permissions: ['project:manage', 'ai:approve_high_risk'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R4',
    requiresApproval: true,
    approvalRiskLevel: 'high_risk',
    idempotent: false,
    timeoutMs: 5000,
    inputSchema: z.object({
      title: z.string().min(2).max(200).optional(),
      projectId: z.string().min(1),
      rationale: z.string().max(1000).optional(),
    }),
    handler: null,
  },
  ...PHASE4_MODULE_TOOLS,
  ...ACTION_TOOLS,
];

const TOOL_MAP = new Map(JARVIS_TOOLS.map((t) => [t.name, t]));

export function getToolSpec(name) {
  return TOOL_MAP.get(name) || null;
}

export function listToolsForRole(role, hasAllPermissionsFn) {
  return JARVIS_TOOLS.filter((t) => hasAllPermissionsFn(role, t.permissions)).map((t) => ({
    name: t.name,
    description: t.description,
    category: t.category,
    operation: t.operation,
    permissions: t.permissions,
    tenantScoped: t.tenantScoped,
    resourceScoped: t.resourceScoped,
    risk: t.risk,
    requiresApproval: t.requiresApproval,
    idempotent: t.idempotent,
    timeoutMs: t.timeoutMs,
  }));
}
