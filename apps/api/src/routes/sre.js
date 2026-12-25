import mongoose from 'mongoose';
import { Router } from 'express';
import { SOCKET_EVENTS } from '@opspilot/shared';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { emitToRoom } from '../realtime/socket.js';
import { AIActionRequest, computePayloadHash } from './ai.js';
import { TraceSpan } from '../models/traceSpan.js';
import { Incident, Release } from './ops.js';
import { PullRequest, Repository } from '../models/github.js';
import { env } from '../config/env.js';
import { writeAuditLog } from '../services/audit.js';
import { isGitHubAppConfigured } from '../services/github.js';
import { fetchWorkflowRuns } from '../services/githubActions.js';
import { Errors } from '../utils/errors.js';

const serviceSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    owner: { type: String, default: 'platform' },
    tier: { type: String, enum: ['tier0', 'tier1', 'tier2', 'tier3'], default: 'tier1' },
    health: { type: String, enum: ['healthy', 'degraded', 'down'], default: 'healthy' },
    dependencies: [{ type: String, trim: true }],
    sloTargetPct: { type: Number, default: 99.9, min: 90, max: 100 },
    currentAvailabilityPct: { type: Number, default: 99.95, min: 0, max: 100 },
  },
  { timestamps: true }
);
serviceSchema.index({ orgId: 1, name: 1 }, { unique: true });

const alertSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    fingerprint: { type: String, required: true },
    serviceName: { type: String, required: true },
    severity: { type: String, enum: ['critical', 'warning', 'info'], default: 'warning' },
    message: { type: String, required: true },
    occurrences: { type: Number, default: 1 },
    status: { type: String, enum: ['firing', 'acknowledged', 'resolved'], default: 'firing' },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
alertSchema.index({ orgId: 1, fingerprint: 1 }, { unique: true });

export const Service = mongoose.models.Service || mongoose.model('Service', serviceSchema);
export const Alert = mongoose.models.Alert || mongoose.model('Alert', alertSchema);

export function computeErrorBudgetRemainingPct(sloTargetPct, currentAvailabilityPct) {
  const allowedError = Math.max(0.0001, 100 - Number(sloTargetPct));
  const consumedError = Math.max(0, 100 - Number(currentAvailabilityPct));
  const remaining = Math.max(0, Math.min(100, ((allowedError - consumedError) / allowedError) * 100));
  return Number(remaining.toFixed(1));
}

export const sreRouter = Router();
sreRouter.use(requireAuth, requireTenant);

sreRouter.get('/services', requirePermission('project:read'), async (req, res, next) => {
  try {
    const services = await Service.find({ orgId: req.tenant.orgId }).sort({ name: 1 }).lean();
    const enriched = services.map((s) => ({
      ...s,
      errorBudgetRemainingPct: computeErrorBudgetRemainingPct(
        s.sloTargetPct,
        s.currentAvailabilityPct
      ),
    }));
    res.json({ data: enriched });
  } catch (err) {
    next(err);
  }
});

sreRouter.post('/services', requirePermission('incident:manage'), async (req, res, next) => {
  try {
    const {
      name,
      owner = 'platform',
      tier = 'tier1',
      health = 'healthy',
      dependencies = [],
      sloTargetPct = 99.9,
      currentAvailabilityPct = 99.95,
    } = req.body ?? {};
    if (!name || !String(name).trim()) throw Errors.badRequest('Service name is required');

    const service = await Service.create({
      orgId: req.tenant.orgId,
      name: String(name).trim(),
      owner,
      tier,
      health,
      dependencies: Array.isArray(dependencies) ? dependencies : [],
      sloTargetPct: Number(sloTargetPct),
      currentAvailabilityPct: Number(currentAvailabilityPct),
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'sre.service.create',
      resourceType: 'service',
      resourceId: service._id.toString(),
      traceId: req.requestId,
      metadata: { name: service.name, tier },
      ip: req.ip,
    });

    res.status(201).json({
      data: {
        ...service.toObject(),
        errorBudgetRemainingPct: computeErrorBudgetRemainingPct(
          service.sloTargetPct,
          service.currentAvailabilityPct
        ),
      },
    });
  } catch (err) {
    next(err);
  }
});

sreRouter.get('/alerts', requirePermission('project:read'), async (req, res, next) => {
  try {
    const alerts = await Alert.find({ orgId: req.tenant.orgId })
      .sort({ lastSeenAt: -1 })
      .limit(50)
      .lean();
    res.json({ data: alerts });
  } catch (err) {
    next(err);
  }
});

sreRouter.post('/alerts', requirePermission('incident:manage'), async (req, res, next) => {
  try {
    const { fingerprint, serviceName, severity = 'warning', message } = req.body ?? {};
    if (!fingerprint || !serviceName || !message) {
      throw Errors.badRequest('fingerprint, serviceName, and message are required');
    }

    const alert = await Alert.findOneAndUpdate(
      { orgId: req.tenant.orgId, fingerprint: String(fingerprint).trim() },
      {
        $set: {
          serviceName: String(serviceName).trim(),
          severity,
          message: String(message).trim(),
          lastSeenAt: new Date(),
          status: 'firing',
        },
        $inc: { occurrences: 1 },
      },
      { upsert: true, returnDocument: 'after' }
    );
    res.status(201).json({ data: alert, deduplicated: alert.occurrences > 1 });
  } catch (err) {
    next(err);
  }
});

sreRouter.get('/metrics-summary', requirePermission('project:read'), async (req, res, next) => {
  try {
    const incidents = await Incident.find({ orgId: req.tenant.orgId }).lean();
    const resolved = incidents.filter((i) => i.status === 'resolved' && i.resolvedAt);

    const mttrMinutes = resolved.length
      ? Math.round(
          resolved.reduce((sum, i) => {
            return sum + (new Date(i.resolvedAt).getTime() - new Date(i.createdAt).getTime()) / 60000;
          }, 0) / resolved.length
        )
      : null;

    const mttaMinutes = incidents.length
      ? Math.round(
          incidents.reduce((sum, i) => {
            const firstUpdate = (i.timeline || [])[1]?.createdAt || i.updatedAt;
            return sum + Math.max(0, (new Date(firstUpdate).getTime() - new Date(i.createdAt).getTime()) / 60000);
          }, 0) / incidents.length
        )
      : null;

    res.json({
      data: {
        totalIncidents: incidents.length,
        openIncidents: incidents.filter((i) => i.status !== 'resolved').length,
        resolvedIncidents: resolved.length,
        mttaMinutes,
        mttrMinutes,
      },
    });
  } catch (err) {
    next(err);
  }
});

sreRouter.get('/github-actions', requirePermission('github:read'), async (req, res, next) => {
  try {
    if (!isGitHubAppConfigured() || !env.GITHUB_INSTALLATION_ID) {
      res.json({ data: { configured: false, runs: [] } });
      return;
    }
    const repo = await Repository.findOne({ orgId: req.tenant.orgId })
      .sort({ lastSyncedAt: -1 })
      .lean();
    if (!repo) {
      res.json({ data: { configured: true, runs: [], note: 'No repositories synced yet' } });
      return;
    }
    const runs = await fetchWorkflowRuns(Number(env.GITHUB_INSTALLATION_ID), repo.owner, repo.name);
    res.json({ data: { configured: true, repository: repo.fullName, runs } });
  } catch (err) {
    next(err);
  }
});

sreRouter.post(
  '/incident-commander',
  requirePermission('ai:invoke'),
  async (req, res, next) => {
    try {
      const orgId = req.tenant.orgId;
      const { incidentId } = req.body ?? {};
      const incident = incidentId
        ? await Incident.findOne({ _id: incidentId, orgId }).lean()
        : await Incident.findOne({ orgId, status: { $ne: 'resolved' } }).sort({ createdAt: -1 }).lean();

      const [recentReleases, recentPrs, firingAlerts, services] = await Promise.all([
        Release.find({ orgId }).sort({ createdAt: -1 }).limit(5).lean(),
        PullRequest.find({ orgId }).sort({ updatedAtRemote: -1 }).limit(5).lean(),
        Alert.find({ orgId, status: 'firing' }).sort({ lastSeenAt: -1 }).limit(5).lean(),
        Service.find({ orgId }).lean(),
      ]);

      const recommendations = [];
      if (recentReleases.length > 0) {
        recommendations.push({
          action: 'Inspect recent deployment',
          target: recentReleases[0].version,
          requiresApproval: true,
          rationale: `Most recent release (${recentReleases[0].environment}) correlates with active incident timeline.`,
        });
      }
      if (firingAlerts.length > 0) {
        recommendations.push({
          action: 'Check firing alert cluster',
          target: firingAlerts[0].serviceName,
          requiresApproval: false,
          rationale: `${firingAlerts[0].message} (${firingAlerts[0].occurrences} occurrences).`,
        });
      }
      if (recommendations.length === 0) {
        recommendations.push({
          action: 'Review service logs and metrics',
          target: 'prometheus',
          requiresApproval: false,
          rationale: 'No recent releases or firing alerts found for automatic correlation.',
        });
      }

      res.json({
        data: {
          incident,
          correlatedReleases: recentReleases,
          correlatedPrs: recentPrs,
          firingAlerts,
          affectedServices: services.filter((s) => s.health !== 'healthy'),
          recommendations,
          productionChangesApplied: false,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Proactive Event-Driven JARVIS ingestion (observe-and-recommend mode).
 * Deduplicates firing alerts by fingerprint and creates a HITL approval proposal
 * for critical alerts — NEVER executes automatic production rollbacks or deploys.
 */
sreRouter.post('/alerts/ingest', requirePermission('incident:manage'), async (req, res, next) => {
  try {
    const {
      fingerprint,
      serviceName,
      severity = 'warning',
      message,
    } = req.body ?? {};
    if (!fingerprint || !serviceName || !message) {
      throw Errors.badRequest('fingerprint, serviceName, and message are required');
    }

    const orgId = req.tenant.orgId;
    const alert = await Alert.findOneAndUpdate(
      { orgId, fingerprint: String(fingerprint).trim() },
      {
        $set: {
          serviceName: String(serviceName).trim(),
          severity,
          message: String(message).trim(),
          status: 'firing',
          lastSeenAt: new Date(),
        },
        $inc: { occurrences: 1 },
      },
      { upsert: true, returnDocument: 'after' }
    );

    let proposal = null;
    if (severity === 'critical' && alert.occurrences === 1) {
      const service = await Service.findOne({ orgId, name: alert.serviceName }).lean();
      const payload = {
        alertFingerprint: alert.fingerprint,
        serviceName: alert.serviceName,
        dependencies: service?.dependencies || [],
        mode: 'observe_and_recommend',
        recommendedAction: 'Create investigation task and inspect recent deployments',
      };
      proposal = await AIActionRequest.create({
        orgId,
        requestedByUserId: req.auth.userId,
        requestedByAgent: 'sre',
        actionType: 'incident.remediation_proposal',
        riskLevel: 'high',
        title: `Investigate critical alert on ${alert.serviceName}`,
        rationale: `Proactive SRE triage detected critical alert: ${alert.message}. Awaiting human approval before any remediation.`,
        targetResource: `service:${alert.serviceName}`,
        payload,
        payloadVersion: 1,
        payloadHash: computePayloadHash(payload),
        status: 'pending_approval',
      });
      emitToRoom(`org:${orgId}`, SOCKET_EVENTS.AI_APPROVAL_REQUESTED, proposal);
      emitToRoom(`org:${orgId}`, SOCKET_EVENTS.AI_ACTION_REQUESTED, proposal);
    }

    res.status(201).json({
      data: {
        alert,
        deduplicated: alert.occurrences > 1,
        proposal,
        productionChangesApplied: false,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ---- Visual Trace Explorer API ----
sreRouter.get('/traces', requirePermission('project:read'), async (req, res, next) => {
  try {
    const orgId = String(req.tenant.orgId);
    const spans = await TraceSpan.find({ orgId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data: spans });
  } catch (err) {
    next(err);
  }
});

sreRouter.get('/traces/:traceId', requirePermission('project:read'), async (req, res, next) => {
  try {
    const orgId = String(req.tenant.orgId);
    const spans = await TraceSpan.find({ orgId, traceId: req.params.traceId })
      .sort({ createdAt: 1 })
      .lean();
    res.json({ data: { traceId: req.params.traceId, spans } });
  } catch (err) {
    next(err);
  }
});
