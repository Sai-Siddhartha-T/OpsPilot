# OpsPilot — Phase 0 Repository Audit & Production Readiness Assessment

- **Repository:** `Sai-Siddhartha-T/OpsPilot` (`E:\OpsPilot`)
- **Audit Baseline Commit:** `4877752` (`main`)
- **Audit Date:** `2026-12-25`
- **Overall Phase 0 Status:** **PASS** *(baseline automated suites, builds, secret hygiene, and Compose config pass; Phases 1–6 gaps and external-credential prerequisites cataloged below)*

---

## 1. Executive Readiness Summary

OpsPilot is a full-stack, multi-tenant engineering operations and autonomous AI platform spanning a React 18 / Vite (`apps/web`) frontend, a Node.js / Express / Mongoose / BullMQ / MCP API (`apps/api`), a Python 3.12 / FastAPI / LangGraph / Gemini SDK / ML AI service (`apps/ai-service`), a shared RBAC & event contract package (`packages/shared`), and Docker / Nginx / Prometheus infrastructure (`infra/`).

At baseline commit `4877752`, **all 9 Phase 0 baseline checks exited `0`** with zero regressions:
- **Node API (`npm run test:api`):** 17 test files, 37 tests passed (`13.91s`).
- **Python AI Service (`pytest` + `pip check` + deterministic evals):** 24 tests passed (`9.64s`), `pip check` clean, deterministic evals `overallScore: 1.0`.
- **Frontend Production Build (`npm run build:web`):** 3,690 modules transformed in `12.83s` with `0` chunk-size warnings.
- **Playwright E2E (`npm run test:e2e`):** 7 Chromium tests passed (`42.0s`).
- **Security & Env Hygiene (`scripts/security-audit.js`, `scripts/validate-env.js`):** 239 tracked files audited with `0` tracked secrets and `0` leaked secret patterns; `.env.example` validated with `32` keys (`8` required keys present).
- **Docker Compose Config:** `docker compose -f infra/docker/docker-compose.yml --profile full config --quiet` exited `0`.

While the core architecture enforces strict RBAC, multi-tenant MongoDB isolation, Human-in-the-Loop (HITL) approval gates, and Docker sandbox isolation, the Phase 0 audit identified **6 concrete code/infra remediation items** (eligible for R3 fixes across Phases 1–4) and **3 external-credential / environment prerequisites** (governing Phases 2, 3, and 4 hosted execution).

---

## 2. Phase 0 Gate Classification Table

Allowed statuses: `PASS` | `PARTIAL` | `BLOCKED` | `FAIL` | `NOT VERIFIED`.

| Gate ID | Gate Name | Status | Summary & Evidence |
|---|---|---|---|
| **P0** | **Phase 0 — Repository Audit & Readiness Assessment** | **PASS** | All 3 Phase 0 sub-gates completed and documented in `docs/PRODUCTION_READINESS_AUDIT.md`. |
| `P0.1` | Baseline Automated Test, Eval & Build Sweep | **PASS** | API (`17` files / `37` tests), AI (`24` tests, `pip check` clean, `run_evals.py` `1.0`), Web build (`0` chunk warnings), Playwright E2E (`7` tests) all exited `0`. |
| `P0.2` | Security & Environment Hygiene Audit | **PASS** | `security-audit.js` (`239` tracked files, `0` secrets) & `validate-env.js` (`32` keys, `8` required) passed; `.env` and `*.pem` exist locally and remain untracked. |
| `P0.3` | Architecture, Trust-Boundary & Gap Inventory | **PASS** | Verified RBAC, tenant isolation, HITL, MCP, RAG, sandbox, SSRF, and rate-limit controls; cataloged 6 R3 remediations and 3 external prerequisites for Phases 1–6. |

---

## 3. Phase 0 Baseline Verification Results (`4877752`)

All commands below were executed on baseline commit `4877752` in `E:\OpsPilot`:

| # | Check | Exact Command | Exit Code | Counts, Metrics & Timings |
|---|---|---|---|---|
| 1 | API Unit & Integration Suite | `npm run test:api` | `0` | `17` test files passed, `37` tests passed (`13.91s`, Vitest v5.1.2) |
| 2 | AI Service Pytest Suite | `.\.venv\Scripts\python.exe -m pytest -v` *(in `apps/ai-service`)* | `0` | `24 passed, 1 warning` in `9.64s` (Python 3.12.4, pytest 8.3.4; `LangChainPendingDeprecationWarning` on `allowed_objects`) |
| 3 | AI Service Dependency Integrity | `.\.venv\Scripts\python.exe -m pip check` *(in `apps/ai-service`)* | `0` | `No broken requirements found.` |
| 4 | Deterministic AI Evals | `.\.venv\Scripts\python.exe evals\run_evals.py --fail-below 0.9` *(in `apps/ai-service`)* | `0` | `overallScore: 1.0` (`routing_accuracy: 1.0`, `collaboration_recall: 1.0`, `hitl_safety_rate: 1.0`, `tenant_isolation_rate: 1.0`) |
| 5 | Production Frontend Build | `npm run build:web` | `0` | `3690` modules transformed, `12.83s`, `0` chunk-size limit warnings (`index-Crf2wp87.js`: `329.36 kB` / `98.70 kB` gzip; `vendor-charts`: `459.67 kB`; `vendor-assistant-ui`: `344.22 kB`; `vendor-diff`: `321.03 kB`; `vendor-flow`: `197.47 kB`; `vendor-react`: `144.26 kB`) |
| 6 | Secret & Git Tracking Audit | `node scripts/security-audit.js` | `0` | `[PASS]` `239` tracked files checked, `0` `.env`/`.pem`/`.key` tracked, `0` hardcoded secret patterns |
| 7 | Env Template Validator | `node scripts/validate-env.js` | `0` | `[PASS]` `.env.example` validated (`32` keys, `8` required keys present, `0` real secrets) |
| 8 | Docker Compose Config | `docker compose -f infra/docker/docker-compose.yml --profile full config --quiet` | `0` | Validated Compose syntax (`--profile full`) cleanly |
| 9 | Playwright E2E Suite | `npm run test:e2e` | `0` | `7 passed` (`42.0s`, Chromium, 1 worker: `auth.spec.js` `1`, `github.spec.js` `1`, `jarvis-hitl.spec.js` `5`) |

---

## 4. Architectural & Security Boundary Verification

### 4.1 Node.js API (`apps/api`) — Authoritative Authorization & Tenant Boundary
- **Authentication & Active Membership Verification (`apps/api/src/middleware/auth.js`):**
  - `requireAuth` validates JWT Bearer tokens (`verifyAccessToken`) and populates `req.auth`.
  - `requireTenant` never trusts `x-org-id` or JWT `orgId` alone; it validates `mongoose.isValidObjectId(requestedOrgId)` and queries MongoDB `Membership.findOne({ orgId: requestedOrgId, userId: req.auth.userId, status: 'active' })`. Non-members receive HTTP `403`.
- **RBAC Enforcement (`packages/shared/src/rbac.js` & `requirePermission`):**
  - Defines 7 roles (`owner`, `admin`, `engineering_manager`, `developer`, `sre`, `security`, `viewer`) and 23 granular permissions.
  - Enforced server-side on every tenant-scoped REST route, `POST /api/v1/mcp` (`callMcpTool`), `POST /api/v1/voice/session` / `tool-call`, and `POST /api/v1/ai/actions/:actionId/approve`.
  - High-risk approvals (`high_risk`, `high`, `critical`) require `ai:approve_high_risk`, which is restricted exclusively to `owner` and `admin` (blocking `developer`, `sre`, `security`, `engineering_manager`, `viewer`).
- **Scoped API Keys (`apps/api/src/middleware/apiKeyAuth.js`, `apps/api/src/routes/enterprise.js`):**
  - Keys (`opsp_...`) are SHA-256 hashed at rest (`keyHash`); plaintext is returned once on creation.
  - `requireApiKeyScope(requiredScope)` rejects unknown/revoked (`revokedAt != null`) keys with `401`, missing scopes with `403`, and binds `req.tenant.orgId` directly from the DB record.

### 4.2 AI Service (`apps/ai-service`) — Internal Trust, Tool Allowlists & RAG Isolation
- **Internal Service Token (`apps/ai-service/app/main.py`):**
  - `verify_internal_token` guards all compute/data endpoints (`/v1/agents/run`, `/v1/agents/stream`, `/v1/agents/resume`, `/v1/agents/memory`, `/v1/coder/plan`, `/v1/ml/forecast`, `/v1/brain/ingest`, `/v1/brain/search`, `/v1/voice/token`) via `x-service-token == settings.ai_service_token` (HTTP `401` otherwise).
  - Never exposed directly to browser clients; Node API proxies and enforces user/tenant RBAC first.
- **Per-Agent Least-Privilege Tool Allowlists (`apps/ai-service/app/agents/permissions.py`):**
  - `AGENT_TOOL_PERMISSIONS` restricts tool visibility (`filter_tools_for_agent`) and invocation (`assert_tool_allowed`) per specialist role (`engineering_manager`, `developer`, `code_review`, `qa`, `devops`, `sre`, `security`, `documentation`).
- **RAG & Agent Memory Tenant Isolation (`apps/ai-service/app/rag/store.py`, `apps/ai-service/app/agents/memory.py`):**
  - `build_vector_search_pipeline` raises `ValueError` if `org_id` is empty and unconditionally injects `"filter": {"orgId": org_id}` (plus optional `workspaceId`/`sourceType`) inside `$vectorSearch`. Keyword fallback in `/v1/brain/search` likewise scopes by `orgId`.
  - `store_memory`, `retrieve_memory`, and `delete_memory` key both MongoDB `agent_memory` queries and the offline ring buffer by `(org_id, workspace_id or "__default__")` with TTL expiry (`expireAt`).

### 4.3 HITL Approval Engine, Procedural Learning & Proactive SRE
- **Atomic Concurrency & Payload Integrity (`apps/api/src/routes/ai.js`):**
  - `computePayloadHash` computes canonical-JSON SHA-256 hashes.
  - `POST /api/v1/ai/actions/:actionId/approve` verifies `expiresAt`, `payloadVersion`, and `payloadHash`, then performs an atomic `AIActionRequest.findOneAndUpdate({ _id, orgId, status: 'pending_approval', ... }, { $set: { status: 'executing', ... }, $inc: { version: 1 } })` so concurrent approvals deterministically resolve `[200, 409]`.
- **Closed-Loop Procedural Learning (`apps/api/src/models/proceduralPolicy.js`, `ai.js`):**
  - Rejections containing reusable rule language stage a `ProceduralPolicy` in `status: 'candidate'` only; promotion to `active` requires explicit `ai:approve_high_risk` confirmation via `POST /api/v1/ai/policies/:policyId/confirm`.
- **Proactive SRE & GitHub CI Triage (`apps/api/src/routes/sre.js`, `apps/api/src/queues/githubQueue.js`):**
  - `POST /api/v1/sre/alerts/ingest` and failed GitHub CI webhooks (`workflow_run`, `check_run`, `check_suite`) run strictly in `observe_and_recommend` mode (`productionChangesApplied: false`), deduplicate alerts by `(orgId, fingerprint)`, and create a single `AIActionRequest` only when `alert.occurrences === 1`.
- **MCP & Voice Parity (`apps/api/src/routes/mcp.js`, `apps/api/src/routes/voice.js`):**
  - Neither MCP (`opspilot_propose_work_item`) nor Voice (`POST /api/v1/voice/tool-call`) can bypass HITL: consequential writes create `pending_approval` `AIActionRequest` records, and `POST /api/v1/voice/session` never leaks `GEMINI_API_KEY` to the browser.

### 4.4 Autonomous Developer Sandbox (`apps/api/src/services/repoTools.js`, `sandbox.js`, `coderRunner.js`)
- **Path & Secret Guard (`resolveSafePath`, `isSensitivePath`):** Blocks absolute paths, `..` traversal, and sensitive patterns (`.env`, `.env.*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`, `id_ed25519`).
- **Container Isolation (`runInSandbox`):** Invokes Docker with `--rm`, `--network=none`, `--memory=512m`, `--cpus=1`, `--pids-limit=128`, `--read-only`, `--tmpfs /tmp:rw,noexec,nosuid,size=64m`, `--security-opt no-new-privileges`, mounting **only** `workspaceDir:/workspace:rw` with only `PATH` passed to `docker` (zero host secrets).
- **PR Gate:** `executeRepoTool(..., 'create_pull_request')` returns `{ requiresApproval: true, actionType: 'github.create_pull_request', riskLevel: 'high_risk' }`, and `POST /api/v1/coder/sessions/:id/request-pr` persists a `pending_approval` `AIActionRequest` rather than calling GitHub directly.

### 4.5 SSRF, Webhook HMAC, Proxy Rate-Limiting & Nginx Hardening
- **SSRF Guard (`apps/api/src/utils/security.js`):** `isSafeExternalUrl` rejects non-HTTP(S) schemes, `localhost`, `::1`, `127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16`, `192.168.0.0/16`, and `172.16.0.0/12`.
- **GitHub Webhook Security (`apps/api/src/routes/github.js`, `services/github.js`):** Timing-safe `crypto.timingSafeEqual` HMAC-SHA256 verification against raw request bytes (`req.rawBody`), required `x-github-delivery`, duplicate delivery deduplication (`200 { duplicate: true }`), cross-tenant installation link rejection (`409 Conflict`), and `orgId: null` exclusion on `GET /api/v1/github/webhooks`.
- **Proxy-Safe Rate Limiting (`apps/api/src/middleware/clientIp.js`):** `app.set('trust proxy', 1)` paired with `safeRateLimitKeyGenerator` (normalizing `IPv4:port`, `[IPv6]:port`, and IPv4-mapped IPv6 via `req.ip` / `req.socket.remoteAddress`, without trusting raw spoofable headers).
- **Production Nginx (`infra/docker/nginx.prod.conf`):** Enforces HTTPS redirect, TLS 1.2/1.3, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and restricts `/metrics` to RFC1918 CIDRs (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`).

---

## 5. Gap & Risk Register (Feeding Phases 1–6)

### 5.1 Code & Infrastructure Remediations (R3 Scope — Actionable Locally)

| ID | Phase | Finding at Baseline `4877752` | Risk / Impact | Planned Remediation & Owner |
|---|---|---|---|---|
| **G1** | Phase 1 | `infra/docker/docker-compose.yml` lacks a `prometheus` service despite `infra/observability/prometheus.yml` targeting `api:4000/metrics`; host port `9090` is already occupied by `railway-prometheus`. | Full-stack Docker observability cannot scrape `/metrics` locally without colliding with `railway-prometheus`. | Add `prometheus` (`prom/prometheus`) under `profiles: ["full", "observability"]` binding host port `9091:9090` (M1 — *observed staged in working tree during Phase 0*). |
| **G2** | Phase 1 | `infra/docker/Dockerfile.web` lacks a `HEALTHCHECK`; `docker-compose.yml` lacks a compose-level `healthcheck` on `ai-service` (`api` uses `condition: service_started`). | `opspilot-api` may start before `opspilot-ai-service` is ready, and `opspilot-web` lacks container health telemetry. | Add `HEALTHCHECK` (`wget -qO- http://127.0.0.1/`) to `Dockerfile.web`, add `ai-service` healthcheck, and switch `api.depends_on.ai-service.condition` to `service_healthy` (M1 — *observed staged in working tree during Phase 0*). |
| **G3** | Phase 2 | `apps/api/src/github.test.js` and `github.multitenant.test.js` cover `workflow_run` failure, `push`, `installation`, and `installation_repositories`, but lack explicit assertions for `check_run` failure, `check_suite` failure, `ping` persistence, and `pull_request` merged/closed state transitions. | Regressions in `check_run`/`check_suite` CI triage or `pull_request` merge tracking could slip past CI. | Add automated integration tests covering all 8 webhook event types (`ping`, `installation`, `installation_repositories`, `push`, `pull_request`, `workflow_run`, `check_run`, `check_suite`) in M2. |
| **G4** | Phase 3 | `apps/ai-service/app/main.py` (`create_voice_token`) reads `os.getenv("GEMINI_LIVE_MODEL", "")`, whereas `apps/ai-service/app/config.py` (`Settings`) loads `.env` via `pydantic-settings` without declaring `gemini_live_model` or exporting it to `os.environ`. | In Docker (`env_file`), `os.getenv` works, but in local `uvicorn` execution `GEMINI_LIVE_MODEL` from `.env` is invisible to `create_voice_token`. | Add `gemini_live_model: str = ""` to `Settings` in `apps/ai-service/app/config.py` and read `settings.gemini_live_model` in `apps/ai-service/app/main.py` (M2). |
| **G5** | Phase 3 | `apps/web/src/features/jarvis/voice/useJarvisVoice.js` requests mic (`getUserMedia`), obtains the ephemeral token (`POST /api/v1/voice/session`), creates `AudioContext`, manages timers/inactivity timeout, and cleans up `wsRef.current`, **but does not open a live WebSocket connection to Gemini Live `BidiGenerateContent`**. | Real-time browser audio streaming to Gemini Live is scaffolding-only until the WebSocket transport is wired; must be documented accurately in `GEMINI_LIVE_VOICE_VALIDATION.md`. | Audit and classify browser audio lifecycle vs. live WebSocket transport honestly in Phase 3 (M2). |
| **G6** | Phase 4 | `.github/workflows/ci.yml` and `nightly-live-evals.yml` omit explicit `permissions:` blocks; `playwright-e2e` omits explicit `NODE_ENV: test` / `MONGOMS_VERSION: "7.0.24"`; `apps/ai-service/requirements.txt` contains 4 unpinned `>=` ranges (`google-genai>=1.0.0`, `numpy>=1.26.0`, `pandas>=2.2.0`, `scikit-learn>=1.5.0`). | Overly broad default `GITHUB_TOKEN` permissions and non-deterministic Python dependency resolution in hosted CI. | Add `permissions: { contents: read }` to workflows, explicit E2E env vars, and exact pinned versions matching `.venv` in `requirements.txt` + verify `pip check` (M3). |

### 5.2 External-Credential & Environment Prerequisites (Outside Local R3 Code Scope)

| ID | Phase | Prerequisite | Current Observed State | Impact & Gate Handling |
|---|---|---|---|---|
| **E1** | Phase 2 | Public HTTPS webhook tunnel (`SMEE_URL` via `npm run webhook:tunnel`, `cloudflared`, or `ngrok`) configured on the GitHub App + live GitHub event delivery. | `SMEE_URL` is empty in `.env.example`; local `.env` and `opspilot-integration.2026-12-24.private-key.pem` exist (`Test-Path` = `True`), but no external tunnel delivery was triggered in Phase 0. | Local signed webhook + BullMQ/inline processing for all 8 events can be fully verified; live external GitHub delivery is classified `BLOCKED` / `NOT VERIFIED` unless an active public tunnel & external event are present during Phase 2. |
| **E2** | Phase 3 | `GEMINI_LIVE_MODEL` configured with a Live-capable model enabled on the Google AI account. | `GEMINI_LIVE_MODEL` is empty in `.env.example` and noted in `docs/FINAL_RUNTIME_VERIFICATION.md` as requiring account-level Live model selection. | Voice auth/RBAC, HITL `/tool-call`, and `502`/`503` key-isolation tests pass offline; real Google ephemeral token issuance is runtime-probed in Phase 3 and marked `BLOCKED` / `NOT VERIFIED` if unconfigured or unsupported. |
| **E3** | Phase 4 | Hosted GitHub Actions execution after pushing updated workflows to GitHub. | Safety constraint R1 forbids unauthorized pushes to `main`. | All CI jobs are executed locally with full CI parity (`PASS`); remote hosted execution of the newly hardened workflow is classified `NOT VERIFIED` / `BLOCKED` pending user-authorized push/PR. |

### 5.3 Host Environment & Documentation Inventory Observations
- **Unrelated Host Containers:** `railway-*` containers occupy host ports `8000` (`railway-ai`), `3000` (`railway-frontend`), `3001` (`railway-grafana`), and `9090` (`railway-prometheus`). OpsPilot containers MUST NOT interfere with `railway-*` containers and must avoid those host ports (`ai-service` uses `8010:8000`; `prometheus` uses `9091:9090`).
- **Host Port `4000` / `5173` Lifecycle:** `playwright.config.js` spawns `e2e/start-e2e-api.js` (`127.0.0.1:4000`) and Vite (`localhost:5173`) with `reuseExistingServer: false`. Docker `api`/`web` containers must be stopped before `npm run test:e2e`, and ports `4000`/`5173` must be free before `docker compose --profile full up -d`.
- **Script Exit-Code Behavior (`scripts/verify-integrations.js`, `scripts/verify-rag-and-queue.js`):** Phase 1 validation must inspect stdout rather than relying solely on exit code `0`, confirming zero `[FAIL]` lines and explicit `[PASS]` for MongoDB Atlas, Redis, BullMQ round-trip, and Atlas RAG cross-tenant isolation.
- **Required Deliverables (9 total in `docs/`):** `PRODUCTION_READINESS_AUDIT.md` (created here), `DOCKER_RUNTIME_VALIDATION.md`, `GITHUB_WEBHOOK_E2E_VALIDATION.md`, `GEMINI_LIVE_VOICE_VALIDATION.md`, `HOSTED_CI_VALIDATION.md`, `PRODUCTION_DEPLOYMENT_CHECKLIST.md`, `PRODUCTION_RUNBOOK.md`, `INCIDENT_RESPONSE.md`, and `PRODUCTION_READINESS_FINAL_REPORT.md`.

---

## 6. Inventory of Files Inspected & Created

### Created in Phase 0
- `E:\OpsPilot\docs\PRODUCTION_READINESS_AUDIT.md`

### Key Repository Files Inspected (Non-Secret)
- **Shared & API Core:** `packages/shared/src/rbac.js`, `apps/api/src/app.js`, `apps/api/src/config/env.js`, `apps/api/src/routes/health.js`, `apps/api/src/services/audit.js`
- **Auth, Tenant Isolation & Hardening:** `apps/api/src/middleware/auth.js`, `apps/api/src/middleware/apiKeyAuth.js`, `apps/api/src/middleware/clientIp.js`, `apps/api/src/utils/security.js`, `apps/api/src/routes/enterprise.js`, `apps/api/src/security.stage5.test.js`
- **AI, HITL, Procedural Learning, MCP & Voice:** `apps/api/src/routes/ai.js`, `apps/api/src/models/proceduralPolicy.js`, `apps/api/src/routes/brain.js`, `apps/api/src/routes/mcp.js`, `apps/api/src/routes/voice.js`, `apps/api/src/voice.test.js`, `apps/api/src/routes/workflows.js`
- **Autonomous Developer & SRE:** `apps/api/src/routes/coder.js`, `apps/api/src/services/repoTools.js`, `apps/api/src/services/sandbox.js`, `apps/api/src/services/coderRunner.js`, `apps/api/src/routes/sre.js`
- **GitHub App & Webhooks:** `apps/api/src/routes/github.js`, `apps/api/src/services/github.js`, `apps/api/src/queues/githubQueue.js`, `apps/api/src/github.test.js`, `apps/api/src/github.multitenant.test.js`
- **AI Service (Python):** `apps/ai-service/app/config.py`, `apps/ai-service/app/main.py`, `apps/ai-service/app/agents/permissions.py`, `apps/ai-service/app/agents/memory.py`, `apps/ai-service/app/rag/store.py`, `apps/ai-service/requirements.txt`
- **Frontend:** `apps/web/vite.config.js`, `apps/web/src/features/jarvis/voice/useJarvisVoice.js`, `apps/web/src/features/jarvis/voice/JarvisVoicePanel.jsx`
- **Infrastructure, CI, Scripts & Prior Docs:** `infra/docker/docker-compose.yml`, `infra/docker/Dockerfile.api`, `infra/docker/Dockerfile.ai`, `infra/docker/Dockerfile.web`, `infra/docker/nginx.conf`, `infra/docker/nginx.prod.conf`, `infra/observability/prometheus.yml`, `.github/workflows/ci.yml`, `.github/workflows/nightly-live-evals.yml`, `.env.example`, `scripts/security-audit.js`, `scripts/validate-env.js`, `docs/PRODUCTION_READINESS.md`, `docs/FINAL_RUNTIME_VERIFICATION.md`

*(Note: `.env` and `opspilot-integration.2026-12-24.private-key.pem` were checked strictly for presence via `Test-Path` and were never read or logged.)*
