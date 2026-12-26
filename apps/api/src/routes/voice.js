import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { SOCKET_EVENTS, hasPermission } from '@opspilot/shared';
import { env } from '../config/env.js';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { safeRateLimitKeyGenerator } from '../middleware/clientIp.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';
import { AIActionRequest, computePayloadHash } from './ai.js';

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

/**
 * Normalizes and authorizes tool-call requests originating from a Gemini Live voice session.
 * Voice commands NEVER gain more authority than text chat — consequential operations
 * always create a pending AIActionRequest requiring human approval.
 */
voiceRouter.post('/tool-call', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const { toolName, args = {}, threadId = null, workspaceId = null } = req.body ?? {};
    if (!toolName || typeof toolName !== 'string') {
      throw Errors.badRequest('toolName is required');
    }

    const writeTools = new Set([
      'workitem.create',
      'github.create_comment',
      'github.create_pr',
      'release.rollback',
      'incident.remediation_proposal',
    ]);

    if (writeTools.has(toolName)) {
      const highRisk = toolName !== 'workitem.create';
      const payload = { ...args, source: 'voice' };
      const action = await AIActionRequest.create({
        orgId: req.tenant.orgId,
        workspaceId: workspaceId || null,
        threadId: threadId || null,
        requestedByUserId: req.auth.userId,
        requestedByAgent: 'jarvis_voice',
        actionType: toolName,
        riskLevel: highRisk ? 'high_risk' : 'standard',
        title: String(args.title || `Voice request: ${toolName}`).slice(0, 140),
        rationale: String(
          args.rationale ||
            `Requested via JARVIS Live Voice (${toolName}). Explicit human approval required before execution.`
        ),
        targetResource: args.targetResource || null,
        payload,
        payloadVersion: 1,
        payloadHash: computePayloadHash(payload),
        status: 'pending_approval',
      });

      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_APPROVAL_REQUESTED, action);
      emitToRoom(`org:${req.tenant.orgId}`, SOCKET_EVENTS.AI_ACTION_REQUESTED, action);

      return res.status(202).json({
        data: {
          status: 'approval_required',
          requestId: String(action._id),
          action,
          canApproveDirectly: hasPermission(
            req.tenant.role,
            highRisk ? 'ai:approve_high_risk' : 'ai:approve_standard'
          ),
        },
      });
    }

    res.json({
      data: {
        status: 'allowed_read',
        toolName,
        note: 'Read-only voice query authorized under current RBAC role.',
      },
    });
  } catch (err) {
    next(err);
  }
});
