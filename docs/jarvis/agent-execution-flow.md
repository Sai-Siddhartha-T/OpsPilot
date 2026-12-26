# JARVIS Agent Execution Flow

1. **Request ingress:** Text (`POST /api/v1/jarvis/tools/execute`) or Voice (`POST /api/v1/voice/tool-call`) authenticates via `requireAuth` + `requireTenant`.
2. **Allowlist lookup:** `getToolSpec(name)` rejects unregistered tools (`404`).
3. **RBAC gate:** `hasAllPermissions(tenant.role, tool.permissions)` rejects unauthorized roles (`403`), persisting `ToolExecution(denied)` and `AuditLog`.
4. **Input validation:** Zod `inputSchema.safeParse(args)` rejects malformed input (`400`).
5. **Idempotency check:** Looks up `{ orgId, idempotencyKey }` to prevent duplicate executions.
6. **Risk & HITL policy:**
   - `R0`/`R1`: executes inside `withTimeout(handler, tool.timeoutMs)`.
   - `R2` (gated) / `R3` / `R4`: creates `AIActionRequest` (`pending_approval`, hashed payload), emits Socket.IO event, persists `ToolExecution(awaiting_approval)`, returns `202`.
7. **Audit & return:** Writes `AuditLog` and returns `{ executionId, toolName, risk, status, data/action, durationMs }`.
