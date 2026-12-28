import mongoose from 'mongoose';
import { Router } from 'express';
import { SOCKET_EVENTS, createCommentSchema, createProjectSchema, createSprintSchema, createWorkItemSchema, updateProjectSchema, updateSprintSchema, updateWorkItemSchema, } from '@opspilot/shared';
import { requireAuth, requirePermission, requireTenant } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Comment, Notification, Project, Sprint, WorkItem } from '../models/engineering.js';
import { Membership, Workspace } from '../models/identity.js';
import { withDatabaseTransaction } from '../config/db.js';
import { emitToRoom } from '../realtime/socket.js';
import { writeAuditLog } from '../services/audit.js';
import { createOutboxEvent } from '../services/outbox.js';
import { Errors } from '../utils/errors.js';
import { buildCursorFilter, decodeListCursor, encodeListCursor, parsePageLimit } from '../utils/pagination.js';

function assertObjectId(id, label = 'ID') {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw Errors.badRequest(`Invalid ${label}`);
  }
}
export const engineeringRouter = Router();
engineeringRouter.use(requireAuth, requireTenant);
// --- Projects ---
engineeringRouter.get('/projects', requirePermission('project:read'), async (req, res, next) => {
    try {
        const baseFilter = { orgId: req.tenant.orgId };
        if (req.query.workspaceId)
            baseFilter.workspaceId = req.query.workspaceId;
        const limit = parsePageLimit(req.query.limit, 50, 100);
        const cursor = req.query.cursor ? decodeListCursor(String(req.query.cursor)) : null;
        if (req.query.cursor && !cursor) {
            throw Errors.badRequest('Invalid project pagination cursor');
        }
        const filter = buildCursorFilter(baseFilter, cursor);
        const docs = await Project.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .limit(limit + 1)
            .lean();
        const hasMore = docs.length > limit;
        const projects = hasMore ? docs.slice(0, limit) : docs;
        const nextCursor = hasMore ? encodeListCursor(projects[projects.length - 1]) : null;
        res.json({ data: projects, pageInfo: { nextCursor, hasMore, limit } });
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
        const project = await withDatabaseTransaction(async (session) => {
            const [created] = await Project.create([{
                    ...req.body,
                    orgId: req.tenant.orgId,
                    createdBy: req.auth.userId,
                }], { session });
            await createOutboxEvent({
                session,
                orgId: req.tenant.orgId,
                entityType: 'project',
                entityId: created._id,
                eventType: SOCKET_EVENTS.ENTITY_MUTATED,
                correlationId: req.requestId || null,
                metadata: { category: 'projects', toolName: 'project.create', operation: 'write', key: created.key },
            });
            return created;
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
        const project = await withDatabaseTransaction(async (session) => {
            const updated = await Project.findOneAndUpdate(
                { _id: req.params.projectId, orgId: req.tenant.orgId },
                { $set: req.body },
                { returnDocument: 'after', session }
            );
            if (!updated)
                throw Errors.notFound('Project');
            await createOutboxEvent({
                session,
                orgId: req.tenant.orgId,
                entityType: 'project',
                entityId: updated._id,
                eventType: SOCKET_EVENTS.ENTITY_MUTATED,
                correlationId: req.requestId || null,
                metadata: { category: 'projects', toolName: 'project.update', operation: 'write', key: updated.key },
            });
            return updated;
        });
        res.json({ data: project });
    }
    catch (err) {
        next(err);
    }
});
// --- Sprints ---
engineeringRouter.get('/sprints', requirePermission('project:read'), async (req, res, next) => {
    try {
        const baseFilter = { orgId: req.tenant.orgId };
        if (req.query.projectId)
            baseFilter.projectId = req.query.projectId;
        const limit = parsePageLimit(req.query.limit, 50, 100);
        const cursor = req.query.cursor ? decodeListCursor(String(req.query.cursor)) : null;
        if (req.query.cursor && !cursor) {
            throw Errors.badRequest('Invalid sprint pagination cursor');
        }
        const filter = buildCursorFilter(baseFilter, cursor);
        const docs = await Sprint.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .limit(limit + 1)
            .lean();
        const hasMore = docs.length > limit;
        const sprints = hasMore ? docs.slice(0, limit) : docs;
        const nextCursor = hasMore ? encodeListCursor(sprints[sprints.length - 1]) : null;
        res.json({ data: sprints, pageInfo: { nextCursor, hasMore, limit } });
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
        const sprint = await withDatabaseTransaction(async (session) => {
            const [created] = await Sprint.create([{
                    ...req.body,
                    orgId: req.tenant.orgId,
                    workspaceId: project.workspaceId,
                    createdBy: req.auth.userId,
                }], { session });
            await createOutboxEvent({
                session,
                orgId: req.tenant.orgId,
                entityType: 'sprint',
                entityId: created._id,
                eventType: SOCKET_EVENTS.SPRINT_UPDATED,
                correlationId: req.requestId || null,
                metadata: { category: 'sprints', toolName: 'sprint.create', operation: 'write', projectId: String(project._id) },
            });
            return created;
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
        const sprint = await withDatabaseTransaction(async (session) => {
            const updated = await Sprint.findOneAndUpdate(
                { _id: req.params.sprintId, orgId: req.tenant.orgId },
                { $set: req.body },
                { returnDocument: 'after', session }
            );
            if (!updated)
                throw Errors.notFound('Sprint');
            await createOutboxEvent({
                session,
                orgId: req.tenant.orgId,
                entityType: 'sprint',
                entityId: updated._id,
                eventType: SOCKET_EVENTS.SPRINT_UPDATED,
                correlationId: req.requestId || null,
                metadata: { category: 'sprints', toolName: 'sprint.update', operation: 'write', projectId: String(updated.projectId) },
            });
            return updated;
        });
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
        if (typeof req.query.projectId === 'string' && req.query.projectId) {
            assertObjectId(req.query.projectId, 'projectId');
            filter.projectId = req.query.projectId;
        }
        if (typeof req.query.sprintId === 'string' && req.query.sprintId) {
            assertObjectId(req.query.sprintId, 'sprintId');
            filter.sprintId = req.query.sprintId;
        }
        if (typeof req.query.status === 'string' && req.query.status)
            filter.status = req.query.status;
        if (typeof req.query.type === 'string' && req.query.type)
            filter.type = req.query.type;
        if (typeof req.query.assigneeId === 'string' && req.query.assigneeId) {
            assertObjectId(req.query.assigneeId, 'assigneeId');
            filter.assigneeId = req.query.assigneeId;
        }
        const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500);
        const items = await WorkItem.find(filter)
            .sort({ status: 1, position: 1, createdAt: -1 })
            .limit(limit)
            .lean();
        res.json({ data: items });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.post('/work-items', requirePermission('workitem:create'), validateBody(createWorkItemSchema), async (req, res, next) => {
    try {
        // Validate project, sprint, and assignee BEFORE incrementing nextIssueNumber counter
        const projectExists = await Project.findOne({ _id: req.body.projectId, orgId: req.tenant.orgId }).lean();
        if (!projectExists)
            throw Errors.notFound('Project');
        if (req.body.sprintId) {
            const sprintExists = await Sprint.exists({
                _id: req.body.sprintId,
                orgId: req.tenant.orgId,
                projectId: projectExists._id,
            });
            if (!sprintExists)
                throw Errors.notFound('Sprint');
        }
        if (req.body.assigneeId) {
            const memberExists = await Membership.exists({
                orgId: req.tenant.orgId,
                userId: req.body.assigneeId,
                status: 'active',
            });
            if (!memberExists)
                throw Errors.badRequest('Assignee must be an active member of this organization');
        }
        const project = await Project.findOneAndUpdate(
            { _id: req.body.projectId, orgId: req.tenant.orgId },
            { $inc: { nextIssueNumber: 1 } },
            { returnDocument: 'before' }
        );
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
        assertObjectId(req.params.itemId, 'itemId');
        const current = await WorkItem.findOne({ _id: req.params.itemId, orgId: req.tenant.orgId }).lean();
        if (!current)
            throw Errors.notFound('Work item');
        if (req.body.sprintId) {
            const sprintExists = await Sprint.exists({
                _id: req.body.sprintId,
                orgId: req.tenant.orgId,
                projectId: current.projectId,
            });
            if (!sprintExists)
                throw Errors.notFound('Sprint');
        }
        if (req.body.assigneeId) {
            const memberExists = await Membership.exists({
                orgId: req.tenant.orgId,
                userId: req.body.assigneeId,
                status: 'active',
            });
            if (!memberExists)
                throw Errors.badRequest('Assignee must be an active member of this organization');
        }
        const item = await WorkItem.findOneAndUpdate(
            { _id: req.params.itemId, orgId: req.tenant.orgId },
            { $set: req.body },
            { returnDocument: 'after', runValidators: true }
        );
        emitToRoom(`project:${item.projectId}`, SOCKET_EVENTS.WORKITEM_UPDATED, item);
        res.json({ data: item });
    }
    catch (err) {
        next(err);
    }
});
engineeringRouter.delete('/work-items/:itemId', requirePermission('workitem:delete'), async (req, res, next) => {
    try {
        assertObjectId(req.params.itemId, 'itemId');
        const item = await WorkItem.findOneAndDelete({
            _id: req.params.itemId,
            orgId: req.tenant.orgId,
        });
        if (!item)
            throw Errors.notFound('Work item');
        // Cascade-remove orphaned comments tied to the deleted work item
        await Comment.deleteMany({
            orgId: req.tenant.orgId,
            resourceType: 'workitem',
            resourceId: item._id,
        });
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
        assertObjectId(req.params.itemId, 'itemId');
        const exists = await WorkItem.exists({ _id: req.params.itemId, orgId: req.tenant.orgId });
        if (!exists) throw Errors.notFound('Work item');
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
        assertObjectId(req.params.itemId, 'itemId');
        const item = await WorkItem.findOne({
            _id: req.params.itemId,
            orgId: req.tenant.orgId,
        }).lean();
        if (!item)
            throw Errors.notFound('Work item');
        if (req.body.parentCommentId) {
            assertObjectId(req.body.parentCommentId, 'parentCommentId');
            const parentExists = await Comment.exists({
                _id: req.body.parentCommentId,
                orgId: req.tenant.orgId,
                resourceType: 'workitem',
                resourceId: item._id,
            });
            if (!parentExists) throw Errors.notFound('Parent comment');
        }
        const comment = await Comment.create({
            orgId: req.tenant.orgId,
            resourceType: 'workitem',
            resourceId: item._id,
            authorId: req.auth.userId,
            body: req.body.body,
            parentCommentId: req.body.parentCommentId ?? null,
        });
        await comment.populate('authorId', 'name email avatarUrl');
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
        assertObjectId(req.params.id, 'notification ID');
        // Preserve original readAt timestamp if already read
        await Notification.updateOne(
            { _id: req.params.id, orgId: req.tenant.orgId, userId: req.auth.userId, readAt: null },
            { $set: { readAt: new Date() } }
        );
        const notification = await Notification.findOne({
            _id: req.params.id,
            orgId: req.tenant.orgId,
            userId: req.auth.userId,
        });
        if (!notification)
            throw Errors.notFound('Notification');
        res.json({ data: notification });
    }
    catch (err) {
        next(err);
    }
});
