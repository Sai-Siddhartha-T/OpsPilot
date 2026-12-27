import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { hasAllPermissions } from '@opspilot/shared';
import { env } from '../config/env.js';
import { safeRateLimitKeyGenerator } from '../middleware/clientIp.js';
import { requireAuth, requireTenant } from '../middleware/auth.js';
import { dispatchTool } from '../jarvis/toolDispatcher.js';
import { getToolSpec } from '../jarvis/toolRegistry.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';

/**
 * MCP exposes compatibility names, while all schemas, authorization, risk
 * handling, persistence, and execution remain owned by the canonical registry.
 */
const MCP_BINDINGS = [
  ['opspilot_list_projects', 'project.list'],
  ['opspilot_list_work_items', 'workitem.list'],
  ['opspilot_get_sre_summary', 'sre.get_summary'],
  ['opspilot_propose_work_item', 'workitem.create'],
  ['opspilot_list_sprints', 'sprint.list'],
  ['opspilot_list_services', 'service.list'],
  ['opspilot_list_repos', 'github.list_repositories'],
  ['opspilot_search_brain', 'brain.search'],
  ['opspilot_list_security_findings', 'security.list_findings'],
];

export const MCP_TOOLS = MCP_BINDINGS.map(([name, toolName]) => {
  const spec = getToolSpec(toolName);
  if (!spec) throw new Error(`MCP binding references unknown canonical tool: ${toolName}`);
  return {
    name,
    toolName,
    description: spec.description,
    requiredPermissions: spec.permissions,
    inputSchema: spec.inputSchema.toJSONSchema(),
  };
});

const mcpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'production' ? 60 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: safeRateLimitKeyGenerator,
});

export async function callMcpTool({ name, args = {}, tenant, auth, requestId, ip, idempotencyKey = null }) {
  const binding = MCP_TOOLS.find((tool) => tool.name === name);
  if (!binding) throw Errors.notFound(`MCP tool "${name}"`);

  const result = await dispatchTool({
    name: binding.toolName,
    args,
    idempotencyKey: typeof idempotencyKey === 'string' && idempotencyKey.trim()
      ? `mcp:${idempotencyKey.trim().slice(0, 180)}`
      : null,
    source: 'mcp',
    tenant,
    auth,
    requestId,
    ip,
  });

  await writeAuditLog({
    orgId: tenant.orgId,
    actorType: 'user',
    actorId: auth.userId,
    action: 'mcp.tool.called',
    resourceType: 'jarvis_tool',
    resourceId: binding.toolName,
    traceId: requestId,
    metadata: {
      mcpName: name,
      status: result.status,
      executionId: result.executionId,
      risk: result.risk,
    },
    ip,
  });

  const data = result.status === 'awaiting_approval'
    ? {
        status: 'pending_approval',
        approvalActionId: result.approvalRequestId,
        executionId: result.executionId,
      }
    : result.data;
  const text = JSON.stringify(data ?? null);
  return {
    content: [{ type: 'text', text: text.length > 48_000 ? `${text.slice(0, 48_000)}… [truncated]` : text }],
    data,
    status: result.status,
    executionId: result.executionId,
    ...(result.approvalRequestId ? { approvalActionId: result.approvalRequestId } : {}),
  };
}

export const mcpRouter = Router();
mcpRouter.use(mcpLimiter, requireAuth, requireTenant);

/** MCP over HTTP (JSON-RPC 2.0 compatible endpoint). */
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
      const visible = MCP_TOOLS.filter((tool) =>
        hasAllPermissions(req.tenant.role, tool.requiredPermissions)
      ).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
      res.json({ jsonrpc: '2.0', id, result: { tools: visible } });
      return;
    }

    if (method === 'tools/call') {
      const result = await callMcpTool({
        name: params.name,
        args: params.arguments || {},
        idempotencyKey: params._meta?.idempotencyKey || null,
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
