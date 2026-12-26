# JARVIS Permission Model

Uses the authoritative RBAC matrix from `packages/shared/src/rbac.js` (7 roles, 23 permissions).

## Enforcement Rules
1. Every caller must hold valid JWT auth (`requireAuth`) and active tenant membership (`requireTenant`).
2. `orgId` and `userId` are derived strictly from verified server context — never from tool arguments or browser input.
3. Unknown tools are **rejected (`404`)** — no denylist fallthrough.
4. `dispatchTool` checks `hasAllPermissions(tenant.role, tool.permissions)` on every invocation and records `ToolExecution` (`status: 'denied'`) + `AuditLog` (`jarvis.tool.denied`) on failure.
5. Approval authority (`ai:approve_standard` / `ai:approve_high_risk`) is re-verified independently on the Node API when an `AIActionRequest` is approved.
6. Text and Gemini Live Voice share the **exact same** permission enforcement path.
