import type {
  ApprovalActionContract,
  RiskClass,
  Role,
  SandboxJobContract,
  ScimMappedRole,
  SocketAdapterStatusContract,
} from '@opspilot/shared';

export interface TenantContext {
  orgId: string;
  role: Role;
}

export interface AuthContext {
  userId: string;
  email?: string;
}

export interface ToolDispatchResult<T = Record<string, unknown>> {
  httpStatus: number;
  deduplicated: boolean;
  executionId: string;
  toolName: string;
  risk: RiskClass;
  status: 'succeeded' | 'awaiting_approval' | 'failed';
  approvalRequestId?: string;
  action?: ApprovalActionContract;
  canApproveDirectly?: boolean;
  evidence?: Record<string, unknown>;
  data?: T;
  durationMs: number;
}

export interface ExecutionPlanStep {
  stepId: string;
  toolName: string;
  risk: RiskClass;
  requiresApproval: boolean;
  dependsOn: string[];
  args: Record<string, unknown>;
}

export interface ExecutionPlanContract {
  intent: string;
  entities: {
    repoFullName: string | null;
    priority: string | null;
    issueKey: string | null;
    routeHint: { route: string; label: string } | null;
  };
  clarificationNeeded: boolean;
  clarificationQuestion: string | null;
  steps: ExecutionPlanStep[];
  highestRisk: RiskClass;
  requiresApproval: boolean;
  role: Role;
}

export interface WorkflowRunContract {
  _id: string;
  orgId: string;
  userId: string;
  workflow: string;
  idempotencyKey?: string | null;
  status: 'running' | 'succeeded' | 'partially_succeeded' | 'planned' | 'failed' | 'cancelled';
  stepsCompleted: Array<{ tool: string; executionId: string; status: string }>;
  durationMs: number;
  error?: string | null;
}

export interface SandboxWorkerContract {
  workerId: string;
  name: string;
  isolationRuntime: 'gvisor' | 'firecracker' | 'rootless-container';
  status: 'online' | 'draining' | 'offline';
  capabilities: string[];
  maxConcurrency: number;
  activeJobs: number;
  lastHeartbeatAt: string;
}

export type { SandboxJobContract, ScimMappedRole, SocketAdapterStatusContract };
