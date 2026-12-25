import type { Priority, Role, SprintStatus, WorkItemStatus, WorkItemType } from '@opspilot/shared';

export interface UserSummary {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  githubLogin?: string;
}

export interface OrganizationSummary {
  _id?: string;
  id?: string;
  name: string;
  slug: string;
  plan?: string;
}

export interface WorkspaceDTO {
  _id: string;
  orgId: string;
  name: string;
  slug: string;
  description?: string;
  createdAt: string;
}

export interface ProjectDTO {
  _id: string;
  orgId: string;
  workspaceId: string;
  name: string;
  key: string;
  description?: string;
  defaultBranch: string;
  nextIssueNumber: number;
  status: 'active' | 'archived';
  createdAt: string;
}

export interface SprintDTO {
  _id: string;
  orgId: string;
  workspaceId: string;
  projectId: string;
  name: string;
  goal?: string;
  status: SprintStatus;
  startDate?: string;
  endDate?: string;
  createdAt: string;
}

export interface WorkItemDTO {
  _id: string;
  orgId: string;
  workspaceId: string;
  projectId: string;
  sprintId?: string | null;
  issueKey: string;
  type: WorkItemType;
  title: string;
  description: string;
  status: WorkItemStatus;
  priority: Priority;
  reporterId: string;
  assigneeId?: string | null;
  storyPoints?: number | null;
  labels: string[];
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface CommentDTO {
  _id: string;
  body: string;
  createdAt: string;
  authorId: {
    _id: string;
    name: string;
    email: string;
    avatarUrl?: string;
  };
}

export interface MemberDTO {
  _id: string;
  role: Role;
  status: 'active' | 'invited' | 'suspended';
  userId: {
    _id: string;
    name: string;
    email: string;
    avatarUrl?: string;
    lastLoginAt?: string;
  };
}

export interface AuditLogDTO {
  _id: string;
  actorType: 'user' | 'agent' | 'system';
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  traceId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ReadinessDTO {
  status: string;
  service: string;
  checks: {
    mongodb: string;
    githubAppConfigured: boolean;
    geminiConfigured: boolean;
    openaiConfigured: boolean;
    anthropicConfigured: boolean;
  };
  timestamp: string;
}
