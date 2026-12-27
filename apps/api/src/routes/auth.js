import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { loginSchema, registerSchema } from '@opspilot/shared';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Membership, Organization, RefreshToken, User, Workspace } from '../models/identity.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';
import { generateRefreshToken, hashToken, signAccessToken, slugify } from '../utils/jwt.js';

export const authRouter = Router();
const REFRESH_COOKIE = 'opspilot_refresh';

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/api/v1/auth',
  };
}

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, {
    ...refreshCookieOptions(),
    maxAge: env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

async function issueSession(user, orgId, meta, res, familyId = crypto.randomUUID()) {
  const accessToken = signAccessToken({
    sub: user._id.toString(),
    email: user.email,
    name: user.name,
    orgId,
  });
  const rawRefresh = generateRefreshToken();
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  await RefreshToken.create({
    userId: user._id,
    orgId,
    familyId,
    tokenHash: hashToken(rawRefresh),
    expiresAt,
    revokedAt: null,
    userAgent: meta.userAgent,
    ip: meta.ip,
  });
  setRefreshCookie(res, rawRefresh);
  return accessToken;
}

authRouter.post('/register', validateBody(registerSchema), async (req, res, next) => {
  let createdUser = null;
  let createdOrg = null;
  let createdWorkspace = null;
  let createdMembership = null;
  try {
    const { email, password, name, orgName } = req.body;
    const existing = await User.exists({ email });
    if (existing) {
      throw Errors.conflict('An account with this email already exists');
    }
    const passwordHash = await bcrypt.hash(password, 12);
    createdUser = await User.create({
      email,
      passwordHash,
      name,
      lastLoginAt: new Date(),
    });
    const baseSlug = slugify(orgName) || 'org';
    const slug = `${baseSlug}-${createdUser._id.toString().slice(-6)}`;
    createdOrg = await Organization.create({
      name: orgName,
      slug,
      ownerId: createdUser._id,
    });
    createdMembership = await Membership.create({
      orgId: createdOrg._id,
      userId: createdUser._id,
      role: 'owner',
      status: 'active',
    });
    createdWorkspace = await Workspace.create({
      orgId: createdOrg._id,
      name: 'Engineering',
      slug: 'engineering',
      description: 'Default engineering workspace',
      createdBy: createdUser._id,
    });
    const accessToken = await issueSession(
      createdUser,
      createdOrg._id.toString(),
      { userAgent: req.header('user-agent'), ip: req.ip },
      res
    );
    await writeAuditLog({
      orgId: createdOrg._id,
      actorType: 'user',
      actorId: createdUser._id.toString(),
      action: 'auth.register',
      resourceType: 'organization',
      resourceId: createdOrg._id.toString(),
      traceId: req.requestId,
      ip: req.ip,
    });
    res.status(201).json({
      accessToken,
      user: { id: createdUser._id, email: createdUser.email, name: createdUser.name },
      organization: { id: createdOrg._id, name: createdOrg.name, slug: createdOrg.slug },
      workspace: { id: createdWorkspace._id, name: createdWorkspace.name, slug: createdWorkspace.slug },
      role: 'owner',
    });
  } catch (err) {
    // Compensating cleanup so partial multi-document signup never leaves orphaned records
    await Promise.allSettled([
      createdWorkspace ? Workspace.deleteOne({ _id: createdWorkspace._id }) : null,
      createdMembership ? Membership.deleteOne({ _id: createdMembership._id }) : null,
      createdOrg ? Organization.deleteOne({ _id: createdOrg._id }) : null,
      createdUser ? User.deleteOne({ _id: createdUser._id }) : null,
    ]);
    next(err);
  }
});

authRouter.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !user.passwordHash || !user.isActive) {
      throw Errors.unauthorized('Invalid email or password');
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw Errors.unauthorized('Invalid email or password');
    }
    const membership = await Membership.findOne({ userId: user._id, status: 'active' }).sort({
      createdAt: 1,
    });
    if (!membership) {
      throw Errors.forbidden('No active organization membership found');
    }
    user.lastLoginAt = new Date();
    await user.save();
    const accessToken = await issueSession(
      user,
      membership.orgId.toString(),
      { userAgent: req.header('user-agent'), ip: req.ip },
      res
    );
    await writeAuditLog({
      orgId: membership.orgId,
      actorType: 'user',
      actorId: user._id.toString(),
      action: 'auth.login',
      resourceType: 'user',
      resourceId: user._id.toString(),
      traceId: req.requestId,
      ip: req.ip,
    });
    res.json({
      accessToken,
      user: { id: user._id, email: user.email, name: user.name, avatarUrl: user.avatarUrl },
      orgId: membership.orgId,
      role: membership.role,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE];
    if (typeof rawRefresh !== 'string' || rawRefresh.trim().length < 16) {
      throw Errors.unauthorized('Refresh token missing or malformed');
    }

    const now = new Date();
    const tokenHash = hashToken(rawRefresh);
    const nextRaw = generateRefreshToken();
    const nextHash = hashToken(nextRaw);

    // Atomic single-use rotation prevents concurrent replay races
    const rotated = await RefreshToken.findOneAndUpdate(
      {
        tokenHash,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { revokedAt: now, replacedByHash: nextHash } },
      { returnDocument: 'before' }
    );

    if (!rotated) {
      // Reuse detection: if token existed and was already revoked, revoke entire session family
      const existing = await RefreshToken.findOne({ tokenHash }).lean();
      if (existing?.revokedAt) {
        const revokeQuery = existing.familyId
          ? { familyId: existing.familyId, revokedAt: null }
          : { userId: existing.userId, revokedAt: null };
        await RefreshToken.updateMany(revokeQuery, { $set: { revokedAt: now } });
        res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
      }
      throw Errors.unauthorized('Invalid or expired refresh token');
    }

    const user = await User.findById(rotated.userId);
    if (!user || !user.isActive) {
      throw Errors.unauthorized('Session is no longer valid');
    }

    // Preserve the session's original orgId when still active; fall back only if legacy token lacked orgId
    const membershipFilter = rotated.orgId
      ? { userId: rotated.userId, orgId: rotated.orgId, status: 'active' }
      : { userId: rotated.userId, status: 'active' };
    const membership = await Membership.findOne(membershipFilter).sort({ createdAt: 1 });
    if (!membership) {
      throw Errors.unauthorized('Session organization membership is no longer active');
    }

    await RefreshToken.create({
      userId: user._id,
      orgId: membership.orgId,
      familyId: rotated.familyId || crypto.randomUUID(),
      tokenHash: nextHash,
      expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
      revokedAt: null,
      userAgent: req.header('user-agent'),
      ip: req.ip,
    });

    setRefreshCookie(res, nextRaw);
    const accessToken = signAccessToken({
      sub: user._id.toString(),
      email: user.email,
      name: user.name,
      orgId: membership.orgId.toString(),
    });
    res.json({ accessToken });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawRefresh = req.cookies?.[REFRESH_COOKIE];
    if (typeof rawRefresh === 'string' && rawRefresh.trim().length > 0) {
      await RefreshToken.updateOne(
        { tokenHash: hashToken(rawRefresh), revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.auth.userId).lean();
    if (!user || !user.isActive) {
      throw Errors.unauthorized('Account is inactive or not found');
    }
    const memberships = await Membership.find({ userId: user._id, status: 'active' })
      .populate('orgId', 'name slug plan settings')
      .lean();
    const validMemberships = memberships.filter((m) => m.orgId && typeof m.orgId === 'object');
    res.json({
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
        githubLogin: user.githubLogin,
      },
      memberships: validMemberships.map((m) => ({
        org: m.orgId,
        role: m.role,
      })),
    });
  } catch (err) {
    next(err);
  }
});
