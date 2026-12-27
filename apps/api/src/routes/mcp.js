import { Router } from 'express';
import { requireAuth, requireTenant } from '../middleware/auth.js';
import { Project, Sprint, WorkItem } from '../models/engineering.js';
import { Repository } from '../models/github.js';
import { Incident, Release, SecurityFinding } from '../models/ops.js';
import { Service } from '../models/sre.js';
import { KnowledgeDocument } from '../models/brain.js';
import { AIActionRequest } from '../models/ai.js';
import { hasPermission } from '@opspilot/shared';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';

/**
 * OpsPilot Model Context Protocol (MCP) Tool Registry.
 * Every tool enforces tenant isolation (`orgId`) and RBAC permissions.
 * Consequential writes never execute directly; they create HITL `AIActionRequest` entries.
 */
export const MCP_TOOLS = [
  {
    name: 'opspilot_list_projects',
    description: 'List active engineering projects inside the authenticated organization.',
    requiredPermission: 'project:read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'opspilot_list_work_items',
    description: 'List Kanban work items (tasks, stories, bugs, epics) filtered by status or type.',
    requiredPermission: 'project:read',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        type: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'opspilot_get_sre_summary',
    description: 'Return live open incidents and recent releases summary for the organization.',
    requiredPermission: 'project:read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'opspilot_propose_work_item',
    description: 'Propose creating a work item (ALWAYS paused for human approval via HITL).',
    requiredPermission: 'ai:invoke',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        type: { type: 'string', enum: ['task', 'bug', 'story'] },
        priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
        rationale: { type: 'string' },
      },
      required: ['title'],
    },
  },
  {
    name: 'opspilot_list_sprints',
    description: 'List sprints in the authenticated organization.',
    requiredPermission: 'project:read',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['planned', 'active', 'completed'] },
      },
    },
  },
  {
    name: 'opspilot_list_services',
    description: 'List registered microservices, health status, and SLO targets.',
    requiredPermission: 'project:read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'opspilot_list_repos',
    description: 'List connected GitHub repositories and sync timestamps.',
    requiredPermission: 'github:read',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'opspilot_search_brain',
    description: 'Search indexed Company Brain knowledge documents inside the tenant.',
    requiredPermission: 'ai:invoke',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'opspilot_list_security_findings',
    description: 'List tenant security findings filtered by status or severity.',
    requiredPermission: 'project:read',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        severity: { type: 'string' },
      },
    },
  },
];

export async function callMcpTool({ name, args = {}, tenant, auth, requestId, ip }) {
  const spec = MCP_TOOLS.find((t) => t.name === name);
  if (!spec) {
    throw Errors.notFound(`MCP tool "${name}"`);
  }
  if (!hasPermission(tenant.role, spec.requiredPermission)) {
    throw Errors.forbidden(`Missing required permission: ${spec.requiredPermission}`);
  }

  const orgId = tenant.orgId;

  switch (name) {
    case 'opspilot_list_projects': {
      const projects = await Project.find({ orgId })
        .select('name key status defaultBranch nextIssueNumber')
        .sort({ createdAt: -1 })
        .lean();
      return { content: [{ type: 'text', text: JSON.stringify(projects) }], data: projects };
    }

    case 'opspilot_list_work_items': {
      const filter = { orgId };
      if (args.status) filter.status = String(args.status);
      if (args.type) filter.type = String(args.type);
      const limit = Math.min(Math.max(Number(args.limit) || 25, 1), 100);
      const items = await WorkItem.find(filter)
        .select('issueKey title type status priority storyPoints')
        .sort({ updatedAt: -1 })
        .limit(limit)
        .lean();
      return { content: [{ type: 'text', text: JSON.stringify(items) }], data: items };
    }

    case 'opspilot_get_sre_summary': {
      const [openIncidents, recentReleases] = await Promise.all([
        Incident.find({ orgId, status: { $ne: 'resolved' } })
          .select('title severity status createdAt')
          .lean(),
        Release.find({ orgId })
          .select('version environment status deployedAt')
          .sort({ createdAt: -1 })
          .limit(5)
          .lean(),
      ]);
      const summary = {
        openIncidentsCount: openIncidents.length,
        openIncidents,
        recentReleases,
      };
      return { content: [{ type: 'text', text: JSON.stringify(summary) }], data: summary };
    }

    case 'opspilot_propose_work_item': {
      if (!args.title || !String(args.title).trim()) {
        throw Errors.badRequest('title is required');
      }
      const action = await AIActionRequest.create({
        orgId,
        requestedByUserId: auth.userId,
        actionType: 'workitem.create',
        riskLevel: 'standard',
        title: `MCP Proposal: ${String(args.title).trim()}`,
        rationale: String(args.rationale || 'Proposed via MCP tool call; paused for HITL approval.'),
        payload: {
          title: String(args.title).trim(),
          type: args.type || 'task',
          priority: args.priority || 'medium',
          status: 'todo',
        },
        status: 'pending_approval',
      });
      await writeAuditLog({
        orgId,
        actorType: 'agent',
        actorId: 'mcp_client',
        action: 'mcp.propose_work_item',
        resourceType: 'ai_action_request',
        resourceId: action._id.toString(),
        traceId: requestId,
        ip,
      });
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'pending_approval',
              approvalActionId: action._id,
              message: 'Proposal queued for explicit human approval.',
            }),
          },
        ],
        data: { status: 'pending_approval', approvalActionId: action._id },
      };
    }

    case 'opspilot_list_sprints': {
      const filter = { orgId };
      if (args.status) filter.status = String(args.status);
      const sprints = await Sprint.find(filter)
        .select('name goal status projectId createdAt')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      return { content: [{ type: 'text', text: JSON.stringify(sprints) }], data: sprints };
    }

    case 'opspilot_list_services': {
      const services = await Service.find({ orgId })
        .select('name owner tier health sloTargetPct currentAvailabilityPct')
        .sort({ name: 1 })
        .limit(50)
        .lean();
      return { content: [{ type: 'text', text: JSON.stringify(services) }], data: services };
    }

    case 'opspilot_list_repos': {
      const repos = await Repository.find({ orgId })
        .select('fullName name defaultBranch language stars isPrivate lastSyncedAt')
        .sort({ lastSyncedAt: -1 })
        .limit(50)
        .lean();
      return { content: [{ type: 'text', text: JSON.stringify(repos) }], data: repos };
    }

    case 'opspilot_search_brain': {
      const q = String(args.query || '').trim();
      if (!q) throw Errors.badRequest('query is required');
      const safeRegex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const docs = await KnowledgeDocument.find({
        orgId,
        $or: [{ title: safeRegex }, { content: safeRegex }],
      })
        .select('title sourceType status chunkCount updatedAt')
        .limit(15)
        .lean();
      return { content: [{ type: 'text', text: JSON.stringify(docs) }], data: docs };
    }

    case 'opspilot_list_security_findings': {
      const filter = { orgId };
      if (args.status) filter.status = String(args.status);
      if (args.severity) filter.severity = String(args.severity);
      const findings = await SecurityFinding.find(filter)
        .select('title severity source status remediation createdAt')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();
      return { content: [{ type: 'text', text: JSON.stringify(findings) }], data: findings };
    }

    default:
      throw Errors.notFound(`MCP tool "${name}"`);
  }
}

export const mcpRouter = Router();
mcpRouter.use(requireAuth, requireTenant);

/**
 * MCP over HTTP (JSON-RPC 2.0 compatible endpoint).
 * Supports methods: initialize, tools/list, tools/call.
 */
mcpRouter.post('/', async (req, res, next) => {
  const { jsonrpc = '2.0', id = null, method, params = {} } = req.body ?? {};
  try {
    if (jsonrpc !== '2.0' || !method) {
      res.status(400).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
      });
      return;
    }

    if (method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'opspilot-mcp', version: '1.0.0' },
          capabilities: { tools: {} },
        },
      });
      return;
    }

    if (method === 'tools/list') {
      const visible = MCP_TOOLS.filter((t) => hasPermission(req.tenant.role, t.requiredPermission)).map(
        ({ name, description, inputSchema }) => ({ name, description, inputSchema })
      );
      res.json({ jsonrpc: '2.0', id, result: { tools: visible } });
      return;
    }

    if (method === 'tools/call') {
      const result = await callMcpTool({
        name: params.name,
        args: params.arguments || {},
        tenant: req.tenant,
        auth: req.auth,
        requestId: req.requestId,
        ip: req.ip,
      });
      res.json({ jsonrpc: '2.0', id, result });
      return;
    }

    res.status(404).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    if (err.statusCode) {
      res.status(err.statusCode).json({
        jsonrpc: '2.0',
        id,
        error: { code: err.statusCode, message: err.message },
      });
      return;
    }
    next(err);
  }
});
