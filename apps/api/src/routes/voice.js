import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { dispatchTool } from '../jarvis/toolDispatcher.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { safeRateLimitKeyGenerator } from '../middleware/clientIp.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';

export const voiceRouter = Router();
voiceRouter.use(requireAuth, requireTenant);

const voiceSessionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'production' ? 10 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: safeRateLimitKeyGenerator,
});

/**
 * Issues a short-lived ephemeral Gemini Live session token via the internal FastAPI AI service.
 * Permanent GEMINI_API_KEY NEVER leaves the server.
 */
voiceRouter.post(
  '/session',
  voiceSessionLimiter,
  requirePermission('ai:invoke'),
  async (req, res, next) => {
    try {
      const workspaceId = req.body?.workspaceId || null;
      const aiRes = await fetch(`${env.AI_SERVICE_URL}/v1/voice/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': env.AI_SERVICE_TOKEN,
          ...(req.traceContext?.traceparent ? { traceparent: req.traceContext.traceparent } : {}),
        },
        body: JSON.stringify({
          org_id: req.tenant.orgId,
          workspace_id: workspaceId,
          user_id: req.auth.userId,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!aiRes.ok) {
        const detail = await aiRes.text().catch(() => '');
        return res.status(502).json({
          error: {
            code: 'VOICE_TOKEN_UNAVAILABLE',
            message: detail.slice(0, 180) || 'Unable to create ephemeral Gemini Live session',
          },
        });
      }

      const tokenData = await aiRes.json();

      await writeAuditLog({
        orgId: req.tenant.orgId,
        actorType: 'user',
        actorId: req.auth.userId,
        action: 'voice.session.created',
        resourceType: 'voice_session',
        resourceId: tokenData.sessionId || req.requestId || 'voice',
        traceId: req.requestId,
        metadata: { model: tokenData.model, expiresAt: tokenData.expiresAt },
        ip: req.ip,
      });

      res.status(201).json({
        data: {
          sessionId: tokenData.sessionId,
          ephemeralToken: tokenData.token,
          model: tokenData.model,
          expiresAt: tokenData.expiresAt,
          newSessionExpiresAt: tokenData.newSessionExpiresAt,
          responseModalities: tokenData.responseModalities || ['AUDIO'],
          systemInstruction: tokenData.systemInstruction || '',
          maxSessionSeconds: 600,
          inactivityTimeoutSeconds: 120,
          audioFormat: tokenData.audioFormat || {
            sampleRate: 16000,
            inputSampleRate: 16000,
            outputSampleRate: 24000,
            channels: 1,
            encoding: 'pcm16',
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

const voiceToolLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: safeRateLimitKeyGenerator,
});

/**
 * Authorizes and dispatches tool-call requests originating from Gemini Live Voice
 * through the exact same governed Node API Tool Dispatcher as text JARVIS.
 * Unknown tools are REJECTED (no denylist fallthrough).
 */
voiceRouter.post('/tool-call', voiceToolLimiter, requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const { toolName, args = {}, threadId = null, workspaceId = null, idempotencyKey = null } = req.body ?? {};
    if (!toolName || typeof toolName !== 'string') {
      throw Errors.badRequest('toolName is required');
    }

    const result = await dispatchTool({
      name: toolName,
      args,
      idempotencyKey,
      source: 'voice',
      threadId: threadId || null,
      workspaceId: workspaceId || null,
      tenant: req.tenant,
      auth: req.auth,
      requestId: req.requestId,
      ip: req.ip,
    });

    if (result.status === 'awaiting_approval') {
      return res.status(202).json({
        data: {
          status: 'approval_required',
          requestId: result.approvalRequestId,
          executionId: result.executionId,
          action: result.action,
          canApproveDirectly: result.canApproveDirectly,
        },
      });
    }

    return res.status(200).json({
      data: {
        status: 'allowed_read',
        toolName: result.toolName,
        executionId: result.executionId,
        result: result.data,
        note: 'Read-only voice query executed via governed tool dispatcher.',
      },
    });
  } catch (err) {
    next(err);
  }
});
