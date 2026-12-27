import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { GovernancePolicy } from '../models/enterprise.js';
import { Membership, RefreshToken, User } from '../models/identity.js';
import { ScimGroup, ScimToken } from '../models/scim.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';
import { hashToken } from '../utils/jwt.js';

const SCIM_USER_SCHEMA = 'urn:ietf:params:scim:schemas:core:2.0:User';
const SCIM_GROUP_SCHEMA = 'urn:ietf:params:scim:schemas:core:2.0:Group';
const SCIM_LIST_SCHEMA = 'urn:ietf:params:scim:api:messages:2.0:ListResponse';

const ALLOWED_SCIM_ROLES = new Set(['viewer', 'developer', 'pm', 'admin']);

const scimUserCreateSchema = z.object({
  userName: z.string().email().max(255),
  displayName: z.string().trim().min(1).max(160).optional(),
  name: z
    .object({
      formatted: z.string().trim().max(160).optional(),
      givenName: z.string().trim().max(80).optional(),
      familyName: z.string().trim().max(80).optional(),
    })
    .optional(),
  active: z.boolean().optional().default(true),
  externalId: z.string().trim().max(255).optional(),
});

const scimGroupCreateSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  externalId: z.string().trim().max(255).optional(),
  mappedRole: z.enum(['viewer', 'developer', 'pm', 'admin']).optional().default('viewer'),
  members: z
    .array(z.object({ value: z.string().min(1) }))
    .optional()
    .default([]),
});

function toScimUser(user, membership) {
  return {
    schemas: [SCIM_USER_SCHEMA],
    id: String(user._id),
    userName: user.email,
    displayName: user.name,
    active: Boolean(user.isActive && membership?.status === 'active'),
    meta: {
      resourceType: 'User',
      created: user.createdAt,
      lastModified: user.updatedAt,
    },
  };
}

function toScimGroup(group) {
  return {
    schemas: [SCIM_GROUP_SCHEMA],
    id: String(group._id),
    displayName: group.displayName,
    externalId: group.externalId || undefined,
    mappedRole: group.mappedRole,
    members: (group.memberIds || []).map((id) => ({ value: String(id) })),
    meta: { resourceType: 'Group' },
  };
}

async function requireScimAuth(req, _res, next) {
  try {
    const authHeader = req.header('authorization') || '';
    if (!authHeader.startsWith('Bearer scim_')) {
      throw Errors.unauthorized('Missing or malformed SCIM bearer token');
    }
    const raw = authHeader.slice(7).trim();
    const tokenDoc = await ScimToken.findOne({
      tokenHash: hashToken(raw),
      revokedAt: null,
    }).lean();
    if (!tokenDoc) {
      throw Errors.unauthorized('Invalid or revoked SCIM token');
    }
    const policy = await GovernancePolicy.findOne({ orgId: tokenDoc.orgId }).lean();
    if (!policy?.scimEnabled) {
      throw Errors.forbidden('SCIM provisioning is not enabled for this organization');
    }
    req.scimOrgId = tokenDoc.orgId;
    req.scimTokenId = tokenDoc._id;
    void ScimToken.updateOne({ _id: tokenDoc._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
    next();
  } catch (err) {
    next(err);
  }
}

export async function mintScimToken(orgId, name, createdBy) {
  const rawToken = `scim_${crypto.randomBytes(24).toString('base64url')}`;
  const doc = await ScimToken.create({
    orgId,
    name: String(name || 'SCIM Provisioning Token').trim().slice(0, 120),
    prefix: rawToken.slice(0, 12),
    tokenHash: hashToken(rawToken),
    createdBy,
  });
  return { doc, rawToken };
}

export const scimRouter = Router();
scimRouter.use(requireScimAuth);

scimRouter.get('/Users', async (req, res, next) => {
  try {
    const startIndex = Math.max(Number(req.query.startIndex) || 1, 1);
    const count = Math.min(Math.max(Number(req.query.count) || 50, 1), 100);
    const filterRaw = typeof req.query.filter === 'string' ? req.query.filter : '';
    const match = filterRaw.match(/userName\s+eq\s+"([^"]+)"/i);

    const memberships = await Membership.find({ orgId: req.scimOrgId })
      .populate('userId')
      .lean();
    let resources = memberships
      .filter((m) => m.userId && typeof m.userId === 'object')
      .map((m) => toScimUser(m.userId, m));
    if (match) {
      const targetEmail = match[1].toLowerCase();
      resources = resources.filter((u) => u.userName.toLowerCase() === targetEmail);
    }
    const page = resources.slice(startIndex - 1, startIndex - 1 + count);
    res.json({
      schemas: [SCIM_LIST_SCHEMA],
      totalResults: resources.length,
      startIndex,
      itemsPerPage: page.length,
      Resources: page,
    });
  } catch (err) {
    next(err);
  }
});

scimRouter.get('/Users/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid user ID');
    const membership = await Membership.findOne({ orgId: req.scimOrgId, userId: req.params.id })
      .populate('userId')
      .lean();
    if (!membership || !membership.userId) throw Errors.notFound('SCIM User');
    res.json(toScimUser(membership.userId, membership));
  } catch (err) {
    next(err);
  }
});

scimRouter.post('/Users', async (req, res, next) => {
  try {
    const parsed = scimUserCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid SCIM User payload', parsed.error.flatten().fieldErrors);
    }
    const { userName, displayName, name, active } = parsed.data;
    const email = userName.toLowerCase();
    const resolvedName =
      displayName ||
      name?.formatted ||
      [name?.givenName, name?.familyName].filter(Boolean).join(' ') ||
      email.split('@')[0];

    // Atomic upsert prevents duplicate User creation under concurrent SCIM provisioning
    let user;
    try {
      user = await User.findOneAndUpdate(
        { email },
        { $setOnInsert: { email, name: resolvedName, isActive: active } },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (upsertErr) {
      if (upsertErr?.code === 11000) {
        user = await User.findOne({ email });
      } else {
        throw upsertErr;
      }
    }
    const membership = await Membership.findOneAndUpdate(
      { orgId: req.scimOrgId, userId: user._id },
      { $setOnInsert: { role: 'viewer' }, $set: { status: active ? 'active' : 'suspended' } },
      { upsert: true, returnDocument: 'after' }
    );
    await writeAuditLog({
      orgId: req.scimOrgId,
      actorType: 'system',
      actorId: String(req.scimTokenId),
      action: 'scim.user.provisioned',
      resourceType: 'user',
      resourceId: String(user._id),
      traceId: req.requestId,
      metadata: { email, active },
      ip: req.ip,
    });
    res.status(201).json(toScimUser(user, membership));
  } catch (err) {
    next(err);
  }
});

scimRouter.patch('/Users/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid user ID');
    const ops = Array.isArray(req.body?.Operations) ? req.body.Operations : [];
    const membership = await Membership.findOne({ orgId: req.scimOrgId, userId: req.params.id });
    if (!membership) throw Errors.notFound('SCIM User');
    const user = await User.findById(req.params.id);
    if (!user) throw Errors.notFound('SCIM User');

    let deactivated = false;
    for (const op of ops) {
      const pathStr = String(op?.path || '').toLowerCase();
      if (pathStr === 'active' || (op?.value && typeof op.value === 'object' && 'active' in op.value)) {
        const nextActive = pathStr === 'active' ? Boolean(op.value) : Boolean(op.value.active);
        membership.status = nextActive ? 'active' : 'suspended';
        if (!nextActive) deactivated = true;
      }
      if (pathStr === 'displayname' && typeof op.value === 'string') {
        user.name = op.value.trim().slice(0, 160);
      }
    }
    await membership.save();
    // Only update displayName on User; never clobber global User.isActive across unrelated organizations
    if (user.isModified('name')) {
      await user.save();
    }

    // Org-scoped deprovisioning revokes refresh sessions ONLY for this orgId
    if (deactivated) {
      await RefreshToken.updateMany(
        { userId: user._id, orgId: req.scimOrgId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }

    await writeAuditLog({
      orgId: req.scimOrgId,
      actorType: 'system',
      actorId: String(req.scimTokenId),
      action: deactivated ? 'scim.user.deprovisioned' : 'scim.user.updated',
      resourceType: 'user',
      resourceId: String(user._id),
      traceId: req.requestId,
      metadata: { deactivated },
      ip: req.ip,
    });
    res.json(toScimUser(user, membership));
  } catch (err) {
    next(err);
  }
});

scimRouter.delete('/Users/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid user ID');
    const membership = await Membership.findOneAndUpdate(
      { orgId: req.scimOrgId, userId: req.params.id },
      { $set: { status: 'suspended' } },
      { returnDocument: 'after' }
    );
    if (!membership) throw Errors.notFound('SCIM User');
    // Tenant-scoped deprovisioning: do NOT disable global User.isActive for users in other orgs
    await RefreshToken.updateMany(
      { userId: req.params.id, orgId: req.scimOrgId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    await writeAuditLog({
      orgId: req.scimOrgId,
      actorType: 'system',
      actorId: String(req.scimTokenId),
      action: 'scim.user.deprovisioned',
      resourceType: 'user',
      resourceId: req.params.id,
      traceId: req.requestId,
      ip: req.ip,
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

scimRouter.get('/Groups', async (req, res, next) => {
  try {
    const groups = await ScimGroup.find({ orgId: req.scimOrgId }).lean();
    res.json({
      schemas: [SCIM_LIST_SCHEMA],
      totalResults: groups.length,
      startIndex: 1,
      itemsPerPage: groups.length,
      Resources: groups.map(toScimGroup),
    });
  } catch (err) {
    next(err);
  }
});

scimRouter.post('/Groups', async (req, res, next) => {
  try {
    // Reject explicit attempts to map a SCIM group to privileged 'owner' role
    if (req.body?.mappedRole && !ALLOWED_SCIM_ROLES.has(String(req.body.mappedRole))) {
      throw Errors.forbidden(`SCIM groups cannot grant privileged role "${req.body.mappedRole}"`);
    }
    const parsed = scimGroupCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw Errors.badRequest('Invalid SCIM Group payload', parsed.error.flatten().fieldErrors);
    }
    const validMemberIds = parsed.data.members
      .map((m) => m.value)
      .filter((id) => mongoose.isValidObjectId(id));

    const group = await ScimGroup.create({
      orgId: req.scimOrgId,
      displayName: parsed.data.displayName,
      externalId: parsed.data.externalId || null,
      mappedRole: parsed.data.mappedRole,
      memberIds: validMemberIds,
    });
    await writeAuditLog({
      orgId: req.scimOrgId,
      actorType: 'system',
      actorId: String(req.scimTokenId),
      action: 'scim.group.created',
      resourceType: 'scim_group',
      resourceId: String(group._id),
      traceId: req.requestId,
      metadata: { displayName: group.displayName, mappedRole: group.mappedRole },
      ip: req.ip,
    });
    res.status(201).json(toScimGroup(group));
  } catch (err) {
    next(err);
  }
});

scimRouter.patch('/Groups/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid group ID');
    const group = await ScimGroup.findOne({ _id: req.params.id, orgId: req.scimOrgId });
    if (!group) throw Errors.notFound('SCIM Group');

    const ops = Array.isArray(req.body?.Operations) ? req.body.Operations : [];
    const memberSet = new Set((group.memberIds || []).map(String));

    for (const op of ops) {
      const action = String(op?.op || '').toLowerCase();
      const pathStr = String(op?.path || '').toLowerCase();
      if (pathStr === 'displayname' && typeof op.value === 'string') {
        group.displayName = op.value.trim().slice(0, 120);
      }
      if (pathStr === 'mappedrole') {
        const nextRole = String(op.value || '');
        if (!ALLOWED_SCIM_ROLES.has(nextRole)) {
          throw Errors.forbidden(`SCIM groups cannot grant privileged role "${nextRole}"`);
        }
        group.mappedRole = nextRole;
      }
      if (pathStr.startsWith('members')) {
        const values = Array.isArray(op.value)
          ? op.value.map((v) => v?.value).filter((id) => mongoose.isValidObjectId(id))
          : [];
        if (action === 'add' || action === 'replace') {
          if (action === 'replace') memberSet.clear();
          for (const id of values) memberSet.add(String(id));
        } else if (action === 'remove') {
          for (const id of values) memberSet.delete(String(id));
          // Match filter syntax: members[value eq "<id>"]
          const filterMatch = pathStr.match(/members\[value\s+eq\s+"([^"]+)"\]/i);
          if (filterMatch) memberSet.delete(filterMatch[1]);
        }
      }
    }

    group.memberIds = [...memberSet];
    await group.save();

    await writeAuditLog({
      orgId: req.scimOrgId,
      actorType: 'system',
      actorId: String(req.scimTokenId),
      action: 'scim.group.updated',
      resourceType: 'scim_group',
      resourceId: String(group._id),
      traceId: req.requestId,
      metadata: { displayName: group.displayName, memberCount: group.memberIds.length },
      ip: req.ip,
    });
    res.json(toScimGroup(group));
  } catch (err) {
    next(err);
  }
});

scimRouter.delete('/Groups/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw Errors.badRequest('Invalid group ID');
    const deleted = await ScimGroup.findOneAndDelete({ _id: req.params.id, orgId: req.scimOrgId });
    if (!deleted) throw Errors.notFound('SCIM Group');
    await writeAuditLog({
      orgId: req.scimOrgId,
      actorType: 'system',
      actorId: String(req.scimTokenId),
      action: 'scim.group.deleted',
      resourceType: 'scim_group',
      resourceId: req.params.id,
      traceId: req.requestId,
      metadata: { displayName: deleted.displayName },
      ip: req.ip,
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
