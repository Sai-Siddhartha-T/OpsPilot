export type Role =
  | 'owner'
  | 'admin'
  | 'engineering_manager'
  | 'developer'
  | 'qa'
  | 'sre'
  | 'viewer';

export type RiskClass = 'R0' | 'R1' | 'R2' | 'R3' | 'R4';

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

export type SandboxCommand =
  | 'inspect'
  | 'test'
  | 'build'
  | 'lint'
  | 'static_analysis'
  | 'diff';

export type SandboxJobStatus =
  | 'queued'
  | 'dispatched'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out'
  | 'cancelled';

export interface SandboxJobContract {
  _id: string;
  orgId: string;
  requestedByUserId: string;
  codingSessionId?: string | null;
  correlationId: string;
  idempotencyKey: string;
  repoFullName: string;
  command: SandboxCommand;
  status: SandboxJobStatus;
  limits: {
    memoryMb: number;
    cpus: number;
    timeoutSeconds: number;
    egressPolicy: 'none';
    readOnlyRootfs: boolean;
  };
  payloadSignature: string;
  sanitizedOutput?: string;
  exitCode?: number | null;
  expiresAt: string;
  completedAt?: string | null;
}

export interface ToolRegistryEntryContract {
  name: string;
  riskClass: RiskClass;
  requiredPermissions: readonly string[];
  description: string;
  requiresApproval: boolean;
}

export interface ScimUserContract {
  schemas: readonly string[];
  id: string;
  userName: string;
  displayName?: string;
  active: boolean;
}

export type ScimMappedRole = 'viewer' | 'developer' | 'pm' | 'admin';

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

export interface SocketAdapterStatusContract {
  mode: 'memory' | 'memory-fallback' | 'redis' | 'degraded' | 'stopped';
  pubReady: boolean;
  subReady: boolean;
  error?: string | null;
}

export declare const ROLES: readonly Role[];
export declare const ROLE_PERMISSIONS: Record<Role, readonly string[]>;
export declare const SOCKET_EVENTS: Record<string, string>;
export declare function hasPermission(role: Role | string, permission: string): boolean;
export declare function hasAllPermissions(
  role: Role | string,
  permissions: readonly string[]
): boolean;
