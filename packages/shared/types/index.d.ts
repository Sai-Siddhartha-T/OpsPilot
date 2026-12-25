export type Role =
  | 'owner'
  | 'admin'
  | 'engineering_manager'
  | 'developer'
  | 'qa'
  | 'sre'
  | 'viewer';

export type ApprovalStatus =
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'executing'
  | 'executed'
  | 'failed'
  | 'expired'
  | 'cancelled';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical' | 'standard' | 'high_risk';

export interface ApprovalActionContract {
  _id: string;
  orgId: string;
  workspaceId?: string | null;
  threadId?: string | null;
  runId?: string | null;
  actionType: string;
  riskLevel: RiskLevel;
  title: string;
  rationale?: string;
  targetResource?: string | null;
  payload: Record<string, unknown>;
  payloadVersion: number;
  payloadHash?: string | null;
  version: number;
  status: ApprovalStatus;
  executionResult?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt?: string;
}

export interface SseEnvelopeV1<T = Record<string, unknown>> {
  version: 1;
  eventId: string;
  type:
    | 'run.started'
    | 'message.delta'
    | 'agent.status'
    | 'tool.started'
    | 'tool.arguments'
    | 'tool.completed'
    | 'approval.required'
    | 'run.interrupted'
    | 'run.completed'
    | 'run.failed';
  threadId: string;
  runId: string;
  messageId: string;
  data: T;
}

export declare const ROLES: readonly Role[];
export declare const ROLE_PERMISSIONS: Record<Role, readonly string[]>;
export declare const SOCKET_EVENTS: Record<string, string>;
export declare function hasPermission(role: Role | string, permission: string): boolean;
