<div align="center">

# OpsPilot

**Engineering operations intelligence, with human oversight**

A unified workspace for delivery management, repository intelligence, AI-assisted engineering, and operational visibility.

[Product overview](#product-overview) · [Architecture](#architecture) · [Recent developments](#recent-developments) · [Quick start](#quick-start) · [Evidence](#verification-and-evidence) · [Documentation](#documentation)

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white)
![LangGraph](https://img.shields.io/badge/Agents-LangGraph-6366F1?style=flat-square)
![Docker](https://img.shields.io/badge/Runtime-Docker%20Compose-2496ED?style=flat-square&logo=docker&logoColor=white)

![OpsPilot command center](docs/assets/overview.png)

</div>

## Product overview

OpsPilot brings engineering delivery and operations into one application. Teams can manage projects and work items, inspect repository activity, ask JARVIS for context, review proposed actions, and track evidence from coding sessions.

| Audience | Workspace | Primary use |
| --- | --- | --- |
| Engineering leaders | [Command Center](http://localhost:5173/) | Review delivery and operational context |
| Delivery teams | [Projects](http://localhost:5173/projects), [Board](http://localhost:5173/board), [Sprints](http://localhost:5173/sprints) | Manage work and delivery progress |
| Developers | [GitHub Intel](http://localhost:5173/github), [Dev Workforce](http://localhost:5173/coder) | Inspect repository context and review coding sessions |
| Operations | [Incidents](http://localhost:5173/incidents), [Services](http://localhost:5173/services), [Traces](http://localhost:5173/traces) | Investigate service health and execution activity |
| Reviewers | [Approvals](http://localhost:5173/approvals), [Engineering Evidence](http://localhost:5173/engineering-evidence) | Review requests and recorded verification outcomes |

### Product surfaces

| Repository intelligence | Developer workspace |
| --- | --- |
| ![GitHub intelligence](docs/assets/github-intel.png) | ![Developer workforce workspace](docs/assets/dev-workforce-ide.png) |
| Projects | Delivery board |
| ![Projects](docs/assets/projects.png) | ![Kanban board](docs/assets/kanban-board.png) |

[Watch the recorded JARVIS workflow](docs/assets/opspilot-workflow-demo.mp4) to see project creation and board updates in the local application.

## Architecture

```mermaid
flowchart LR
    U[Engineering teams] --> W[React workspace]
    W <--> A[Express API and Socket.IO]
    A <--> P[FastAPI and LangGraph]
    A <--> M[(MongoDB)]
    A <--> R[(Redis)]
    P <--> L[Model providers]
    A --> G[GitHub integration]
    A --> O[Operational telemetry]
    S[Sandbox worker] <--> A
```

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Workspace | `apps/web` · React, Vite, TanStack Query | Navigation, live views, approvals and evidence |
| Control plane | `apps/api` · Express, Mongoose, Socket.IO | Domain APIs, persistence, tool dispatch and event delivery |
| AI plane | `apps/ai-service` · FastAPI, LangGraph | Specialist routing, memory retrieval and response synthesis |
| Worker | `apps/sandbox-worker` · Node.js | Repository checks and recorded execution results |
| Shared contracts | `packages/shared` · JavaScript | Shared application definitions |
| Runtime | `infra/docker` · Docker Compose | Local services and supporting infrastructure |

MongoDB stores application records. Redis supports coordination and realtime infrastructure. Model provider availability depends on local configuration.

## Capabilities

### Engineering workspace

- Projects, work items, sprints and a Kanban board
- GitHub activity and repository context
- Incident, release, service and trace views
- Live updates through Socket.IO and query invalidation

### JARVIS and AI assistance

- Text and Gemini Live voice interfaces when the provider is configured
- LangGraph specialist routing and collaborative responses
- Workspace-scoped memory with optional embedding-based retrieval
- Structured summaries that retain disagreements and evidence gaps
- Human review for consequential actions

### Engineering evidence

- Organization-scoped session dashboard with date, repository and outcome filters
- Recorded check results, commit references, approval outcomes and available cost or duration data
- Explicit unverified and incomplete states for records without sufficient evidence
- Local repository checks and a reproducible engineering evaluation harness

See [Engineering evidence and local evaluation](docs/ENGINEERING_EVIDENCE.md) for metric definitions and worker configuration.

## Recent developments

| Area | Update | Evidence |
| --- | --- | --- |
| Engineering Evidence | Added the dashboard, filtered API and verification records | Live local page verified in Chrome |
| Repository checks | Worker runs configured npm checks against a local Git checkout | Two worker tests passed |
| Tool execution | Persisted reservations for repeated idempotency keys | 100 concurrent requests tested |
| Agent memory | Added optional embeddings and normalized summary deduplication | Two targeted Python tests passed |
| Collaboration | Added structured synthesis with disagreement and evidence-gap reporting | Two targeted Python tests passed |
| Evaluation | Added a 100-task local fixture harness and recorded reports | Reference 100/100; unchanged baseline 0/20 |

The reference suite uses known solutions across 20 behavior topics and five task types. It validates the evaluation fixtures. Autonomous agent performance has not been measured by this runner.

## Quick start

### Prerequisites

- Node.js 20 or newer and npm 10 or newer
- Python 3.12 for local AI-service development
- Docker Desktop for the Compose runtime
- MongoDB and model-provider configuration for the features you intend to use

### Docker Compose

From the repository root, create a local environment file from `.env.example` if one does not already exist. Supply your own local configuration before starting the services.

On Windows PowerShell

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

On macOS or Linux

```bash
test -f .env || cp .env.example .env
```

```bash
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d
```

| Service | Local address |
| --- | --- |
| Web workspace | http://localhost:5173 |
| API | http://localhost:4000/health |
| AI service | http://localhost:8010/health |
| Prometheus | http://localhost:9091 |

### Local development

```bash
npm ci
python -m venv apps/ai-service/.venv
```

Install Python dependencies using the interpreter in your virtual environment.

```powershell
apps/ai-service/.venv/Scripts/python.exe -m pip install -r apps/ai-service/requirements-dev.txt
```

On macOS or Linux, use `apps/ai-service/.venv/bin/python` for the same command.

Start the API and web workspace in separate terminals after configuring the required services.

For local development, start Redis with `docker compose -f infra/docker/docker-compose.yml up -d redis` and make a MongoDB instance available through your local configuration.

```bash
npm run dev:api
npm run dev:web
```

Run the AI service from `apps/ai-service` using the virtual environment interpreter.

```powershell
.venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
```

## Verification and evidence

The latest targeted checks for the engineering update are recorded below. Results depend on the environment and should be rerun for each release.

| Check | Result |
| --- | --- |
| Targeted API evidence and concurrency tests | 4 passed |
| Worker repository checks | 2 passed |
| Python memory and collaboration tests | 4 passed |
| Web production build | Passed, zero chunk-size warnings |
| Local reference fixtures | 100 passed of 100 |
| Unchanged baseline fixtures | 0 passed of 20 |
| Local Compose services | API, web and AI service healthy |

```bash
npm run test:api -- src/engineeringEvidence.test.js src/toolExecution.reliability.test.js
npm run test:worker
npm run build:web
npm run eval:engineering:reference
node examples/engineering-demo/run.js --mode baseline --limit 20
```

From `apps/ai-service` on Windows

```powershell
.venv/Scripts/python.exe -m pytest -v tests/test_memory_relevance.py tests/test_collaboration_summary.py
```

The repository also includes broader API, web and Playwright suites. See [Playwright E2E](docs/PLAYWRIGHT_E2E.md) for its isolated test setup.

## Readiness and limitations

**Current level · Advanced prototype with verified components**

The local application and evidence dashboard are operational. Production readiness requires deployment-specific validation and operational ownership.

- The worker currently checks a configured local base revision. Agent-authored changes, remote repository acquisition and automatic repair are not demonstrated end to end.
- Embedding-based memory requires a configured provider and matching vector index. Retrieval falls back to recent scoped entries when unavailable.
- Execution cancellation depends on handlers observing cancellation signals.
- Reference fixture results do not establish autonomous task success or human-review outcomes.
- External integrations and voice features depend on provider configuration and live validation.

## Documentation

| Resource | Purpose |
| --- | --- |
| [Engineering evidence](docs/ENGINEERING_EVIDENCE.md) | Dashboard metrics, worker setup and evaluation commands |
| [Implementation status](docs/IMPLEMENTATION_STATUS.md) | Module-level implementation inventory |
| [AI evaluation framework](docs/AI_EVALUATION_FRAMEWORK.md) | Evaluation datasets and workflows |
| [Memory architecture](docs/MEMORY_ARCHITECTURE.md) | Agent memory design |
| [LangGraph durability](docs/LANGGRAPH_DURABILITY.md) | Checkpointing and workflow continuity |
| [Observability architecture](docs/OBSERVABILITY_ARCHITECTURE.md) | Tracing and metrics |
| [Gemini Live voice](docs/GEMINI_LIVE_VOICE.md) | Voice integration overview |
| [Production deployment checklist](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md) | Deployment preparation |
| [Production runbook](docs/PRODUCTION_RUNBOOK.md) | Operational procedures |
| [Engineering conventions](AGENTS.md) | Repository development invariants |
| [Historical README](docs/README_HISTORY.md) | Earlier architecture detail and verification snapshots |
