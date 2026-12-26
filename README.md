<div align="center">

# OpsPilot

**AI-Native Engineering Operations & Autonomous Intelligence Platform**

*One command surface for project delivery, GitHub intelligence, multi-agent LangGraph orchestration, an autonomous SOC 2-aligned developer workforce, live Gemini voice, and human-governed execution.*

<p>
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite-38BDF8?style=flat-square&logo=react&logoColor=white" alt="React 18 + Vite" />
  <img src="https://img.shields.io/badge/Control%20Plane-Node.js%20%2B%20Express-10B981?style=flat-square&logo=node.js&logoColor=white" alt="Node.js + Express" />
  <img src="https://img.shields.io/badge/AI%20Plane-Python%203.12%20%2B%20FastAPI-6366F1?style=flat-square&logo=fastapi&logoColor=white" alt="Python 3.12 + FastAPI" />
  <img src="https://img.shields.io/badge/Agents-LangGraph%20(8%20Specialists)-22D3EE?style=flat-square" alt="LangGraph 8 Agents" />
  <img src="https://img.shields.io/badge/Voice-Gemini%20Live%20v1beta-818CF8?style=flat-square&logo=google&logoColor=white" alt="Gemini Live v1beta" />
  <img src="https://img.shields.io/badge/Governance-SOC%202%20CC6.8%20%2B%20HITL-F59E0B?style=flat-square" alt="SOC 2 + HITL" />
  <img src="https://img.shields.io/badge/E2E-Playwright%205%2F5-34D399?style=flat-square&logo=playwright&logoColor=white" alt="Playwright 5/5" />
  <img src="https://img.shields.io/badge/Security%20Audit-284%20Files%20Clean-0EA5E9?style=flat-square" alt="Security Audit Clean" />
</p>

[Architecture](#architecture-overview) · [Crystal Glass UI](#crystal-glass-command-center--design-system) · [JARVIS (Text + Voice)](#jarvis-autonomous-command-center-text--live-voice) · [Dev Workforce](#enterprise-autonomous-developer-workforce-soc-2-aligned) · [Quick Start](#quick-start--local-development) · [Verified Evidence](#verified-production-evidence)

</div>

---

> **Core Security Invariant:** Autonomous agents may investigate, plan, navigate, generate code, and run safe policy checks — while **the Node.js API and authorized human reviewers remain the sole authority** for tenant isolation, RBAC enforcement, consequential writes, and external GitHub operations.

## Why OpsPilot?

Most AI coding tools sit *outside* your engineering platform as disconnected chat boxes. OpsPilot embeds a **real, governed multi-agent operating layer directly inside** the control plane that owns your sprints, incidents, repositories, audit logs, and approvals:

| Challenge | Traditional Chatbots / Bolt-ons | OpsPilot |
| --- | --- | --- |
| **Hallucinated repo status** | Summarizes stale context or guesses | Evidence-backed tool calls (`github.inspect_repository`, `ops.analyze_risks`, `coder.list_sessions`) with `_Evidence:_` citations |
| **Unsafe autonomous writes** | Executes side effects with shared tokens | Single-authority Node.js RBAC + mandatory HITL approvals with canonical SHA-256 `payloadHash` & atomic CAS |
| **Blind coding agents** | Dumps unverified snippets into chat | Full **4-pane Workforce IDE (`/coder`)**, deterministic **SOC 2 CC6.8** secret/path gate, empty-repo bootstrap & GitHub App Draft PRs |
| **Disconnected voice** | Separate STT/TTS wrappers | Full-duplex **Gemini Live `v1beta`** (`AudioWorklet`, 16 kHz in / 24 kHz out) sharing the exact same RBAC dispatcher & live query cache |
| **Generic SaaS dashboards** | Flat dark cards & cramped drawers | **Unblurred optical Crystal Glass Command Center**, bespoke aerospace emblem, 60fps 3D particle canvas & non-overlapping `Cmd/Ctrl+J` drawer |

---

## Table of Contents

- [At a Glance](#at-a-glance)
- [Architecture Overview](#architecture-overview)
- [Crystal Glass Command Center & Design System](#crystal-glass-command-center--design-system)
- [Repository Structure](#repository-structure)
- [Core Platform Capabilities](#core-platform-capabilities)
- [JARVIS Autonomous Command Center (Text + Live Voice)](#jarvis-autonomous-command-center-text--live-voice)
- [Enterprise Autonomous Developer Workforce (SOC 2 Aligned)](#enterprise-autonomous-developer-workforce-soc-2-aligned)
- [Security, Multi-Tenancy & Compliance Model](#security-multi-tenancy--compliance-model)
- [Durability, Observability & AI Evaluations](#durability-observability--ai-evaluations)
- [Quick Start — Local Development](#quick-start--local-development)
- [Full Docker Compose Stack](#full-docker-compose-stack)
- [Testing, CI & Operational Scripts](#testing-ci--operational-scripts)
- [Verified Production Evidence](#verified-production-evidence)
- [Honest Limitations & Roadmap](#honest-limitations--roadmap)
- [Documentation Index](#documentation-index)

---

## At a Glance

| Dimension | Verified Inventory |
| --- | --- |
| **Monorepo Architecture** | Pure JavaScript/JSX (`packages/shared`, `apps/api`, `apps/web`) + Python 3.12 (`apps/ai-service`) |
| **Frontend Views** | **22** registered routes (**21** page modules), lazy-loaded Vite build (`0` chunk-size warnings) |
| **Backend API** | **16** Express domain routers, **7** Mongoose model modules, **8** core services |
| **RBAC Matrix** | **7** roles × **23** granular permissions (`@opspilot/shared`) |
| **JARVIS Agent Platform** | **45** Zod-validated, risk-classed (`R0`–`R4`) tools + **8** specialized LangGraph agents |
| **Voice Stack** | Google Gemini Live API (`v1beta` constrained ephemeral tokens, 16 kHz PCM16 in / 24 kHz out) |
| **Real-Time & Async** | Socket.IO authenticated org/project rooms + BullMQ & Redis workers |
| **AI & Data Layer** | Google Gemini SDK (`gemini-3.5-flash-lite` primary; OpenAI/Anthropic/Ollama adapters), MongoDB Atlas + Vector Search |
| **Automated Test Suites** | **26+** Vitest API suites · **10** pytest suites (**26** tests) · **2** `node --test` suites (**15** tests) · **3** Playwright E2E specs |
| **Frontend Design System** | Zero-blur optical **Crystal Glass Command Center**, bespoke SVG brand emblem, 60fps HiDPI 3D particle canvas, `17px` crisp typography |
| **CI/CD Pipelines** | `ci.yml` + `nightly-live-evals.yml` (secret audit, env check, build, tests, evals, Compose validation) |
| **Repo Hygiene** | **284** tracked files passing `scripts/security-audit.js`; engineering invariants codified in `AGENTS.md` |

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["Browser Client (apps/web)"]
    UI["React 18 + Vite + Tailwind<br/>22 Routes & assistant-ui"]
    Voice["Gemini Live AudioWorklet<br/>16kHz PCM16 In / 24kHz Out"]
  end

  subgraph ControlPlane["Authoritative Control Plane (apps/api)"]
    API["Express API + RBAC<br/>16 Domain Routers & MCP"]
    HITL["HITL Approval Engine<br/>payloadHash + Atomic CAS"]
    Policy["SOC 2 CC6.8 Policy Gate<br/>& GitHub App Executor"]
    RT["Socket.IO Server<br/>Tenant-Verified Rooms"]
    Queue["BullMQ Workers<br/>GitHub Webhooks & Jobs"]
  end

  subgraph AIPlane["Intelligence Plane (apps/ai-service)"]
    FastAPI["FastAPI Service<br/>x-service-token + traceparent"]
    LG["LangGraph Orchestrator<br/>8 Agents + coder_graph"]
    RAG["Atlas Vector Search RAG<br/>+ ML Forecasting Pipeline"]
  end

  subgraph DataInfra["Data & External Systems"]
    Mongo[("MongoDB Atlas<br/>App Data · Audit · Checkpoints")]
    Redis[("Redis 7<br/>BullMQ · Rate Limit · Dedup")]
    Gemini["Google Gemini API<br/>Text · Embeddings · Live Voice"]
    GitHub["GitHub App<br/>OAuth · Webhooks · Draft PRs"]
    Prom["Prometheus<br/>/metrics Scraping"]
  end

  UI -->|"JWT + REST + SSE"| API
  UI <-->|"Authenticated WebSockets"| RT
  Voice -.->|"Ephemeral v1beta Token"| Gemini
  Voice -->|"Governed Tool Calls"| API
  API -->|"Internal Token + W3C Trace"| FastAPI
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

### Architectural Principles

1. **Single Authority for Authorization & Tenancy:** `apps/api` derives `orgId` and `userId` strictly from verified server sessions (JWT or scoped API keys). Neither the browser nor `apps/ai-service` can bypass RBAC or tenant isolation.
2. **Pure JS/JSX Control Plane & Python AI Plane:** Node.js excels at I/O-bound REST, Socket.IO, webhooks, and BullMQ orchestration; Python 3.12 handles LangGraph, Gemini SDK, RAG chunking/embeddings, and scikit-learn/numpy forecasting.
3. **Zero Unverified Tool Output:** Every consequential AI action (`AIActionRequest`) carries a canonical SHA-256 `payloadHash`, `payloadVersion`, immutable `AuditLog` entry, and server-side policy verification immediately before execution.
4. **Honest Runtime Reporting:** When `/var/run/docker.sock` is intentionally unmounted inside `opspilot-api` (defense in depth), `/api/v1/coder/status` explicitly reports `sandboxMode: "policy-only"` and `sandboxNote` rather than failing silently or pretending container sandboxing is active.

---

## Crystal Glass Command Center & Design System

OpsPilot ships a bespoke, high-contrast command-center interface engineered for long engineering sessions — **zero WebGL/Three.js bundle overhead** (`0` chunk-size warnings):

- **Redesigned Brand Emblem (`OpsPilotLogo.jsx`):** Faceted hexagonal crystal frame, dashed orbital precision ring, calibration ticks, glowing aerospace delta chevron, and luminous core beacon rendered as crisp inline SVG in both the sidebar and background stage.
- **Unblurred Optical Crystal Glass (`index.css`, `CrystalCard.jsx`):**
  - Pure see-through panes (`backdrop-filter: none`, whisper-thin specular fill) so living background geometry stays **100% razor-sharp** straight through every card — zero muddy frosting.
  - Shining ice-blue beveled edges, zero-re-render cursor-tracked `--mouse-x`/`--mouse-y` border gleam, diagonal hover sheen, and semantic status edge tones (`crimson` for open incidents, `emerald`, `amber`).
- **60fps HiDPI 3D Particle Sculpture & Movable Emblem (`CrystalBackdrop.jsx`):**
  - **~1,200-particle Fibonacci neural shell** with harmonic breathing wave and depth-sorted sizing/alpha.
  - **~340-particle trailing dispersion plume** + **prismatic rainbow caustic arc** sweeping beneath the lower contour.
  - **Precision obsidian-indigo architectural grid** with calibration dots and damped cursor parallax.
  - **Giant movable 3D-tilting OpsPilot emblem** floating cleanly behind secondary routes (`/github`, `/coder`, `/workflows`, etc.) and **automatically hidden on `/`** so it never clashes with the centered `JarvisIntelligenceCore` orbital radar core.
  - Fully respects `prefers-reduced-motion: reduce`.
- **High-Contrast Typography & Responsive Layout:** Global `17px` root scale, pure `#FFFFFF` primary ink, lifted slate secondary tokens, `Inter` + `Space Grotesk` + `JetBrains Mono` with `tabular-nums`, and tight sidebar pacing so all 6 navigation groups (including `INFRASTRUCTURE`) fit cleanly without clipping.
- **Workforce IDE (`/coder`):** 4-pane Cursor/VS Code/Antigravity-style workspace with `layoutId="editor-tab"` spring transitions, Explorer file tree, live Sessions rail, code viewer with Copy & line count, Terminal/Trace/Plan/SOC 2 drawer, and copy-on-click branch & SHA-256 chips.

---

## Repository Structure

```text
OpsPilot/
├── AGENTS.md                        # Codified workspace engineering invariants (HITL, SOC 2, live UI)
├── playwright.config.js             # Chromium E2E harness config (isolated in-memory DB + mock AI)
├── packages/
│   └── shared/src/                  # Shared pure-JS contracts (zero build step)
│       ├── events.js                # Socket.IO event names (incl. HITL & real-time sync)
│       ├── rbac.js                  # 7 roles × 23 granular permissions + hasPermission()
│       ├── schemas.js               # Shared Zod validation schemas
│       └── index.js
├── apps/
│   ├── api/src/                     # Node.js / Express / Mongoose / Socket.IO / BullMQ backend
│   │   ├── app.js                   # Helmet, CORS, IP-normalized rate limit, tracing, metrics
│   │   ├── middleware/              # auth, apiKeyAuth, errorHandler, metrics, requestId, tracing, validate
│   │   ├── models/                  # 7 modules: codingSession, engineering, github, identity,
│   │   │                            # proceduralPolicy, toolExecution, traceSpan
│   │   ├── jarvis/                  # 45 governed tools & workflows:
│   │   │                            # toolRegistry, moduleTools, actionTools, toolDispatcher, workflows, insights
│   │   ├── queues/                  # BullMQ GitHub webhook processor (HMAC + delivery dedup)
│   │   ├── realtime/socket.js       # Membership-verified Socket.IO rooms
│   │   ├── routes/                  # 16 routers: ai, auth, brain, coder, engineering, enterprise,
│   │   │                            # github, health, jarvis, mcp, ops, orgs, predictions, sre, voice, workflows
│   │   ├── services/                # 8 services: audit, coderPolicy, coderRunner, github,
│   │   │                            # githubActions, repoTools, sandbox, sandboxStream
│   │   └── *.test.js                # 25 Vitest integration, security, HITL, MCP, SRE & policy suites
│   ├── web/src/                     # React 18 / Vite / Tailwind / TanStack Query / Zustand / assistant-ui
│   │   ├── index.css                # Zero-blur optical .crystal-card system & high-contrast typography tokens
│   │   ├── components/
│   │   │   ├── brand/               # OpsPilotLogo.jsx (hexagonal prism & delta chevron SVG emblem)
│   │   │   ├── crystal/             # CrystalBackdrop.jsx (3D particles + movable emblem), CrystalCard.jsx
│   │   │   ├── jarvis/              # JarvisIntelligenceCore.jsx (orbital command orb)
│   │   │   ├── layout/              # AppShell (responsive --jarvis-offset), CommandPalette (Cmd/Ctrl+K)
│   │   │   └── visualization/       # TelemetryGauge.jsx (crystal radial neon-gradient gauges)
│   │   ├── features/
│   │   │   ├── jarvis/              # JarvisDrawer, JarvisHeader, JarvisThread, JarvisComposer,
│   │   │   │                        # JarvisRuntimeProvider, JarvisStore, hooks/useJarvisStream,
│   │   │   │                        # navigation/{navigationRegistry,useJarvisNavigator,navigation.test.mjs},
│   │   │   │                        # voice/{JarvisVoicePanel,useJarvisVoice,geminiLiveClient,
│   │   │   │                        #        voiceTranscriptManager,audioUtils,voice.test.mjs},
│   │   │   │                        # runtime/{sseParser,messageConverter}, tools/
│   │   │   ├── approvals/           # ApprovalCard, ApprovalDiffDialog, ApprovalDecisionDialog,
│   │   │   │                        # ApprovalQueue, RiskBadge, useApprovals, useApprovalActions
│   │   │   └── shared/              # RealtimeProvider, useRealtimeEvents
│   │   ├── pages/                   # 21 page modules backing 22 routed views
│   │   └── public/worklets/         # pcm16-capture-processor.js (AudioWorklet mic capture)
│   └── ai-service/                  # Python 3.12 / FastAPI / LangGraph / Gemini SDK / ML
│       ├── app/agents/              # graph.py (8 agents), coder_graph.py (real codegen),
│       │                            # mongo_checkpointer.py, memory.py, permissions.py, sse_normalizer.py
│       ├── app/ml/pipeline.py       # OLS sprint forecast, z-score workload, defect clustering, release risk
│       ├── app/observability/       # W3C traceparent extraction & secret-redacted spans
│       ├── app/providers/           # factory.py + gemini_sdk.py (+ OpenAI/Anthropic/Ollama adapters)
│       ├── app/rag/                 # chunker.py + store.py (Atlas Vector Search $vectorSearch)
│       ├── evals/                   # golden_dataset_v1.json + run_evals.py
│       ├── requirements.txt         # Pinned FastAPI, LangGraph 0.2.60, langchain-core 0.3.86, google-genai
│       └── tests/                   # 10 pytest suites (26 tests)
├── e2e/                             # Playwright Chromium specs (auth, github, jarvis-hitl) + harness
├── infra/
│   ├── docker/                      # docker-compose.yml, Dockerfile.{api,web,ai}, nginx.conf, nginx.prod.conf
│   └── observability/               # prometheus.yml
├── scripts/                         # 8 utilities: atlas index, env validator, secret audit,
│                                    # webhook tunnel/inspect/test, live & RAG verifiers
├── docs/                            # 40+ architecture, validation, checklist & runbook documents
└── .github/workflows/               # ci.yml & nightly-live-evals.yml
```

---

## Core Platform Capabilities

| Domain | Routes / Endpoints | Key Capabilities |
| --- | --- | --- |
| **Command Center & Projects** | `/`, `/projects`, `/board`, `/sprints`, `/issues` | Multi-tenant orgs/workspaces, drag-and-drop Kanban (`@dnd-kit`), sprint lifecycle, issue tracking (`PROJ-N`), live Socket.IO updates |
| **GitHub Intelligence** | `/github`, `/api/v1/github/*` | Self-service GitHub App OAuth installation (`GitHubOAuthState` single-use nonce), multi-tenant installation mapping, repo/PR/commit sync, raw-body HMAC webhook receiver + BullMQ dedup |
| **Company Brain (RAG)** | `/brain`, `/api/v1/brain/*` | Overlapping chunker, Gemini embeddings, MongoDB Atlas `$vectorSearch` strictly scoped by `orgId` |
| **AI Approvals (HITL)** | `/approvals`, `/api/v1/ai/*` | Shared `AIActionRequest` source of truth, canonical `payloadHash` + `payloadVersion`, atomic CAS preventing double-approval (`[200, 409]`), diff viewer (`react-diff-viewer-continued`), rejection feedback & procedural policy staging |
| **Autonomous Dev Workforce** | `/coder`, `/api/v1/coder/*` | Full source code generation, expandable code viewer with Copy & line count, SOC 2 CC6.8 policy/secret gate, empty-repo `main` auto-bootstrap, Draft PR creation via GitHub App, inline Approve/Reject/Retry/Cancel |
| **Multi-Agent Monitor & Traces** | `/agents`, `/traces` | 8 specialized LangGraph agents (Supervisor, Eng Manager, Developer, Code Review, QA, DevOps, SRE, Security, Documentation), React Flow visualization, W3C `traceparent` distributed span explorer |
| **SRE, Incidents & Releases** | `/incidents`, `/services`, `/releases`, `/api/v1/sre/*` | Service catalog, SLOs, alert deduplication, proactive SRE triage, Prometheus `/metrics`, release lifecycle |
| **Workflow Automation Studio** | `/workflows`, `/api/v1/workflows/*` | Visual node graph with human-approval pause/resume gates |
| **Predictive Intelligence (ML)** | `/predictions`, `/analytics` | OLS sprint completion forecast, z-score workload imbalance detection, defect clustering, release risk scoring |
| **Enterprise & Security** | `/security`, `/team`, `/audit`, `/enterprise`, `/status` | 7-role RBAC management, scoped API keys, immutable audit log table (`@tanstack/react-table`), SSRF guards, MCP JSON-RPC 2.0 server (`/api/v1/mcp`) |

---

## JARVIS Autonomous Command Center (Text + Live Voice)

Toggleable anywhere via **`Cmd/Ctrl+J`** (preserving **`Cmd/Ctrl+K`** for the Command Palette). The desktop `AppShell` reserves `--jarvis-offset` width smoothly so the drawer **never covers workspace content**.

- **Unified Governed Tool Registry (`45` tools):**
  - **`R0` Reads:** Projects, work items, sprints, incidents, releases, GitHub repos/PRs, command overview, coding sessions.
  - **`R1` Navigation:** `nav.open_route` validates intents against the 22 registered routes (blocking XSS, open redirects, and path traversal).
  - **`R2` Direct Reversible Writes:** `workspace.create`, `project.create`, `sprint.create`, `workitem.create_direct`, `workitem.update_status`, `incident.create`, `release.create`, `team.create`, and **`coder.launch_session`** (fuzzy-matches connected repos, generates real code, runs SOC 2 policy gate, and auto-queues HITL Draft PR requests).
  - **`R3`/`R4` HITL-Gated Consequential Actions:** `github.create_pull_request`, `project.delete`, RBAC/credential mutations always pause at `pending_approval`.
- **Single-Prompt Autonomous Execution:** Typing `"go to dev workforce section and launch a new coding session to create a simple javascript html welcome banner page and PR to Sai-Siddharth-T/demo"` in the Command Center autonomously navigates to `/coder`, fuzzy-matches `Sai-Siddhartha-T/Demo`, generates `index.html` / `script.js` / `README.md`, passes SOC 2 CC6.8, and queues the HITL Draft PR approval with live cache invalidation — zero manual form filling.
- **Full-Duplex Gemini Live Voice:**
  - `POST /api/v1/voice/token` mints single-use, time-bounded `v1beta` ephemeral tokens (permanent API key never reaches the browser).
  - `AudioWorklet` captures 16 kHz PCM16 LE mono input; playback scheduler renders 24 kHz PCM16 output with barge-in flushing and bounded reconnect.
  - `voiceTranscriptManager.js` accumulates/deduplicates partial & final transcripts directly into the shared `useJarvisStore` thread.
  - `POST /api/v1/voice/tool-call` enforces the exact same RBAC/tenant dispatcher and immediately invalidates TanStack Query caches so created entities render live without refreshing.
- **Evidence-Backed Repository Inspection (`wantsRepoReport`):** Prompts like *"JARVIS, inspect my OpsPilot repository, analyze its recent engineering activity, identify potential issues, and prepare a prioritized engineering report"* execute `github.inspect_repository`, `ops.analyze_risks`, and `coder.list_sessions` in parallel — returning live commits, PRs, failed coding sessions, open incidents, and a full `_Evidence:_` provenance footer rather than generic advice.
- **Zero Hijacking of HITL Stream:** Direct R2 `createTaskMatch` requires an explicit `called|named|titled|:` delimiter so natural-language requests like `"Create task to harden JWT rotation"` continue routing through LangGraph's `approval.required` HITL proposal stream.

---

## Enterprise Autonomous Developer Workforce (SOC 2 Aligned)

Maps directly to **SOC 2 Type II Trust Services Criteria** for non-human coding agents:

| Control | Requirement | OpsPilot Implementation |
| --- | --- | --- |
| **CC6.1 — Logical Access** | Scoped non-human identities; never share personal tokens | `orgId` / `userId` derived from verified session; GitHub App installation token resolved server-side in `apps/api` only |
| **CC6.8 — Malicious / Unauthorized Code** | Block secret leaks, traversal, and disallowed files pre-PR | Deterministic zero-LLM `evaluateCoderPolicy()` in `apps/api/src/services/coderPolicy.js` scans every file for `.env`, `.pem`, `.key`, `.git`, traversal, private key blocks, AWS/GitHub/Google/Slack tokens, and oversized payloads; flags risky patterns (`eval`, `dangerouslySetInnerHTML`, shell exec, insecure HTTP) as warnings |
| **CC7.2 — Monitoring & Custody** | Unbroken audit trail from prompt to PR URL | Records `policyReport` (SHA-256 digest), `toolSteps` (`plan_generation`, `soc2_policy_gate`, `github_bootstrap_repo`, `github_create_pr`), `provider`, `model`, `commitSha`, `pullRequestUrl`, and `AuditLog` |
| **CC8.1 — Change Management** | Mandatory human approval before push/PR | Draft PRs (`draft: true`) by default; canonical `payloadHash` + `payloadVersion` verified atomically; policy gate re-executed immediately before pushing; honest `400`/`403` error reporting with `FAILED` state sync and `Retry Draft PR (HITL)` |

**Additional Production Resilience:**
- **Automatic token cache invalidation on `403`:** If GitHub App permissions are upgraded after a read-only denial, `tokenCache.delete(installationId)` forces a fresh installation token on the very next retry.
- **Empty repository bootstrapping:** If an approved PR targets a brand-new empty GitHub repository (`409 Git Repository is empty.`), OpsPilot initializes `main` with a `README.md`, logs an audited `github_bootstrap_repo` step, creates the feature branch, commits all generated files, and opens Draft PR #1 cleanly.

---

## Security, Multi-Tenancy & Compliance Model

- **Authentication:** Short-lived JWT access tokens + rotating refresh cookies + scoped API keys (`opk_...`) with hash-at-rest storage and revocation.
- **Tenant Isolation:** Every Mongoose query, BullMQ job, Atlas `$vectorSearch` pipeline, Socket.IO room (`org:${orgId}`), and LangGraph checkpoint enforces `orgId` scoping.
- **Webhook Integrity:** Raw-body HMAC SHA-256 signature verification (`x-hub-signature-256` with `crypto.timingSafeEqual`), header redaction in logs, and delivery-ID deduplication in MongoDB/Redis.
- **Proxy-Safe Rate Limiting:** Safe IPv4:port / IPv6 normalization via `express-rate-limit` without disabling validation or trusting arbitrary headers.
- **Container Hardening:** `opspilot-api` runs without `/var/run/docker.sock`; sandbox execution (`apps/api/src/services/sandbox.js`) enforces `--rm --network=none --memory=512m --cpus=1 --pids-limit=128 --read-only` with zero host credentials when Docker is available on host.
- **Secret Hygiene:** `scripts/security-audit.js` runs in CI across all tracked files (no `.env`, `*.pem`, `*.key`, or hardcoded secret literals allowed).

---

## Durability, Observability & AI Evaluations

- **Durable LangGraph Checkpointing:** `apps/ai-service/app/agents/mongo_checkpointer.py` persists graph state in MongoDB so interrupted HITL runs survive process restarts and resume cleanly via `Command(resume=...)`.
- **Distributed Tracing:** W3C `traceparent` propagation from Express → FastAPI → LangGraph with secret-redacted `TraceSpan` documents viewable in `/traces`.
- **Prometheus Metrics:** Exposed at `/metrics` and scraped via `infra/observability/prometheus.yml`.
- **Deterministic & Live AI Evals:**
  - CI gate: `apps/ai-service/evals/run_evals.py` against `golden_dataset_v1.json` (report: `docs/eval-report-v1.json`).
  - Nightly workflow: `.github/workflows/nightly-live-evals.yml` (report: `docs/live-eval-report.json`).
- **Closed-Loop Procedural Learning:** Rejection notes on HITL approvals stage `candidate` policies in `ProceduralPolicy` — never auto-activated without explicit `ai:approve_high_risk` confirmation.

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

# 3. Install Python AI service dependencies
python -m venv apps/ai-service/.venv
# Windows:
apps\ai-service\.venv\Scripts\python.exe -m pip install -r apps/ai-service/requirements.txt
# macOS/Linux:
# apps/ai-service/.venv/bin/python -m pip install -r apps/ai-service/requirements.txt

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
# Security & environment checks
node scripts/security-audit.js
node scripts/validate-env.js

# Backend API tests (Vitest + standardized MongoMemoryServer)
npm run test:api
npm run test:api -- src/coder.test.js src/coder.e2e.test.js src/coder.policy.test.js src/jarvis.actions.test.js

# Python AI service tests (pytest)
cd apps/ai-service && .venv/Scripts/python.exe -m pytest -v

# Frontend unit tests (navigation & voice)
node --test apps/web/src/features/jarvis/voice/voice.test.mjs apps/web/src/features/jarvis/navigation/navigation.test.mjs

# Frontend production build (zero chunk-size warnings)
npm run build:web

# Playwright Chromium E2E (isolated in-memory DB + mock AI harness)
npm run test:e2e
npm run test:e2e:headed
npm run test:e2e:report

# GitHub webhook local development tunnel & inspection
npm run webhook:tunnel
npm run webhook:inspect
npm run webhook:test
```

> **Note:** `playwright.config.js` binds ports `4000` and `5173` with `reuseExistingServer: false`. Stop `opspilot-api` and `opspilot-web` before running `npm run test:e2e` locally, then bring them back up with Docker Compose.

---

## Verified Production Evidence

All items below have been verified directly against live services or automated runners:

| Gate | Status | Evidence |
| --- | --- | --- |
| **Autonomous Dev Workforce (API + Policy)** | ✅ Pass | `12/12` tests passing (`coder.test.js`, `coder.e2e.test.js`, `coder.policy.test.js`) |
| **JARVIS Direct R2 Actions** | ✅ Pass | `jarvis.actions.test.js` (`2/2`) + live voice/text creation with dynamic cache refresh |
| **JARVIS Live Repo Report** | ✅ Pass | `jarvis.repoReport.test.js` (`2/2`) + verified live in Chrome returning real commits, PRs, failed sessions, incident `Smoke Latency Check` & `_Evidence:_` footer |
| **Python AI Service & LangGraph** | ✅ Pass | `26/26` pytest passing (`apps/ai-service/.venv`), incl. interrupt/resume & MongoDB checkpoint restart |
| **Frontend Unit Tests & Build** | ✅ Pass | `15/15` `node --test` passing; `npm run build:web` clean (`0` chunk-size warnings; `index-CHPXEX6V.js` `396.51 kB` / `118.63 kB` gzip) |
| **Crystal Glass Command Center UI** | ✅ Pass | Live Chrome QA across `/`, `/coder`, `/workflows`, and `/github` — **`0` console errors**, unblurred razor-sharp see-through glass, clean `JarvisIntelligenceCore` hero stage, movable 3D OpsPilot emblem & crisp typography |
| **Playwright Chromium E2E** | ✅ Pass | `e2e/jarvis-hitl.spec.js` **`5/5` passing** (`56.9s`: auth, `Ctrl+J` HITL stream/diff/approve/reject, dual-browser Socket.IO sync + HTTP `409`, RBAC `403`, reconnect) |
| **Security & Secret Audit** | ✅ Pass | `node scripts/security-audit.js` — **`284` tracked files clean**, zero secret literals |
| **Live GitHub Webhook E2E (Smee)** | ✅ Pass | Genuine `push` SHA `847f96cad47e73602496cfcfdebb2064b9718bf5` & PR #3 `opened`/`closed`/`merged` persisted under org `6b2ec78395f2da70873f3371` (`docs/GITHUB_WEBHOOK_E2E_VALIDATION.md`) |
| **Live JARVIS → Dev Workforce → GitHub PRs** | ✅ Pass | Single-prompt autonomous navigation to `/coder`, real HTML/CSS/JS generation, SOC 2 CC6.8 gate, empty-repo bootstrap, and real Draft PRs opened: [`Sai-Siddhartha-T/Demo#1`](https://github.com/Sai-Siddhartha-T/Demo/pull/1) & [`#2`](https://github.com/Sai-Siddhartha-T/Demo/pull/2) |
| **Gemini Live Voice (Browser)** | ✅ Pass | Constrained `v1beta` ephemeral token, HTTP `101` WebSocket, live audio & transcripts integrated in `JarvisThread` |

---

## Honest Limitations & Roadmap

- **Host Docker Socket in Containerized API:** By security design, `opspilot-api` does not mount `/var/run/docker.sock`. In Docker Compose, Dev Workforce runs in `policy-only` mode (full SOC 2 CC6.8 secret/path/digest gate + GitHub App PR execution) rather than executing arbitrary repo tests inside sibling containers. Next step: deploy a dedicated, rootless remote sandbox runner (Firecracker / gVisor / isolated worker VM).
- **Production Public HTTPS Webhook Endpoint:** Local live GitHub webhook delivery is verified via Smee (`scripts/webhook-tunnel.js`). Production deployment requires pointing the GitHub App webhook URL to a permanent TLS-terminated HTTPS endpoint.
- **TypeScript Migration:** Deliberately deferred for `packages/shared`, `apps/api`, and `apps/web` to preserve velocity and zero-build shared contracts (documented in `docs/TYPESCRIPT_MIGRATION.md`).
- **Remote CI Secret Hygiene:** Keep GitHub Actions secrets configured only in repository/environment settings; never commit `.env` or `*.pem`.

---

## Documentation Index

| Document | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Workspace engineering invariants (HITL lifecycle, SOC 2, live UI sync, verification) |
| [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) | Detailed module-by-module implementation matrix |
| [docs/PRODUCTION_READINESS_FINAL_REPORT.md](docs/PRODUCTION_READINESS_FINAL_REPORT.md) | Production readiness gates & operational status |
| [docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md) | Pre-launch checklist for production hosting |
| [docs/PRODUCTION_RUNBOOK.md](docs/PRODUCTION_RUNBOOK.md) | Incident response, recovery & ops procedures |
| [docs/GITHUB_WEBHOOK_E2E_VALIDATION.md](docs/GITHUB_WEBHOOK_E2E_VALIDATION.md) | Genuine GitHub `push` & `pull_request` webhook evidence |
| [docs/GITHUB_MULTI_TENANT_INSTALLATION.md](docs/GITHUB_MULTI_TENANT_INSTALLATION.md) | Self-service GitHub App OAuth & tenant mapping |
| [docs/GEMINI_LIVE_VOICE.md](docs/GEMINI_LIVE_VOICE.md) | Gemini Live `v1beta` ephemeral token & Web Audio architecture |
| [docs/PLAYWRIGHT_E2E.md](docs/PLAYWRIGHT_E2E.md) | Browser E2E harness, fixtures & CI artifacts |
| [docs/AI_EVALUATION_FRAMEWORK.md](docs/AI_EVALUATION_FRAMEWORK.md) | Golden dataset & deterministic/live evaluation framework |
| [docs/LANGGRAPH_DURABILITY.md](docs/LANGGRAPH_DURABILITY.md) | MongoDB-backed checkpointing & HITL resume semantics |
| [docs/OBSERVABILITY_ARCHITECTURE.md](docs/OBSERVABILITY_ARCHITECTURE.md) | W3C tracing, Prometheus metrics & Trace Explorer |
| [docs/SECURITY_VALIDATION.md](docs/SECURITY_VALIDATION.md) | Security audit methodology, RBAC & SSRF boundaries |
| [docs/TYPESCRIPT_MIGRATION.md](docs/TYPESCRIPT_MIGRATION.md) | Rationale for keeping pure JS/JSX & incremental migration path |
