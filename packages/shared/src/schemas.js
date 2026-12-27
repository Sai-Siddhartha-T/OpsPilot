import { z } from 'zod';
import { ROLES } from './rbac.js';
// --- Auth ---
export const registerSchema = z.object({
    email: z.string().email().max(255).toLowerCase(),
    password: z.string().min(8).max(128),
    name: z.string().trim().min(2).max(100),
    orgName: z.string().trim().min(2).max(100),
});
export const loginSchema = z.object({
    email: z.string().email().max(255).toLowerCase(),
    password: z.string().min(1).max(128),
});
// --- Tenancy ---
export const createWorkspaceSchema = z.object({
    name: z.string().trim().min(2).max(100),
    slug: z
        .string()
        .trim()
        .min(2)
        .max(60)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens'),
    description: z.string().trim().max(500).optional(),
});
export const createTeamSchema = z.object({
    workspaceId: z.string().min(1),
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).optional(),
    leadUserId: z.string().optional(),
    memberUserIds: z.array(z.string()).default([]),
});
export const updateMemberRoleSchema = z.object({
    role: z.enum(ROLES),
});
// --- Engineering Management ---
export const WORK_ITEM_TYPES = ['task', 'story', 'bug', 'epic'];
export const WORK_ITEM_STATUSES = [
    'backlog',
    'todo',
    'in_progress',
    'in_review',
    'done',
    'cancelled',
];
export const PRIORITIES = ['critical', 'high', 'medium', 'low'];
export const SPRINT_STATUSES = ['planned', 'active', 'completed'];
export const createProjectSchema = z.object({
    workspaceId: z.string().min(1),
    name: z.string().trim().min(2).max(120),
    key: z
        .string()
        .trim()
        .min(2)
        .max(10)
        .toUpperCase()
        .regex(/^[A-Z][A-Z0-9]*$/, 'Project key must start with a letter and be alphanumeric'),
    description: z.string().trim().max(1000).optional(),
    teamId: z.string().optional(),
    defaultBranch: z.string().trim().max(100).default('main'),
});
export const updateProjectSchema = createProjectSchema.partial().omit({ workspaceId: true });
export const createSprintSchema = z.object({
    projectId: z.string().min(1),
    name: z.string().trim().min(2).max(120),
    goal: z.string().trim().max(500).optional(),
    status: z.enum(SPRINT_STATUSES).default('planned'),
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
});
export const updateSprintSchema = createSprintSchema.partial().omit({ projectId: true });
export const createWorkItemSchema = z.object({
    projectId: z.string().min(1),
    sprintId: z.string().nullable().optional(),
    type: z.enum(WORK_ITEM_TYPES).default('task'),
    title: z.string().trim().min(2).max(200),
    description: z.string().max(10000).default(''),
    status: z.enum(WORK_ITEM_STATUSES).default('backlog'),
    priority: z.enum(PRIORITIES).default('medium'),
    assigneeId: z.string().nullable().optional(),
    storyPoints: z.number().min(0).max(100).nullable().optional(),
    labels: z.array(z.string().trim().max(40)).max(20).default([]),
    position: z.number().int().min(0).default(0),
});
export const updateWorkItemSchema = createWorkItemSchema.partial().omit({ projectId: true });
export const createCommentSchema = z.object({
    body: z.string().trim().min(1).max(5000),
    parentCommentId: z.string().nullable().optional(),
});
// Cross-service agent tool contracts. Node remains the authority for schemas,
// RBAC, risk policy, and persisted execution results.
export const agentToolExecutionRequestSchema = z.object({
    toolName: z.string().trim().min(1).max(160),
    args: z.record(z.string(), z.unknown()).default({}),
    idempotencyKey: z.string().trim().min(1).max(180).nullable().optional(),
    workspaceId: z.string().min(1).nullable().optional(),
    threadId: z.string().trim().max(160).nullable().optional(),
});
export const agentEvidenceSchema = z.object({
    toolName: z.string().min(1),
    executionId: z.string().min(1),
    sourceModule: z.string().min(1),
    retrievedAt: z.string().datetime(),
    status: z.enum(['succeeded', 'awaiting_approval', 'failed', 'denied']),
    provenance: z.string().min(1),
    recordCount: z.number().nonnegative().optional(),
});
export const agentToolResultSchema = z.object({
    status: z.enum(['succeeded', 'awaiting_approval', 'failed', 'denied']),
    executionId: z.string().optional(),
    toolName: z.string().optional(),
    risk: z.enum(['R0', 'R1', 'R2', 'R3', 'R4']).optional(),
    evidence: agentEvidenceSchema.optional(),
    data: z.unknown().optional(),
    error: z.string().max(500).optional(),
});
