# OpsPilot Gradual TypeScript Migration Tracker

Per `AGENTS.md`, `packages/shared`, `apps/api`, and `apps/web` remain pure JavaScript/JSX (`.js`/`.jsx`) at runtime while adopting strict TypeScript contracts incrementally. **Zod remains mandatory** for all runtime validation of untrusted HTTP, Socket.IO, webhook, tool, and AI-generated payloads.

## Configuration Foundation
- Root base config: `tsconfig.base.json` (`strict: true`, `allowJs: true`, `checkJs: false`, `noEmit: true`, `target: ES2022`).
- Workspace configs extending `tsconfig.base.json`:
  - `packages/shared/jsconfig.json`
  - `apps/api/jsconfig.json`
  - `apps/web/jsconfig.json`

## Stage Status
| Stage | Scope | Status |
| :--- | :--- | :--- |
| **Stage A — Shared Contracts** | `packages/shared/types/index.d.ts` (`Role`, `RiskClass`, `ApprovalActionContract`, `SandboxJobContract`, `ToolRegistryEntryContract`, `ScimUserContract`, `ScimMappedRole`, `SocketAdapterStatusContract`, `SseEnvelopeV1`, `hasAllPermissions`) | ✅ Declaration layer complete |
| **Stage B — Backend Services & Orchestration** | `apps/api/types/services.d.ts` (`TenantContext`, `AuthContext`, `ToolDispatchResult`, `ExecutionPlanContract`, `WorkflowRunContract`, `SandboxWorkerContract`) | ✅ Declaration layer complete |
| **Stage C — Frontend JARVIS & API Contracts** | `apps/web/types/jarvis.d.ts` (`VoiceSessionState`, `JarvisNavigationIntent`, `JarvisMessageContract`, `ApiEnvelope`, `ApiErrorEnvelope`) | ✅ Declaration layer complete |
| **Stage D — Runtime `.ts`/`.tsx` Migration** | Optional future conversion of `.js`/`.jsx` files | Intentionally deferred per `AGENTS.md` |
