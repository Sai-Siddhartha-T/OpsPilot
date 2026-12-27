<div align="center">

# OpsPilot

**Your engineering organization, connected.**

*Plan delivery, inspect repositories, coordinate AI specialists, review proposed work, and follow operational changes from one live workspace.*

<p>
  <a href="#live-video-showcase">Live Demo</a> ·
  <a href="#visual-product-tour">Screenshots</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#recent-developments">Recent Developments</a> ·
  <a href="#how-actions-move-through-opspilot">Action Reviews</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#verification-snapshot">Evidence</a> ·
  <a href="#documentation">Docs</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Frontend-React_18_%2B_Vite-0EA5E9?style=for-the-badge&logo=react&logoColor=white" alt="React 18 + Vite" />
  <img src="https://img.shields.io/badge/API-Node.js_20%2B_%2F_Express-10B981?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20+ / Express" />
  <img src="https://img.shields.io/badge/AI_Plane-Python_3.12_%2F_FastAPI-6366F1?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.12 / FastAPI" />
  <img src="https://img.shields.io/badge/Database-MongoDB_Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB Atlas" />
  <img src="https://img.shields.io/badge/Realtime-Redis_7_%2B_Socket.IO-DC382D?style=for-the-badge&logo=redis&logoColor=white" alt="Redis 7 + Socket.IO" />
  <img src="https://img.shields.io/badge/Runtime-Docker_Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker Compose" />
</p>

<br />

![OpsPilot Enterprise Command Center](docs/assets/overview.png)

</div>

---

## One workspace for engineering work

OpsPilot embeds a governed multi-agent operating plane directly inside the engineering control plane that owns your projects, sprints, incidents, repositories, audit trails, and approval gates.

| Audience | Workspace | Primary Use |
| --- | --- | --- |
| **Engineering Leaders** | [Command Center](http://localhost:5173/) · [Analytics](http://localhost:5173/analytics) · [Forecasts (ML)](http://localhost:5173/predictions) | Monitor delivery velocity, risk posture, and operational health |
| **Delivery Teams** | [Projects](http://localhost:5173/projects) · [Kanban Board](http://localhost:5173/board) · [Sprints](http://localhost:5173/sprints) · [Bugs & Issues](http://localhost:5173/issues) | Plan sprints, manage Kanban workflows, and track live updates |
| **Developers** | [GitHub Intel](http://localhost:5173/github) · [Dev Workforce](http://localhost:5173/coder) · [Engineering Evidence](http://localhost:5173/engineering-evidence) | Inspect repositories, review AI coding sessions, and verify check results |
| **Operations & SRE** | [Incidents](http://localhost:5173/incidents) · [Services & SLOs](http://localhost:5173/services) · [Trace Explorer](http://localhost:5173/traces) · [System Status](http://localhost:5173/status) | Triage incidents, track SLOs, inspect W3C traces, and monitor runtime health |
| **Reviewers & administrators** | [AI Approvals](http://localhost:5173/approvals) · [Audit Logs](http://localhost:5173/audit) · [Enterprise](http://localhost:5173/enterprise) | Review proposed changes, follow action history, and manage organization settings |

### What a working flow looks like

1. **Start with delivery context.** Open a project, sprint, or issue and review linked repository and operational activity.
2. **Ask JARVIS to investigate.** Use the command drawer to query workspace tools, summarize current state, or open the relevant view. Gemini Live voice is available when configured.
3. **Review proposed work.** Consequential actions appear in Approvals with their request details so a person can decide what happens next.
4. **Follow execution.** Inspect coding sessions, recorded checks, approval outcomes, and operational traces in the same workspace.

Changes appear in connected views through realtime events and query updates, so teams can follow work without repeatedly refreshing pages.

---

## Live video showcase

Watch a full **real-time `1280×800` screen recording** captured directly against the live Docker Compose stack (`http://localhost:5173`, `0` console errors, `0` failed requests) demonstrating JARVIS creating a project, sprint, task, bug, incident, and release, analyzing live operational risks, navigating the Kanban board with **zero manual refresh**, and touring Agent Monitor, Trace Explorer, Workflows, AI Approvals, Security, Enterprise, Services & SLOs, and System Status:

<p align="center">
  <video src="docs/assets/opspilot-capabilities-showcase.webm" controls muted playsinline width="100%">
    <a href="docs/assets/opspilot-capabilities-showcase.webm">Watch OpsPilot Full Capabilities Showcase (WebM, 8.53 MB)</a>
  </video>
</p>

> - **Full Capabilities Showcase (new):** [docs/assets/opspilot-capabilities-showcase.webm](docs/assets/opspilot-capabilities-showcase.webm) (`8.53 MB`, `1280×800` live Chrome capture)
> - **Zero-Refresh JARVIS Workflow Demo (existing):** [docs/assets/opspilot-workflow-demo.mp4](docs/assets/opspilot-workflow-demo.mp4) (`5.68 MB`)

---

## Visual product tour

All screenshots below are captured directly from the live local Docker deployment at `http://localhost:5173` (`0` console errors, `0` failed HTTP ≥ 400 requests).

### 1. Autonomous Command Center & Live Kanban Sync

| JARVIS Live Command Execution (`/`) | Zero-Refresh Kanban Board + Navigation (`/board`) |
| :---: | :---: |
| ![JARVIS Command Center executing live actions](docs/assets/command-center-jarvis.png) | ![Kanban board updated dynamically by JARVIS](docs/assets/kanban-live-drawer.png) |

| Projects & Workspaces (`/projects`) | Sprints (`/sprints`) |
| :---: | :---: |
| ![Projects and Workspaces](docs/assets/projects.png) | ![Sprints view](docs/assets/sprints.png) |

### 2. Multi-Agent Intelligence, Traces & Workflows

| Multi-Agent Workforce Monitor (`/agents`) | Distributed Trace Explorer (`/traces`) |
| :---: | :---: |
| ![Agent Monitor LangGraph topology](docs/assets/agent-monitor.png) | ![Trace Explorer](docs/assets/trace-explorer.png) |

| Workflow Automation Studio (`/workflows`) | GitHub Intelligence (`/github`) |
| :---: | :---: |
| ![Workflow Automation Studio](docs/assets/workflows.png) | ![GitHub Intelligence](docs/assets/github-intel.png) |

### 3. Autonomous Developer Workforce & Operations

| Workforce IDE (`/coder`) | Incidents & SRE (`/incidents`) |
| :---: | :---: |
| ![Developer Workforce IDE](docs/assets/dev-workforce-ide.png) | ![Incidents and SRE view](docs/assets/incidents.png) |

| Services & SLOs (`/services`) | System Status (`/status`) |
| :---: | :---: |
| ![Services and SLOs](docs/assets/services-slo.png) | ![System Status](docs/assets/system-status.png) |

### 4. Governance, Security & Enterprise Controls

| AI Approvals Queue (`/approvals`) | Security Center (`/security`) |
| :---: | :---: |
| ![AI Approvals HITL Queue](docs/assets/approvals.png) | ![Security Center](docs/assets/security.png) |

| Enterprise Intelligence & FinOps (`/enterprise`) | Clean Kanban Board (`/board`) |
| :---: | :---: |
| ![Enterprise Intelligence FinOps and Governance](docs/assets/enterprise.png) | ![Clean Kanban Board](docs/assets/kanban-board.png) |

---

## Complete tech stack

<div align="center">

<p>
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/react/react-original.svg" width="42" height="42" alt="React" title="React 18" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/vitejs/vitejs-original.svg" width="42" height="42" alt="Vite" title="Vite 6" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/tailwindcss/tailwindcss-original.svg" width="42" height="42" alt="Tailwind CSS" title="Tailwind CSS" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/javascript/javascript-original.svg" width="42" height="42" alt="JavaScript" title="JavaScript (ES Modules)" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/nodejs/nodejs-original.svg" width="42" height="42" alt="Node.js" title="Node.js 20+" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/express/express-original.svg" width="42" height="42" alt="Express" title="Express" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/python/python-original.svg" width="42" height="42" alt="Python" title="Python 3.12" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/fastapi/fastapi-original.svg" width="42" height="42" alt="FastAPI" title="FastAPI" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/mongodb/mongodb-original.svg" width="42" height="42" alt="MongoDB" title="MongoDB Atlas & Mongoose" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/redis/redis-original.svg" width="42" height="42" alt="Redis" title="Redis 7 (BullMQ + Socket.IO Adapter)" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/socketio/socketio-original.svg" width="42" height="42" alt="Socket.IO" title="Socket.IO" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/docker/docker-original.svg" width="42" height="42" alt="Docker" title="Docker & Docker Compose" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/nginx/nginx-original.svg" width="42" height="42" alt="Nginx" title="Nginx" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/prometheus/prometheus-original.svg" width="42" height="42" alt="Prometheus" title="Prometheus" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/playwright/playwright-original.svg" width="42" height="42" alt="Playwright" title="Playwright E2E" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/vitest/vitest-original.svg" width="42" height="42" alt="Vitest" title="Vitest" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/pytest/pytest-original.svg" width="42" height="42" alt="Pytest" title="Pytest" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/githubactions/githubactions-original.svg" width="42" height="42" alt="GitHub Actions" title="GitHub Actions CI" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/numpy/numpy-original.svg" width="42" height="42" alt="NumPy" title="NumPy" />
  &nbsp;&nbsp;
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/google/google-original.svg" width="42" height="42" alt="Google Gemini" title="Google Gemini & Gemini Live" />
</p>

</div>

| Layer | Technologies |
| --- | --- |
| **Frontend Workspace (`apps/web`)** | React 18 · Vite 6 · Tailwind CSS · Zustand · TanStack Query v5 · Framer Motion · React Router v7 · `@dnd-kit` · Recharts · React Flow (`@xyflow/react`) · Radix UI · `cmdk` · `@assistant-ui/react` · `socket.io-client` |
| **Control Plane API (`apps/api`)** | Node.js 20+ (ESM) · Express · MongoDB Atlas & Mongoose · Redis 7 · Socket.IO (Redis pub/sub adapter) · BullMQ · Zod · JWT & Rotating Refresh Cookies · Helmet · Rate Limiting |
| **AI & ML Plane (`apps/ai-service`)** | Python 3.12 · FastAPI · LangGraph (8 specialists + synthesizer + `coder_graph`) · Google Gemini (`gemini-3.5-flash-lite`, Gemini 3, `gemini-4-hydrogen`, `gemini-live-1` `v1beta`) · OpenAI / Anthropic / Ollama adapters · Atlas `$vectorSearch` · NumPy · Pydantic · `httpx` |
| **Sandbox Worker (`apps/sandbox-worker`)** | Zero-dependency Node.js ESM (`UID 1001`) · Non-root, read-only rootfs · `cap_drop: [ALL]` · `no-new-privileges:true` · HMAC-signed claim/lease/completion envelopes · Git |
| **Integrations & Protocols** | GitHub App OAuth & Raw-Body HMAC Webhooks · Model Context Protocol (**MCP JSON-RPC 2.0**) · OIDC SSO (PKCE / RS256) · SCIM 2.0 Users & Groups · W3C `traceparent` Distributed Tracing |
| **Observability, Testing & CI** | Docker & Docker Compose · Nginx · Prometheus `/metrics` · GitHub Actions CI · Vitest · Pytest · Playwright Chromium E2E · `node --test` |

---

## Architecture

```mermaid
flowchart LR
    U[Engineering Teams] --> W["React 18 Workspace (apps/web)"]
    W <--> A["Express API & Socket.IO (apps/api)"]
    A <--> P["FastAPI & LangGraph (apps/ai-service)"]
    A <--> M[("MongoDB Atlas")]
    A <--> R[("Redis 7 (BullMQ + Socket Adapter)")]
    P <--> L["Gemini 3 / 4-Hydrogen · OpenAI · Anthropic · Ollama"]
    A --> G["GitHub App & Signed Webhooks"]
    A --> O["Prometheus & W3C Trace Explorer"]
    S["Isolated Sandbox Worker (apps/sandbox-worker)"] <-->|"HMAC Lease + Nonce"| A
```

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| **Workspace** | `apps/web` · React 18, Vite, TanStack Query, Zustand, Framer Motion | 22+ sidebar views, live `Cmd/Ctrl+J` JARVIS drawer, `AudioWorklet` voice, approvals & evidence UI |
| **Control Plane** | `apps/api` · Express, Mongoose, Socket.IO, BullMQ | Domain APIs, 14 model modules, 58-tool canonical dispatcher, RBAC/HITL authority, MCP JSON-RPC 2.0 |
| **AI Plane** | `apps/ai-service` · Python 3.12, FastAPI, LangGraph | 8-specialist supervisor routing, structured synthesis, semantic memory, RAG, ML pipeline, eval harnesses |
| **Sandbox Worker** | `apps/sandbox-worker` · Zero-dep Node.js ESM (`UID 1001`) | Non-root, read-only rootfs, `cap_drop: [ALL]` worker executing repo `package.json` checks with signed envelopes |
| **Shared Contracts** | `packages/shared` · Pure JavaScript + Zod | Shared events, 7-role × 23-permission RBAC matrix, and validation schemas |
| **Infrastructure** | `infra/docker` · Docker Compose | Local full stack (`web`, `api`, `ai-service`, `redis`, `prometheus`) + optional `sandbox` / `observability` profiles |

---

## Capabilities (implemented features)

### 1. Command Center & Delivery Management
- **22+ routed sidebar views** unified under the Enterprise Obsidian UI with `Cmd/Ctrl+K` Command Palette and non-overlapping `Cmd/Ctrl+J` JARVIS drawer (`--jarvis-offset` layout sync).
- **Projects & Workspaces (`/projects`):** Multi-tenant org/workspace hierarchy, atomic issue keys (`PROJ-N`) validated before `$inc`, cascade comment deletion, and live project switching.
- **Kanban Board (`/board`):** Drag-and-drop `@dnd-kit` board synced live via Socket.IO (`entity:mutated` + TanStack Query invalidation) with zero manual refresh.
- **Sprints & Backlog (`/sprints`), Bugs & Issues (`/issues`), Releases (`/releases`):** Full lifecycle management including uppercase/lowercase incident severity normalization (`SEV2` → `sev2`), draft release metadata tracking, and cross-module linkage.

### 2. JARVIS Autonomous Command Center (Text + Live Voice + MCP)
- **58 canonical governed tools** across **23 categories** in `apps/api/src/jarvis/toolRegistry.js` ([JSON inventory](docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json)).
- **Text & voice execution parity:** Full-duplex **Gemini Live `v1beta`** (`AudioWorklet` 16 kHz PCM16 in / 24 kHz out) using single-use ephemeral tokens (`POST /api/v1/voice/session`, API keys never leave server) with **57/58** canonical tools aligned (`workitem.create` intentionally stays HITL-only via `propose_action`).
- **Model Context Protocol (MCP JSON-RPC 2.0):** `POST /api/v1/mcp` exposes 9 RBAC-filtered tool aliases dispatching through the exact same `dispatchTool` authority.
- **Evidence-backed answers & controlled navigation:** Every internal OpsPilot fact cites real `_Evidence:_` execution IDs; longest-first word-boundary aliases navigate exact sidebar order (`/coder` for Dev Workforce, `/team` only for Team & RBAC).
- **Deterministic multi-step workflows:** `sprint.analyze_workload`, `github.diagnose_ci`, `release.assess_readiness`, and `ops.analyze_risks`.

### 3. Multi-Agent LangGraph Orchestration & Observability
- **8 specialized LangGraph agents** (Engineering Manager, Developer, Code Review, QA, DevOps, SRE, Security, Documentation) coordinated by a supervisor router + **`synthesizer_node`** retaining disagreements and evidence gaps.
- **Durable checkpointing & semantic memory:** Async MongoDB checkpointer with eager `ping()` fallback to `MemorySaver()`; workspace-isolated memory with optional embedding retrieval and normalized summary deduplication.
- **Agent Monitor (`/agents`) & Trace Explorer (`/traces`):** Live React Flow orchestration topology, latency/token/cost telemetry, and W3C `traceparent` spans with recursive secret redaction (preserving `totalTokens`/`promptTokens`).

### 4. GitHub Intelligence, Dev Workforce & Engineering Evidence
- **GitHub Intelligence (`/github`):** Self-service GitHub App OAuth, multi-tenant repo/PR/commit sync, raw-body HMAC SHA-256 webhook receiver, `E11000` concurrent replay deduplication, and BullMQ retries.
- **Autonomous Dev Workforce IDE (`/coder`):** 4-pane IDE with bounded `planner ↔ tool_node` agent loop, Gemini 3 / `gemini-4-hydrogen` allowlist + automatic `404`/`429`/`5xx` fallback, deterministic **SOC 2 CC6.8** secret/path policy gate, empty-repo `main` auto-bootstrap, and HITL-gated Draft PRs.
- **Isolated Sandbox Worker (`apps/sandbox-worker`):** Non-root (`1001:1001`), read-only rootfs, `cap_drop: [ALL]` worker executing configured repo `package.json` `test`/`lint`/`build` scripts (missing scripts fail honestly with `exitCode: 127`) with HMAC-signed completion envelopes, replay protection (`409`), and `[REDACTED]` output sanitization.
- **Engineering Evidence (`/engineering-evidence`):** Organization-scoped dashboard filtering coding sessions by date, repository, and outcome, surfacing commit references, check results, approval states, and explicit unverified/incomplete states.

### 5. Company Brain (RAG), Predictive ML & Analytics
- **Company Brain (`/brain`):** Priority-delimiter chunker (`\n````, `\n#`, `\n\n`, `\n`, `. `, ` `) with word-boundary overlap snap, batched Gemini embeddings (`<=100`), and tenant-scoped Atlas `$vectorSearch` with regex-escaped keyword fallback.
- **Forecasts (ML) (`/predictions`) & Analytics (`/analytics`):** OLS sprint velocity forecast with LOOCV & Student's `t` 90% prediction intervals, z-score + `1.25× mean` workload imbalance detection (`F1: 1.0`), defect clustering, and weighted release risk scoring (`accuracy: 1.0`).

### 6. Operations, SRE, Workflow Studio & Governance
- **Incidents (`/incidents`), Services & SLOs (`/services`), System Status (`/status`):** Service catalog, SLO tracking, alert deduplication, Prometheus `/metrics`, live readiness probes, and honest policy-only sandbox reporting.
- **Workflow Automation Studio (`/workflows`):** Visual node-based workflows with durable human-approval pause/resume gates.
- **AI Approvals (`/approvals`), Team & RBAC (`/team`), Audit Logs (`/audit`), Security (`/security`), Enterprise (`/enterprise`):**
  - 7-role × 23-permission RBAC matrix with R0–R4 risk classification, canonical SHA-256 `payloadHash`, atomic CAS (`1×200, 9×409`), and immutable audit logging.
  - OIDC SSO (PKCE / RS256 / `email_verified` guard), SCIM 2.0 Users & Groups lifecycle with org-scoped deprovisioning, FinOps cost attribution, consent-gated Meeting Intelligence, and scoped API keys.
  - Reusable resilience primitives (`apps/api/src/utils/resilience.js`: exponential backoff with jitter, timeout guards, `CircuitBreaker`).
  - Zero host Docker socket mount (`/var/run/docker.sock` unmounted in `opspilot-api` and `opspilot-sandbox-worker`).

---

## How actions move through OpsPilot

```mermaid
flowchart LR
    Q[Ask JARVIS] --> C[Context from workspace tools]
    C --> P{Action proposed?}
    P -- No --> R[Read or navigate]
    P -- Yes --> H[Review in AI Approvals]
    H -->|Approve| E[Execute and record outcome]
    H -->|Reject| X[Record decision]
    E --> L[Live workspace and audit history]
    X --> L
```

JARVIS can answer questions and navigate product views directly. When a request proposes a consequential change, reviewers can inspect the request in [AI Approvals](http://localhost:5173/approvals), choose an outcome, and follow resulting activity in the workspace and audit views.

---

## Recent developments

| Product area | What shipped | Evidence |
| --- | --- | --- |
| Engineering Evidence | Filter sessions by date, repository, and outcome. See commits, recorded checks, and approval state. | Dashboard verified in the local app |
| Repository checks | Run configured npm scripts from a local Git checkout and retain their actual results. | Worker unit checks passed locally |
| JARVIS collaboration | Add specialist findings and structured summaries with disagreements and evidence gaps. | Targeted Python tests passed |
| Tool execution | Repeated matching requests reuse a persisted execution reservation. | 100 concurrent requests exercised the same key |
| Engineering evaluation | Run a local suite of 100 acceptance fixtures across 20 behavior topics. | Reference set passed 100/100; unchanged baseline passed 0/20 |

The reference suite uses built-in answers to validate its fixtures. It does not measure autonomous agent success on customer repositories.

### Latest CI fixes & test status

Both prior CI failures in `node-build-and-test` have been resolved and verified locally:
1. **`sandbox.worker.e2e.test.js` (`exitCode: 127`):** Added a real `package.json` (`"scripts": { "test": "node --test" }`) to the disposable test Git repo.
2. **`jarvis.foundation.test.js:111` (`deduplicated: false`):** Added `ensureToolExecutionIndexes()` in `apps/api/src/jarvis/toolDispatcher.js` + `await ToolExecution.init()` in test `beforeAll` to eliminate the fresh-DB `autoIndex` race.
3. **Full local API verification:** **`40/40` test files (`112/112` tests) passed** in `67.81s`. *(Note: the Redis adapter unit test logs `ECONNREFUSED 127.0.0.1:6379` when Redis is absent in CI and falls back gracefully.)*

---

## Quick start

### Prerequisites
- Node.js `>= 20.0.0`, npm `>= 10.0.0`
- Python `3.12` (recommended venv at `apps/ai-service/.venv`)
- Docker Desktop for the Compose runtime
- MongoDB Atlas URI (or local MongoDB) and model-provider credentials for the features you enable

### Docker Compose (Full Stack)

```powershell
# Windows PowerShell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

```bash
# macOS / Linux
test -f .env || cp .env.example .env

# Start core full stack
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d

# Optional: build the isolated sandbox worker profile
docker compose -f infra/docker/docker-compose.yml --profile sandbox build sandbox-worker
```

| Service | Local Address | Health Check |
| --- | --- | --- |
| **Web workspace** | http://localhost:5173 | `/` (`HTTP 200`) |
| **API control plane** | http://localhost:4000 | `/health`, `/ready`, `/metrics` |
| **AI service** | http://localhost:8010 | `/health`, `/ready` |
| **Redis 7** | `localhost:6379` | `redis-cli ping` |
| **Prometheus** | http://localhost:9091 | `/-/ready` |

### Local Development

```bash
npm ci
python -m venv apps/ai-service/.venv
apps/ai-service/.venv/Scripts/python.exe -m pip install -r apps/ai-service/requirements-dev.txt
docker compose -f infra/docker/docker-compose.yml up -d redis

npm run dev:api   # Express + Socket.IO (:4000)
npm run dev:web   # Vite dev server (:5173)
```

Start the AI service from `apps/ai-service`:

```powershell
.venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
```

---

## Verification snapshot

| Check | Latest recorded result |
| --- | --- |
| Full API suite (`npm run test:api`) | **40/40 test files passed (112/112 tests)** in `67.81s` (after fixing `sandbox.worker.e2e.test.js` `package.json` & `ToolExecution` index init) |
| Reliability benchmarks (`reliability.benchmark.test.js`) | 10-way HITL race **`1×200, 9×409`** (`p95: 263.65ms`) · 10-way webhook storm **`1` persisted** (`p95: 144.42ms`) |
| Worker unit checks (`npm run test:worker`) | 2 passed locally |
| Python AI service suite (`pytest`) | **63/63 passed** (`16.26s`) |
| Multi-agent benchmark (`run_multi_agent_benchmarks.py`) | **`overallScore: 0.9417`** (`tenantIsolationRate: 1.0`, `hitlF1: 1.0`, `injection block: 1.0`) |
| ML evaluation suite (`run_ml_evals.py`) | **`overallScore: 1.0`** (`MAE: 0.92`, `R²: 0.8518`, `workloadF1: 1.0`, `releaseRisk: 1.0`) |
| Web production build (`npm run build:web`) | Passed with zero chunk-size warnings |
| Playwright Chromium E2E (`npm run test:e2e`) | **7/7 passed** |
| Security & secret audit (`scripts/security-audit.js`) | **389 tracked files clean** |
| Engineering reference fixtures | 100/100 reference cases · unchanged baseline 0/20 |

Run focused checks from the repository root.

```bash
npm run test:api -- src/engineeringEvidence.test.js src/toolExecution.reliability.test.js
npm run test:worker
npm run build:web
npm run eval:engineering:reference
```

For the AI service, run `python -m pytest -v tests/test_memory_relevance.py tests/test_collaboration_summary.py` from `apps/ai-service` using the project virtual environment.

---

## Documentation

| Resource | Purpose |
| --- | --- |
| [Engineering evidence](docs/ENGINEERING_EVIDENCE.md) | Dashboard metrics, worker setup and evaluation commands |
| [4-pillar benchmark report](docs/IMPROVEMENTS_BENCHMARK_REPORT.md) | Measured sandbox, multi-agent, concurrency and ML benchmarks |
| [22-section JARVIS acceptance report](docs/JARVIS_22_SECTION_ACCEPTANCE_REPORT.md) | Live 22-section acceptance matrix, Workflows A–F & defects fixed |
| [22-section baseline](docs/JARVIS_22_SECTION_BASELINE.md) | Environment discovery & route-to-tool baseline |
| [Canonical tool inventory](docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json) | Machine-readable inventory of all 58 JARVIS tools |
| [Implementation status](docs/IMPLEMENTATION_STATUS.md) | Module-level implementation inventory |
| [AI evaluation framework](docs/AI_EVALUATION_FRAMEWORK.md) | Evaluation datasets and workflows |
| [Memory architecture](docs/MEMORY_ARCHITECTURE.md) | Agent memory design |
| [LangGraph durability](docs/LANGGRAPH_DURABILITY.md) | Checkpointing and workflow continuity |
| [Observability architecture](docs/OBSERVABILITY_ARCHITECTURE.md) | Tracing and metrics |
| [Gemini Live voice](docs/GEMINI_LIVE_VOICE.md) | Voice integration overview |
| [Playwright E2E](docs/PLAYWRIGHT_E2E.md) | Browser E2E harness and fixtures |
| [Production deployment checklist](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md) | Deployment preparation |
| [Production runbook](docs/PRODUCTION_RUNBOOK.md) | Operational procedures |
| [Engineering conventions](AGENTS.md) | Repository development invariants |
| [Historical README](docs/README_HISTORY.md) | Earlier architecture detail and verification snapshots |
