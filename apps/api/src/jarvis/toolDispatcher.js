import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { SOCKET_EVENTS, hasAllPermissions, hasPermission } from '@opspilot/shared';
import { ToolExecution } from '../models/toolExecution.js';
import { emitToRoom } from '../realtime/socket.js';
import { AIActionRequest } from '../models/ai.js';
import { writeAuditLog } from '../services/audit.js';
import { AppError, Errors } from '../utils/errors.js';
import { computePayloadHash } from '../utils/hash.js';
import { withDatabaseTransaction } from '../config/db.js';
import { createOutboxEvent } from '../services/outbox.js';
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

async function withTimeout(promise, timeoutMs, toolName, controller) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => {
            controller.abort();
            reject(new AppError(504, 'TOOL_TIMEOUT', `Tool "${toolName}" exceeded ${timeoutMs}ms timeout`));
          },
          timeoutMs
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const LEASE_MS = 30_000;
const initializedIndexKeys = new Map();

async function ensureToolExecutionIndexes() {
  const dbKey = `${mongoose.connection.id}:${mongoose.connection.name || ''}`;
  if (!initializedIndexKeys.has(dbKey)) {
    const p = ToolExecution.init().catch((err) => {
      initializedIndexKeys.delete(dbKey);
      throw err;
    });
    initializedIndexKeys.set(dbKey, p);
  }
  await initializedIndexKeys.get(dbKey);
}

async function reserveExecution({ key, tool, args, tenant, auth, source, workspaceId, threadId, requestId }) {
  await ensureToolExecutionIndexes();
  const scopedKey = `v2:${crypto.createHash('sha256').update(JSON.stringify([
    String(tenant.orgId), String(auth.userId), tool.name, tool.operation, key,
  ])).digest('hex')}`;
  const requestHash = computePayloadHash({ args, source, workspaceId: workspaceId || null, threadId: threadId || null });
  const leaseOwner = crypto.randomUUID();
  const now = new Date();
  try {
    const record = await ToolExecution.create({
      orgId: tenant.orgId, userId: auth.userId, workspaceId, threadId,
      toolName: tool.name, category: tool.category, operation: tool.operation, risk: tool.risk,
      status: 'pending', source, idempotencyKey: scopedKey, requestHash,
      leaseOwner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), heartbeatAt: now,
      argsSummary: sanitizeSummary(args), traceId: requestId,
    });
    const running = await ToolExecution.findOneAndUpdate(
      { _id: record._id, leaseOwner, status: 'pending' }, { $set: { status: 'running' } },
      { returnDocument: 'after' }
    );
    if (!running) throw Errors.conflict('Execution reservation was lost');
    return { record: running, leaseOwner };
  } catch (err) {
    if (err?.code !== 11000) throw err;
    let existing = await ToolExecution.findOne({ orgId: tenant.orgId, idempotencyKey: scopedKey }).lean();
    if (!existing) throw err;
    if (existing.requestHash !== requestHash) throw Errors.conflict('Idempotency key was used with different arguments');
    if (['pending', 'running'].includes(existing.status) && existing.leaseExpiresAt && new Date(existing.leaseExpiresAt) <= new Date()) {
      const ambiguous = existing.operation === 'write';
      existing = await ToolExecution.findOneAndUpdate(
        { _id: existing._id, status: { $in: ['pending', 'running'] }, leaseExpiresAt: { $lte: new Date() } },
        {
          $set: {
            status: ambiguous ? 'ambiguous' : 'timed_out',
            error: 'Execution lease expired. Outcome requires reconciliation before retry.',
            resultSummary: ambiguous ? { outcome: 'unknown', retryAllowed: false } : null,
          },
        },
        { returnDocument: 'after' }
      ).lean() || await ToolExecution.findById(existing._id).lean();
    }
    return { existing };
  }
}

async function finishExecution(reservation, fields, session = null) {
  const { idempotencyKey: _rawKey, ...resultFields } = fields;
  const result = await ToolExecution.findOneAndUpdate(
    { _id: reservation.record._id, leaseOwner: reservation.leaseOwner, status: 'running' },
    { $set: { ...resultFields, leaseOwner: null, leaseExpiresAt: null } },
    { returnDocument: 'after', ...(session ? { session } : {}) }
  );
  if (!result) throw Errors.conflict('Execution lease was lost; outcome requires reconciliation');
  return result;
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

  // A caller key is preferred. For legacy clients, mutations receive a stable,
  // scoped key for a short retry window so dropped responses do not replay writes.
  const mutationIdempotencyKey = tool.operation === 'write'
    ? (typeof idempotencyKey === 'string' && idempotencyKey.trim()
      ? idempotencyKey.trim()
      : `auto:${crypto.createHash('sha256').update(JSON.stringify([
        String(tenant.orgId), String(auth.userId), tool.name, workspaceId || null, threadId || null,
        computePayloadHash(validArgs), Math.floor(Date.now() / 60_000),
      ])).digest('hex')}`)
    : idempotencyKey;

  // 3. Reserve the scoped key before invoking any handler or creating an approval.
  let reservation = null;
  if (mutationIdempotencyKey) {
    reservation = await reserveExecution({ key: mutationIdempotencyKey, tool, args: validArgs, tenant, auth, source, workspaceId, threadId, requestId });
    const existing = reservation.existing;
    if (existing) {
      return {
        httpStatus: ['pending', 'running', 'awaiting_approval', 'ambiguous'].includes(existing.status) ? 202 : 200,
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
    const actionFields = {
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
    };
    const { action, execution } = await withDatabaseTransaction(async (session) => {
      const [createdAction] = await AIActionRequest.create([actionFields], { session });
      const executionFields = {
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
        idempotencyKey: mutationIdempotencyKey || null,
        approvalRequestId: createdAction._id,
        argsSummary: sanitizeSummary(validArgs),
        resultSummary: { requestId: String(createdAction._id), status: 'pending_approval' },
        durationMs: Date.now() - startedAt,
        traceId: requestId,
      };
      const savedExecution = reservation
        ? await finishExecution(reservation, executionFields, session)
        : (await ToolExecution.create([executionFields], { session }))[0];
      await createOutboxEvent({
          session,
          orgId: tenant.orgId,
          entityType: 'ai_action_request',
          entityId: createdAction._id,
          eventType: SOCKET_EVENTS.AI_APPROVAL_REQUESTED,
          correlationId: requestId,
          metadata: {
            category: 'approvals',
            toolName: tool.name,
            status: 'pending_approval',
          },
        });
      return { action: createdAction, execution: savedExecution };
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
  const controller = new AbortController();
  const heartbeat = reservation ? setInterval(() => {
    const now = new Date();
    void ToolExecution.updateOne(
      { _id: reservation.record._id, leaseOwner: reservation.leaseOwner, status: 'running' },
      { $set: { heartbeatAt: now, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) } }
    ).then((result) => { if (!result.matchedCount) controller.abort(); }).catch(() => controller.abort());
  }, LEASE_MS / 3) : null;
  heartbeat?.unref();
  let finalized = false;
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
          signal: controller.signal,
        },
      }),
      tool.timeoutMs,
      tool.name,
      controller
    );

    const executionFields = {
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
      idempotencyKey: mutationIdempotencyKey || null,
      argsSummary: sanitizeSummary(validArgs),
      resultSummary: { ok: true, count: data?.count ?? data?.projectCount ?? undefined },
      durationMs: Date.now() - startedAt,
      traceId: requestId,
    };
    const execution = reservation && tool.operation === 'write'
      ? await withDatabaseTransaction(async (session) => {
        const saved = await finishExecution(reservation, executionFields, session);
        await createOutboxEvent({
          session,
          orgId: tenant.orgId,
          entityType: tool.category || 'entity',
          entityId: data?.id || saved._id,
          eventType: SOCKET_EVENTS.ENTITY_MUTATED,
          correlationId: requestId,
          metadata: {
            category: tool.category,
            toolName: tool.name,
            operation: 'write',
            projectId: data?.projectId || null,
          },
        });
        return saved;
      })
      : reservation
        ? await finishExecution(reservation, executionFields)
        : await ToolExecution.create(executionFields);
    finalized = true;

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
    if (finalized) throw err;
    const failureFields = {
      orgId: tenant.orgId,
      userId: auth.userId,
      workspaceId,
      threadId,
      toolName: tool.name,
      category: tool.category,
      operation: tool.operation,
      risk: tool.risk,
      status: err?.code === 'TOOL_TIMEOUT'
        ? (tool.operation === 'write' ? 'ambiguous' : 'timed_out')
        : 'failed',
      source,
      idempotencyKey: mutationIdempotencyKey || null,
      argsSummary: sanitizeSummary(validArgs),
      error: err?.message ? String(err.message).slice(0, 240) : 'Tool execution error',
      resultSummary: err?.code === 'TOOL_TIMEOUT' && tool.operation === 'write'
        ? { outcome: 'unknown', retryAllowed: false, reconciliationRequired: true }
        : undefined,
      durationMs: Date.now() - startedAt,
      traceId: requestId,
    };
    if (reservation) await finishExecution(reservation, failureFields);
    else await ToolExecution.create(failureFields);
    throw err;
  } finally {
    if (heartbeat) clearInterval(heartbeat);
  }
}
