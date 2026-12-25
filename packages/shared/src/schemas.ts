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
export const WORK_ITEM_TYPES = ['task', 'story', 'bug', 'epic'] as const;
export const WORK_ITEM_STATUSES = [
  'backlog',
  'todo',
  'in_progress',
  'in_review',
  'done',
  'cancelled',
] as const;
export const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
export const SPRINT_STATUSES = ['planned', 'active', 'completed'] as const;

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

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
export type CreateTeamInput = z.infer<typeof createTeamSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type CreateSprintInput = z.infer<typeof createSprintSchema>;
export type CreateWorkItemInput = z.infer<typeof createWorkItemSchema>;
export type UpdateWorkItemInput = z.infer<typeof updateWorkItemSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type WorkItemType = (typeof WORK_ITEM_TYPES)[number];
export type WorkItemStatus = (typeof WORK_ITEM_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type SprintStatus = (typeof SPRINT_STATUSES)[number];
