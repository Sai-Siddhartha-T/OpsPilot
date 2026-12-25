import mongoose from 'mongoose';
import { Router } from 'express';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { WorkItem } from '../models/engineering.js';
import { PullRequest } from '../models/github.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';

const incidentSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true },
    severity: { type: String, enum: ['sev1', 'sev2', 'sev3', 'sev4'], default: 'sev2' },
    status: {
      type: String,
      enum: ['investigating', 'identified', 'monitoring', 'resolved'],
      default: 'investigating',
    },
    summary: { type: String, default: '' },
    postmortem: { type: String, default: '' },
    timeline: [
      {
        message: { type: String, required: true },
        authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    resolvedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
incidentSchema.index({ orgId: 1, status: 1, createdAt: -1 });

const releaseSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    version: { type: String, required: true, trim: true },
    environment: { type: String, enum: ['dev', 'staging', 'production'], default: 'staging' },
    status: {
      type: String,
      enum: ['draft', 'ready', 'deployed', 'rolled_back'],
      default: 'draft',
    },
    notes: { type: String, default: '' },
    checklist: [{ label: String, done: { type: Boolean, default: false } }],
    deployedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
releaseSchema.index({ orgId: 1, createdAt: -1 });

const securityFindingSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true },
    severity: { type: String, enum: ['critical', 'high', 'medium', 'low'], default: 'high' },
    source: {
      type: String,
      enum: ['sast', 'dependency', 'secret', 'rbac', 'manual'],
      default: 'manual',
    },
    status: {
      type: String,
      enum: ['open', 'in_remediation', 'mitigated', 'accepted'],
      default: 'open',
    },
    remediation: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
securityFindingSchema.index({ orgId: 1, status: 1, severity: 1 });

export const Incident = mongoose.models.Incident || mongoose.model('Incident', incidentSchema);
export const Release = mongoose.models.Release || mongoose.model('Release', releaseSchema);
export const SecurityFinding =
  mongoose.models.SecurityFinding || mongoose.model('SecurityFinding', securityFindingSchema);

export const opsRouter = Router();
opsRouter.use(requireAuth, requireTenant);

// --- Incidents & SRE ---
opsRouter.get('/incidents', requirePermission('project:read'), async (req, res, next) => {
  try {
    const incidents = await Incident.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data: incidents });
  } catch (err) {
    next(err);
  }
});

opsRouter.post('/incidents', requirePermission('incident:manage'), async (req, res, next) => {
  try {
    const { title, severity = 'sev2', summary = '' } = req.body ?? {};
    if (!title || !String(title).trim()) throw Errors.badRequest('title is required');

    const incident = await Incident.create({
      orgId: req.tenant.orgId,
      title: String(title).trim(),
      severity,
      summary,
      status: 'investigating',
      timeline: [{ message: 'Incident opened', authorId: req.auth.userId }],
      createdBy: req.auth.userId,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'incident.create',
      resourceType: 'incident',
      resourceId: incident._id.toString(),
      traceId: req.requestId,
      metadata: { severity },
      ip: req.ip,
    });

    res.status(201).json({ data: incident });
  } catch (err) {
    next(err);
  }
});

opsRouter.patch('/incidents/:id', requirePermission('incident:manage'), async (req, res, next) => {
  try {
    const update = {};
    if (req.body.status) {
      update.status = req.body.status;
      update.resolvedAt = req.body.status === 'resolved' ? new Date() : null;
    }
    if (req.body.severity) update.severity = req.body.severity;
    if (typeof req.body.postmortem === 'string') update.postmortem = req.body.postmortem;

    const incident = await Incident.findOneAndUpdate(
      { _id: req.params.id, orgId: req.tenant.orgId },
      { $set: update },
      { returnDocument: 'after' }
    );
    if (!incident) throw Errors.notFound('Incident');
    res.json({ data: incident });
  } catch (err) {
    next(err);
  }
});

opsRouter.post(
  '/incidents/:id/timeline',
  requirePermission('incident:manage'),
  async (req, res, next) => {
    try {
      const { message } = req.body ?? {};
      if (!message || !String(message).trim()) throw Errors.badRequest('message is required');

      const incident = await Incident.findOneAndUpdate(
        { _id: req.params.id, orgId: req.tenant.orgId },
        { $push: { timeline: { message: String(message).trim(), authorId: req.auth.userId } } },
        { returnDocument: 'after' }
      );
      if (!incident) throw Errors.notFound('Incident');
      res.json({ data: incident });
    } catch (err) {
      next(err);
    }
  }
);

// --- Releases ---
opsRouter.get('/releases', requirePermission('project:read'), async (req, res, next) => {
  try {
    const releases = await Release.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data: releases });
  } catch (err) {
    next(err);
  }
});

opsRouter.post('/releases', requirePermission('release:manage'), async (req, res, next) => {
  try {
    const { version, environment = 'staging', notes = '' } = req.body ?? {};
    if (!version || !String(version).trim()) throw Errors.badRequest('version is required');

    const release = await Release.create({
      orgId: req.tenant.orgId,
      version: String(version).trim(),
      environment,
      notes,
      status: 'draft',
      createdBy: req.auth.userId,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'release.create',
      resourceType: 'release',
      resourceId: release._id.toString(),
      traceId: req.requestId,
      metadata: { version, environment },
      ip: req.ip,
    });

    res.status(201).json({ data: release });
  } catch (err) {
    next(err);
  }
});

opsRouter.patch('/releases/:id', requirePermission('release:manage'), async (req, res, next) => {
  try {
    const update = {};
    if (req.body.status) {
      update.status = req.body.status;
      if (req.body.status === 'deployed') update.deployedAt = new Date();
    }
    if (req.body.environment) update.environment = req.body.environment;
    if (typeof req.body.notes === 'string') update.notes = req.body.notes;

    const release = await Release.findOneAndUpdate(
      { _id: req.params.id, orgId: req.tenant.orgId },
      { $set: update },
      { returnDocument: 'after' }
    );
    if (!release) throw Errors.notFound('Release');
    res.json({ data: release });
  } catch (err) {
    next(err);
  }
});

// --- Security Findings ---
opsRouter.get('/security-findings', requirePermission('project:read'), async (req, res, next) => {
  try {
    const findings = await SecurityFinding.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ data: findings });
  } catch (err) {
    next(err);
  }
});

opsRouter.post('/security-findings', requirePermission('security:manage'), async (req, res, next) => {
  try {
    const { title, severity = 'high', source = 'manual', remediation = '' } = req.body ?? {};
    if (!title || !String(title).trim()) throw Errors.badRequest('title is required');

    const finding = await SecurityFinding.create({
      orgId: req.tenant.orgId,
      title: String(title).trim(),
      severity,
      source,
      remediation,
      status: 'open',
      createdBy: req.auth.userId,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'security_finding.create',
      resourceType: 'security_finding',
      resourceId: finding._id.toString(),
      traceId: req.requestId,
      metadata: { severity, source },
      ip: req.ip,
    });

    res.status(201).json({ data: finding });
  } catch (err) {
    next(err);
  }
});

opsRouter.patch(
  '/security-findings/:id',
  requirePermission('security:manage'),
  async (req, res, next) => {
    try {
      const update = {};
      if (req.body.status) update.status = req.body.status;
      if (req.body.severity) update.severity = req.body.severity;
      if (typeof req.body.remediation === 'string') update.remediation = req.body.remediation;

      const finding = await SecurityFinding.findOneAndUpdate(
        { _id: req.params.id, orgId: req.tenant.orgId },
        { $set: update },
        { returnDocument: 'after' }
      );
      if (!finding) throw Errors.notFound('Security finding');
      res.json({ data: finding });
    } catch (err) {
      next(err);
    }
  }
);

// --- Live Analytics Aggregation ---
opsRouter.get('/analytics', requirePermission('project:read'), async (req, res, next) => {
  try {
    const orgId = req.tenant.orgId;
    const [workItems, incidents, releases, findings, prs] = await Promise.all([
      WorkItem.find({ orgId }).select('status type priority storyPoints').lean(),
      Incident.find({ orgId }).select('status severity').lean(),
      Release.find({ orgId }).select('status environment').lean(),
      SecurityFinding.find({ orgId }).select('status severity').lean(),
      PullRequest.find({ orgId }).select('state').lean(),
    ]);

    const countBy = (arr, key) =>
      arr.reduce((acc, item) => {
        const val = item[key] || 'unknown';
        acc[val] = (acc[val] || 0) + 1;
        return acc;
      }, {});

    const completedPoints = workItems
      .filter((w) => w.status === 'done')
      .reduce((sum, w) => sum + (Number(w.storyPoints) || 0), 0);

    res.json({
      data: {
        totals: {
          workItems: workItems.length,
          completedPoints,
          openIncidents: incidents.filter((i) => i.status !== 'resolved').length,
          deployedReleases: releases.filter((r) => r.status === 'deployed').length,
          openFindings: findings.filter((f) => f.status === 'open').length,
          pullRequests: prs.length,
        },
        workItemsByStatus: countBy(workItems, 'status'),
        workItemsByType: countBy(workItems, 'type'),
        incidentsBySeverity: countBy(incidents, 'severity'),
        findingsBySeverity: countBy(findings, 'severity'),
        prsByState: countBy(prs, 'state'),
      },
    });
  } catch (err) {
    next(err);
  }
});
