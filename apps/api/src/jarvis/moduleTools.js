import mongoose from 'mongoose';
import { z } from 'zod';
import { isDatabaseReady } from '../config/db.js';
import { Project, Sprint, WorkItem } from '../models/engineering.js';
import { Commit, GitHubInstallation, PullRequest, Repository, WebhookEvent } from '../models/github.js';
import { AuditLog, Membership, Team } from '../models/identity.js';
import { isRedisReady } from '../queues/githubQueue.js';
import { fetchRepositoryReadme, isGitHubAppConfigured } from '../services/github.js';

const getModel = (name) => mongoose.models[name] || null;
const limitSchema = z.object({ limit: z.number().int().min(1).max(100).optional() }).default({});

/**
 * Phase 4 — Complete Application Intelligence Tools (all 21 OpsPilot modules).
 * Every tool is strictly tenant-scoped (`orgId`), bounded (`limit`), RBAC-gated,
 * and reads live MongoDB state (zero fabricated records).
 */
export const PHASE4_MODULE_TOOLS = [
  {
    name: 'command.get_overview',
    description: 'Cross-module Command Center snapshot (projects, work items, repos, PRs, open incidents, pending approvals).',
    category: 'command',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 6000,
    inputSchema: z.object({}).default({}),
    async handler({ context }) {
      const orgId = context.orgId;
      const Incident = getModel('Incident');
      const AIActionRequest = getModel('AIActionRequest');
      const [projects, openItems, bugs, repos, openPrs, openIncidents, pendingApprovals] = await Promise.all([
        Project.countDocuments({ orgId }),
        WorkItem.countDocuments({ orgId, status: { $ne: 'done' } }),
        WorkItem.countDocuments({ orgId, type: 'bug', status: { $ne: 'done' } }),
        Repository.countDocuments({ orgId }),
        PullRequest.countDocuments({ orgId, state: 'open' }),
        Incident ? Incident.countDocuments({ orgId, status: { $ne: 'resolved' } }) : 0,
        AIActionRequest ? AIActionRequest.countDocuments({ orgId, status: 'pending_approval' }) : 0,
      ]);
      return { projects, openItems, unresolvedBugs: bugs, repos, openPrs, openIncidents, pendingApprovals };
    },
  },
  {
    name: 'sprint.list',
    description: 'List sprints in the organization filtered by status or project.',
    category: 'sprints',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      status: z.enum(['planned', 'active', 'completed']).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const filter = { orgId: context.orgId };
      if (args.status) filter.status = args.status;
      const sprints = await Sprint.find(filter)
        .select('name projectId status goal startDate endDate createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: sprints.length, sprints };
    },
  },
  {
    name: 'team.list_members',
    description: 'List organization memberships, roles, and teams.',
    category: 'team',
    operation: 'read',
    permissions: ['org:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const [members, teams] = await Promise.all([
        Membership.find({ orgId: context.orgId })
          .select('userId role status createdAt')
          .limit(args.limit ?? 50)
          .lean(),
        Team.find({ orgId: context.orgId }).select('name description').limit(50).lean(),
      ]);
      return { memberCount: members.length, members, teams };
    },
  },
  {
    name: 'audit.list_logs',
    description: 'List recent tenant-scoped security and operational audit log entries.',
    category: 'audit',
    operation: 'read',
    permissions: ['audit:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      action: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const filter = { orgId: context.orgId };
      if (args.action) filter.action = args.action;
      const logs = await AuditLog.find(filter)
        .select('actorType actorId action resourceType resourceId traceId createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 50)
        .lean();
      return { count: logs.length, logs };
    },
  },
  {
    name: 'system.get_status',
    description: 'Return live OpsPilot platform readiness diagnostics (MongoDB, Redis, GitHub App).',
    category: 'system',
    operation: 'read',
    permissions: ['org:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 3000,
    inputSchema: z.object({}).default({}),
    async handler() {
      return {
        mongodb: isDatabaseReady() ? 'up' : 'down',
        redis: isRedisReady() ? 'up' : 'offline-inline-fallback',
        githubAppConfigured: isGitHubAppConfigured(),
        timestamp: new Date().toISOString(),
      };
    },
  },
  {
    name: 'github.list_commits',
    description: 'List recent GitHub commits persisted via webhooks or sync inside the organization.',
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
      repoFullName: z.string().optional(),
      branch: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const filter = { orgId: context.orgId };
      if (args.repoFullName) filter.repoFullName = args.repoFullName;
      if (args.branch) filter.branch = args.branch;
      const commits = await Commit.find(filter)
        .select('repoFullName sha branch message authorName committedAt htmlUrl')
        .sort({ committedAt: -1 })
        .limit(args.limit ?? 50)
        .lean();
      return { count: commits.length, commits };
    },
  },
  {
    name: 'github.list_webhook_events',
    description: 'List recent GitHub webhook deliveries associated with the organization.',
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
      event: z.string().optional(),
      status: z.enum(['received', 'queued', 'processed', 'failed']).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const filter = { orgId: context.orgId };
      if (args.event) filter.event = args.event;
      if (args.status) filter.status = args.status;
      const events = await WebhookEvent.find(filter)
        .select('deliveryId event action installationId repositoryFullName status receivedAt processedAt error')
        .sort({ receivedAt: -1 })
        .limit(args.limit ?? 50)
        .lean();
      return { count: events.length, events };
    },
  },
  {
    name: 'github.list_installations',
    description: 'List GitHub App installations linked to the organization.',
    category: 'github',
    operation: 'read',
    permissions: ['github:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const installations = await GitHubInstallation.find({ orgId: context.orgId })
        .select('installationId accountLogin accountType repositorySelection status lastSyncedAt')
        .sort({ updatedAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: installations.length, installations };
    },
  },
  {
    name: 'brain.list_documents',
    description: 'List indexed Company Brain knowledge documents inside the organization.',
    category: 'brain',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const KnowledgeDocument = getModel('KnowledgeDocument');
      if (!KnowledgeDocument) return { count: 0, documents: [] };
      const documents = await KnowledgeDocument.find({ orgId: context.orgId })
        .select('title sourceType chunkCount status createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: documents.length, documents };
    },
  },
  {
    name: 'approvals.list',
    description: 'List HITL AI action approval requests inside the organization.',
    category: 'approvals',
    operation: 'read',
    permissions: ['ai:invoke'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      status: z.enum(['pending_approval', 'approved', 'rejected', 'executed', 'failed']).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const AIActionRequest = getModel('AIActionRequest');
      if (!AIActionRequest) return { count: 0, approvals: [] };
      const filter = { orgId: context.orgId };
      if (args.status) filter.status = args.status;
      const approvals = await AIActionRequest.find(filter)
        .select('actionType riskLevel title status requestedByAgent createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: approvals.length, approvals };
    },
  },
  {
    name: 'coder.list_sessions',
    description: 'List autonomous Developer Workforce coding sessions for the organization.',
    category: 'coder',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const CodingSession = getModel('CodingSession');
      if (!CodingSession) return { count: 0, sessions: [] };
      const sessions = await CodingSession.find({ orgId: context.orgId })
        .select('prompt repoFullName branch status testsPassed createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: sessions.length, sessions };
    },
  },
  {
    name: 'agents.list_runs',
    description: 'List recent multi-agent execution runs inside the organization.',
    category: 'agents',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const AgentRun = getModel('AgentRun');
      if (!AgentRun) return { count: 0, runs: [] };
      const runs = await AgentRun.find({ orgId: context.orgId })
        .select('agentKey status latencyMs totalTokens estimatedCostUsd createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: runs.length, runs };
    },
  },
  {
    name: 'incident.list',
    description: 'List operational incidents inside the organization.',
    category: 'incidents',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      status: z.string().optional(),
      severity: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const Incident = getModel('Incident');
      if (!Incident) return { count: 0, incidents: [] };
      const filter = { orgId: context.orgId };
      if (args.status) filter.status = args.status;
      if (args.severity) filter.severity = args.severity;
      const incidents = await Incident.find(filter)
        .select('title severity status serviceName createdAt resolvedAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: incidents.length, incidents };
    },
  },
  {
    name: 'service.list',
    description: 'List monitored services and SLO targets for the organization.',
    category: 'sre',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const Service = getModel('Service');
      if (!Service) return { count: 0, services: [] };
      const services = await Service.find({ orgId: context.orgId })
        .select('name tier ownerTeam sloTarget errorBudgetRemaining status')
        .limit(args.limit ?? 50)
        .lean();
      return { count: services.length, services };
    },
  },
  {
    name: 'alert.list',
    description: 'List SRE alerts including deduplicated GitHub CI failures.',
    category: 'sre',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const Alert = getModel('Alert');
      if (!Alert) return { count: 0, alerts: [] };
      const alerts = await Alert.find({ orgId: context.orgId })
        .select('serviceName severity status message occurrences lastSeenAt')
        .sort({ lastSeenAt: -1 })
        .limit(args.limit ?? 50)
        .lean();
      return { count: alerts.length, alerts };
    },
  },
  {
    name: 'workflow.list',
    description: 'List workflow automation definitions and recent executions.',
    category: 'workflows',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const WorkflowDefinition = getModel('WorkflowDefinition');
      const WorkflowExecution = getModel('WorkflowExecution');
      const [definitions, executions] = await Promise.all([
        WorkflowDefinition ? WorkflowDefinition.find({ orgId: context.orgId }).select('name trigger status').limit(args.limit ?? 25).lean() : [],
        WorkflowExecution ? WorkflowExecution.find({ orgId: context.orgId }).select('workflowId status createdAt').sort({ createdAt: -1 }).limit(15).lean() : [],
      ]);
      return { definitionCount: definitions.length, definitions, recentExecutions: executions };
    },
  },
  {
    name: 'enterprise.get_summary',
    description: 'Return tenant-scoped Enterprise counts (FinOps entries, meetings, governance policies, scoped API keys).',
    category: 'enterprise',
    operation: 'read',
    permissions: ['org:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({}).default({}),
    async handler({ context }) {
      const orgId = context.orgId;
      const CloudCostEntry = getModel('CloudCostEntry');
      const MeetingRecord = getModel('MeetingRecord');
      const GovernancePolicy = getModel('GovernancePolicy');
      const ScopedApiKey = getModel('ScopedApiKey');
      const [costEntries, meetings, policies, apiKeys] = await Promise.all([
        CloudCostEntry ? CloudCostEntry.countDocuments({ orgId }) : 0,
        MeetingRecord ? MeetingRecord.countDocuments({ orgId }) : 0,
        GovernancePolicy ? GovernancePolicy.countDocuments({ orgId }) : 0,
        ScopedApiKey ? ScopedApiKey.countDocuments({ orgId, revokedAt: null }) : 0,
      ]);
      return { costEntries, meetings, policies, activeApiKeys: apiKeys };
    },
  },
  {
    name: 'release.list',
    description: 'List releases and deployment statuses for the organization.',
    category: 'releases',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: limitSchema,
    async handler({ args, context }) {
      const Release = getModel('Release');
      if (!Release) return { count: 0, releases: [] };
      const releases = await Release.find({ orgId: context.orgId })
        .select('version environment status deployedAt createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: releases.length, releases };
    },
  },
  {
    name: 'security.list_findings',
    description: 'List security findings scoped to the organization.',
    category: 'security',
    operation: 'read',
    permissions: ['project:read'],
    tenantScoped: true,
    resourceScoped: false,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: z.object({
      severity: z.string().optional(),
      status: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }).default({}),
    async handler({ args, context }) {
      const SecurityFinding = getModel('SecurityFinding');
      if (!SecurityFinding) return { count: 0, findings: [] };
      const filter = { orgId: context.orgId };
      if (args.severity) filter.severity = args.severity;
      if (args.status) filter.status = args.status;
      const findings = await SecurityFinding.find(filter)
        .select('title severity status source createdAt')
        .sort({ createdAt: -1 })
        .limit(args.limit ?? 25)
        .lean();
      return { count: findings.length, findings };
    },
  },
  {
    name: 'analytics.get_summary',
    description: 'Compute live aggregate counts across work items by status/priority/type.',
    category: 'analytics',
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
      const orgId = new mongoose.Types.ObjectId(String(context.orgId));
      const [byStatus, byType, byPriority] = await Promise.all([
        WorkItem.aggregate([{ $match: { orgId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
        WorkItem.aggregate([{ $match: { orgId } }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
        WorkItem.aggregate([{ $match: { orgId } }, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
      ]);
      return { byStatus, byType, byPriority };
    },
  },
  {
    name: 'github.get_repo_readme',
    description: 'Fetch the actual README documentation and metadata for a connected GitHub repository.',
    category: 'github',
    operation: 'read',
    permissions: ['github:read'],
    tenantScoped: true,
    resourceScoped: true,
    risk: 'R0',
    requiresApproval: false,
    idempotent: true,
    timeoutMs: 10000,
    inputSchema: z.object({
      repoFullName: z.string().min(3),
    }),
    async handler({ args, context }) {
      const repo = await Repository.findOne({ orgId: context.orgId, fullName: args.repoFullName }).lean();
      if (!repo) {
        return { found: false, repoFullName: args.repoFullName, reason: 'Repository is not connected to this organization.' };
      }
      const installation = await GitHubInstallation.findOne({ orgId: context.orgId, status: 'active' }).lean();
      if (!installation) {
        return { found: false, repoFullName: repo.fullName, reason: 'No active GitHub App installation found for this organization.' };
      }
      const readme = await fetchRepositoryReadme(installation.installationId, repo.owner, repo.name);
      return {
        repoFullName: repo.fullName,
        defaultBranch: repo.defaultBranch || 'unknown',
        description: repo.description || null,
        lastSyncedAt: repo.lastSyncedAt || null,
        readme,
      };
    },
  },
  {
    name: 'predictions.get_status',
    description: 'Return real historical sprint/work-item counts used by ML forecasting (flags insufficient data).',
    category: 'predictions',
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
      const orgId = context.orgId;
      const [completedSprints, totalItems, doneItems] = await Promise.all([
        Sprint.countDocuments({ orgId, status: 'completed' }),
        WorkItem.countDocuments({ orgId }),
        WorkItem.countDocuments({ orgId, status: 'done' }),
      ]);
      return {
        completedSprints,
        totalItems,
        doneItems,
        forecastReady: completedSprints >= 3 && totalItems >= 10,
        note: completedSprints < 3
          ? 'Insufficient historical completed sprints (< 3) for statistical forecasting.'
          : 'Sufficient historical data available for ML forecasting.',
      };
    },
  },
];
