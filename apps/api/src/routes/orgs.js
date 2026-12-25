import { Router } from 'express';
import { createTeamSchema, createWorkspaceSchema, updateMemberRoleSchema, } from '@opspilot/shared';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AuditLog, Membership, Team, Workspace } from '../models/identity.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';
export const orgsRouter = Router();
orgsRouter.use(requireAuth, requireTenant);
// --- Workspaces ---
orgsRouter.get('/workspaces', requirePermission('workspace:read'), async (req, res, next) => {
    try {
        const workspaces = await Workspace.find({ orgId: req.tenant.orgId })
            .sort({ createdAt: 1 })
            .lean();
        res.json({ data: workspaces });
    }
    catch (err) {
        next(err);
    }
});
orgsRouter.post('/workspaces', requirePermission('workspace:manage'), validateBody(createWorkspaceSchema), async (req, res, next) => {
    try {
        const workspace = await Workspace.create({
            ...req.body,
            orgId: req.tenant.orgId,
            createdBy: req.auth.userId,
        });
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'workspace.create',
            resourceType: 'workspace',
            resourceId: workspace._id.toString(),
            traceId: req.requestId,
            metadata: { slug: workspace.slug },
            ip: req.ip,
        });
        res.status(201).json({ data: workspace });
    }
    catch (err) {
        next(err);
    }
});
// --- Teams ---
orgsRouter.get('/teams', requirePermission('workspace:read'), async (req, res, next) => {
    try {
        const filter = { orgId: req.tenant.orgId };
        if (req.query.workspaceId)
            filter.workspaceId = req.query.workspaceId;
        const teams = await Team.find(filter).sort({ name: 1 }).lean();
        res.json({ data: teams });
    }
    catch (err) {
        next(err);
    }
});
orgsRouter.post('/teams', requirePermission('team:manage'), validateBody(createTeamSchema), async (req, res, next) => {
    try {
        const ws = await Workspace.exists({ _id: req.body.workspaceId, orgId: req.tenant.orgId });
        if (!ws)
            throw Errors.notFound('Workspace');
        const team = await Team.create({
            ...req.body,
            orgId: req.tenant.orgId,
        });
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'team.create',
            resourceType: 'team',
            resourceId: team._id.toString(),
            traceId: req.requestId,
            ip: req.ip,
        });
        res.status(201).json({ data: team });
    }
    catch (err) {
        next(err);
    }
});
// --- Members & RBAC ---
orgsRouter.get('/members', requirePermission('org:read'), async (req, res, next) => {
    try {
        const members = await Membership.find({ orgId: req.tenant.orgId })
            .populate('userId', 'name email avatarUrl githubLogin lastLoginAt')
            .lean();
        res.json({ data: members });
    }
    catch (err) {
        next(err);
    }
});
orgsRouter.patch('/members/:membershipId/role', requirePermission('member:manage'), validateBody(updateMemberRoleSchema), async (req, res, next) => {
    try {
        const membership = await Membership.findOneAndUpdate({ _id: req.params.membershipId, orgId: req.tenant.orgId }, { $set: { role: req.body.role } }, { returnDocument: 'after' });
        if (!membership)
            throw Errors.notFound('Membership');
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'member.role_updated',
            resourceType: 'membership',
            resourceId: membership._id.toString(),
            traceId: req.requestId,
            metadata: { newRole: req.body.role },
            ip: req.ip,
        });
        res.json({ data: membership });
    }
    catch (err) {
        next(err);
    }
});
// --- Audit Logs ---
orgsRouter.get('/audit-logs', requirePermission('audit:read'), async (req, res, next) => {
    try {
        const limit = Math.min(Number(req.query.limit) || 50, 200);
        const logs = await AuditLog.find({ orgId: req.tenant.orgId })
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();
        res.json({ data: logs });
    }
    catch (err) {
        next(err);
    }
});
