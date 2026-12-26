# JARVIS Testing Strategy

## Phase 3 Automated Tests (`apps/api/src/jarvis.foundation.test.js`)
- RBAC filtering on `GET /api/v1/jarvis/tools` (developer vs. owner vs. viewer).
- Unknown tool rejection (`404` — never `allowed_read`) on both `/jarvis/tools/execute` and `/voice/tool-call`.
- Malformed Zod argument rejection (`400`).
- Cross-tenant isolation across `project.list`, `github.list_repositories`, and `GET /api/v1/jarvis/executions`.
- `R0` read execution + `ToolExecution(succeeded)` persistence.
- `R1` navigation returns validated route intent only (unregistered routes rejected with `400`).
- `R3` / `R4` HITL gating (`release.rollback`, `project.delete`) creates `AIActionRequest` (`pending_approval`) and `ToolExecution(awaiting_approval)`.
- Idempotency deduplication within tenant.
- Voice `/api/v1/voice/tool-call` delegates to the identical dispatcher.

## Regression Suites
- `npm run test:api` (all 19 API suites)
- `node --test apps/web/src/features/jarvis/voice/voice.test.mjs` (Phase 1 & 2 voice)
- `apps/ai-service/.venv` `pytest -v`
- `npm run build:web`
- `node scripts/security-audit.js && node scripts/validate-env.js`
