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
  <img src="https://img.shields.io/badge/API%20Tests-27%2F27%20Suites%20(77%2F77)-10B981?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 77/77" />
  <img src="https://img.shields.io/badge/AI%20Tests-48%2F48%20Pytest%20%7C%20Eval%201.0-6366F1?style=flat-square&logo=pytest&logoColor=white" alt="Pytest 48/48" />
  <img src="https://img.shields.io/badge/E2E-Playwright%205%2F5-34D399?style=flat-square&logo=playwright&logoColor=white" alt="Playwright 5/5" />
  <img src="https://img.shields.io/badge/Governance-SOC%202%20CC6.8%20%2B%20HITL-F59E0B?style=flat-square" alt="SOC 2 + HITL" />
  <img src="https://img.shields.io/badge/Security%20Audit-305%20Files%20Clean-0EA5E9?style=flat-square" alt="Security Audit Clean" />
</p>

[Architecture](#architecture-overview) · [Security Model](#security-multi-tenancy--compliance-model) · [AI & Multi-Agent Plane](#ai--multi-agent-intelligence-plane) · [JARVIS (Text + Voice)](#jarvis-autonomous-command-center-text--live-voice) · [Dev Workforce](#enterprise-autonomous-developer-workforce-soc-2-aligned) · [Quick Start](#quick-start--local-development) · [Verified Evidence](#verified-evidence-matrix)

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
| **Disconnected voice assistants** | Separate STT/TTS bolt-ons | Full-duplex **Gemini Live `v1beta`** (`AudioWorklet`, 16 kHz PCM16 in / 24 kHz out) sharing the exact same RBAC dispatcher & live query cache |
| **Session & webhook fragility** | Non-atomic refresh tokens & silent drops | Atomic refresh rotation + reuse-detection family revocation, `E11000` webhook dedup, BullMQ retries (`rethrowOnError`), and graceful shutdown |
| **Generic SaaS dashboards** | Flat dark rectangles & overlapping drawers | **Unblurred optical Crystal Glass Command Center**, bespoke hexagonal SVG emblem, 60fps 3D particle canvas & non-overlapping `Cmd/Ctrl+J` drawer |

---

## Table of Contents

- [At a Glance](#at-a-glance)
- [Architecture Overview](#architecture-overview)
- [HITL & Zero-Trust Execution Sequence](#hitl--zero-trust-execution-sequence)
- [Crystal Glass Command Center & Design System](#crystal-glass-command-center--design-system)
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
| **Backend API (`apps/api`)** | **16** Express domain routers · **7** Mongoose model modules · **8** core services · **4** shared utilities |
| **AI Service (`apps/ai-service`)** | **6** modular FastAPI routers · **8** LangGraph specialists + `coder_graph` · shared `MongoClient` pool |
| **RBAC Matrix** | **7** roles × **23** granular permissions (`@opspilot/shared`) |
| **JARVIS Agent Platform** | **45** Zod-validated, risk-classed (`R0`–`R4`) tools + **22**-route navigation bridge |
| **LLM Providers** | Google Gemini (`gemini-2.5-flash` default in AI service; `gemini-live` `v1beta` for voice) + OpenAI / Anthropic / Ollama adapters |
| **Automated Test Suites** | **27** Vitest API suites (**77/77** tests) · **12** pytest suites (**48/48** tests) · **2** `node --test` suites (**15/15** tests) · **3** Playwright specs (**5/5** passing) |
| **AI Evaluation Gate** | `golden_dataset_v1.json` — **`overallScore: 1.0`**, independent hard-fail **`tenant_isolation_rate == 1.0`** |
| **Security & Repo Hygiene** | **305** tracked files passing `scripts/security-audit.js` · **41** docs in `docs/` · invariants codified in `AGENTS.md` |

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
  API->>DB: Atomic CAS transition (pending_approval -> executing; loser gets 409)
  API->>API: Verify payloadHash & re-run SOC 2 CC6.8 evaluateCoderPolicy()
  API->>GH: Execute using server-side GitHub App installation token
  GH-->>API: Draft PR URL & commit SHA
  API->>DB: Persist result + AuditLog + sync CodingSession
  API-->>Web: Emit live update & invalidate TanStack Query cache
```

---

## Crystal Glass Command Center & Design System

OpsPilot delivers a bespoke, zero-WebGL, high-contrast command interface (**0** Vite chunk-size warnings):

- **Bespoke Brand Emblem (`OpsPilotLogo.jsx`):** Faceted hexagonal crystal frame, dashed orbital precision ring, calibration ticks, aerospace delta chevron, and glowing core beacon rendered as crisp inline SVG in the sidebar and background stage.
- **Unblurred Optical Crystal Glass (`index.css`, `CrystalCard.jsx`):** Pure see-through panes (`backdrop-filter: none`, whisper-thin specular fill) so living background geometry stays **razor-sharp** straight through every card — shining ice-blue beveled edges, zero-re-render cursor-tracked `--mouse-x`/`--mouse-y` gleam, diagonal hover sheen, and semantic status edge tones (`crimson`, `emerald`, `amber`).
- **60fps HiDPI 3D Particle Sculpture (`CrystalBackdrop.jsx`):** ~1,200-particle Fibonacci neural shell with harmonic breathing wave, ~340-particle trailing dispersion plume, prismatic rainbow caustic arc, obsidian-indigo architectural grid with damped cursor parallax, and a giant movable 3D-tilting OpsPilot emblem floating behind secondary routes (automatically hidden on `/` to preserve the centered `JarvisIntelligenceCore` hero stage). Honors `prefers-reduced-motion: reduce`.
- **High-Contrast Typography & Layout:** Global `17px` root scale, pure `#FFFFFF` primary ink, `Inter` + `Space Grotesk` + `JetBrains Mono` (`tabular-nums`), and tight sidebar spacing exposing all 6 navigation groups without clipping.
- **Workforce IDE (`/coder`):** 4-pane Cursor/VS Code/Antigravity-style workspace with `layoutId="editor-tab"` spring transitions, Explorer file tree, live Sessions rail, code viewer with Copy & line counts, Terminal/Trace/Plan/SOC 2 drawer, and copy-on-click branch & SHA-256 chips.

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
| **Enterprise & Security** | `/security`, `/team`, `/audit`, `/enterprise`, `/status` | 7-role RBAC, Zod-validated governance policies, scoped API keys (expiry + `lastUsedAt` + anti-escalation), immutable audit log (`@tanstack/react-table`), SSRF guards, MCP JSON-RPC 2.0 (`/api/v1/mcp`) |

---

## AI & Multi-Agent Intelligence Plane

All **20 core files** in `apps/ai-service` have been hardened for production reliability, streaming fidelity, and strict multi-tenant safety:

- **True Token Streaming & Resilience (`providers/factory.py`, `gemini_sdk.py`):** Native `stream()` across Gemini, OpenAI, Anthropic, and Ollama with pooled `httpx.AsyncClient`, jittered retries (including pre-first-token stream retries on `429`/`503`), cached `GeminiProvider`, portable `generate_structured()`, API key passed via `x-goog-api-key` header (never in URL query strings), batched `embed()` (`<=100` chunks with count verification), `model_validate_json()`, and full usage metadata.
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

- **Unified Governed Tool Registry (`45` tools):**
  - **`R0` Reads:** Projects, work items, sprints, incidents, releases, GitHub repos/PRs, overview metrics, coding sessions.
  - **`R1` Navigation:** `nav.open_route` validates against all 22 registered routes (blocking XSS, open redirects, and path traversal).
  - **`R2` Direct Reversible Writes:** `workspace.create`, `project.create`, `sprint.create`, `workitem.create_direct`, `workitem.update_status`, `incident.create`, `release.create`, `team.create`, and **`coder.launch_session`**.
  - **`R3`/`R4` HITL-Gated Consequential Actions:** `github.create_pull_request`, `project.delete`, RBAC/credential changes always pause at `pending_approval`.
- **Single-Prompt Autonomous Workflow:** Issuing *"go to dev workforce section and launch a new coding session to create a simple javascript html welcome banner page and PR to Sai-Siddharth-T/demo"* navigates to `/coder`, fuzzy-matches the connected repository, generates files, passes SOC 2 CC6.8, and queues the HITL Draft PR approval with live TanStack Query invalidation.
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
| **Backend API Tests (Vitest)** | ✅ Pass | **`27/27` suites · `77/77` tests** (`26/26` existing `69/69` in `21.27s` + [remediation.p0p1.test.js](apps/api/src/remediation.p0p1.test.js) `8/8` in `6.61s`) |
| **Python AI Service (pytest)** | ✅ Pass | **`48/48` tests** across `12` suites (incl. `test_ai_upgrades.py` `12/12`, `test_hardening_20files.py` `10/10`, checkpoint restart & HITL resume) |
| **AI Evaluation CI Gate** | ✅ Pass | `run_evals.py --fail-below 0.9` — **`overallScore: 1.0`** (`tenant_isolation_rate == 1.0` hard-fail enforced) |
| **Secret & Tracked File Audit** | ✅ Pass | `node scripts/security-audit.js` — **`305` tracked files clean**, zero secret literals |
| **Frontend Unit Tests & Build** | ✅ Pass | **`15/15`** `node --test` passing; `npm run build:web` clean (`3701` modules, `20.26s`, **`0` chunk-size warnings**, `index-CHPXEX6V.js` `396.51 kB` / `118.63 kB` gzip) |
| **Playwright Chromium E2E** | ✅ Pass | `e2e/jarvis-hitl.spec.js` **`5/5` passing** (`56.9s`: auth, `Ctrl+J` HITL stream/diff/approve/reject, dual-browser Socket.IO sync + HTTP `409`, RBAC `403`, reconnect) |
| **Crystal Glass UI (Live Chrome)** | ✅ Pass | Verified across `/`, `/coder`, `/workflows`, and `/github` — **`0` console errors**, unblurred see-through glass & movable 3D emblem |
| **Live GitHub Webhook E2E (Smee)** | ✅ Pass | Genuine `push` SHA `847f96cad47e73602496cfcfdebb2064b9718bf5` & PR #3 `opened`/`closed`/`merged` persisted under org `6b2ec78395f2da70873f3371` |
| **Live JARVIS → Dev Workforce → PRs** | ✅ Pass | Single-prompt navigation, codegen, SOC 2 CC6.8 gate, empty-repo bootstrap & Draft PRs: [`Sai-Siddhartha-T/Demo#1`](https://github.com/Sai-Siddhartha-T/Demo/pull/1) & [`#2`](https://github.com/Sai-Siddhartha-T/Demo/pull/2) |
| **Gemini Live Voice (Browser)** | ✅ Pass | Constrained `v1beta` ephemeral token, HTTP `101` WebSocket, live PCM16 audio & deduplicated transcripts |
| **Live Docker Rebuild (Latest P0/P1)** | ⏳ Pending | Automated suites pass; container rebuild & smoke verification pending Docker Desktop engine startup |

---

## Honest Limitations & Roadmap

- **Latest Container Smoke Verification:** P0/P1 and AI-service hardening edits are verified by automated suites and production web build; rebuilding and smoke-testing Docker containers requires starting Docker Desktop.
- **Host Docker Socket in Containerized API:** By security design, `opspilot-api` does not mount `/var/run/docker.sock`. In Docker Compose, Dev Workforce executes in `policy-only` mode (full SOC 2 CC6.8 gate + GitHub App PR execution). Roadmap: dedicated remote rootless sandbox runner (Firecracker / gVisor).
- **Production Public HTTPS Webhook Endpoint:** Live delivery is verified via Smee (`scripts/webhook-tunnel.js`). Production deployment requires a permanent TLS-terminated HTTPS endpoint configured in the GitHub App.
- **Structural Follow-Ups (Deferred P2/P3):** Extract `AIActionRequest`/`AgentRun` into `apps/api/src/models/ai.js` and enterprise models into `apps/api/src/models/enterprise.js`; add Redis Socket.IO adapter for horizontal multi-replica scaling; wire full SSO/SCIM backend enforcement.
- **TypeScript Migration:** Deliberately deferred for `packages/shared`, `apps/api`, and `apps/web` to preserve zero-build shared contracts (see [docs/TYPESCRIPT_MIGRATION.md](docs/TYPESCRIPT_MIGRATION.md)).

---

## Documentation Index

| Document | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Codified engineering invariants (HITL lifecycle, SOC 2, live UI sync, verification) |
| [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) | Module-by-module implementation matrix |
| [docs/PRODUCTION_READINESS_FINAL_REPORT.md](docs/PRODUCTION_READINESS_FINAL_REPORT.md) | Production readiness gates & operational status |
| [docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md) | Pre-launch production hosting checklist |
| [docs/PRODUCTION_RUNBOOK.md](docs/PRODUCTION_RUNBOOK.md) | Incident response, recovery & ops runbook |
| [docs/GITHUB_WEBHOOK_E2E_VALIDATION.md](docs/GITHUB_WEBHOOK_E2E_VALIDATION.md) | Genuine GitHub `push` & `pull_request` webhook evidence |
| [docs/GITHUB_MULTI_TENANT_INSTALLATION.md](docs/GITHUB_MULTI_TENANT_INSTALLATION.md) | Self-service GitHub App OAuth & tenant mapping |
| [docs/GEMINI_LIVE_VOICE.md](docs/GEMINI_LIVE_VOICE.md) | Gemini Live `v1beta` ephemeral token & Web Audio architecture |
| [docs/PLAYWRIGHT_E2E.md](docs/PLAYWRIGHT_E2E.md) | Browser E2E harness, fixtures & CI artifacts |
| [docs/AI_EVALUATION_FRAMEWORK.md](docs/AI_EVALUATION_FRAMEWORK.md) | Golden dataset & deterministic/live evaluation framework |
| [docs/LANGGRAPH_DURABILITY.md](docs/LANGGRAPH_DURABILITY.md) | MongoDB checkpointing & HITL resume semantics |
| [docs/OBSERVABILITY_ARCHITECTURE.md](docs/OBSERVABILITY_ARCHITECTURE.md) | W3C tracing, Prometheus metrics & Trace Explorer |
| [docs/SECURITY_VALIDATION.md](docs/SECURITY_VALIDATION.md) | Security audit methodology, RBAC & SSRF boundaries |
| [docs/TYPESCRIPT_MIGRATION.md](docs/TYPESCRIPT_MIGRATION.md) | Rationale for pure JS/JSX & incremental migration path |
