import mongoose, { Schema } from 'mongoose';
import { PRIORITIES, SPRINT_STATUSES, WORK_ITEM_STATUSES, WORK_ITEM_TYPES, } from '@opspilot/shared';
const projectSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team' },
    name: { type: String, required: true, trim: true },
    key: { type: String, required: true, uppercase: true, trim: true },
    description: { type: String, trim: true },
    defaultBranch: { type: String, default: 'main' },
    nextIssueNumber: { type: Number, default: 1 },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
projectSchema.index({ orgId: 1, key: 1 }, { unique: true });
projectSchema.index({ orgId: 1, workspaceId: 1 });
export const Project = mongoose.model('Project', projectSchema);
const sprintSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    name: { type: String, required: true, trim: true },
    goal: { type: String, trim: true },
    status: { type: String, enum: SPRINT_STATUSES, default: 'planned' },
    startDate: { type: Date },
    endDate: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
sprintSchema.index({ orgId: 1, projectId: 1, status: 1 });
export const Sprint = mongoose.model('Sprint', sprintSchema);
const workItemSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    sprintId: { type: Schema.Types.ObjectId, ref: 'Sprint', default: null },
    issueKey: { type: String, required: true, uppercase: true },
    type: { type: String, enum: WORK_ITEM_TYPES, default: 'task' },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    status: { type: String, enum: WORK_ITEM_STATUSES, default: 'backlog' },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    storyPoints: { type: Number, default: null },
    labels: [{ type: String, trim: true }],
    position: { type: Number, default: 0 },
    linkedPrUrls: [{ type: String }],
}, { timestamps: true });
workItemSchema.index({ orgId: 1, issueKey: 1 }, { unique: true });
workItemSchema.index({ orgId: 1, projectId: 1, status: 1, position: 1 });
workItemSchema.index({ orgId: 1, sprintId: 1 });
workItemSchema.index({ orgId: 1, assigneeId: 1, status: 1 });
export const WorkItem = mongoose.model('WorkItem', workItemSchema);
const commentSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    resourceType: { type: String, enum: ['workitem', 'incident', 'release'], required: true },
    resourceId: { type: Schema.Types.ObjectId, required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true },
    parentCommentId: { type: Schema.Types.ObjectId, ref: 'Comment', default: null },
}, { timestamps: true });
commentSchema.index({ orgId: 1, resourceType: 1, resourceId: 1, createdAt: 1 });
export const Comment = mongoose.model('Comment', commentSchema);
const notificationSchema = new Schema({
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String },
    readAt: { type: Date, default: null },
}, { timestamps: { createdAt: true, updatedAt: false } });
notificationSchema.index({ orgId: 1, userId: 1, readAt: 1, createdAt: -1 });
export const Notification = mongoose.model('Notification', notificationSchema);
