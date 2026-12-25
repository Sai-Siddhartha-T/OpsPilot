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
function setRefreshCookie(res, token) {
    res.cookie(REFRESH_COOKIE, token, {
        httpOnly: true,
        secure: env.COOKIE_SECURE,
        sameSite: 'lax',
        maxAge: env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
        path: '/api/v1/auth',
    });
}
async function issueSession(user, orgId, meta, res) {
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
        tokenHash: hashToken(rawRefresh),
        expiresAt,
        userAgent: meta.userAgent,
        ip: meta.ip,
    });
    setRefreshCookie(res, rawRefresh);
    return accessToken;
}
authRouter.post('/register', validateBody(registerSchema), async (req, res, next) => {
    try {
        const { email, password, name, orgName } = req.body;
        const existing = await User.exists({ email });
        if (existing) {
            throw Errors.conflict('An account with this email already exists');
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const user = await User.create({
            email,
            passwordHash,
            name,
            lastLoginAt: new Date(),
        });
        const baseSlug = slugify(orgName) || 'org';
        const slug = `${baseSlug}-${user._id.toString().slice(-6)}`;
        const org = await Organization.create({
            name: orgName,
            slug,
            ownerId: user._id,
        });
        await Membership.create({
            orgId: org._id,
            userId: user._id,
            role: 'owner',
            status: 'active',
        });
        const workspace = await Workspace.create({
            orgId: org._id,
            name: 'Engineering',
            slug: 'engineering',
            description: 'Default engineering workspace',
            createdBy: user._id,
        });
        const accessToken = await issueSession(user, org._id.toString(), { userAgent: req.header('user-agent'), ip: req.ip }, res);
        await writeAuditLog({
            orgId: org._id,
            actorType: 'user',
            actorId: user._id.toString(),
            action: 'auth.register',
            resourceType: 'organization',
            resourceId: org._id.toString(),
            traceId: req.requestId,
            ip: req.ip,
        });
        res.status(201).json({
            accessToken,
            user: { id: user._id, email: user.email, name: user.name },
            organization: { id: org._id, name: org.name, slug: org.slug },
            workspace: { id: workspace._id, name: workspace.name, slug: workspace.slug },
            role: 'owner',
        });
    }
    catch (err) {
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
        const accessToken = await issueSession(user, membership.orgId.toString(), { userAgent: req.header('user-agent'), ip: req.ip }, res);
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
    }
    catch (err) {
        next(err);
    }
});
authRouter.post('/refresh', async (req, res, next) => {
    try {
        const rawRefresh = req.cookies?.[REFRESH_COOKIE];
        if (!rawRefresh) {
            throw Errors.unauthorized('Refresh token missing');
        }
        const tokenHash = hashToken(rawRefresh);
        const stored = await RefreshToken.findOne({ tokenHash });
        if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
            throw Errors.unauthorized('Invalid or expired refresh token');
        }
        const user = await User.findById(stored.userId);
        const membership = await Membership.findOne({ userId: stored.userId, status: 'active' }).sort({
            createdAt: 1,
        });
        if (!user || !user.isActive || !membership) {
            throw Errors.unauthorized('Session is no longer valid');
        }
        const nextRaw = generateRefreshToken();
        const nextHash = hashToken(nextRaw);
        stored.revokedAt = new Date();
        stored.replacedByHash = nextHash;
        await stored.save();
        await RefreshToken.create({
            userId: user._id,
            tokenHash: nextHash,
            expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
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
    }
    catch (err) {
        next(err);
    }
});
authRouter.post('/logout', async (req, res, next) => {
    try {
        const rawRefresh = req.cookies?.[REFRESH_COOKIE];
        if (rawRefresh) {
            await RefreshToken.updateOne({ tokenHash: hashToken(rawRefresh), revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
        }
        res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
});
authRouter.get('/me', requireAuth, async (req, res, next) => {
    try {
        const user = await User.findById(req.auth.userId).lean();
        if (!user)
            throw Errors.notFound('User');
        const memberships = await Membership.find({ userId: user._id, status: 'active' })
            .populate('orgId', 'name slug plan settings')
            .lean();
        res.json({
            user: {
                id: user._id,
                email: user.email,
                name: user.name,
                avatarUrl: user.avatarUrl,
                githubLogin: user.githubLogin,
            },
            memberships: memberships.map((m) => ({
                org: m.orgId,
                role: m.role,
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
