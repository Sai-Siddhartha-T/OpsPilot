import { Router } from 'express';
import { SOCKET_EVENTS, createCommentSchema, createProjectSchema, createSprintSchema, createWorkItemSchema, updateProjectSchema, updateSprintSchema, updateWorkItemSchema, } from '@opspilot/shared';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Comment, Notification, Project, Sprint, WorkItem } from '../models/engineering.js';
import { Workspace } from '../models/identity.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { Errors } from '../utils/errors.js';
export const engineeringRouter = Router();
engineeringRouter.use(requireAuth, requireTenant);
// --- Projects ---
engineeringRouter.get('/projects', requirePermission('project:read'), async (req, res, next) => {
    try {
        const filter = { orgId: req.tenant.orgId };
        if (req.query.workspaceId)
            filter.workspaceId = req.query.workspaceId;
        const projects = await Project.find(filter).sort({ createdAt: -1 }).lean();
        res.json({ data: projects });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.post('/projects', requirePermission('project:manage'), validateBody(createProjectSchema), async (req, res, next) => {
    try {
        const ws = await Workspace.exists({ _id: req.body.workspaceId, orgId: req.tenant.orgId });
        if (!ws)
            throw Errors.notFound('Workspace');
        const project = await Project.create({
            ...req.body,
            orgId: req.tenant.orgId,
            createdBy: req.auth.userId,
        });
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'project.create',
            resourceType: 'project',
            resourceId: project._id.toString(),
            traceId: req.requestId,
            metadata: { key: project.key },
            ip: req.ip,
        });
        res.status(201).json({ data: project });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.patch('/projects/:projectId', requirePermission('project:manage'), validateBody(updateProjectSchema), async (req, res, next) => {
    try {
        const project = await Project.findOneAndUpdate({ _id: req.params.projectId, orgId: req.tenant.orgId }, { $set: req.body }, { returnDocument: 'after' });
        if (!project)
            throw Errors.notFound('Project');
        res.json({ data: project });
    }
    catch (err) {
        next(err);
    }
});
// --- Sprints ---
engineeringRouter.get('/sprints', requirePermission('project:read'), async (req, res, next) => {
    try {
        const filter = { orgId: req.tenant.orgId };
        if (req.query.projectId)
            filter.projectId = req.query.projectId;
        const sprints = await Sprint.find(filter).sort({ createdAt: -1 }).lean();
        res.json({ data: sprints });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.post('/sprints', requirePermission('sprint:manage'), validateBody(createSprintSchema), async (req, res, next) => {
    try {
        const project = await Project.findOne({
            _id: req.body.projectId,
            orgId: req.tenant.orgId,
        }).lean();
        if (!project)
            throw Errors.notFound('Project');
        const sprint = await Sprint.create({
            ...req.body,
            orgId: req.tenant.orgId,
            workspaceId: project.workspaceId,
            createdBy: req.auth.userId,
        });
        emitToRoom(`project:${project._id}`, SOCKET_EVENTS.SPRINT_UPDATED, sprint);
        res.status(201).json({ data: sprint });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.patch('/sprints/:sprintId', requirePermission('sprint:manage'), validateBody(updateSprintSchema), async (req, res, next) => {
    try {
        const sprint = await Sprint.findOneAndUpdate({ _id: req.params.sprintId, orgId: req.tenant.orgId }, { $set: req.body }, { returnDocument: 'after' });
        if (!sprint)
            throw Errors.notFound('Sprint');
        emitToRoom(`project:${sprint.projectId}`, SOCKET_EVENTS.SPRINT_UPDATED, sprint);
        res.json({ data: sprint });
    }
    catch (err) {
        next(err);
    }
});
// --- Work Items (Tasks, Stories, Bugs, Epics / Kanban) ---
engineeringRouter.get('/work-items', requirePermission('project:read'), async (req, res, next) => {
    try {
        const filter = { orgId: req.tenant.orgId };
        if (req.query.projectId)
            filter.projectId = req.query.projectId;
        if (req.query.sprintId)
            filter.sprintId = req.query.sprintId;
        if (req.query.status)
            filter.status = req.query.status;
        if (req.query.type)
            filter.type = req.query.type;
        if (req.query.assigneeId)
            filter.assigneeId = req.query.assigneeId;
        const items = await WorkItem.find(filter)
            .sort({ status: 1, position: 1, createdAt: -1 })
            .lean();
        res.json({ data: items });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.post('/work-items', requirePermission('workitem:create'), validateBody(createWorkItemSchema), async (req, res, next) => {
    try {
        const project = await Project.findOneAndUpdate({ _id: req.body.projectId, orgId: req.tenant.orgId }, { $inc: { nextIssueNumber: 1 } }, { returnDocument: 'before' });
        if (!project)
            throw Errors.notFound('Project');
        if (req.body.sprintId) {
            const sprintExists = await Sprint.exists({
                _id: req.body.sprintId,
                orgId: req.tenant.orgId,
                projectId: project._id,
            });
            if (!sprintExists)
                throw Errors.notFound('Sprint');
        }
        const issueKey = `${project.key}-${project.nextIssueNumber}`;
        const item = await WorkItem.create({
            ...req.body,
            orgId: req.tenant.orgId,
            workspaceId: project.workspaceId,
            issueKey,
            reporterId: req.auth.userId,
        });
        emitToRoom(`project:${project._id}`, SOCKET_EVENTS.WORKITEM_CREATED, item);
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'workitem.create',
            resourceType: 'workitem',
            resourceId: item._id.toString(),
            traceId: req.requestId,
            metadata: { issueKey, type: item.type },
            ip: req.ip,
        });
        res.status(201).json({ data: item });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.patch('/work-items/:itemId', requirePermission('workitem:update'), validateBody(updateWorkItemSchema), async (req, res, next) => {
    try {
        const item = await WorkItem.findOneAndUpdate({ _id: req.params.itemId, orgId: req.tenant.orgId }, { $set: req.body }, { returnDocument: 'after' });
        if (!item)
            throw Errors.notFound('Work item');
        emitToRoom(`project:${item.projectId}`, SOCKET_EVENTS.WORKITEM_UPDATED, item);
        res.json({ data: item });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.delete('/work-items/:itemId', requirePermission('workitem:delete'), async (req, res, next) => {
    try {
        const item = await WorkItem.findOneAndDelete({
            _id: req.params.itemId,
            orgId: req.tenant.orgId,
        });
        if (!item)
            throw Errors.notFound('Work item');
        emitToRoom(`project:${item.projectId}`, SOCKET_EVENTS.WORKITEM_DELETED, { id: item._id });
        await writeAuditLog({
            orgId: req.tenant.orgId,
            actorType: 'user',
            actorId: req.auth.userId,
            action: 'workitem.delete',
            resourceType: 'workitem',
            resourceId: item._id.toString(),
            traceId: req.requestId,
            metadata: { issueKey: item.issueKey },
            ip: req.ip,
        });
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
});
// --- Comments ---
engineeringRouter.get('/work-items/:itemId/comments', requirePermission('project:read'), async (req, res, next) => {
    try {
        const comments = await Comment.find({
            orgId: req.tenant.orgId,
            resourceType: 'workitem',
            resourceId: req.params.itemId,
        })
            .populate('authorId', 'name email avatarUrl')
            .sort({ createdAt: 1 })
            .lean();
        res.json({ data: comments });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.post('/work-items/:itemId/comments', requirePermission('comment:create'), validateBody(createCommentSchema), async (req, res, next) => {
    try {
        const item = await WorkItem.findOne({
            _id: req.params.itemId,
            orgId: req.tenant.orgId,
        }).lean();
        if (!item)
            throw Errors.notFound('Work item');
        const comment = await Comment.create({
            orgId: req.tenant.orgId,
            resourceType: 'workitem',
            resourceId: item._id,
            authorId: req.auth.userId,
            body: req.body.body,
            parentCommentId: req.body.parentCommentId ?? null,
        });
        emitToRoom(`project:${item.projectId}`, SOCKET_EVENTS.COMMENT_CREATED, comment);
        res.status(201).json({ data: comment });
    }
    catch (err) {
        next(err);
    }
});
// --- Notifications ---
engineeringRouter.get('/notifications', async (req, res, next) => {
    try {
        const notifications = await Notification.find({
            orgId: req.tenant.orgId,
            userId: req.auth.userId,
        })
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();
        res.json({ data: notifications });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.patch('/notifications/:id/read', async (req, res, next) => {
    try {
        const notification = await Notification.findOneAndUpdate({ _id: req.params.id, orgId: req.tenant.orgId, userId: req.auth.userId }, { $set: { readAt: new Date() } }, { returnDocument: 'after' });
        if (!notification)
            throw Errors.notFound('Notification');
        res.json({ data: notification });
    }
    catch (err) {
        next(err);
    }
});
