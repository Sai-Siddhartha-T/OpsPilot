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
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite-38BDF8?style=flat-square&logo=react&logoColor=white" alt="React 18 + Vite" />
  <img src="https://img.shields.io/badge/Control%20Plane-Node.js%2020%2B%20%2F%20Express-10B981?style=flat-square&logo=node.js&logoColor=white" alt="Node.js + Express" />
  <img src="https://img.shields.io/badge/AI%20Plane-Python%203.12%20%2F%20FastAPI-6366F1?style=flat-square&logo=fastapi&logoColor=white" alt="Python 3.12 + FastAPI" />
  <img src="https://img.shields.io/badge/AI%20Orchestration-LangGraph-22D3EE?style=flat-square" alt="LangGraph orchestration" />
  <img src="https://img.shields.io/badge/Voice-Gemini%20Live-818CF8?style=flat-square&logo=google&logoColor=white" alt="Gemini Live voice" />
  <img src="https://img.shields.io/badge/Runtime-Docker%20Compose-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose" />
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

### Delivery management

- Create and organize projects, workspaces, sprints, issues, and releases.
- Move work across the Kanban board and keep project activity visible as updates arrive.
- Review incidents, service health, SLO signals, and distributed traces alongside delivery work.

### JARVIS command center

- Ask workspace questions, summarize project context, and find the right product view from the command drawer.
- Delegate engineering prompts across LangGraph specialists and combine their findings into a concise response.
- Use Gemini Live voice when configured. JARVIS uses the same product tools as the text experience.
- Connect external assistants through the MCP endpoint and inspect the [JARVIS tool inventory](docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json).

### Developer workspace

- Inspect repositories and coding sessions in the Dev Workforce workspace.
- Run configured repository checks through the local sandbox worker and record their outcomes.
- Review commit references, approval state, test results, and missing evidence in one session view.
- Browse [Engineering Evidence](http://localhost:5173/engineering-evidence) by date, repository, and outcome.

### Operations and analytics

- Track incidents, releases, services, and SLOs in dedicated workspaces.
- Follow request traces and service metrics while investigating operational changes.
- Review analytics and forecast views to understand delivery and workload trends.

### Human review and action history

- Review pending AI actions with their proposed details before deciding whether to proceed.
- Inspect approval outcomes and audit events alongside the work they affect.
- Keep the decision and execution trail available to the team in the product.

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

### Latest CI snapshot

The supplied GitHub Actions screenshots show **111 of 112 API tests passing**. The failing sandbox worker end-to-end check received exit code `127`. A Redis adapter test also logged `ECONNREFUSED` for `127.0.0.1:6379`. The test step therefore needs another successful CI run before it can be listed as passing.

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
| API suite in supplied CI screenshots | 111 passed, 1 failed of 112. The sandbox worker end-to-end check returned exit code `127`. |
| Redis adapter in supplied CI screenshots | Logged `ECONNREFUSED` at `127.0.0.1:6379`. |
| Targeted API tests from the latest local implementation pass | 4 passed. |
| Worker unit checks | 2 passed locally. |
| AI memory and collaboration checks | 4 passed locally. |
| Web production build | Passed with zero chunk-size warnings. |
| Engineering reference fixtures | 100/100 reference cases. The unchanged baseline passed 0/20. |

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
