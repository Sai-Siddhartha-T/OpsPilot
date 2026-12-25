# OpsPilot — Development Log

## 2026-12-25 — Stage 1 (Complete Phase 8: Live Integration Verification)
- Fixed Docker Compose host port conflict (`opspilot-ai-service` `8010:8000` so `railway-ai` on `8000` is untouched) and mounted GitHub App `.pem` key read-only inside `opspilot-api`.
- Created `scripts/verify-rag-and-queue.js` (`npm run verify:rag-queue`).
- Verified live BullMQ job enqueue/process/complete round-trip on `opspilot-redis` (`PASS`).
- Caught retired `text-embedding-004` (404) on live Gemini API; upgraded to `gemini-embedding-001` (`outputDimensionality: 768`) in `gemini_sdk.py`, `factory.py`, and `verify-rag-and-queue.js`.
- Verified live `gemini-embedding-001` (768-dim), Atlas `knowledge_chunks` insert, cross-tenant `leakedHits=0`, and smoke doc cleanup (`PASS`).
- Re-verified `npm run verify:live` (`6 PASS | 0 FAIL`), `security-audit.js` (`123` files clean), `pytest` (`18/18`), `build:web`, and `test:api` (`8` suites, `15/15`).
- Created required tracking docs: `docs/FINAL_COMPLETION_ROADMAP.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/INTEGRATION_VERIFICATION.md`, `docs/SECURITY_VALIDATION.md`, `docs/PRODUCTION_READINESS.md`.

## 2026-12-25 — Stage 2 (Autonomous Developer Workforce Validation)
- Hardened `apps/api/src/services/repoTools.js` with `isSensitivePath` blocking `.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`, `id_ed25519`.
- Created `apps/api/src/services/coderRunner.js` implementing the bounded autonomous coding loop (`list_files → create_branch → edits → run_tests + inspect_errors + bounded repair → git_status → create_commit → HITL create_pull_request`).
- Added `apps/api/src/coder.e2e.test.js` covering all 6 Master Brief scenarios on a disposable temp git repo.
- Verified `npm run test:api`: **`9` suites, `18/18` passed** (`19.13s`).

## 2026-12-25 — Stage 3 (Multi-Agent Reliability, MCP Server & UI Tech Stack Upgrades)
- Implemented **Model Context Protocol (MCP)** JSON-RPC 2.0 server at `POST /api/v1/mcp` (`apps/api/src/routes/mcp.js`) supporting `initialize`, RBAC-filtered `tools/list`, and `tools/call` (`opspilot_list_projects`, `opspilot_list_work_items`, `opspilot_get_sre_summary`, and HITL-gated `opspilot_propose_work_item`).
- Added least-privilege per-agent tool permission matrix (`apps/ai-service/app/agents/permissions.py`) and expanded parallel fan-out cap to 4 collaborators in `graph.py`.
- Upgraded frontend UI (pure JavaScript/JSX — no TypeScript reintroduced): installed `cmdk`, `sonner`, `@xyflow/react`, `react-markdown`, `@tanstack/react-table`, and `@dnd-kit/core`.
  - Upgraded `CommandPalette.jsx` to `cmdk`
  - Added live Socket.IO `sonner` toasts in `App.jsx` & `useSocket.js`
  - Added `react-markdown` rendering inside `JarvisDrawer.jsx`
  - Added interactive React Flow 8-agent topology (`AgentFlowGraph.jsx`) in `AgentMonitorPage.jsx`
- Verified: `npm run build:web` PASS, `npm run test:api` **`10` suites / `19/19` PASS**, `pytest -v` **`20/20` PASS**.

## 2026-12-25 — Stage 4 (Operational Intelligence)
- Added `apps/api/src/services/githubActions.js` and `GET /api/v1/sre/github-actions` in `apps/api/src/routes/sre.js`.
- Added partial unique `idempotencyKey` index and `POST /api/v1/workflows/trigger-event` in `apps/api/src/routes/workflows.js` so duplicate event triggers/retries never spawn duplicate executions or side effects.
- Added `modelVersion: "opspilot-ml-v1.1"` metadata in `apps/ai-service/app/ml/pipeline.py`.
- Verified: `npm run test:api` **`10` suites / `19/19` PASS**, `pytest -v` **`20/20` PASS**.

## 2026-12-25 — Stage 5 (Enterprise Hardening)
- Added `apps/api/src/middleware/apiKeyAuth.js` (`requireApiKeyScope`) validating SHA-256 hashed `opsp_...` keys, blocking revoked keys (`401`) and missing scopes (`403`).
- Added `apps/api/src/utils/security.js` (`isSafeExternalUrl`) blocking loopback, link-local metadata, private RFC1918, and non-HTTP(S) SSRF targets.
- Added `apps/api/src/security.stage5.test.js` testing all 7 RBAC role invariants, SSRF blocking, and API-key scope/revocation enforcement.
- Verified: `security-audit.js` **`138` tracked files clean**, `npm run test:api` **`11` suites / `22/22` PASS**.

## 2026-12-25 — Stage 6 (Phase 15: Final Production Validation)
- Added `.github/workflows/ci.yml` automating secret audit, web build, API tests, Python `pytest`, and Docker Compose validation.
- Reconciled `docs/FINAL_COMPLETION_ROADMAP.md` and `docs/PRODUCTION_READINESS.md`.
- Verified complete final sweep across all builds, tests, security audit, and Compose config.

## 2026-12-25 — Modular JARVIS AI Drawer & HITL Approval System
- Extended `packages/shared/src/events.js` with `ai:approval_requested`, `ai:approval_updated`, `ai:execution_started`, `ai:execution_completed`, `ai:execution_failed`.
- Extended `apps/api/src/routes/ai.js` with `payloadVersion`, `version`, `expiresAt`, `targetResource`, `previousPayload`, `GET /api/v1/ai/actions/:actionId`, stale-version & double-approval `409` guards, distinct approval vs. execution events, and `POST /api/v1/ai/stream` SSE streaming.
- Built pure JS/JSX feature modules:
  - `apps/web/src/features/shared/` (`RealtimeProvider.jsx`, `useRealtimeEvents.js`)
  - `apps/web/src/features/approvals/` (`approvalApi.js`, `useApprovals.js`, `useApprovalActions.js`, `RiskBadge.jsx`, `ApprovalStatus.jsx`, `ApprovalSummary.jsx`, `ApprovalDiffDialog.jsx` using Radix Dialog + `react-diff-viewer-continued`, `ApprovalDecisionDialog.jsx` using Radix AlertDialog, `ApprovalCard.jsx`, `ApprovalQueue.jsx`)
  - `apps/web/src/features/jarvis/` (`JarvisStore.js`, `JarvisDrawer.jsx` non-modal with `Cmd/Ctrl+J`, `JarvisHeader.jsx`, `JarvisThread.jsx`, `JarvisComposer.jsx` with slash commands & stop button, `JarvisContextPill.jsx`, `JarvisAgentStatus.jsx`, `JarvisToolActivity.jsx`, `JarvisProvider.jsx`, `hooks/useJarvisContext.js`, `hooks/useJarvisStream.js`, `tools/ApprovalToolUI.jsx`, `tools/AgentStatusToolUI.jsx`)
- Rewired `AppShell.jsx` and `ApprovalsPage.jsx` to share the single TanStack Query approval source of truth.
- Verified: `npm run build:web` PASS, `npm run test:api` **`11` suites / `22/22` PASS**.
