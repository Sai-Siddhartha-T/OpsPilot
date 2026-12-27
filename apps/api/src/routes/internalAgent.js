import mongoose from 'mongoose';
import { Router } from 'express';
import { agentToolExecutionRequestSchema, hasAllPermissions } from '@opspilot/shared';
import { Membership } from '../models/identity.js';
import { dispatchTool } from '../jarvis/toolDispatcher.js';
import { getToolSpec, listToolsForRole } from '../jarvis/toolRegistry.js';
import { verifyAgentDelegationToken } from '../utils/jwt.js';
import { Errors } from '../utils/errors.js';

export const internalAgentRouter = Router();

internalAgentRouter.use((req, _res, next) => {
  const authorization = req.header('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return next(Errors.unauthorized('Agent delegation required'));
  try {
    req.agentActor = verifyAgentDelegationToken(token);
    return next();
  } catch {
    return next(Errors.unauthorized('Invalid or expired agent delegation'));
  }
});

async function getActiveTenant(actor) {
  if (!mongoose.isValidObjectId(actor.orgId) || !mongoose.isValidObjectId(actor.sub)) {
    throw Errors.forbidden('Agent delegation has invalid tenant context');
  }
  const membership = await Membership.findOne({
    orgId: actor.orgId,
    userId: actor.sub,
    status: 'active',
  }).lean();
  if (!membership) throw Errors.forbidden('Agent actor is no longer an active organization member');
  return { orgId: String(actor.orgId), role: membership.role };
}

internalAgentRouter.post('/tools', async (req, res, next) => {
  try {
    const tenant = await getActiveTenant(req.agentActor);
    const tools = listToolsForRole(tenant.role, hasAllPermissions).map((publicTool) => {
      const spec = getToolSpec(publicTool.name);
      return {
        ...publicTool,
        inputSchema: spec.inputSchema.toJSONSchema(),
      };
    });
    res.json({ data: { tools, tenantId: tenant.orgId } });
  } catch (err) {
    next(err);
  }
});

internalAgentRouter.post('/tools/execute', async (req, res, next) => {
  try {
    const tenant = await getActiveTenant(req.agentActor);
    const parsed = agentToolExecutionRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid internal agent tool request', parsed.error.flatten().fieldErrors);
    }
    const { toolName, args, idempotencyKey = null, workspaceId = null, threadId = null } = parsed.data;

    const result = await dispatchTool({
      name: toolName,
      args,
      idempotencyKey,
      source: 'text',
      workspaceId,
      threadId,
      tenant,
      auth: { userId: String(req.agentActor.sub) },
      requestId: req.header('x-request-id') || req.header('x-trace-id') || null,
      ip: req.ip,
    });
    res.status(result.httpStatus).json({ data: result });
  } catch (err) {
    next(err);
  }
});
