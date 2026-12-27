import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { ROLE_PERMISSIONS, hasPermission } from '@opspilot/shared';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';
import { escapeRegex } from '../utils/security.js';

const ALL_VALID_SCOPES = new Set(Object.values(ROLE_PERMISSIONS).flat());
const ALLOWED_AI_PROVIDERS = ['gemini', 'openai', 'anthropic', 'ollama'];

const governancePolicyUpdateSchema = z.object({
  dataRetentionDays: z.number().int().min(7).max(3650).optional(),
  requireHumanApprovalForAiWrites: z.boolean().optional(),
  allowedAiProviders: z.array(z.enum(['gemini', 'openai', 'anthropic', 'ollama'])).min(1).optional(),
  ssoEnabled: z.boolean().optional(),
  ssoProvider: z.enum(['none', 'oidc', 'saml']).optional(),
  ssoIssuerUrl: z
    .string()
    .max(500)
    .refine(
      (v) => !v || /^https?:\/\//i.test(v),
      'ssoIssuerUrl must use http:// or https://'
    )
    .optional(),
  scimEnabled: z.boolean().optional(),
});

const cloudCostSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    provider: { type: String, enum: ['aws', 'gcp', 'azure', 'openai', 'gemini', 'other'], default: 'aws' },
    projectKey: { type: String, default: 'GLOBAL', uppercase: true, trim: true },
    resource: { type: String, required: true, trim: true },
    amountUsd: { type: Number, required: true, min: 0 },
    period: { type: String, required: true }, // e.g., 2026-12
    utilizationPct: { type: Number, default: 50, min: 0, max: 100 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
cloudCostSchema.index({ orgId: 1, period: -1 });

const meetingSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, required: true, trim: true },
    participantConsent: { type: Boolean, required: true },
    transcript: { type: String, required: true },
    summary: { type: String, default: '' },
    actionItems: [{ type: String }],
    decisions: [{ type: String }],
    adrDraft: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
meetingSchema.index({ orgId: 1, createdAt: -1 });

const apiKeySchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true },
    prefix: { type: String, required: true },
    keyHash: { type: String, required: true, unique: true },
    scopes: [{ type: String }],
    lastUsedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
apiKeySchema.index({ orgId: 1, createdAt: -1 });

const governancePolicySchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, unique: true },
    dataRetentionDays: { type: Number, default: 365, min: 7, max: 3650 },
    requireHumanApprovalForAiWrites: { type: Boolean, default: true },
    allowedAiProviders: [{ type: String }],
    ssoEnabled: { type: Boolean, default: false },
    ssoProvider: { type: String, enum: ['none', 'oidc', 'saml'], default: 'none' },
    ssoIssuerUrl: { type: String, default: '' },
    scimEnabled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const CloudCostEntry =
  mongoose.models.CloudCostEntry || mongoose.model('CloudCostEntry', cloudCostSchema);
export const MeetingRecord =
  mongoose.models.MeetingRecord || mongoose.model('MeetingRecord', meetingSchema);
export const ScopedApiKey =
  mongoose.models.ScopedApiKey || mongoose.model('ScopedApiKey', apiKeySchema);
export const GovernancePolicy =
  mongoose.models.GovernancePolicy || mongoose.model('GovernancePolicy', governancePolicySchema);

export function detectCostAnomalies(entries) {
  if (entries.length < 3) return [];
  const amounts = entries.map((e) => Number(e.amountUsd) || 0);
  const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  const variance = amounts.reduce((a, b) => a + (b - mean) ** 2, 0) / amounts.length;
  const std = Math.sqrt(variance);
  if (std === 0) return [];
  return entries
    .filter((e) => (Number(e.amountUsd) - mean) / std >= 1.5)
    .map((e) => ({
      id: e._id,
      resource: e.resource,
      amountUsd: e.amountUsd,
      zScore: Number((((Number(e.amountUsd) - mean) / std)).toFixed(2)),
    }));
}

function extractMeetingInsights(transcript) {
  const lines = String(transcript)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const actionItems = lines.filter((l) => /\b(todo|action|follow[- ]?up|will|assign)\b/i.test(l)).slice(0, 8);
  const decisions = lines.filter((l) => /\b(decided|agreed|approved|chosen|decision)\b/i.test(l)).slice(0, 8);
  return {
    summary: lines.slice(0, 3).join(' '),
    actionItems,
    decisions,
    adrDraft:
      decisions.length > 0
        ? `# ADR Draft\n\n## Status\nProposed\n\n## Decisions\n${decisions.map((d) => `- ${d}`).join('\n')}`
        : '',
  };
}

export const enterpriseRouter = Router();
enterpriseRouter.use(requireAuth, requireTenant);

// --- A. FinOps ---
enterpriseRouter.get('/finops', requirePermission('org:read'), async (req, res, next) => {
  try {
    const entries = await CloudCostEntry.find({ orgId: req.tenant.orgId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const totalUsd = Number(entries.reduce((sum, e) => sum + (Number(e.amountUsd) || 0), 0).toFixed(2));
    const idleResources = entries.filter((e) => Number(e.utilizationPct) < 20);
    const anomalies = detectCostAnomalies(entries);
    const byProject = entries.reduce((acc, e) => {
      acc[e.projectKey] = Number(((acc[e.projectKey] || 0) + Number(e.amountUsd)).toFixed(2));
      return acc;
    }, {});

    res.json({ data: { entries, totalUsd, idleResources, anomalies, byProject } });
  } catch (err) {
    next(err);
  }
});

enterpriseRouter.post('/finops', requirePermission('org:read'), async (req, res, next) => {
  try {
    const { provider = 'aws', projectKey = 'GLOBAL', resource, amountUsd, period, utilizationPct = 50 } =
      req.body ?? {};
    if (!resource || amountUsd == null || !period) {
      throw Errors.badRequest('resource, amountUsd, and period are required');
    }
    const entry = await CloudCostEntry.create({
      orgId: req.tenant.orgId,
      provider,
      projectKey,
      resource,
      amountUsd: Number(amountUsd),
      period,
      utilizationPct: Number(utilizationPct),
      createdBy: req.auth.userId,
    });
    res.status(201).json({ data: entry });
  } catch (err) {
    next(err);
  }
});

// --- B. Meeting Intelligence (Consent Required) ---
enterpriseRouter.get('/meetings', requirePermission('project:read'), async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 120);
    const filter = { orgId: req.tenant.orgId };
    if (q) {
      const safeRegex = escapeRegex(q);
      filter.$or = [
        { title: { $regex: safeRegex, $options: 'i' } },
        { transcript: { $regex: safeRegex, $options: 'i' } },
      ];
    }
    const meetings = await MeetingRecord.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ data: meetings });
  } catch (err) {
    next(err);
  }
});

enterpriseRouter.post('/meetings', requirePermission('ai:invoke'), async (req, res, next) => {
  try {
    const { title, participantConsent, transcript } = req.body ?? {};
    if (participantConsent !== true) {
      throw Errors.badRequest('Explicit participantConsent=true is required to store or analyze a meeting transcript.');
    }
    if (!title || !transcript) throw Errors.badRequest('title and transcript are required');

    const insights = extractMeetingInsights(transcript);
    const record = await MeetingRecord.create({
      orgId: req.tenant.orgId,
      title: String(title).trim(),
      participantConsent: true,
      transcript: String(transcript),
      ...insights,
      createdBy: req.auth.userId,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'meeting.ingested',
      resourceType: 'meeting',
      resourceId: record._id.toString(),
      traceId: req.requestId,
      ip: req.ip,
    });

    res.status(201).json({ data: record });
  } catch (err) {
    next(err);
  }
});

// --- D. Enterprise Governance & Scoped API Keys ---
enterpriseRouter.get('/governance', requirePermission('org:read'), async (req, res, next) => {
  try {
    let policy = await GovernancePolicy.findOne({ orgId: req.tenant.orgId }).lean();
    if (!policy) {
      policy = {
        dataRetentionDays: 365,
        requireHumanApprovalForAiWrites: true,
        allowedAiProviders: ['gemini', 'openai', 'anthropic', 'ollama'],
        ssoEnabled: false,
        ssoProvider: 'none',
        ssoIssuerUrl: '',
        scimEnabled: false,
      };
    }
    const keys = await ScopedApiKey.find({ orgId: req.tenant.orgId })
      .select('-keyHash')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ data: { policy, apiKeys: keys } });
  } catch (err) {
    next(err);
  }
});

enterpriseRouter.patch('/governance/policy', requirePermission('member:manage'), async (req, res, next) => {
  try {
    const parsed = governancePolicyUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid governance policy update', parsed.error.flatten().fieldErrors);
    }
    const allowed = parsed.data;
    if (allowed.allowedAiProviders) {
      allowed.allowedAiProviders = allowed.allowedAiProviders.filter((p) =>
        ALLOWED_AI_PROVIDERS.includes(p)
      );
    }

    const policy = await GovernancePolicy.findOneAndUpdate(
      { orgId: req.tenant.orgId },
      { $set: allowed },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'governance.policy.updated',
      resourceType: 'governance_policy',
      resourceId: policy._id.toString(),
      traceId: req.requestId,
      ip: req.ip,
    });

    res.json({ data: policy });
  } catch (err) {
    next(err);
  }
});

enterpriseRouter.post('/governance/api-keys', requirePermission('member:manage'), async (req, res, next) => {
  try {
    const { name, scopes = ['project:read'], expiresAt = null } = req.body ?? {};
    if (!name || !String(name).trim()) throw Errors.badRequest('API key name is required');
    const requestedScopes = Array.isArray(scopes) ? scopes.map(String) : ['project:read'];
    if (requestedScopes.length === 0) throw Errors.badRequest('At least one valid scope is required');
    for (const scope of requestedScopes) {
      if (!ALL_VALID_SCOPES.has(scope)) {
        throw Errors.badRequest(`Invalid API key scope: ${scope}`);
      }
      // Prevent privilege escalation: caller cannot mint keys with scopes they lack
      if (!hasPermission(req.tenant.role, scope)) {
        throw Errors.forbidden(`Cannot grant scope "${scope}" exceeding caller role "${req.tenant.role}"`);
      }
    }
    let parsedExpiry = null;
    if (expiresAt !== null && expiresAt !== undefined && expiresAt !== '') {
      parsedExpiry = new Date(expiresAt);
      if (Number.isNaN(parsedExpiry.getTime()) || parsedExpiry.getTime() <= Date.now()) {
        throw Errors.badRequest('expiresAt must be a valid future ISO timestamp');
      }
    }

    const rawKey = `opsp_${crypto.randomBytes(24).toString('base64url')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const prefix = rawKey.slice(0, 12);

    const doc = await ScopedApiKey.create({
      orgId: req.tenant.orgId,
      name: String(name).trim().slice(0, 120),
      prefix,
      keyHash,
      scopes: [...new Set(requestedScopes)],
      expiresAt: parsedExpiry,
      createdBy: req.auth.userId,
    });

    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'governance.apikey.created',
      resourceType: 'api_key',
      resourceId: doc._id.toString(),
      traceId: req.requestId,
      metadata: { prefix, scopes: doc.scopes },
      ip: req.ip,
    });

    // Return plaintext key ONLY ONCE on creation
    res.status(201).json({
      data: {
        id: doc._id,
        name: doc.name,
        prefix,
        scopes: doc.scopes,
        plaintextKey: rawKey,
      },
    });
  } catch (err) {
    next(err);
  }
});

enterpriseRouter.delete('/governance/api-keys/:id', requirePermission('member:manage'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw Errors.badRequest('Invalid API key ID');
    }
    const key = await ScopedApiKey.findOneAndUpdate(
      { _id: req.params.id, orgId: req.tenant.orgId },
      { $set: { revokedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!key) throw Errors.notFound('API key');
    await writeAuditLog({
      orgId: req.tenant.orgId,
      actorType: 'user',
      actorId: req.auth.userId,
      action: 'governance.apikey.revoked',
      resourceType: 'api_key',
      resourceId: key._id.toString(),
      traceId: req.requestId,
      metadata: { prefix: key.prefix },
      ip: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
