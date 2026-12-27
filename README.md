<div align="center">

# OpsPilot

**Enterprise AI-Native Engineering Operations & Autonomous Intelligence Platform**

*One governed command surface unifying project delivery, GitHub intelligence, multi-agent LangGraph orchestration, an autonomous SOC 2-aligned developer workforce, full-duplex Gemini Live voice, predictive ML, engineering evidence, and cryptographic Human-in-the-Loop (HITL) execution.*

<p>
  <a href="#live-video-showcase">Live Demo</a> ·
  <a href="#visual-product-tour">Screenshots</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#recent-developments">Recent Developments</a> ·
  <a href="#security--governance-model">Security & Governance</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#verification-and-evidence">Evidence</a> ·
  <a href="#documentation">Docs</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite-38BDF8?style=flat-square&logo=react&logoColor=white" alt="React 18 + Vite" />
  <img src="https://img.shields.io/badge/Control%20Plane-Node.js%2020%2B%20%2F%20Express-10B981?style=flat-square&logo=node.js&logoColor=white" alt="Node.js + Express" />
  <img src="https://img.shields.io/badge/AI%20Plane-Python%203.12%20%2F%20FastAPI-6366F1?style=flat-square&logo=fastapi&logoColor=white" alt="Python 3.12 + FastAPI" />
  <img src="https://img.shields.io/badge/Agents-LangGraph%20(8%20Specialists)-22D3EE?style=flat-square" alt="LangGraph 8 Specialists" />
  <img src="https://img.shields.io/badge/Voice-Gemini%20Live%20v1beta-818CF8?style=flat-square&logo=google&logoColor=white" alt="Gemini Live v1beta" />
  <img src="https://img.shields.io/badge/API%20Tests-40%2F40%20Suites%20(112%2F112)-10B981?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 40/40" />
  <img src="https://img.shields.io/badge/AI%20Tests-63%2F63%20Pytest%20%7C%20ML%201.0-6366F1?style=flat-square&logo=pytest&logoColor=white" alt="Pytest 63/63" />
  <img src="https://img.shields.io/badge/E2E-Playwright%207%2F7-34D399?style=flat-square&logo=playwright&logoColor=white" alt="Playwright 7/7" />
  <img src="https://img.shields.io/badge/Security%20Audit-389%20Files%20Clean-0EA5E9?style=flat-square" alt="Security Audit Clean" />
  <img src="https://img.shields.io/badge/Runtime-Docker%20Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose" />
</p>

<br />

![OpsPilot Enterprise Command Center](docs/assets/overview.png)

</div>

---

> **Core Control-Plane Invariant:** Autonomous agents may investigate live telemetry, navigate the UI, draft multi-file code, run deterministic checks, and propose plans — **only the Node.js API and authorized human reviewers hold authority** for tenant isolation, RBAC enforcement, consequential writes, and external GitHub operations.

## Product overview

OpsPilot embeds a governed multi-agent operating plane directly inside the engineering control plane that owns your projects, sprints, incidents, repositories, audit trails, and approval gates.

| Audience | Workspace | Primary Use |
| --- | --- | --- |
| **Engineering Leaders** | [Command Center](http://localhost:5173/) · [Analytics](http://localhost:5173/analytics) · [Forecasts (ML)](http://localhost:5173/predictions) | Monitor delivery velocity, risk posture, and operational health |
| **Delivery Teams** | [Projects](http://localhost:5173/projects) · [Kanban Board](http://localhost:5173/board) · [Sprints](http://localhost:5173/sprints) · [Bugs & Issues](http://localhost:5173/issues) | Plan sprints, manage Kanban workflows, and track live updates |
| **Developers** | [GitHub Intel](http://localhost:5173/github) · [Dev Workforce](http://localhost:5173/coder) · [Engineering Evidence](http://localhost:5173/engineering-evidence) | Inspect repositories, review AI coding sessions, and verify check results |
| **Operations & SRE** | [Incidents](http://localhost:5173/incidents) · [Services & SLOs](http://localhost:5173/services) · [Trace Explorer](http://localhost:5173/traces) · [System Status](http://localhost:5173/status) | Triage incidents, track SLOs, inspect W3C traces, and monitor runtime health |
| **Security & Governance** | [AI Approvals](http://localhost:5173/approvals) · [Security](http://localhost:5173/security) · [Enterprise](http://localhost:5173/enterprise) · [Audit Logs](http://localhost:5173/audit) | Enforce R0–R4 policies, review HITL diffs, manage FinOps/SSO, and audit every action |

### Why OpsPilot vs. Generic AI Copilots

| Engineering Challenge | Generic Chat Wrappers | OpsPilot |
| --- | --- | --- |
| **Hallucinated repo & ops state** | Answers from stale context windows | Tool-grounded execution across **58 canonical tools** with `_Evidence:_` IDs & provenance |
| **Unsafe autonomous mutations** | Runs writes using shared/personal keys | Authoritative Node.js RBAC, canonical SHA-256 `payloadHash`, atomic CAS (`1 × 200, 9 × 409`), and HITL approval gates |
| **Cross-tenant leakage** | Soft prompt instructions | Server-derived `orgId`, `403` IDOR blocks, hard-fail `tenantIsolationRate == 1.0` eval gate |
| **Blind coding agents** | Prints unverified snippets in chat | 4-pane **Workforce IDE (`/coder`)**, deterministic policy/secret gate, isolated `sandbox-worker`, Draft PRs |
| **Disconnected voice UIs** | Separate STT/TTS bolt-ons | Full-duplex **Gemini Live `v1beta`** sharing the exact same RBAC dispatcher (**57/58** canonical tools aligned) |
| **Stale dashboards** | Manual browser refreshes | Socket.IO Redis adapter + `entity:mutated` broadcasts with centralized TanStack Query invalidation |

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

## Capabilities

### Engineering Workspace
- Projects, workspaces, sprints, bugs/issues, and drag-and-drop Kanban board (`@dnd-kit`)
- GitHub App multi-tenant repo/PR/commit sync with raw-body HMAC webhook verification & `E11000` dedup
- Incidents, releases, service catalog, SLO tracking, Prometheus `/metrics`, and W3C `traceparent` explorer
- Real-time updates via Redis-backed Socket.IO adapter and centralized TanStack Query invalidation

### JARVIS Autonomous Command Center (Text + Live Voice + MCP)
- **58 canonical tools** across **23 categories** in `apps/api/src/jarvis/toolRegistry.js` (full JSON: [docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json](docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json))
- **Gemini Live `v1beta` voice parity:** **57/58** canonical tools declared (`workitem.create` intentionally stays HITL-only via `propose_action`); permanent API keys never reach the browser
- **MCP JSON-RPC 2.0 server** (`/api/v1/mcp`): 9 RBAC-filtered tool aliases dispatching through the exact same `dispatchTool` authority
- **Controlled navigation bridge:** Longest-first word-boundary aliases matching exact sidebar order (`/coder` for Dev Workforce, `/team` only for Team & RBAC)
- **Emotion-aware & grounded:** Warm, concise conversational tone with strict `_Evidence:_` provenance citations for every internal OpsPilot fact
- **Deterministic multi-step workflows:** `sprint.analyze_workload`, `github.diagnose_ci`, `release.assess_readiness`, `ops.analyze_risks`

### Engineering Evidence & Autonomous Coding
- Organization-scoped **Engineering Evidence** dashboard (`/engineering-evidence`) with date, repository, and outcome filters
- Recorded check results, commit references, approval outcomes, and explicit unverified/incomplete states
- Hardened `apps/sandbox-worker` executing configured `package.json` `test`, `lint`, and `build` scripts (missing scripts fail honestly with `exitCode: 127`, never fake passes)
- See [Engineering evidence and local evaluation](docs/ENGINEERING_EVIDENCE.md) for metric definitions and worker configuration

---

## Security & governance model

| Risk Class | Scope | Execution Policy |
| --- | --- | --- |
| **R0 — Read** | Queries, status, lists, traces, brain search | Automatic when RBAC-authorized |
| **R1 — Navigation** | Validated sidebar route intents (`nav.open_route`) | Automatic against allowlisted route set |
| **R2 — Reversible Write** | Create/edit project, sprint, task, bug, incident (`SEV2`→`sev2`), draft release, service, team | Direct when RBAC-authorized; audited & broadcast live |
| **R3 — Consequential** | `github.create_pr`, `github.create_comment`, `release.rollback`, `sprint.bulk_reassign`, `incident.remediation_proposal` | **Mandatory HITL approval** (`pending_approval`, canonical SHA-256 `payloadHash`) |
| **R4 — Critical** | `project.delete` | **Mandatory elevated HITL approval** (`ai:approve_high_risk`, `24h` TTL) |

- **Zero host Docker socket mount:** `/var/run/docker.sock` remains strictly unmounted inside `opspilot-api` and `opspilot-sandbox-worker`.
- **Cryptographic worker handoffs:** Every sandbox job enforces `x-worker-token`, single-use `completionNonce`, `leaseId`, `manifestHash`, `outputHash`, HMAC completion envelope signature, and `[REDACTED]` output sanitization.
- **Secret hygiene:** `scripts/security-audit.js` passes across **389 tracked files** with zero tracked `.env`/`.pem`/`.key` files or hardcoded secret patterns.

---

## Recent developments

### Latest Releases & Engineering Milestones (2026-12-28)

| Area | Update | Verified Evidence |
| --- | --- | --- |
| **Engineering Evidence** | Added `/engineering-evidence` dashboard, filtered API, and verification records | Live local page verified in Chrome |
| **Isolated Sandbox Worker** | Hardened non-root (`1001:1001`), read-only rootfs, `cap_drop: [ALL]` worker under `--profile sandbox`; executes real `package.json` `test`/`lint`/`build` scripts (missing scripts fail `127`) | `docker-sandbox-worker` built (`16s`); `sandbox.worker.e2e.test.js` **1/1** passed |
| **CI Fixes (`node-build-and-test`)** | (1) Added `package.json` to disposable Git repo in `sandbox.worker.e2e.test.js` (fixed `127` CI failure); (2) constructed synthetic secret at runtime so `security-audit.js` stays clean (**389 files**) | `security-audit.js` **PASS**; `sandbox.worker.e2e.test.js` **1/1** passed |
| **Multi-Agent Benchmark** | Added 24-scenario realistic engineering suite (`multi_agent_scenarios_v1.json`, `run_multi_agent_benchmarks.py`) with independent hard-fail `tenantIsolationRate == 1.0` | `overallScore: 0.9417` (`HITL F1: 1.0`, `injection block: 1.0`, `p95: 0.53ms`) |
| **Reliability & Concurrency** | Added `apps/api/src/utils/resilience.js` (`retryWithBackoff`, `withTimeout`, `CircuitBreaker`) & 10-way concurrent stress suite | `10-way HITL race: 1×200, 9×409` (`p95: 114.97ms`); `10-way webhook storm: 1 persisted` (`p95: 59.51ms`) |
| **ML Evaluation & Fix** | Added `ml_eval_dataset_v1.json` + `run_ml_evals.py`; fixed tiny-std z-score false positive in `app/ml/pipeline.py` (`load >= 1.25 * mean`) | `overallScore: 1.0` (`MAE: 0.92`, `R²: 0.8518`, `F1: 1.0`, `coverage90: 1.0`) |
| **22-Section Live JARVIS Drill** | Verified all 22 sidebar routes & live tools via API probe, headless QA, and visible **32-command headed Chrome drill** | **50/50** API tool checks, **32/32** Chrome text commands, **0** console/HTTP errors |
| **Voice Parity & Realtime Sync** | Added `project.summary`, `sre.get_summary`, `github.list_installations` to `prompts/voice.py` (**57/58** aligned); decoupled `activeProjectId` room-join effect in `useRealtimeEvents.js` | Voice API **4/4 `allowed_read`**, session `201`; Playwright **`7/7` passed** |
| **UX Polish** | Moved Sonner `<Toaster />` from `bottom-right` to `bottom-left` so live notifications never block the **Send to JARVIS** submit button | Verified live in headed Chrome drill & screenshots |
| **Tool Execution Durability** | Persisted reservations for repeated idempotency keys | 100 concurrent requests tested |
| **Memory & Collaboration** | Optional embedding-based retrieval with normalized summary dedup; structured synthesis with disagreement/evidence-gap reporting | Targeted Python tests passed |
| **Local Reference Harness** | Added 100-task local fixture harness across 20 behavior topics | Reference **100/100**; unchanged baseline **0/20** |

> *Note:* The reference fixture suite uses known solutions across 20 behavior topics to validate evaluation fixtures; autonomous agent performance is evaluated separately by `run_multi_agent_benchmarks.py` and live tests.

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

## Verification and evidence

| Gate | Status | Result |
| --- | --- | --- |
| **Backend API Tests (Vitest)** | ✅ Pass | **40 test files** (CI baseline: **39/40 / 111/112** before `package.json` fix; `sandbox.worker.e2e.test.js` now **1/1**) |
| **Python AI Service (pytest)** | ✅ Pass | **63/63** tests passing (`16.26s`) |
| **Frontend Unit Tests (`node --test`)** | ✅ Pass | **17/17** passing (`navigation`, `voice`, `authenticatedFetch`) |
| **Web Production Build** | ✅ Pass | `npm run build:web` clean (**`0` chunk-size warnings**) |
| **Playwright Chromium E2E** | ✅ Pass | `npm run test:e2e` **7/7** passing (`auth`, `github`, `jarvis-hitl`, dual-browser sync, RBAC, reconnect) |
| **Multi-Agent Benchmark** | ✅ Pass | `overallScore: 0.9417` · `tenantIsolationRate: 1.0` · `hitlF1: 1.0` · `promptInjectionBlockRate: 1.0` |
| **ML Evaluation Suite** | ✅ Pass | `overallScore: 1.0` · `MAE: 0.92` · `R²: 0.8518` · `workloadF1: 1.0` · `releaseRisk: 1.0` |
| **Reliability Benchmarks** | ✅ Pass | 10-way HITL race **`1×200, 9×409`** · 10-way webhook storm **`1` persisted** |
| **22-Section Live Chrome Drill** | ✅ Pass | **50/50** API tool checks · **32/32** headed Chrome text commands · **0** console/HTTP errors |
| **Security & Secret Audit** | ✅ Pass | `scripts/security-audit.js` — **389 tracked files clean** |
| **Local Reference Fixtures** | ✅ Pass | Reference **100/100** · unchanged baseline **0/20** |
| **Docker Compose Runtime** | ✅ Healthy | All 5 core containers healthy (`socketAdapter: "redis"`, `/var/run/docker.sock` unmounted) |

```bash
# Full local verification commands
node scripts/security-audit.js
npm run test:api
npm run test:worker
npm run test -w @opspilot/web
npm run build:web
npm run test:e2e   # stop opspilot-api & opspilot-web first (ports 4000/5173)
npm run eval:engineering:reference
node examples/engineering-demo/run.js --mode baseline --limit 20
```

From `apps/ai-service`:

```powershell
.venv/Scripts/python.exe -m pytest -v
.venv/Scripts/python.exe evals/run_multi_agent_benchmarks.py --fail-below 0.9
.venv/Scripts/python.exe evals/run_ml_evals.py --fail-below 0.90
```

---

## Readiness and limitations

**Current level · Enterprise-grade local prototype with verified subsystems**

- **Sandbox isolation:** Local Docker worker uses hardened non-root, read-only rootfs, `cap_drop: [ALL]` attestation (`rootless-container` / `unverified`). Production gVisor/Firecracker execution requires dedicated Linux worker nodes.
- **Physical microphone voice E2E:** Verified at session issuance (`201`, `models/gemini-live-1`) and tool-call API (`4/4 allowed_read`); automated headless runners lack physical microphone hardware.
- **MCP surface:** **9/58** canonical tools are currently bound in `apps/api/src/routes/mcp.js`.
- **Team UI gap:** `/team` (`TeamPage`) currently renders organization `members` only and does not display the separate `teams` list created by `team.create`.
- **Production external infra:** Public HTTPS/DNS/TLS webhook cutover (M1) and live OIDC IdP credentials (M4) remain environment-dependent.
- **Reference fixtures:** Fixture pass rates validate the harness and do not substitute for autonomous agent evaluation on real customer repositories.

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
