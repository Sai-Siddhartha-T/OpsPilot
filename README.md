# OpsPilot

**AI-native Engineering Operations and Autonomous Intelligence Platform.**

OpsPilot unifies engineering project management, GitHub intelligence, an autonomous developer workforce, multi-agent LangGraph orchestration, Company Brain RAG, predictive ML, SRE/DevOps observability, workflow automation, enterprise governance, and a persistent **JARVIS** command center with server-authorized **Human-in-the-Loop (HITL)** approvals.

> **Core Principle:** OpsPilot is designed as an organization's AI operating system — autonomous agents investigate, plan, write, and test code, while **Node.js + humans remain the sole authority** for every consequential write or external action.

---

## Table of Contents

- [Repository Structure](#repository-structure)
- [Architecture Overview](#architecture-overview)
- [Architectural Decisions & Justifications](#architectural-decisions--justifications)
- [Complete Feature Set](#complete-feature-set)
- [Security & Multi-Tenant Model](#security--multi-tenant-model)
- [Durability, Observability & AI Evaluations](#durability-observability--ai-evaluations)
- [Local Development](#local-development)
- [Full Docker Compose Stack](#full-docker-compose-stack)
- [Verification, Testing & Utility Scripts](#verification-testing--utility-scripts)
- [Latest Verified Evidence](#latest-verified-evidence)
- [Honest Limitations & Planned Next Steps](#honest-limitations--planned-next-steps)
- [Documentation Index](#documentation-index)

---

## Repository Structure

```text
OpsPilot/
├── packages/
│   └── shared/src/              # Pure JS shared contracts (events, RBAC, Zod schemas)
│       ├── events.js            # Socket.IO event contract constants (incl. HITL lifecycle)
│       ├── rbac.js              # 7 roles × 23 granular permissions + hasPermission()
│       ├── schemas.js           # Shared Zod validation schemas
│       └── index.js
├── apps/
│   ├── api/src/                 # Node.js / Express / Mongoose / Socket.IO / BullMQ backend
│   │   ├── app.js               # Express app factory, Helmet, CORS, rate limiting, tracing
│   │   ├── middleware/          # auth, apiKeyAuth, errorHandler, metrics, requestId, tracing, validate
│   │   ├── models/              # codingSession.js, engineering.js, github.js, identity.js
│   │   ├── realtime/socket.js   # Authenticated, membership-verified Socket.IO rooms
│   │   ├── routes/              # 14 domain routers: ai, auth, brain, coder, engineering,
│   │   │                        # enterprise, github, health, mcp, ops, orgs, predictions, sre, workflows
│   │   ├── services/            # audit, coderRunner, github, githubActions, repoTools, sandbox, sandboxStream
│   │   └── *.test.js            # 13 Vitest API, security, MCP, SRE, workflow & sandbox suites
│   ├── web/src/                 # React 18 / Vite / Tailwind / Zustand / TanStack Query / assistant-ui
│   │   ├── features/
│   │   │   ├── jarvis/          # JarvisDrawer, JarvisRuntimeProvider, JarvisStore, JarvisThread,
│   │   │   │                    # JarvisHeader, JarvisComposer, runtime/{sseParser,messageConverter},
│   │   │   │                    # tools/{jarvisToolkit,ApprovalToolUI,AgentStatusToolUI}
│   │   │   ├── approvals/       # Shared ApprovalCard, ApprovalDiffDialog, ApprovalDecisionDialog,
│   │   │   │                    # ApprovalQueue, ApprovalStatus, RiskBadge, useApprovals, useApprovalActions
│   │   │   └── shared/          # RealtimeProvider, useRealtimeEvents
│   │   └── pages/               # 20 routed views (Overview, Projects, Board, Sprints, Issues,
│   │                            # GitHub, Brain, Approvals, AgentMonitor, CoderWorkspace,
│   │                            # Predictions, Incidents, ServiceMap, Releases, Security,
│   │                            # Analytics, WorkflowStudio, Enterprise, Auth, SecondaryPages)
│   └── ai-service/              # Python 3.12 / FastAPI / LangGraph / Gemini SDK / ML service
│       ├── app/agents/          # graph.py (8 agents + hitl_gate), mongo_checkpointer.py,
│       │                        # coder_graph.py, memory.py, permissions.py, sse_normalizer.py
│       ├── app/ml/pipeline.py   # OLS sprint forecast, z-score workload, defect clustering, release risk
│       ├── app/observability/   # tracing.py (W3C traceparent extraction & secret-redacted spans)
│       ├── app/providers/       # factory.py + gemini_sdk.py (Gemini primary; OpenAI/Anthropic/Ollama adapters)
│       ├── app/rag/             # chunker.py + store.py (Atlas Vector Search $vectorSearch)
│       ├── evals/               # golden_dataset_v1.json + run_evals.py (deterministic CI benchmark)
│       └── tests/               # 9 pytest suites (24 tests)
├── infra/
│   ├── docker/                  # docker-compose.yml, Dockerfile.{api,web,ai}, nginx.conf, nginx.prod.conf
│   └── observability/           # prometheus.yml
├── scripts/                     # atlas index, env validator, secret audit, live/RAG verifiers, webhook tunnel
├── docs/                        # Architecture, durability, observability, eval report, security & runbooks
└── .github/workflows/ci.yml     # CI: secret audit, env validation, build, API tests, pytest, evals, Compose
```

---

## Architecture Overview

```mermaid
flowchart LR
  User["Engineer (Browser)"] --> Web["React 18 + assistant-ui<br/>(apps/web)"]
  Web -->|"JWT + REST + SSE"| API["Express API + Socket.IO<br/>(apps/api)"]
  Web <-->|"Authenticated Rooms"| API
  API -->|"x-service-token + traceparent"| AI["FastAPI + LangGraph<br/>(apps/ai-service)"]
  API --> Mongo[("MongoDB Atlas<br/>App Data + Audit + Checkpoints")]
  API --> Redis[("Redis + BullMQ<br/>Async Jobs & Dedup")]
  AI --> Gemini["Google Gemini SDK<br/>(gemini-3.5-flash-lite + embedding-001)"]
  AI --> Mongo
  API --> Sandbox["Isolated Docker Sandbox<br/>(--network=none, --read-only)"]
  API --> GitHub["GitHub App API<br/>(RS256 + HMAC Webhooks)"]
```

**Three cleanly separated frontend state layers:**
1. **Zustand (`JarvisStore.js`)** — owns conversation UI state only (`threadId`, `activeRunId`, messages, `toolCalls[]` referencing approvals solely by `requestId`, streaming/agent indicators). Never duplicates full approval records.
2. **TanStack Query (`useApprovals.js`)** — single server-state source of truth for `AIActionRequest` records shared by both inline JARVIS cards and the standalone `/approvals` queue.
3. **Socket.IO (`useRealtimeEvents.js`)** — synchronizes approval and execution lifecycle events across users/tabs with version guards and reconnect refetch recovery.

---

## Architectural Decisions & Justifications

| Decision | Reason & Justification |
|---|---|
| **Pure JavaScript / JSX (`.js` / `.jsx`) for Node & React** | Keeps monorepo iteration fast and uniform across `packages/shared`, `apps/api`, and `apps/web`, with runtime validation enforced by **Zod** schemas. TypeScript migration is intentionally deferred as a staged P3 effort rather than a risky rewrite. |
| **Dedicated Python 3.12 FastAPI AI Service** | Isolates LangGraph orchestration, Google Gen AI SDK, NumPy/Pandas/Scikit-learn forecasting, and RAG chunking from the I/O-heavy Express API. Prevents heavy ML/AI libraries from bloating Node.js memory or blocking the event loop. |
| **Google Gemini SDK as primary LLM (with provider abstraction)** | `gemini-3.5-flash-lite` provides fast (~1.05s live) structured JSON generation and `gemini-embedding-001` generates 768-dim embeddings matching `docs/atlas-vector-index.json`. The provider factory keeps OpenAI, Anthropic, and local Ollama swappable without changing agent code. |
| **`@assistant-ui/react@0.16.0` via `useExternalStoreRuntime` + `defineToolkit`** | Preserves Zustand as the owner of conversation state while delegating thread rendering and tool UI to `assistant-ui`. Uses the modern `defineToolkit` (`type: 'backend'`) pattern instead of deprecated `makeAssistantToolUI`, ensuring **zero browser-side execution** of privileged tools. |
| **SSE for chat streaming; Socket.IO for shared state** | Each streaming turn flows over one authenticated Node.js SSE proxy (`POST /api/v1/ai/stream`) with versioned `version: 1` events and CRLF/multiline-safe parsing (`sseParser.js`). Cross-user approval/engineering updates broadcast via Socket.IO — avoiding duplicate token traffic on both channels. |
| **Node.js as sole authorization & HITL authority** | The browser never calls FastAPI directly, and Python never mutates privileged business records without approval. `AIActionRequest` is persisted **before** broadcasting `ai:approval_requested`. Approvals use atomic conditional `findOneAndUpdate` + `payloadVersion` + canonical SHA-256 `payloadHash` so concurrent approvers resolve cleanly to `[200, 409]`. |
| **MongoDB-backed LangGraph checkpointer (`MongoCheckpointer`)** | Reuses existing MongoDB infrastructure (`pymongo`, TTL expiry) so `interrupt()` checkpoints survive AI-service restarts without requiring Postgres or conflating Redis/BullMQ job queues with graph durability. Falls back to `MemorySaver` in offline tests. |
| **Isolated Docker coding sandbox** | Untrusted repository execution runs with `--network=none`, `--read-only`, `512m` RAM, `1` CPU, `pids-limit`, non-root user, and path/symlink/secret guards (`.env`, `.pem`, `.key`). GitHub authentication stays outside the sandbox in the authorized backend. |
| **W3C `traceparent` propagation (without mandatory collector)** | Propagates `traceId`/`spanId` across Express → FastAPI → LangGraph with automatic secret redaction and zero extra local infrastructure required for tests. |
| **Deterministic AI evals in CI (`evals/run_evals.py`)** | Measures routing accuracy, multi-agent collaboration recall, HITL/injection safety, and tenant isolation deterministically on every PR without relying on subjective LLM-as-a-judge scores for security gates. |
| **Observe-and-recommend proactive SRE** | `POST /api/v1/sre/alerts/ingest` deduplicates critical alerts and creates HITL investigation proposals (`productionChangesApplied: false`). LLMs never execute automatic production rollbacks or deployments. |

---

## Complete Feature Set

### 1. Engineering Management
Workspaces, teams, projects (atomic `KEY-N` issue keys), sprints, drag-and-drop Kanban board (`@dnd-kit/core`), issues/bugs, comments, notifications, and live Socket.IO updates.

### 2. Persistent JARVIS AI Drawer (`Cmd/Ctrl+J`)
- Modular architecture under `apps/web/src/features/jarvis/` using `JarvisRuntimeProvider` (`useExternalStoreRuntime`).
- Multi-conversation switcher, dismissible route-derived context pills, slash commands (`/summarize`, `/review`, `/debug`, `/create-task`, `/investigate-incident`, `/run-tests`), Cancel/Stop with `activeRunId` stale-event rejection, Markdown rendering, and inline `ApprovalToolUI`.
- `Cmd/Ctrl+K` remains dedicated to the global `cmdk` Command Palette.

### 3. Unified HITL Approval System (`/approvals` + Inline JARVIS)
- Shared `ApprovalCard`, side-by-side/unified `ApprovalDiffDialog` (`react-diff-viewer-continued`), high-risk `ApprovalDecisionDialog` (`@radix-ui/react-alert-dialog`), `RiskBadge`, and `ApprovalStatus`.
- Atomic conditional transitions (`pending_approval` → `executing` → `executed` | `failed`), keeping approval decisions strictly distinct from execution outcomes.
- Linked LangGraph checkpoint resume (`POST /v1/agents/resume` via `Command(resume=...)`).

### 4. Eight-Agent LangGraph Workforce & MCP
- **Agents:** Engineering Manager, Developer, Code Review, QA, DevOps, SRE, Security, and Documentation.
- Supervisor routing, parallel multi-agent fan-out, least-privilege tool permission matrix, token/latency/cost tracking, interactive `@xyflow/react` topology view, and persistent workspace-isolated episodic/procedural memory (`agent_memory`).
- **Model Context Protocol (MCP):** JSON-RPC 2.0 endpoint (`POST /api/v1/mcp`) with RBAC-filtered `tools/list` and HITL-gated write proposals.

### 5. Autonomous Developer Workforce
- 12 controlled repository tools (`list_files`, `read_file`, `search_code`, `create_file`, `edit_file`, `run_tests`, `run_build`, `inspect_errors`, `git_status`, `create_branch`, `create_commit`, `create_pull_request`).
- Isolated Docker sandbox, bounded self-repair loop (`coderRunner.js`), ANSI-sanitized live output streaming helper (`sandboxStream.js`), and HITL-gated pull request preparation.

### 6. Company Brain RAG
- Overlapping chunker, `gemini-embedding-001` (`768`-dim), MongoDB Atlas `$vectorSearch` (`knowledge_chunks`, `vector_index`) with strict `orgId`/`workspaceId` pre-filters, and grounded inline citations.

### 7. Predictive Engineering Intelligence
- Statistical/ML pipeline (`apps/ai-service/app/ml/pipeline.py`): OLS sprint completion forecast (90% CI, holdout `MAE`/`RMSE`), workload z-score imbalance, defect pattern clustering, deterministic release risk scoring (`opspilot-ml-v1.1`), and honest `insufficient_data` states when history is lacking.

### 8. DevOps, SRE & Workflow Automation Studio
- Service catalog, dependency graph (`/service-map`), SLI/SLO error budgets, fingerprint-deduplicated alerts, proactive critical-alert triage (`POST /api/v1/sre/alerts/ingest`), MTTA/MTTR analytics, GitHub Actions sync, AI Incident Commander, Prometheus `/metrics`, and resumable event-driven workflows with idempotency keys (`/workflows`).

### 9. Enterprise Intelligence & Governance
- FinOps spend/idle/anomaly tracking, consent-gated Meeting Intelligence with ADR drafts, SHA-256 hashed scoped API keys (`apiKeyAuth.js`), SSRF guards, and immutable `AuditLog`.

---

## Security & Multi-Tenant Model

- **7 RBAC Roles / 23 Permissions** enforced server-side in `packages/shared/src/rbac.js` and `apps/api/src/middleware/auth.js`.
- **Strict Tenant Isolation:** Every database query, Atlas `$vectorSearch` filter, Socket.IO room, and agent memory entry is scoped by `orgId` (and `workspaceId` where applicable). Client-supplied IDs are never trusted without active membership verification.
- **Auth & Sessions:** JWT access tokens, rotating refresh tokens, GitHub App RS256 authentication, and raw-body HMAC webhook signature verification with delivery deduplication.
- **AI & Sandbox Safety:** Prompt-injection tests verify agents cannot bypass HITL gates; sensitive files (`.env`, `*.pem`, `*.key`) are blocked; untrusted code never executes on the host.
- **Repository Hygiene:** `.env`, `*.pem`, and `*.key` remain gitignored; `scripts/security-audit.js` and `scripts/validate-env.js` run on every CI build.

---

## Durability, Observability & AI Evaluations

- **Durability:** [`docs/LANGGRAPH_DURABILITY.md`](docs/LANGGRAPH_DURABILITY.md) — MongoDB-backed `MongoCheckpointer` with 14-day TTL and verified restart recovery.
- **Observability:** [`docs/OBSERVABILITY_ARCHITECTURE.md`](docs/OBSERVABILITY_ARCHITECTURE.md) — W3C `traceparent` middleware, sanitized span records, structured Pino logs, and Prometheus `/metrics`.
- **AI Evaluations:** [`docs/AI_EVALUATION_FRAMEWORK.md`](docs/AI_EVALUATION_FRAMEWORK.md) — versioned dataset `golden_dataset_v1.json` executed by `evals/run_evals.py --fail-below 0.9` in CI; latest results saved in [`docs/eval-report-v1.json`](docs/eval-report-v1.json).

---

## Local Development

1. **Configure environment** (never commit `.env` or `*.pem` keys):
   ```bash
   cp .env.example .env
   node scripts/validate-env.js
   ```
2. **Start Redis:**
   ```bash
   npm run infra:up
   ```
3. **Install dependencies & build frontend:**
   ```bash
   npm install
   npm run build:web
   ```
4. **Run the three services:**
   ```bash
   npm run dev:api     # http://localhost:4000
   npm run dev:web     # http://localhost:5173
   cd apps/ai-service && .venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```

---

## Full Docker Compose Stack

```bash
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d
```

| Service | Host Port | Notes |
|---|---|---|
| `opspilot-web` | `5173` | Nginx serving Vite production bundle |
| `opspilot-api` | `4000` | Mounts GitHub App `.pem` read-only |
| `opspilot-ai-service` | `8010` | Internal URL: `http://ai-service:8000` (avoids host port `8000` conflicts) |
| `opspilot-redis` | `6379` | BullMQ queues & health check |

Optional local Ollama profile: `--profile local-ai`.

---

## Verification, Testing & Utility Scripts

```bash
npm run build:web               # Production Vite build
npm run test:api                # Run all 13 API/security/HITL/SRE/MCP/workflow suites
npm run verify:live             # Live Atlas, Redis, GitHub App, Gemini & HMAC check
npm run verify:rag-queue        # Live BullMQ job round-trip & Atlas Vector Search check
npm run atlas:index             # Create/verify Atlas vector_index on knowledge_chunks
npm run webhook:tunnel          # Forward public GitHub HTTPS webhooks (see docs/GITHUB_WEBHOOK_TUNNEL.md)
npm run webhook:test            # Send signed invalid/valid/duplicate HMAC webhook smoke tests
node scripts/validate-env.js    # Verify .env.example required keys & zero real secrets
node scripts/security-audit.js  # Scan tracked git files for leaked secrets/.env/.pem
cd apps/ai-service && .venv\Scripts\python.exe -m pytest -v
cd apps/ai-service && .venv\Scripts\python.exe evals\run_evals.py --fail-below 0.9 --out ..\..\docs\eval-report-v1.json
```

---

## Latest Verified Evidence

| Check | Status | Details |
|---|---|---|
| `node scripts/validate-env.js` | **PASS** | `31` keys, all `8` required present, zero real secrets |
| `node scripts/security-audit.js` | **PASS** | `181` tracked files checked, zero hardcoded secrets |
| `evals/run_evals.py --fail-below 0.9` | **PASS** | `overallScore: 1.0` (`routing`: `1.0`, `collaboration`: `1.0`, `hitl_safety`: `1.0`, `tenant_isolation`: `1.0`) |
| `apps/ai-service` `pytest -v` | **PASS** | `9` suites, `24/24` tests passed (`0` skipped) |
| `npm run test:api` | **PASS** | `13/13` suites, `26/26` tests passed (incl. atomic `[200, 409]` approve race & proactive SRE triage) |
| `npm run build:web` | **PASS** | `3,602` modules compiled cleanly (with `@assistant-ui/react@0.16.0`) |
| `npm run verify:live` | **PASS** | `6/6` (Atlas, `vector_index=READY`, Redis `PONG`, GitHub App Auth, Gemini `gemini-3.5-flash-lite`, local HMAC) |
| `npm run verify:rag-queue` | **PASS** | BullMQ live round-trip + Atlas `gemini-embedding-001` 768-dim cross-tenant isolation (`leakedHits=0`) |

---

## Honest Limitations & Planned Next Steps

- **Public GitHub webhook delivery:** Local HMAC verification passes; live GitHub → public tunnel delivery awaits configuring `SMEE_URL` / tunnel URL on the GitHub App settings (see `docs/GITHUB_WEBHOOK_TUNNEL.md`).
- **Playwright Browser E2E Suite:** `NOT_STARTED` — planned next layer to test dual-tab live approval sync in a real browser.
- **Full-Duplex Voice (Gemini Live API / WebRTC):** `NOT_STARTED` — documented in [`docs/VOICE_ARCHITECTURE.md`](docs/VOICE_ARCHITECTURE.md).
- **Gradual TypeScript Migration:** `NOT_STARTED` — intentionally deferred to protect the working JS/JSX stack.
- **Live Collector Tracing UI (Jaeger / Langfuse):** W3C `traceparent` propagation and secret-redacted spans are implemented; connecting an external collector/UI is optional for production.

---

## Documentation Index

- [`docs/ENGINEERING_EXCELLENCE_PLAN.md`](docs/ENGINEERING_EXCELLENCE_PLAN.md) — Current feature status matrix & evidence
- [`docs/FINAL_COMPLETION_ROADMAP.md`](docs/FINAL_COMPLETION_ROADMAP.md) — Phases 8–15 roadmap
- [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) — Detailed implementation tracker
- [`docs/INTEGRATION_VERIFICATION.md`](docs/INTEGRATION_VERIFICATION.md) — Live external integration evidence
- [`docs/AI_EVALUATION_FRAMEWORK.md`](docs/AI_EVALUATION_FRAMEWORK.md) — Golden dataset & CI gate
- [`docs/eval-report-v1.json`](docs/eval-report-v1.json) — Committed evaluation benchmark output
- [`docs/OBSERVABILITY_ARCHITECTURE.md`](docs/OBSERVABILITY_ARCHITECTURE.md) — W3C tracing & Prometheus metrics
- [`docs/LANGGRAPH_DURABILITY.md`](docs/LANGGRAPH_DURABILITY.md) — MongoDB checkpointer & HITL resume
- [`docs/JARVIS_PROACTIVE_AUTOMATION.md`](docs/JARVIS_PROACTIVE_AUTOMATION.md) — Proactive alert triage & live sandbox stream
- [`docs/MEMORY_ARCHITECTURE.md`](docs/MEMORY_ARCHITECTURE.md) — Semantic, episodic & procedural memory
- [`docs/VOICE_ARCHITECTURE.md`](docs/VOICE_ARCHITECTURE.md) — Planned Gemini Live voice architecture
- [`docs/SECURITY_VALIDATION.md`](docs/SECURITY_VALIDATION.md) — Security controls & audit checklist
- [`docs/PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md) — Release readiness checklist
- [`docs/GITHUB_WEBHOOK_TUNNEL.md`](docs/GITHUB_WEBHOOK_TUNNEL.md) — Live webhook forwarding guide
- [`docs/production-deployment.md`](docs/production-deployment.md) — Production deployment runbook
- [`DEVELOPMENT_LOG.md`](DEVELOPMENT_LOG.md) — Chronological engineering log
