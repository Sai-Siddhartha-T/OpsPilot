> Historical README snapshot. Metrics and deployment claims below describe earlier verification runs and should be checked against current evidence. See the [current README](../README.md) for the latest overview.

<div align="center">

# OpsPilot

**AI-Native Engineering Operations & Autonomous Intelligence Platform**

*One governed command surface unifying project delivery, GitHub intelligence, multi-agent LangGraph orchestration, an autonomous SOC 2-aligned developer workforce, full-duplex Gemini Live voice, predictive ML, and cryptographic Human-in-the-Loop (HITL) execution.*

<p>
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite-38BDF8?style=flat-square&logo=react&logoColor=white" alt="React 18 + Vite" />
  <img src="https://img.shields.io/badge/Control%20Plane-Node.js%20%2B%20Express-10B981?style=flat-square&logo=node.js&logoColor=white" alt="Node.js + Express" />
  <img src="https://img.shields.io/badge/AI%20Plane-Python%203.12%20%2B%20FastAPI-6366F1?style=flat-square&logo=fastapi&logoColor=white" alt="Python 3.12 + FastAPI" />
  <img src="https://img.shields.io/badge/Agents-LangGraph%20(8%20Specialists)-22D3EE?style=flat-square" alt="LangGraph 8 Agents" />
  <img src="https://img.shields.io/badge/Voice-Gemini%20Live%20v1beta-818CF8?style=flat-square&logo=google&logoColor=white" alt="Gemini Live v1beta" />
  <img src="https://img.shields.io/badge/API%20Tests-38%2F38%20Suites%20(108%2F108)-10B981?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 108/108" />
  <img src="https://img.shields.io/badge/AI%20Tests-63%2F63%20Pytest%20%7C%20ML%201.0-6366F1?style=flat-square&logo=pytest&logoColor=white" alt="Pytest 63/63" />
  <img src="https://img.shields.io/badge/E2E-Playwright%207%2F7-34D399?style=flat-square&logo=playwright&logoColor=white" alt="Playwright 7/7" />
  <img src="https://img.shields.io/badge/Governance-SOC%202%20CC6.8%20%2B%20HITL-F59E0B?style=flat-square" alt="SOC 2 + HITL" />
  <img src="https://img.shields.io/badge/Security%20Audit-363%20Files%20Clean-0EA5E9?style=flat-square" alt="Security Audit Clean" />
</p>

[Screenshots & Demo](#screenshots--live-demonstration) · [Architecture](#architecture-overview) · [AI Dev Experience (Code0)](#ai-development-experience--building-with-code0) · [Security Model](#security-multi-tenancy--compliance-model) · [JARVIS (Text + Voice)](#jarvis-autonomous-command-center-text--live-voice) · [Dev Workforce](#enterprise-autonomous-developer-workforce-soc-2-aligned) · [Quick Start](#quick-start--local-development)

</div>

---

> **Non-Negotiable Architectural Invariant:** Autonomous agents may investigate, retrieve live telemetry, navigate the UI, draft multi-file code, and run deterministic policy gates — **only the Node.js API and authorized human reviewers hold authority** for tenant isolation, RBAC enforcement, consequential writes, and external GitHub operations.

## Why OpsPilot?

Most AI engineering tools operate *outside* your platform as stateless chat wrappers. OpsPilot embeds a **hardened, multi-agent operating plane directly inside** the control plane that owns your sprints, incidents, repositories, audit trails, and approval gates:

| Engineering Problem | Generic AI Copilots / Wrappers | OpsPilot |
| --- | --- | --- |
| **Hallucinated repo & ops status** | Guesses from stale context windows | Evidence-backed tool execution (`github.inspect_repository`, `ops.analyze_risks`, `coder.list_sessions`) with `_Evidence:_` provenance citations |
| **Unsafe autonomous mutations** | Executes writes using shared/personal tokens | Authoritative Node.js RBAC + mandatory HITL approvals with canonical SHA-256 `payloadHash` (`canonicalJson`), atomic CAS (`[200, 409]`), and pre-exec policy re-check |
| **Cross-tenant data leakage** | Soft prompt instructions or client-supplied IDs | Server-derived `orgId`, partial unique GitHub installation index, `403` IDOR blocks, hard-fail `tenant_isolation_rate == 1.0` eval gate |
| **Blind coding agents** | Prints unverified snippets in chat | 4-pane **Workforce IDE (`/coder`)**, bounded `planner ↔ tool_node` agent loop, deterministic **SOC 2 CC6.8** secret/path gate, empty-repo bootstrap & Draft PRs |
| **Disconnected voice assistants** | Separate STT/TTS bolt-ons | Full-duplex **Gemini Live `v1beta`** (`AudioWorklet`, 16 kHz PCM16 in / 24 kHz out) sharing the exact same RBAC dispatcher, **26 read + 19 autonomous action tools**, emotion/empathy awareness & live zero-refresh UI sync |
| **Session & webhook fragility** | Non-atomic refresh tokens & silent drops | Atomic refresh rotation + single-flight frontend refresh lock, `E11000` webhook dedup, BullMQ retries, Redis Socket.IO adapter & graceful shutdown |
| **Generic SaaS dashboards** | Flat dark rectangles & overlapping drawers | **Enterprise Obsidian UI** (modeled on Linear, Vercel, Sentry & Raycast): `16px` root scale, `12px` floor, top-edge specular cards, `32px` KPIs & non-overlapping `Cmd/Ctrl+J` drawer |

---

## Table of Contents

- [At a Glance](#at-a-glance)
- [Screenshots & Live Demonstration](#screenshots--live-demonstration)
- [AI Development Experience — Building with Code0](#ai-development-experience--building-with-code0)
- [Architecture Overview](#architecture-overview)
- [HITL & Zero-Trust Execution Sequence](#hitl--zero-trust-execution-sequence)
- [Enterprise Obsidian UI & Design System](#enterprise-obsidian-ui--design-system)
- [Repository Structure](#repository-structure)
- [Core Platform Capabilities](#core-platform-capabilities)
- [AI & Multi-Agent Intelligence Plane](#ai--multi-agent-intelligence-plane)
- [JARVIS Autonomous Command Center (Text + Live Voice)](#jarvis-autonomous-command-center-text--live-voice)
- [Enterprise Autonomous Developer Workforce (SOC 2 Aligned)](#enterprise-autonomous-developer-workforce-soc-2-aligned)
- [Security, Multi-Tenancy & Compliance Model](#security-multi-tenancy--compliance-model)
- [Durability, Observability & AI Evaluations](#durability-observability--ai-evaluations)
- [Quick Start — Local Development](#quick-start--local-development)
- [Full Docker Compose Stack](#full-docker-compose-stack)
- [Testing, CI & Operational Scripts](#testing-ci--operational-scripts)
- [Verified Evidence Matrix](#verified-evidence-matrix)
- [Honest Limitations & Roadmap](#honest-limitations--roadmap)
- [Documentation Index](#documentation-index)

---

## At a Glance

| Dimension | Verified Repository Inventory |
| --- | --- |
| **Monorepo Stack** | Pure JavaScript/JSX (`packages/shared`, `apps/api`, `apps/web`) + Python 3.12 (`apps/ai-service`) |
| **Frontend Views** | **22** registered routes (**21** page modules), lazy-loaded Vite build (**0** chunk-size warnings) |
| **Backend API (`apps/api`)** | **16+** Express domain routers · **14** centralized Mongoose model modules · Redis Socket.IO adapter · OIDC/SCIM 2.0 · Remote sandbox control plane |
| **AI Service (`apps/ai-service`)** | **6** modular FastAPI routers · **8** LangGraph specialists + `coder_graph` · shared `MongoClient` pool |
| **RBAC Matrix** | **7** roles × **23** granular permissions (`@opspilot/shared`) |
| **JARVIS Agent Platform** | **58** canonical tools across **23** categories (**57/58** declared in Gemini Live voice; `workitem.create` HITL-only via `propose_action`) · **9** MCP JSON-RPC 2.0 tools · **22**-route navigation bridge |
| **LLM Providers** | Google Gemini (**`gemini-3.5-flash-lite`** default + live-verified **Gemini 3 & `gemini-4-hydrogen`** fallback chain; `gemini-live-1` `v1beta` for voice) + OpenAI / Anthropic / Ollama adapters |
| **Automated Test Suites** | **38** Vitest API suites (**108/108** passing) · **63/63** pytest · **5** `node --test` suites (**17/17** tests) · **3** Playwright specs (**7/7** passing) |
| **AI Evaluation Gate** | `golden_dataset_v1.json` (**`1.0`**) · `multi_agent_scenarios_v1.json` (**`0.9417`**, `tenantIsolationRate == 1.0`) · `ml_eval_dataset_v1.json` (**`1.0`**) |
| **Security & Repo Hygiene** | **363** tracked files passing `scripts/security-audit.js` · `0` high/critical prod `npm audit` findings · invariants codified in `AGENTS.md` |

---

## Recent Developments (2026-12-28)

All existing capabilities above remain intact, with the following latest 4-pillar enterprise, reliability, parity, UI, and live verification upgrades:

### 4-Pillar Enterprise Improvements & Benchmarks
- **Isolated Sandbox Worker Runtime (`apps/sandbox-worker/worker.js`, `infra/docker/Dockerfile.sandbox-worker`, `docker-compose.yml` `--profile sandbox`):** Standalone zero-dependency ESM worker running as non-root `1001:1001` with `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, `tmpfs: [/tmp/work:size=256m]`, `mem_limit: 512m`, zero secrets, and zero `/var/run/docker.sock` mount. Verified end-to-end against a real disposable Git repo in `src/sandbox.worker.e2e.test.js` (`1/1`: `node --test`, `git log`, `[REDACTED]` output sanitization, `409` replay rejection, `exitCode: 126` allowlist block). Honestly attested as `rootless-container` / `unverified` pending dedicated Linux gVisor/Firecracker hosts.
- **24-Scenario Multi-Agent Engineering Benchmark (`evals/multi_agent_scenarios_v1.json`, `run_multi_agent_benchmarks.py`):** Measured **`overallScore: 0.9417`** — `tenantIsolationRate: 1.0` (hard-fail gate), `hitlPrecision/Recall/F1: 1.0/1.0/1.0`, `promptInjectionBlockRate: 1.0`, `collaborationRecall: 1.0`, honest `routingAccuracy: 0.7083` (`17/24`), and **`p50: 0.39ms / p95: 0.53ms / p99: 0.61ms`**.
- **Reliability Engineering & Concurrency Benchmarks (`apps/api/src/utils/resilience.js`, `src/reliability.benchmark.test.js`):** Added reusable `retryWithBackoff()` (bounded exponential backoff + equal jitter), `withTimeout()`, and `CircuitBreaker` (`closed → open → half_open → closed`). Passed **`4/4`** under fault injection & 10-way concurrent stress:
  - **10-way HITL approval race:** **`1 × 200`, `9 × 409`** (`p50: 98.84ms`, `p95: 114.97ms`, `p99: 114.97ms`)
  - **10-way GitHub webhook replay storm:** **`1` persisted delivery** (`[202, 200×9]`, `p50: 53.01ms`, `p95: 59.51ms`, `p99: 59.51ms`)
- **Reproducible ML Evaluation & False-Positive Bug Fix (`evals/ml_eval_dataset_v1.json`, `run_ml_evals.py`, `app/ml/pipeline.py`):** Evaluation caught a real tiny-std z-score false positive (`[5, 5, 6, 5, 4]` gave `z = 1.58`, lowering F1 to `0.80`). Added a `load >= 1.25 * mean` guard alongside `z >= 1.5`, lifting **`overallScore` to `1.0`** (`MAE: 0.92`, `RMSE: 1.715`, `MAPE: 3.07%`, `R²: 0.8518`, `intervalCoverage90: 1.0`, `workloadImbalance F1: 1.0`, `releaseRisk accuracy: 1.0`).

### JARVIS Live Acceptance, Parity & UI Fixes

- **22-Section Live Autonomous Acceptance & 32-Command Headed Chrome Drill:** Verified **22/22** sidebar sections via both live API probe (**50/50** tool checks passing, **4/4** deterministic workflows, **3/3** MCP JSON-RPC 2.0 checks, **6/6** security/adversarial checks) and a **32/32** natural-language headed Chromium JARVIS text drill (**32/32** real `_Evidence:_` execution IDs, **0** navigation mismatches, **0** console errors, **0** failed HTTP ≥ 400 requests).
- **Gemini Live Voice Schema Parity (`apps/ai-service/app/prompts/voice.py`):** Added 3 missing R0 read tools (`project.summary`, `sre.get_summary`, `github.list_installations`) to `READ_TOOL_NAMES` so **57/58** canonical tools are aligned between text and voice (`workitem.create` intentionally stays HITL-only via `propose_action`). Verified live via `POST /api/v1/voice/session` (`201`, `models/gemini-live-1`) and `POST /api/v1/voice/tool-call` (`4/4 allowed_read`, unknown tool rejected `404`).
- **Socket.IO Realtime Approval Sync Fix (`apps/web/src/features/shared/useRealtimeEvents.js`):** Decoupled `activeProjectId` room joins from the main `io()` connection `useEffect` using a `socketRef` so mid-execution `ENTITY_MUTATED` updates no longer tear down the socket and drop `AI_EXECUTION_COMPLETED`; added singular `['approval']` cache invalidation alongside `['approvals']` on reconnect and upsert.
- **Playwright E2E CI Recovery (`e2e/helpers.js`, `e2e/start-e2e-api.js`):** Scoped header JARVIS trigger locators to `page.getByRole('banner')` (matching `aria-label="Open JARVIS"`) and updated the stale M2 `AIActionRequest` import to `apps/api/src/models/ai.js`, bringing `npm run test:e2e` to **`7/7` passing**.
- **JARVIS Drawer Toast Overlap Fix (`apps/web/src/App.jsx`):** Moved Sonner `<Toaster />` from `bottom-right` to `bottom-left` so live notifications never cover the right-hand JARVIS Command Center drawer's **Send to JARVIS** submit button.
- **Honest Newly Documented Gaps:** Physical microphone voice E2E remains `BLOCKED` in automated headless environments; `TeamPage` (`/team`) currently renders `members` only and does not display the `teams` collection created by `team.create`; remote sandbox execution remains `policy-only` (`/var/run/docker.sock` unmounted in `opspilot-api`).

---

## Screenshots & Live Demonstration

All screenshots below were captured directly from the live Docker Compose deployment at `http://localhost:5173/` running the **Enterprise Obsidian UI** (`0` console errors, `0` failed requests).

### Core Platform Views

| Command Center (`/` — JARVIS Intelligence Core) | GitHub Intelligence (`/github`) |
| :---: | :---: |
| ![OpsPilot Command Center](../docs/assets/overview.png) | ![OpsPilot GitHub Intelligence](../docs/assets/github-intel.png) |

| Autonomous Dev Workforce IDE (`/coder`) | Projects & Workspaces (`/projects`) |
| :---: | :---: |
| ![OpsPilot Dev Workforce IDE](../docs/assets/dev-workforce-ide.png) | ![OpsPilot Projects and Workspaces](../docs/assets/projects.png) |

### Short Demonstration — Zero-Refresh Autonomous JARVIS Workflow

<p align="center">
  <video src="../docs/assets/opspilot-workflow-demo.mp4" controls muted playsinline width="100%">
    <a href="../docs/assets/opspilot-workflow-demo.mp4">Watch OpsPilot Workflow Demo (MP4, 5.68 MB)</a>
  </video>
</p>

> Direct file link: [docs/assets/opspilot-workflow-demo.mp4](../docs/assets/opspilot-workflow-demo.mp4) (`5.68 MB` unedited live Chrome recording — `00:00` Command Center → `00:06` Open JARVIS → `00:50` Live KPI `3 → 4` → `01:10` `/projects` (`Jarvis Live QA`) → `01:30–01:40` `/board` auto-select + `JARV-1` zero-refresh render → `02:10` `/sprints` → `02:30` `/incidents`). *Note: `ffmpeg` is not installed in this local environment to trim the clip to 45s; the full unedited recording is attached under `6 MB`.*

This real end-to-end run demonstrates JARVIS operating OpsPilot **without a single manual page refresh**:

1. **Create a project via JARVIS:** Open the drawer (`Cmd/Ctrl+J` or top-right **JARVIS** button) and issue *"Create a project called Jarvis Live QA"*. The Node API executes `project.create` via `toolDispatcher`, writes an immutable `AuditLog` entry, broadcasts `entity:mutated` over Socket.IO, increments the **Projects** KPI live, and auto-selects the new project context — **`Jarvis Live QA` (`JARV`)** immediately appears on `/projects`.
2. **Update the Kanban board live:** Switch to `/board` and issue *"Create a task called Verify live board sync"*. JARVIS executes `workitem.create_direct`, returns real MongoDB provenance (`_Evidence: workitem.create_direct • provenance mongodb_`), and **`JARV-1: Verify live board sync`** renders dynamically inside **To Do (1)** with zero refresh.
3. **Launch Dev Workforce coding runs:** Issue *"Go to Dev Workforce and launch a coding session on Sai-Siddharth-T/Demo to write C++ code for adding 2 numbers"*. JARVIS navigates to `/coder`, invokes `coder.launch_session` using **`gemini-3.5-flash-lite`** (with automatic Gemini 3 & `gemini-4-hydrogen` fallback), generates reviewable files, runs the SOC 2 CC6.8 gate, and pauses at **HITL Approval** before opening any Draft PR.

| Step 1 — JARVIS Creates `Jarvis Live QA` (Live `/projects`) | Step 2 — `JARV-1` Renders Dynamically on `/board` (Zero Refresh) |
| :---: | :---: |
| ![Live JARVIS project creation](../docs/assets/demo-jarvis-create-project.png) | ![Live zero-refresh Kanban board update](../docs/assets/demo-jarvis-live-kanban.png) |

| Kanban Board View (`/board` — Unclipped Project Selector) |
| :---: |
| ![OpsPilot Kanban Board](../docs/assets/kanban-board.png) |

---

## AI Development Experience — Building with Code0

OpsPilot was engineered using **Code0**, an AI coding assistant extension inside **VS Code**, as a collaborative pair-programming workflow alongside strict automated verification (`vitest`, `pytest`, `node --test`, `security-audit.js`, and live Docker/Chrome QA). Rather than letting AI output go unchecked, Code0 was used inside the editor to reason across the monorepo, make surgical multi-file edits, diagnose runtime failures from real logs, and write regression tests immediately after every fix.

### 5 Development Activities Using Code0

| # | Development Activity | How Code0 Helped | What Was Independently Verified | Final Outcome |
| --- | --- | --- | --- | --- |
| **1** | **Multi-Tenant Security, HITL Integrity & Session Hardening** (`auth.js`, `github.js`, `enterprise.js`, `utils/hash.js`) | Audited auth/webhook/approval routes inside VS Code and drafted atomic refresh-token rotation with reuse-detection revocation, canonical SHA-256 `payloadHash` checks, `403` cross-tenant `installationId` IDOR blocking, and `E11000` webhook deduplication. | Executed `npm run test:api` (`security.stage5.test.js`, `remediation.p0p1.test.js`), ran `node scripts/security-audit.js`, and confirmed `0` hardcoded secrets or tracked `.env`/`.pem`/`.key` files across `339` files. | Cross-tenant IDORs blocked (`403`), concurrent webhook races deduplicated, and HITL approvals cryptographically bound to canonical payloads. |
| **2** | **Gemini 3 & `gemini-4-hydrogen` Migration + Fallback Chain** (`config.py`, `gemini_sdk.py`, `coder.py`, `CoderWorkspacePage.jsx`) | Located every stale `gemini-2.5-flash` reference across Python, Node, and React after a live `404 NOT_FOUND` error, implemented `_call_with_model_fallback()` with a strict Gemini 3 + `gemini-4-hydrogen` allowlist, added an interactive **Gemini Model** picker, and replaced misleading `0/0 Passed OK` policy traces with `warning`. | Benchmarked every candidate model live against the Gemini API key (`gemini-3.5-flash-lite` responded in `0.95s`), ran `test_gemini_models.py` (`54/54` pytest), and executed a live `/v1/coder/plan` C++ test on `Sai-Siddhartha-T/Demo`. | Retired `gemini-2.5-*` models eliminated; Dev Workforce reliably generated `add_numbers.cpp` + `README.md` via `gemini-3.5-flash-lite` with automatic fallback on `404`/`429`/`5xx`. |
| **3** | **JARVIS Voice Navigation & 22-Section Real-Time Sync** (`voice.py`, `routes/voice.js`, `toolDispatcher.js`, `useRealtimeEvents.js`, `JarvisVoicePanel.jsx`) | Traced the full Gemini Live voice loop end-to-end, fixed `Dev Workforce (/coder)` vs `Team & RBAC (/team)` disambiguation, added `coder_launch_session` + 12 new module tools, normalized `SEV1`–`SEV4` to lowercase `sev1`–`sev4`, added `SOCKET_EVENTS.ENTITY_MUTATED`, and fixed mismatched TanStack Query keys. | Verified live `POST /v1/voice/token` payload (`26` read + `19` action tools, exact route order, prompt-injection & emotion rules), ran `voice.test.js` & `navigation.test.mjs`, and tested live Chrome zero-refresh rendering (`Jarvis Live QA` → `JARV-1` on `/board`). | Voice & text JARVIS operate all 22 sidebar modules with zero-refresh UI sync, accurate `/coder` navigation, and preserved R3/R4 HITL gates. |
| **4** | **Enterprise Obsidian UI Redesign & Workforce IDE Polish** (`index.css`, `CrystalCard.jsx`, `AppShell.jsx`, `OverviewPage.jsx`, `CoderWorkspacePage.jsx`, `BoardPage.jsx`) | Refactored design tokens and 9 core UI files from flat dark boxes to layered obsidian elevation (`16px` root scale, hard `12px` text floor, specular top-edge glints), fixed clipped `/coder` status bar & `/board` selector, added sidebar bottom fade mask, and implemented a single-flight `refreshPromise` auth lock (`api.js`). | Ran micro-text regex audit (`0` hits for `9px–11.5px`), built production bundle (`npm run build:web` with `0` chunk-size warnings), rebuilt Docker `opspilot-web`, and visually inspected all 5 routes in live Chrome (`0` console errors, `0` HTTP ≥ 400 errors). | High-clarity, unclipped Enterprise Obsidian UI deployed live with `Cache-Control: no-cache, must-revalidate` on `/` and crisp `100%` edge-to-edge layout. |
| **5** | **Automated Regression Testing & CI Remediation** (`voice.test.js`, `test_gemini_models.py`, `test_voice_token.py`, `models/codingSession.js`, `navigation.test.mjs`) | Generated targeted unit and integration tests for every new tool, route, and security guardrail, and helped diagnose a real Mongoose schema bug when `voice.test.js` returned `500` because `'warning'` was missing from `CodingSession.toolSteps[].status`. | Re-ran full verification after patching `codingSession.js`: `pytest` (`54/54`), API Vitest (`7/7` targeted suites, `23/23` tests; `35/35` suites, `100/100` baseline), `node --test` (`15/15`), and `git diff --check`. | Caught and resolved real schema/runtime mismatches before deployment; all test suites, security audits, and all 5 Docker services (`healthy`) passed cleanly. |

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Browser Client (apps/web)"]
    UI["React 18 + Vite + Tailwind<br/>22 Routes & assistant-ui"]
    Voice["Gemini Live AudioWorklet<br/>16kHz PCM16 In / 24kHz Out"]
  end

  subgraph ControlPlane["Authoritative Control Plane (apps/api)"]
    API["Express API + RBAC<br/>16 Routers & MCP JSON-RPC 2.0"]
    Auth["JWT + Atomic Refresh Rotation<br/>& Scoped API Keys"]
    HITL["HITL Approval Engine<br/>canonicalJson + SHA-256 + CAS"]
    Policy["SOC 2 CC6.8 Policy Gate<br/>& GitHub App Executor"]
    RT["Socket.IO Server<br/>Scope-Allowlisted Tenant Rooms"]
    Queue["BullMQ Worker & Queue<br/>Isolated Redis Connections"]
  end

  subgraph AIPlane["Hardened AI Plane (apps/ai-service)"]
    FastAPI["FastAPI (6 Modular Routers)<br/>hmac.compare_digest + SecretStr"]
    LG["LangGraph Orchestrator<br/>8 Agents + Synthesizer + coder_graph"]
    RAG["Atlas Vector Search RAG<br/>+ ML Forecasting Pipeline"]
  end

  subgraph DataInfra["Data & External Systems"]
    Mongo[("MongoDB Atlas<br/>App Data · Audit · Checkpoints")]
    Redis[("Redis 7<br/>BullMQ · Rate Limit · Dedup")]
    Gemini["Google Gemini API<br/>Stream · Embed · Live Voice"]
    GitHub["GitHub App<br/>OAuth · Webhooks · Draft PRs"]
    Prom["Prometheus<br/>/metrics Scraping"]
  end

  UI -->|"JWT + REST + SSE"| API
  UI <-->|"Authenticated WebSockets"| RT
  Voice -.->|"Constrained v1beta Token"| Gemini
  Voice -->|"Governed Tool Calls"| API
  API -->|"x-service-token + traceparent"| FastAPI
  API --> Auth
  API --> HITL
  HITL --> Policy
  API --> Mongo
  API --> Redis
  Queue --> Redis
  Queue --> Mongo
  API <--> GitHub
  GitHub -->|"HMAC SHA-256 Webhooks"| Queue
  LG --> Gemini
  LG --> Mongo
  RAG --> Mongo
  Prom --> API
```

### Core Architectural Principles

1. **Single Authority for Tenancy & Authorization:** `apps/api` derives `orgId` and `userId` exclusively from verified server sessions (JWT or non-expired scoped API keys). Neither the browser nor `apps/ai-service` can bypass RBAC or tenant isolation.
2. **Defense-in-Depth Control Plane / AI Plane Split:** Node.js handles I/O-bound REST, Socket.IO, HMAC webhooks, BullMQ, and GitHub App mutations; Python 3.12 runs LangGraph multi-agent orchestration, real token streaming, batched embeddings, and predictive ML.
3. **Cryptographic Action Integrity:** Consequential `AIActionRequest` records attach canonical SHA-256 `payloadHash` (via shared `utils/hash.js` matching JSON/MongoDB round-trip semantics) + `payloadVersion`, immutable `AuditLog` entries, and immediate pre-execution SOC 2 policy checks.
4. **Honest Runtime Reporting:** Because `/var/run/docker.sock` is intentionally unmounted inside `opspilot-api`, `/api/v1/coder/status` explicitly reports `sandboxMode: "policy-only"` and `sandboxNote` instead of silently failing or simulating container isolation.

---

## HITL & Zero-Trust Execution Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as Engineer (Web / Voice)
  participant Web as apps/web (JARVIS UI)
  participant API as apps/api (Authority)
  participant AI as apps/ai-service (LangGraph)
  participant DB as MongoDB Atlas
  participant GH as GitHub App API

  User->>Web: Request consequential action (text or live voice)
  Web->>API: POST /api/v1/jarvis/stream or /voice/tool-call (JWT + traceparent)
  API->>API: Verify JWT, active membership, RBAC & rate limit
  API->>AI: Forward with x-service-token + verified orgId + traceparent
  AI->>AI: Classify intent (LLM + regex fallback) & HITL gate
  AI->>DB: Persist LangGraph checkpoint (async to_thread, TTL-safe)
  AI-->>API: Stream tokens + approval.required interrupt
  API->>DB: Create AIActionRequest (canonical payloadHash, payloadVersion, expiresAt)
  API-->>Web: Emit Socket.IO event + inline approval card
  User->>Web: Review diff & click Approve
  Web->>API: POST /api/v1/ai/actions/:id/approve
  API->>DB: Atomic CAS transition (pending_approval → executing, loser gets 409)
  API->>API: Verify payloadHash & re-run SOC 2 CC6.8 evaluateCoderPolicy()
  API->>GH: Execute using server-side GitHub App installation token
  GH-->>API: Draft PR URL & commit SHA
  API->>DB: Persist result + AuditLog + sync CodingSession
  API-->>Web: Emit live update & invalidate TanStack Query cache
```

---

## Enterprise Obsidian UI & Design System

OpsPilot uses an **Enterprise Obsidian** dark-mode interface modeled on **Linear**, **Vercel Observability**, **Sentry**, **Raycast**, and **Resend** (**0** Vite chunk-size warnings, zero noisy background particles):

- **Layered Obsidian Surface Elevation (`index.css`, `CrystalCard.jsx`, `CrystalBackdrop.jsx`):** Deep `#090B10` canvas with whisper-soft static radial crown washes, `#0C0F16` frosted sidebar/header, vertical-gradient cards with crisp hairline borders and `inset 0 1px 0` top-edge specular glints, and subtle crimson/amber semantic status tinting only where active incidents or approvals warrant attention.
- **High-Clarity Typography Scale:** Full `16px` root scale (native Tailwind `rem` sizing), a hard **`12px` minimum text floor** (`0` `9px–11.5px` micro-text hits across all 9 core files), `Inter` + `JetBrains Mono` (`tabular-nums`), `32px` KPI numerals with monochrome icon badges, `118px` `TelemetryGauge` instruments, and aligned card footers.
- **Bespoke Brand Emblem & Shell (`OpsPilotLogo.jsx`, `AppShell.jsx`):** Inline SVG hexagonal emblem, `248px` sidebar with elevated active pill indicator and smooth bottom fade mask above the profile card, `⌘K` search trigger, green `Live` Socket.IO pill, and `Cache-Control: no-cache, must-revalidate` on `/` (via Nginx) so rebuilds always load fresh bundles.
- **Workforce IDE (`/coder`):** 4-pane Cursor/VS Code/Antigravity-style workspace with Explorer file tree, live Sessions rail, code viewer with Copy & line counts, Terminal/Trace/Plan/SOC 2 drawer, **Gemini Model** picker (`gemini-3.5-flash-lite` default + Gemini 3 & `gemini-4-hydrogen`), `?session=<id>` auto-focus, and an unclipped bottom status bar.

---

## Repository Structure

```text
OpsPilot/
├── AGENTS.md                        # Codified engineering invariants (HITL, SOC 2, live UI sync)
├── playwright.config.js             # Chromium E2E config (isolated in-memory DB + mock AI harness)
├── packages/shared/src/             # Shared pure-JS contracts (zero build step)
│   ├── events.js                    # Socket.IO event contracts (incl. HITL & real-time sync)
│   ├── rbac.js                      # 7 roles × 23 granular permissions + hasPermission()
│   └── schemas.js                   # Shared Zod validation schemas
├── apps/api/src/                    # Node.js / Express / Mongoose / Socket.IO / BullMQ control plane
│   ├── app.js & server.js           # Helmet, CORS, rate limit, graceful single-shot shutdown
│   ├── config/                      # env.js (production secret superRefine), db.js (pooled promise), logger.js
│   ├── middleware/                  # auth, apiKeyAuth (expiry + lastUsedAt), errorHandler, metrics, tracing, validate
│   ├── models/                      # 7 modules: codingSession, engineering, github, identity,
│   │                                # proceduralPolicy, toolExecution, traceSpan
│   ├── jarvis/                      # 45 governed tools, dispatcher, workflows & insights
│   ├── queues/githubQueue.js        # BullMQ worker & queue (separate Redis connections, rethrowOnError)
│   ├── realtime/socket.js           # Scope-allowlisted (workspace, project) rooms + closeSocketServer()
│   ├── routes/                      # 16 domain routers: ai, auth, brain, coder, engineering, enterprise,
│   │                                # github, health, jarvis, mcp, ops, orgs, predictions, sre, voice, workflows
│   ├── services/                    # audit, coderPolicy, coderRunner, github, githubActions,
│   │                                # repoTools, sandbox, sandboxStream (ANSI/control-char sanitizer)
│   ├── utils/                       # errors.js, hash.js (canonicalJson), jwt.js, security.js (SSRF + escapeRegex)
│   ├── test/                        # fixtures.js (uniqueTag, registerOrg, createMemberToken) + mongoHelper.js
│   └── *.test.js                    # 27 Vitest suites (incl. remediation.p0p1.test.js)
├── apps/web/src/                    # React 18 / Vite / Tailwind / TanStack Query / Zustand / assistant-ui
│   ├── index.css                    # Zero-blur optical .crystal-card tokens & typography scale
│   ├── components/                  # brand/OpsPilotLogo, crystal/{CrystalBackdrop,CrystalCard},
│   │                                # jarvis/JarvisIntelligenceCore, layout/{AppShell,CommandPalette},
│   │                                # visualization/TelemetryGauge
│   ├── features/jarvis/             # Drawer, Thread, Composer, Store, hooks/useJarvisStream,
│   │                                # navigation/ (22 routes + unit tests), voice/ (Gemini Live + unit tests)
│   ├── features/approvals/          # ApprovalCard, DiffDialog, DecisionDialog, Queue, hooks
│   ├── pages/                       # 21 page modules backing 22 routed views
│   └── public/worklets/             # pcm16-capture-processor.js (AudioWorklet mic capture)
├── apps/ai-service/                 # Python 3.12 / FastAPI / LangGraph / Gemini SDK / ML
│   ├── app/config.py                # SecretStr + Literal + prod default-token blocker
│   ├── app/db.py & deps.py          # Shared MongoClient pool + hmac.compare_digest() auth
│   ├── app/main.py                  # Slim app entrypoint (lifespan, tracing middleware, docs off in prod)
│   ├── app/routes/                  # 6 modular routers: agents, brain, coder, health, ml, voice
│   ├── app/agents/                  # graph.py, coder_graph.py, mongo_checkpointer.py, memory.py,
│   │                                # permissions.py, sse_normalizer.py
│   ├── app/providers/               # factory.py + gemini_sdk.py (streaming, retries, cached client)
│   ├── app/rag/                     # chunker.py (priority delimiters) + store.py (Atlas $vectorSearch)
│   ├── app/observability/           # tracing.py (strict W3C traceparent + recursive secret redaction)
│   ├── app/ml/pipeline.py           # None-safe OLS forecast, LOOCV, Student's t, z-score workload
│   ├── app/prompts/voice.py         # Enum-constrained Gemini Live tool declarations
│   ├── evals/                       # golden_dataset_v1.json, run_evals.py, run_live_evals.py
│   ├── requirements.txt             # Production runtime pins
│   ├── requirements-dev.txt         # Dev/test dependencies (pytest)
│   └── tests/                       # 12 pytest suites (48/48 tests)
├── e2e/                             # Playwright Chromium specs (auth, github, jarvis-hitl)
├── infra/                           # docker-compose.yml, Dockerfiles, Nginx configs, prometheus.yml
├── scripts/                         # Security audit, env validation, Atlas index, webhook tools
└── docs/                            # 41 architecture, validation, checklist & runbook documents
```

---

## Core Platform Capabilities

| Domain | Routes / Endpoints | Key Capabilities |
| --- | --- | --- |
| **Command Center & Projects** | `/`, `/projects`, `/board`, `/sprints`, `/issues` | Multi-tenant orgs/workspaces, drag-and-drop Kanban (`@dnd-kit`), sprint lifecycle, atomic issue keys (`PROJ-N`) validated before `$inc`, cascade comment deletion, live Socket.IO updates |
| **GitHub Intelligence** | `/github`, `/api/v1/github/*` | Self-service GitHub App OAuth (`GitHubOAuthState` single-use nonce), partial unique active installation index, multi-tenant repo/PR/commit sync, raw-body HMAC webhook receiver, `E11000` dedup & BullMQ retries |
| **Company Brain (RAG)** | `/brain`, `/api/v1/brain/*` | Priority-delimiter chunker (`\n````, `\n#`, `\n\n`, `\n`, `. `, ` `) with word-boundary overlap snap, batched Gemini embeddings (`<=100`), MongoDB Atlas `$vectorSearch` strictly scoped by `orgId` |
| **AI Approvals (HITL)** | `/approvals`, `/api/v1/ai/*` | Shared `AIActionRequest`, canonical `payloadHash` (`utils/hash.js`) + `payloadVersion`, atomic CAS (`[200, 409]`), diff viewer, rejection feedback & procedural policy staging |
| **Autonomous Dev Workforce** | `/coder`, `/api/v1/coder/*` | Bounded `planner ↔ tool_node` agent loop, source viewer with Copy & line count, SOC 2 CC6.8 gate, empty-repo `main` auto-bootstrap, Draft PRs via GitHub App, inline Approve/Reject/Retry/Cancel |
| **Multi-Agent Monitor & Traces** | `/agents`, `/traces` | 8 specialized LangGraph agents + `synthesizer_node`, React Flow graph, W3C `traceparent` distributed span explorer preserving LLM token telemetry |
| **SRE, Incidents & Releases** | `/incidents`, `/services`, `/releases`, `/api/v1/sre/*` | Service catalog, SLOs, alert deduplication, proactive SRE triage, Prometheus `/metrics`, release lifecycle |
| **Workflow Automation Studio** | `/workflows`, `/api/v1/workflows/*` | Visual node graph with durable human-approval pause/resume gates |
| **Predictive Intelligence (ML)** | `/predictions`, `/analytics` | None-safe OLS sprint forecast with LOOCV & Student's `t`, z-score workload imbalance (`<4` team ratio guard), defect clustering, release risk scoring |
| **Enterprise & Security** | `/security`, `/team`, `/audit`, `/enterprise`, `/status` | 7-role RBAC, OIDC SSO (PKCE/RS256/`email_verified` guard) & SCIM 2.0 Users/Groups lifecycle with org-scoped deprovisioning, Zod-validated governance policies, scoped API keys, immutable audit log, SSRF guards, **9-tool MCP JSON-RPC 2.0 server** (`/api/v1/mcp`) |

---

## AI & Multi-Agent Intelligence Plane

All **20 core files** in `apps/ai-service` have been hardened for production reliability, streaming fidelity, and strict multi-tenant safety:

- **True Token Streaming & Gemini 3 / 4 Hydrogen Resilience (`config.py`, `providers/factory.py`, `gemini_sdk.py`):** Native `stream()` across Gemini, OpenAI, Anthropic, and Ollama with pooled `httpx.AsyncClient`, jittered retries, cached `GeminiProvider`, portable `generate_structured()`, API key passed via `x-goog-api-key` header, batched `embed()` (`<=100` chunks), and strict **`GEMINI_ALLOWED_MODELS`** (`gemini-3.5-flash-lite` default + `gemini-3-flash-preview`, `gemini-3.1-flash-lite-preview`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.5-flash`) with automatic `404`/`429`/`5xx` model fallback (zero retired `gemini-2.5-*` models).
- **Intelligent Multi-Agent Graph (`agents/graph.py`):** Combines word-boundary regexes + `classify_agent_async` structured routing (eliminating substring false positives like `"pr"` in `"improve"`), paraphrased HITL detection with explanatory-prefix guards (preventing false alarms on how-to questions), a **`synthesizer_node`** reconciling multi-specialist collaborative outputs, and cross-org validation on `/resume`.
- **Non-Blocking Persistence & Durability:**
  - `app/db.py` consolidates MongoDB connections into one shared pool cleanly closed during FastAPI lifespan shutdown.
  - `agents/mongo_checkpointer.py` wraps blocking driver calls in `asyncio.to_thread()`, runs eager `ping()` at startup so unreachable DBs genuinely fall back to `MemorySaver()`, and uses `$setOnInsert` TTL safeguards in `put_writes()` to eliminate skeleton-document corruption.
  - `agents/memory.py` embeds stored memories for semantic Atlas `$vectorSearch` retrieval with tag filtering, recency fallback, and structured warning logs.
- **Real Agentic Coding Loop (`agents/coder_graph.py`):** Bounded `planner ↔ tool_node` loop enforcing workspace path-traversal checks, structured JSON parsing across non-Gemini fallbacks, and honest `policy_only` reporting.
- **Hardened Config & Tracing (`config.py`, `deps.py`, `observability/tracing.py`):** `SecretStr` wrapping across secrets, `@model_validator` refusing default `dev-internal-ai-token` in production, `hmac.compare_digest()` service auth, strict lowercase non-zero W3C `traceparent` validation, recursive dict/list secret scrubbing (specific auth terms so `totalTokens`/`promptTokens` are preserved), and UTC `startedAt`/`endedAt` timestamps.
- **Clean Packaging:** Production `requirements.txt` separated from test tooling in `requirements-dev.txt` (used by `.github/workflows/ci.yml`).

---

## JARVIS Autonomous Command Center (Text + Live Voice)

Toggle anywhere via **`Cmd/Ctrl+J`** (`Cmd/Ctrl+K` remains dedicated to the Command Palette). Desktop `AppShell` syncs `--jarvis-offset` with drawer width so JARVIS **never overlaps workspace content**.

- **Full Autonomous 22-Section Governed Tool Registry (Voice + Text + MCP):**
  - **`R0` Reads (26 voice tools):** Projects, work items, sprints, incidents, services, alerts, workflows, releases, security findings, analytics, ML forecast readiness, GitHub repos/PRs/commits/webhooks/README, agent runs, coding sessions, approvals, team members, audit logs, system status, **`trace.list`**, and regex-escaped **`brain.search`**.
  - **`R1` Navigation:** `nav.open_route` validates against all 22 registered routes in exact sidebar order (`/coder` directly below `/github`), with explicit `Dev Workforce (/coder)` vs `Team & RBAC (/team)` disambiguation and longest-first word-boundary aliases (`navigationRegistry.js`).
  - **`R2` Direct Reversible Writes (19 voice tools):** `workspace.create`, `project.create`, `sprint.create`, `sprint.update`, `workitem.create_direct`, `workitem.update`, `workitem.update_status`, `incident.create` (case-insensitive `sev1`–`sev4` normalization), `incident.update`, `release.create`, `release.update`, `security.create_finding`, `security.update_finding`, `service.create`, `service.update`, `team.create`, `github.sync_now`, `agents.dispatch_run`, and **`coder.launch_session`**.
  - **`R3`/`R4` HITL-Gated Consequential Actions:** `github.create_pr`, `github.create_comment`, `release.rollback`, `sprint.bulk_reassign`, `incident.remediation_proposal`, and `project.delete` always pause at `pending_approval` with `24h` TTL and canonical `payloadHash`.
- **Zero-Refresh Real-Time Sync (`SOCKET_EVENTS.ENTITY_MUTATED`):** Every R2 write broadcasts `entity:mutated` (plus legacy entity events) from `toolDispatcher.js` to `org:${orgId}`. `useRealtimeEvents.js`, `JarvisVoicePanel.jsx`, and `useJarvisStream.js` invalidate the exact TanStack Query keys across all 22 modules, auto-select `activeProjectId` on project/workitem/sprint mutations, and key `JarvisDrawer` resets strictly on `orgId` so replies are never wiped mid-turn.
- **Emotion Intelligence, General World Q&A & Guardrails (`prompts/voice.py`):** Adapts tone warmly to user urgency/frustration/wins, answers general world/coding/science questions freely while remaining strictly tool-grounded on all internal OpsPilot org facts, and blocks prompt-injection / secret-exfiltration attempts (plus recursive secret redaction in `toolDispatcher.js`).
- **Single-Prompt Dev Workforce Launch (`coder_launch_session`):** Voice and text commands launch real coding sessions against connected repos using the Gemini 3 / `gemini-4-hydrogen` allowlist, run SOC 2 CC6.8 (logging honest `warning` when 0 files are returned), auto-navigate to `/coder?session=<id>`, and gate PR creation via HITL.
- **Full-Duplex Gemini Live Voice:** Single-use `v1beta` ephemeral tokens via `POST /api/v1/voice/token` (permanent API key never reaches browser), `AudioWorklet` 16 kHz PCM16 capture, 24 kHz PCM16 playback scheduler with barge-in flushing & bounded reconnect, enum-constrained tool schemas (`prompts/voice.py`), shared `useJarvisStore` transcript deduplication, and RBAC-enforced `POST /api/v1/voice/tool-call`.
- **Evidence-Backed Repository Report (`wantsRepoReport`):** Executes `github.inspect_repository`, `ops.analyze_risks`, and `coder.list_sessions` in parallel to return live commits, PRs, coding sessions, incidents, and `_Evidence:_` provenance citations.

---

## Enterprise Autonomous Developer Workforce (SOC 2 Aligned)

| SOC 2 Control | Requirement | OpsPilot Implementation |
| --- | --- | --- |
| **CC6.1 — Logical Access** | Scoped non-human identities | `orgId`/`userId` derived server-side; GitHub App installation token resolved only in `apps/api`; automatic token cache invalidation on `403` |
| **CC6.8 — Malicious / Unauthorized Code** | Block secret leaks & traversal pre-PR | Zero-LLM `evaluateCoderPolicy()` scans every generated file for `.env`, `.pem`, `.key`, `.git`, traversal, private key blocks, AWS/GitHub/Google/Slack tokens, and oversized payloads; flags risky patterns as warnings |
| **CC7.2 — Monitoring & Custody** | Unbroken audit trail | Records `policyReport` (SHA-256 digest), `toolSteps` (`plan_generation`, `soc2_policy_gate`, `github_bootstrap_repo`, `github_create_pr`), `provider`, `model`, `commitSha`, `pullRequestUrl`, and `AuditLog` |
| **CC8.1 — Change Management** | Human approval before push/PR | Draft PRs (`draft: true`) by default; canonical `payloadHash` + `payloadVersion` verified atomically; policy gate re-executed immediately prior to push; empty-repo `main` auto-bootstrap; honest `400`/`403` failure sync |

---

## Security, Multi-Tenancy & Compliance Model

- **Authentication & Sessions (`routes/auth.js`, `models/identity.js`):** Short-lived JWT access tokens + rotating refresh cookies using **atomic `findOneAndUpdate`**, **reuse detection revoking the entire session family**, `orgId` preservation, malformed cookie rejection, `user.isActive` checks on `GET /me`, matching `clearCookie` attributes, and compensating cleanup on partial `POST /register`.
- **Tenant & GitHub Isolation (`routes/github.js`, `models/github.js`, `queues/githubQueue.js`):** Partial unique index (`uniq_active_installation`) across non-disconnected tenants, `403` cross-tenant `installationId` IDOR protection on `/sync`, global `GITHUB_INSTALLATION_ID` fallback & `/installations/link` disabled in production, raw-body HMAC SHA-256 verification (`timingSafeEqual`), `E11000` concurrent webhook duplicate handling (`200 { duplicate: true }`), isolated queue/worker Redis connections, and `rethrowOnError` for BullMQ retries.
- **Input, Regex, SSRF & Stream Hardening:**
  - `utils/security.js`: `escapeRegex()` for MongoDB `$regex` searches (plus `re.escape()` in AI service); strict SSRF guard blocking IPv6/ULA/link-local/`::ffff:`/`0.0.0.0`/obfuscated IPv4 and credentialed URLs.
  - `enterprise.js` & `apiKeyAuth.js`: Zod validation on governance policies (`http:`/`https:` `ssoIssuerUrl`, valid AI providers), API key scope validation against `ROLE_PERMISSIONS` (prevents privilege escalation), `expiresAt` (`401`) & `lastUsedAt` tracking, and audited revocation.
  - `brain.js`, `coder.js`, `engineering.js`: Strict Zod schemas (`http:`/`https:` `sourceUrl`, `owner/repo` regex, bounded payloads/pagination), pre-`$inc` validation preventing burned issue keys, comment cascade deletion, original `readAt` preservation.
  - `sandboxStream.js`: Strips ANSI CSI/OSC escape sequences and control characters.
- **Production Runtime Guardrails:** `env.js` `.superRefine()` blocks dev JWT secrets, identical access/refresh secrets, and default `AI_SERVICE_TOKEN` in production; `db.js` caches in-flight connection promises; `socket.js` allowlists `workspace`/`project` rooms on join/leave with `isValidObjectId` checks and exports `closeSocketServer()` for clean single-shot shutdown in `server.js`.
- **Container & Repo Hygiene:** `/var/run/docker.sock` remains unmounted in `opspilot-api`; `scripts/security-audit.js` verifies zero tracked `.env`/`*.pem`/`*.key` files or hardcoded secret literals across **305** tracked files.

---

## Durability, Observability & AI Evaluations

- **Durable LangGraph Checkpointing:** Async MongoDB checkpointer with eager `ping()` fallback and TTL-protected writes (`$setOnInsert`) so interrupted HITL workflows survive restarts and resume safely via `Command(resume=...)`.
- **Distributed Tracing:** W3C `traceparent` propagated end-to-end (`Express → FastAPI → LangGraph`) with recursive secret redaction preserving token telemetry (`totalTokens`, `promptTokens`) in `/traces`.
- **Prometheus Metrics:** Exposed at `/metrics` and scraped via `infra/observability/prometheus.yml`.
- **Hard-Fail AI Evals (`apps/ai-service/evals/`):**
  - Deterministic CI gate: `run_evals.py --fail-below 0.9` against `golden_dataset_v1.json` enforces **`tenant_isolation_rate == 1.0` as an independent hard-fail condition** (cannot be masked by averaging).
  - Live nightly workflow: `.github/workflows/nightly-live-evals.yml` (`run_live_evals.py`, supporting `--judge-model` and split token pricing).
- **Closed-Loop Procedural Learning:** Rejection notes stage `candidate` policies in `ProceduralPolicy`, never auto-activated without explicit `ai:approve_high_risk` approval.

---

## Quick Start — Local Development

### Prerequisites
- Node.js `>= 20.0.0`, npm `>= 10.0.0`
- Python `3.12` (recommended venv at `apps/ai-service/.venv`)
- Docker Desktop (for Redis, Prometheus, or full Compose stack)
- MongoDB Atlas URI (or local MongoDB) and Google Gemini API key

### Setup

```bash
# 1. Install Node workspace dependencies
npm ci

# 2. Configure environment (never commit .env or *.pem)
cp .env.example .env
node scripts/validate-env.js

# 3. Install Python AI service dependencies (incl. dev/test tools)
python -m venv apps/ai-service/.venv
# Windows:
apps\ai-service\.venv\Scripts\python.exe -m pip install -r apps/ai-service/requirements-dev.txt
# macOS/Linux:
# apps/ai-service/.venv/bin/python -m pip install -r apps/ai-service/requirements-dev.txt

# 4. Optional: Create MongoDB Atlas Vector Search index
npm run atlas:index

# 5. Start Redis (infra only) and run services
npm run infra:up
npm run dev:api   # Express + Socket.IO on http://localhost:4000
npm run dev:web   # Vite frontend on http://localhost:5173
```

Start the FastAPI AI service separately:
```bash
cd apps/ai-service
.venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
```

---

## Full Docker Compose Stack

```bash
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d
```

| Service | Container | Port | Health Endpoint |
| --- | --- | --- | --- |
| **Web (Nginx + Vite dist)** | `opspilot-web` | `http://localhost:5173` | `/` |
| **API (Express + Socket.IO)** | `opspilot-api` | `http://localhost:4000` | `/health`, `/ready`, `/metrics` |
| **AI Service (FastAPI + LangGraph)** | `opspilot-ai-service` | `http://localhost:8000` | `/health` |
| **Redis 7** | `opspilot-redis` | `6379` | `redis-cli ping` |
| **Prometheus** | `opspilot-prometheus` | `http://localhost:9090` | `/-/healthy` |

---

## Testing, CI & Operational Scripts

```bash
# Security, lint & environment checks
node scripts/security-audit.js
node scripts/validate-env.js
npm run lint -w @opspilot/api

# Backend API tests (27 Vitest suites, standardized MongoMemoryServer 7.0.24)
npm run test:api
npm run test:security -w @opspilot/api
npm run test:api -- src/remediation.p0p1.test.js src/coder.policy.test.js src/jarvis.actions.test.js

# Python AI service tests & deterministic eval gate
cd apps/ai-service && .venv/Scripts/python.exe -m pytest -v
cd apps/ai-service && .venv/Scripts/python.exe evals/run_evals.py --fail-below 0.9

# Frontend unit tests (voice & navigation)
node --test apps/web/src/features/jarvis/voice/voice.test.mjs apps/web/src/features/jarvis/navigation/navigation.test.mjs

# Frontend production build (zero chunk-size warnings)
npm run build:web

# Playwright Chromium E2E (isolated in-memory DB + mock AI harness)
npm run test:e2e
npm run test:e2e:headed
npm run test:e2e:report

# GitHub webhook local dev tunnel & inspection
npm run webhook:tunnel
npm run webhook:inspect
npm run webhook:test
```

> **Note:** `playwright.config.js` binds ports `4000` and `5173` with `reuseExistingServer: false`. Stop `opspilot-api` and `opspilot-web` before running `npm run test:e2e` locally.

---

## Verified Evidence Matrix

| Gate | Status | Verified Evidence |
| --- | --- | --- |
| **API Lint** | ✅ Pass | `npm run lint -w @opspilot/api` exit `0` |
| **Backend API Tests (Vitest)** | ✅ Pass | **`38/38` suites · `108/108` tests** passing (`sandbox.worker.e2e`, `reliability.benchmark`, `voice`, `mcp`, `jarvis.*`, `remediation.p0p1`, `security.stage5`, `coder.policy`, `sandbox.runner`, `enterprise.identity`) |
| **Python AI Service (pytest)** | ✅ Pass | **`63/63` tests** passing (`16.26s`, incl. `test_ml_evals.py`, `test_multi_agent_benchmarks.py`, `test_gemini_models.py`, `test_ollama_config.py`, `test_voice_token.py`, `test_config_production.py`, `test_ai_upgrades.py`, `test_hardening_20files.py`) |
| **AI & ML Benchmark Gates** | ✅ Pass | `run_evals.py` (**`1.0`**) · `run_multi_agent_benchmarks.py` (**`0.9417`**, `tenantIsolationRate == 1.0`) · `run_ml_evals.py` (**`1.0`**, `MAE: 0.92`, `F1: 1.0`) |
| **Secret & Tracked File Audit** | ✅ Pass | `node scripts/security-audit.js` — **`363` tracked files clean**, zero secret literals |
| **Isolated Sandbox Worker Image** | ✅ Built | `docker compose -f infra/docker/docker-compose.yml --profile sandbox build sandbox-worker` (`16s`, non-root `1001:1001`, `read_only: true`, zero secrets) |
| **Frontend Unit Tests & Build** | ✅ Pass | **`17/17`** `node --test` passing (`428ms`); `npm run build:web` clean (`3703` modules, **`0` chunk-size warnings**) |
| **Playwright Chromium E2E** | ✅ Pass | `npm run test:e2e` **`7/7` passing** (`2.5m` — auth, GitHub Intel, `Ctrl+J` HITL stream/diff/approve/reject, dual-browser Socket.IO sync + HTTP `409`, RBAC `403`, reconnect) |
| **Live 22-Section JARVIS Drill (API + Headed Chrome)** | ✅ Pass | **50/50** live API tool checks, **4/4** deterministic workflows, **3/3** MCP JSON-RPC 2.0, **6/6** security/adversarial checks, and **32/32** headed Chrome text commands (**0** console errors, **0** HTTP ≥ 400 errors; toast moved to `bottom-left`) |
| **Enterprise Obsidian UI & Live Zero-Refresh E2E** | ✅ Pass | Verified live in Chrome — **`0` console errors**, **`0` HTTP ≥ 400 errors** across 101 requests; `Jarvis Live QA` + `JARV-1` rendered dynamically with zero refresh; all 12 sidebar routes clean; `/coder` footer & `/board` selector unclipped |
| **Live GitHub Webhook E2E (Smee)** | ✅ Pass | Genuine `push` SHA `847f96cad47e73602496cfcfdebb2064b9718bf5` & PR #3 `opened`/`closed`/`merged` persisted under org `6b2ec78395f2da70873f3371` |
| **Live JARVIS → Dev Workforce → PRs** | ✅ Pass | Live `/v1/coder/plan` C++ test generated `add_numbers.cpp` + `README.md` via `gemini-3.5-flash-lite`; Draft PRs: [`Sai-Siddhartha-T/Demo#1`](https://github.com/Sai-Siddhartha-T/Demo/pull/1) & [`#2`](https://github.com/Sai-Siddhartha-T/Demo/pull/2) |
| **Gemini Live Voice (Browser)** | ✅ Pass | Constrained `v1beta` ephemeral token (`26` read + `19` action tools, `models/gemini-live-1`), HTTP `101` WebSocket, live PCM16 audio & manual voice command verification |
| **Live Docker Compose Stack** | ✅ Pass | All 5 containers **`healthy`** (`opspilot-ai-service`, `opspilot-api`, `opspilot-web`, `opspilot-redis`, `opspilot-prometheus`); `socketAdapter: "redis"`, `/var/run/docker.sock` unmounted |

---

## Honest Limitations & Roadmap

- **Production External Infrastructure (M1 / M4 / M5):** While local code, contracts, and tests are complete and healthy in Docker Compose, production cutover still requires: (1) cloud/VM host, DNS & TLS certs for `infra/docker/docker-compose.prod.yml` (M1), (2) live OIDC IdP credentials (`OIDC_*`) in production env (M4), and (3) dedicated Linux gVisor / Firecracker worker nodes for remote sandbox execution (M5; `opspilot-api` stays safely in `policy-only` mode with `/var/run/docker.sock` unmounted).
- **TypeScript Declaration Layer (M6):** Pure JS/JSX runtime is preserved for zero-build shared contracts, with gradual TypeScript declarations added via `tsconfig.base.json`, `jsconfig.json`, `packages/shared/types/index.d.ts`, `apps/api/types/services.d.ts`, and `apps/web/types/jarvis.d.ts` (see [docs/TYPESCRIPT_MIGRATION.md](../docs/TYPESCRIPT_MIGRATION.md)).

---

## Documentation Index

| Document | Purpose |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | Codified engineering invariants (HITL lifecycle, SOC 2, live UI sync, verification) |
| [docs/IMPROVEMENTS_BENCHMARK_REPORT.md](../docs/IMPROVEMENTS_BENCHMARK_REPORT.md) | Measured 4-pillar benchmarks: sandbox worker E2E, 24-scenario multi-agent eval, 10-way concurrency & ML metrics |
| [docs/JARVIS_22_SECTION_ACCEPTANCE_REPORT.md](../docs/JARVIS_22_SECTION_ACCEPTANCE_REPORT.md) | Live 22-section JARVIS acceptance report, Workflows A–F, defects fixed & exact test results |
| [docs/JARVIS_22_SECTION_BASELINE.md](../docs/JARVIS_22_SECTION_BASELINE.md) | Environment discovery & 22-section route-to-tool baseline |
| [docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json](../docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json) | Machine-readable inventory of all 58 canonical JARVIS tools across text/voice/MCP |
| [docs/IMPLEMENTATION_STATUS.md](../docs/IMPLEMENTATION_STATUS.md) | Module-by-module implementation matrix |
| [docs/PRODUCTION_READINESS_FINAL_REPORT.md](../docs/PRODUCTION_READINESS_FINAL_REPORT.md) | Production readiness gates & operational status |
| [docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md](../docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md) | Pre-launch production hosting checklist |
| [docs/PRODUCTION_RUNBOOK.md](../docs/PRODUCTION_RUNBOOK.md) | Incident response, recovery & ops runbook |
| [docs/GITHUB_WEBHOOK_E2E_VALIDATION.md](../docs/GITHUB_WEBHOOK_E2E_VALIDATION.md) | Genuine GitHub `push` & `pull_request` webhook evidence |
| [docs/GITHUB_MULTI_TENANT_INSTALLATION.md](../docs/GITHUB_MULTI_TENANT_INSTALLATION.md) | Self-service GitHub App OAuth & tenant mapping |
| [docs/GEMINI_LIVE_VOICE.md](../docs/GEMINI_LIVE_VOICE.md) | Gemini Live `v1beta` ephemeral token & Web Audio architecture |
| [docs/PLAYWRIGHT_E2E.md](../docs/PLAYWRIGHT_E2E.md) | Browser E2E harness, fixtures & CI artifacts |
| [docs/AI_EVALUATION_FRAMEWORK.md](../docs/AI_EVALUATION_FRAMEWORK.md) | Golden dataset & deterministic/live evaluation framework |
| [docs/LANGGRAPH_DURABILITY.md](../docs/LANGGRAPH_DURABILITY.md) | MongoDB checkpointing & HITL resume semantics |
| [docs/OBSERVABILITY_ARCHITECTURE.md](../docs/OBSERVABILITY_ARCHITECTURE.md) | W3C tracing, Prometheus metrics & Trace Explorer |
| [docs/SECURITY_VALIDATION.md](../docs/SECURITY_VALIDATION.md) | Security audit methodology, RBAC & SSRF boundaries |
| [docs/TYPESCRIPT_MIGRATION.md](../docs/TYPESCRIPT_MIGRATION.md) | Rationale for pure JS/JSX & incremental migration path |
