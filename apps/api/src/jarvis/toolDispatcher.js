import { SOCKET_EVENTS, hasAllPermissions, hasPermission } from '@opspilot/shared';
import { ToolExecution } from '../models/toolExecution.js';
import { emitToRoom } from '../realtime/socket.js';
import { AIActionRequest } from '../models/ai.js';
import { writeAuditLog } from '../services/audit.js';
import { AppError, Errors } from '../utils/errors.js';
import { computePayloadHash } from '../utils/hash.js';
import { getToolSpec } from './toolRegistry.js';

function sanitizeSummary(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 3) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (/secret|token|password|key|signature|authorization|bearer|cookie|credential|private/i.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      out[k] = v.slice(0, 200);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      out[k] = v;
    } else if (Array.isArray(v)) {
      out[k] = `[array:${v.length}]`;
    } else {
      out[k] = sanitizeSummary(v, depth + 1);
    }
  }
  return out;
}

async function withTimeout(promise, timeoutMs, toolName) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new AppError(504, 'TOOL_TIMEOUT', `Tool "${toolName}" exceeded ${timeoutMs}ms timeout`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Authoritative Node API Tool Dispatcher (Phase 3 Foundation).
 * Enforces: registry allowlist -> RBAC -> Zod schema -> idempotency -> R0-R4 approval policy
 * -> timeout -> ToolExecution persistence -> AuditLog.
 */
export async function dispatchTool({
  name,
  args = {},
  idempotencyKey = null,
  source = 'api',
  threadId = null,
  workspaceId = null,
  tenant,
  auth,
  requestId = null,
  ip = null,
}) {
  const startedAt = Date.now();
  const tool = getToolSpec(name);

  if (!tool) {
    throw Errors.notFound(`Registered JARVIS tool "${name}"`);
  }

  // 1. RBAC enforcement (strictly backend-authoritative)
  if (!hasAllPermissions(tenant.role, tool.permissions)) {
    await ToolExecution.create({
      orgId: tenant.orgId,
      userId: auth.userId,
      workspaceId,
      threadId,
      toolName: tool.name,
      category: tool.category,
      operation: tool.operation,
      risk: tool.risk,
      status: 'denied',
      source,
      argsSummary: sanitizeSummary(args),
      error: `Missing required permissions: ${tool.permissions.join(', ')}`,
      durationMs: Date.now() - startedAt,
      traceId: requestId,
    });
    await writeAuditLog({
      orgId: tenant.orgId,
      actorType: 'user',
      actorId: auth.userId,
      action: 'jarvis.tool.denied',
      resourceType: 'jarvis_tool',
      resourceId: tool.name,
      traceId: requestId,
      metadata: { source, risk: tool.risk, role: tenant.role },
      ip,
    });
    throw Errors.forbidden(`Missing required permissions for "${tool.name}": ${tool.permissions.join(', ')}`);
  }

  // 2. Strict Zod input validation
  const parsed = tool.inputSchema.safeParse(args);
  if (!parsed.success) {
    throw Errors.badRequest(`Invalid arguments for "${tool.name}": ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  }
  const validArgs = parsed.data;

  // 3. Idempotency deduplication within tenant
  if (idempotencyKey) {
    const existing = await ToolExecution.findOne({ orgId: tenant.orgId, idempotencyKey }).lean();
    if (existing) {
      return {
        httpStatus: existing.status === 'awaiting_approval' ? 202 : 200,
        deduplicated: true,
        executionId: String(existing._id),
        toolName: existing.toolName,
        risk: existing.risk,
        status: existing.status,
        approvalRequestId: existing.approvalRequestId ? String(existing.approvalRequestId) : null,
        data: existing.resultSummary,
        durationMs: existing.durationMs,
      };
    }
  }

  // 4. Risk & HITL Approval Policy (R3/R4 & approval-gated R2 NEVER execute directly)
  if (tool.requiresApproval) {
    const riskLevel = tool.approvalRiskLevel || (tool.risk === 'R2' ? 'standard' : 'high_risk');
    const payload = { ...validArgs, source };
    const approvalTtlMs = Math.max(Number(process.env.HITL_APPROVAL_TTL_MS) || 24 * 60 * 60 * 1000, 60_000);
    const action = await AIActionRequest.create({
      orgId: tenant.orgId,
      workspaceId: workspaceId || null,
      threadId: threadId || null,
      requestedByUserId: auth.userId,
      requestedByAgent: source === 'voice' ? 'jarvis_voice' : 'jarvis',
      actionType: tool.name,
      riskLevel,
      title: String(validArgs.title || `JARVIS ${tool.risk} request: ${tool.name}`).slice(0, 140),
      rationale: String(
        validArgs.rationale ||
          `Proposed via JARVIS (${source}, risk ${tool.risk}). Explicit human approval required before execution.`
      ),
      targetResource: validArgs.targetResource || null,
      payload,
      payloadVersion: 1,
      payloadHash: computePayloadHash(payload),
      expiresAt: new Date(Date.now() + approvalTtlMs),
      status: 'pending_approval',
    });

    const execution = await ToolExecution.create({
      orgId: tenant.orgId,
      userId: auth.userId,
      workspaceId,
      threadId,
      toolName: tool.name,
      category: tool.category,
      operation: tool.operation,
      risk: tool.risk,
      status: 'awaiting_approval',
      source,
      idempotencyKey: idempotencyKey || null,
      approvalRequestId: action._id,
      argsSummary: sanitizeSummary(validArgs),
      resultSummary: { requestId: String(action._id), status: 'pending_approval' },
      durationMs: Date.now() - startedAt,
      traceId: requestId,
    });

    emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_REQUESTED, action);
    emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_REQUESTED, action);

    await writeAuditLog({
      orgId: tenant.orgId,
      actorType: 'user',
      actorId: auth.userId,
      action: 'jarvis.tool.awaiting_approval',
      resourceType: 'ai_action_request',
      resourceId: String(action._id),
      traceId: requestId,
      metadata: { toolName: tool.name, source, risk: tool.risk },
      ip,
    });

    return {
      httpStatus: 202,
      deduplicated: false,
      executionId: String(execution._id),
      toolName: tool.name,
      risk: tool.risk,
      status: 'awaiting_approval',
      approvalRequestId: String(action._id),
      action,
      canApproveDirectly: hasPermission(
        tenant.role,
        riskLevel === 'high_risk' ? 'ai:approve_high_risk' : 'ai:approve_standard'
      ),
      durationMs: Date.now() - startedAt,
    };
  }

  // 5. Execute R0/R1 handler inside bounded timeout
  try {
    const data = await withTimeout(
      tool.handler({
        args: validArgs,
        context: {
          orgId: tenant.orgId,
          userId: auth.userId,
          role: tenant.role,
          workspaceId,
          threadId,
          requestId,
          source,
        },
      }),
      tool.timeoutMs,
      tool.name
    );

    const execution = await ToolExecution.create({
      orgId: tenant.orgId,
      userId: auth.userId,
      workspaceId,
      threadId,
      toolName: tool.name,
      category: tool.category,
      operation: tool.operation,
      risk: tool.risk,
      status: 'succeeded',
      source,
      idempotencyKey: idempotencyKey || null,
      argsSummary: sanitizeSummary(validArgs),
      resultSummary: { ok: true, count: data?.count ?? data?.projectCount ?? undefined },
      durationMs: Date.now() - startedAt,
      traceId: requestId,
    });

    await writeAuditLog({
      orgId: tenant.orgId,
      actorType: 'user',
      actorId: auth.userId,
      action: 'jarvis.tool.succeeded',
      resourceType: 'jarvis_tool',
      resourceId: tool.name,
      traceId: requestId,
      metadata: { source, risk: tool.risk, executionId: String(execution._id) },
      ip,
    });

    // Realtime UI broadcast for every successful autonomous write mutation
    if (tool.operation === 'write') {
      const entityPayload = {
        category: tool.category,
        toolName: tool.name,
        entityId: data?.id ? String(data.id) : null,
        projectId: data?.projectId ? String(data.projectId) : null,
        source,
      };
      emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.ENTITY_MUTATED, entityPayload);
      if (tool.name === 'workitem.create_direct') {
        emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.WORKITEM_CREATED, entityPayload);
      } else if (tool.name === 'workitem.update' || tool.name === 'workitem.update_status') {
        emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.WORKITEM_UPDATED, entityPayload);
      } else if (tool.name === 'sprint.create' || tool.name === 'sprint.update') {
        emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.SPRINT_UPDATED, entityPayload);
      } else if (tool.name === 'github.sync_now') {
        emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.GITHUB_SYNCED, entityPayload);
      } else if (tool.name === 'agents.dispatch_run') {
        emitToRoom(`org:${tenant.orgId}`, SOCKET_EVENTS.AI_RUN_EVENT, entityPayload);
      }
    }

    const evidence = {
      toolName: tool.name,
      executionId: String(execution._id),
      sourceModule: tool.category,
      retrievedAt: new Date().toISOString(),
      status: 'succeeded',
      provenance:
        tool.operation === 'navigate'
          ? 'router-intent'
          : tool.name === 'github.get_repo_readme'
            ? 'github-api'
            : tool.name === 'brain.search'
              ? data?.mode === 'vector' ? 'company-brain-vector-search' : 'company-brain-keyword-fallback'
              : 'mongodb',
      recordCount: data?.count ?? data?.projectCount ?? data?.memberCount ?? data?.citations?.length ?? undefined,
    };

    return {
      httpStatus: 200,
      deduplicated: false,
      executionId: String(execution._id),
      toolName: tool.name,
      risk: tool.risk,
      status: 'succeeded',
      evidence,
      data,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    await ToolExecution.create({
      orgId: tenant.orgId,
      userId: auth.userId,
      workspaceId,
      threadId,
      toolName: tool.name,
      category: tool.category,
      operation: tool.operation,
      risk: tool.risk,
      status: 'failed',
      source,
      idempotencyKey: idempotencyKey || null,
      argsSummary: sanitizeSummary(validArgs),
      error: err?.message ? String(err.message).slice(0, 240) : 'Tool execution error',
      durationMs: Date.now() - startedAt,
      traceId: requestId,
    });
    throw err;
  }
}
