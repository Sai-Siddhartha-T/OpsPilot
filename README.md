# OpsPilot

**AI-native Engineering Operations and Autonomous Intelligence Platform.**

OpsPilot unifies engineering project management, GitHub intelligence, an autonomous developer workforce, multi-agent LangGraph orchestration, predictive ML, SRE/DevOps observability, workflow automation, enterprise governance, and a persistent **JARVIS** command center with Human-in-the-Loop (HITL) approvals.

---

## Architecture & Tech Stack

The Node.js and React codebase is **100% pure JavaScript / JSX** (`.js` / `.jsx`), paired with a **Python 3.12** AI/ML microservice:

- **`apps/web`** — React 18, Vite, Tailwind CSS, Framer Motion, TanStack Query, Zustand, Recharts, `cmdk`, `sonner`, `@xyflow/react`, `react-markdown`, `react-diff-viewer-continued`, `@radix-ui/react-dialog`, `@radix-ui/react-alert-dialog`, `@tanstack/react-table`, `@dnd-kit/core`, Socket.IO client.
- **`apps/api`** — Node.js, Express, MongoDB Atlas (Mongoose), Socket.IO, BullMQ + Redis, GitHub App RS256 client & HMAC-verified webhooks, **Model Context Protocol (MCP)** JSON-RPC 2.0 server (`POST /api/v1/mcp`), HITL Approval Engine (`POST /api/v1/ai/stream` SSE + `/approve`/`/reject`), Prometheus `/metrics`, Pino structured logging.
- **`apps/ai-service`** — Python 3.12, FastAPI, LangGraph (8 specialized agents with parallel fan-out & workspace-isolated memory), official **`google-genai` SDK** (`gemini-3.5-flash-lite` + `gemini-embedding-001` 768-dim, with OpenAI/Anthropic/Ollama adapters), Company Brain RAG (Atlas Vector Search), NumPy/Pandas/Scikit-learn forecasting.
- **`packages/shared`** — Shared 7-role / 23-permission RBAC matrix, Zod validation schemas, and Socket.IO event contracts.
- **`infra/`** — Multi-stage non-root Dockerfiles (`api`, `web`, `ai-service`), Nginx configs (`nginx.conf`, `nginx.prod.conf`), `docker-compose.yml`, and `observability/prometheus.yml`.
- **`.github/workflows/ci.yml`** — CI pipeline running secret audit, web build, API tests, Python `pytest`, and Compose validation.

---

## Key Features

- **Engineering Management:** Workspaces, teams, projects (atomic `KEY-N` keys), sprints, drag-and-drop Kanban board, comments, and live Socket.IO updates.
- **Persistent JARVIS AI Drawer (`Cmd/Ctrl+J`):** Modular feature architecture (`apps/web/src/features/jarvis/`), multi-conversation switcher, dismissible route-derived context pills, slash commands (`/summarize`, `/review`, `/debug`, `/create-task`, `/investigate-incident`, `/run-tests`), SSE streaming with Stop control, Voice STT button, Markdown responses, and inline HITL approval cards.
- **HITL Approval System (`apps/web/src/features/approvals/`):** Single TanStack Query source of truth shared between the JARVIS Drawer and `/approvals` page, synced live via Socket.IO (`ai:approval_requested`, `ai:approval_updated`, `ai:execution_started`, `ai:execution_completed`, `ai:execution_failed`), side-by-side/unified diff viewer (`ApprovalDiffDialog`), high-risk AlertDialog confirmations (`ApprovalDecisionDialog`), stale `payloadVersion` & double-approval `409` protection, and server-side RBAC enforcement.
- **Command Palette (`Cmd/Ctrl+K`):** Accessible `cmdk` palette for instant navigation and opening JARVIS.
- **Multi-Agent Workforce & MCP:** 8 LangGraph agents (Engineering Manager, Developer, Code Review, QA, DevOps, SRE, Security, Documentation), interactive `@xyflow/react` topology graph, least-privilege per-agent tool permissions, workspace-isolated memory, token/latency/cost tracking, and JSON-RPC 2.0 MCP server (`POST /api/v1/mcp`).
- **Autonomous Developer Workforce:** 12 controlled repository tools (with `.env`/`.pem`/`.key` and path-traversal guards), isolated Docker sandbox (`--network=none`, `--read-only`, `512m` RAM, `1` CPU), bounded self-repair loop (`coderRunner.js`), and HITL-gated PR creation.
- **Company Brain RAG:** Overlapping chunker, `gemini-embedding-001` (`768`-dim), tenant-filtered MongoDB Atlas `$vectorSearch` (`docs/atlas-vector-index.json`), and grounded citations.
- **Predictive ML:** OLS sprint completion forecast (90% CI, holdout `MAE`/`RMSE`), workload z-score imbalance, defect pattern clustering, deterministic release risk scoring (`opspilot-ml-v1.1`), and honest `insufficient_data` states.
- **DevOps, SRE & Workflow Studio:** Service catalog & error budgets, fingerprint-deduplicated alerts, MTTA/MTTR analytics, GitHub Actions CI/CD sync, AI Incident Commander, Prometheus `/metrics`, and resumable event-driven workflows with idempotency keys.
- **Enterprise Intelligence & Governance:** FinOps spend/idle/anomaly detection, consent-gated Meeting Intelligence with ADR drafts, SHA-256 hashed scoped API keys (`requireApiKeyScope`), SSRF guard, and immutable `AuditLog`.

---

## Local Development

1. Copy `.env.example` to `.env` and fill in your credentials (never commit `.env` or `*.pem` keys).
2. Start Redis:
   ```bash
   npm run infra:up
   ```
3. Install & build:
   ```bash
   npm install
   npm run build:web
   ```
4. Start the API (`http://localhost:4000`), Web UI (`http://localhost:5173`), and AI Service (`http://localhost:8000`):
   ```bash
   npm run dev:api
   npm run dev:web
   cd apps/ai-service && .venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```

## Full Docker Compose Stack

```bash
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d
```

- `opspilot-web`: `http://localhost:5173`
- `opspilot-api`: `http://localhost:4000` (mounts GitHub App `.pem` read-only)
- `opspilot-ai-service`: `http://localhost:8010` (internal URL: `http://ai-service:8000`, avoiding port `8000` collisions)
- `opspilot-redis`: `localhost:6379`

Optional local Ollama profile: `--profile local-ai`.

---

## Verification & Utility Scripts

```bash
npm run build:web          # Build React frontend (Vite)
npm run test:api           # Run 11 API & security test suites (22 tests)
npm run verify:live        # Live Atlas, Redis, GitHub App, Gemini & HMAC check
npm run verify:rag-queue   # Live BullMQ job round-trip & Atlas Vector Search check
npm run atlas:index        # Create/verify Atlas vector_index on knowledge_chunks
npm run webhook:tunnel     # Forward public GitHub HTTPS webhooks (see docs/GITHUB_WEBHOOK_TUNNEL.md)
npm run webhook:test       # Send signed invalid/valid/duplicate HMAC webhook smoke tests
node scripts/security-audit.js  # Scan tracked files for leaked secrets/.env/.pem
cd apps/ai-service && .venv\Scripts\python.exe -m pytest -v  # Run 7 Python suites (20 tests)
```

---

## Documentation

- [`docs/FINAL_COMPLETION_ROADMAP.md`](docs/FINAL_COMPLETION_ROADMAP.md)
- [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md)
- [`docs/INTEGRATION_VERIFICATION.md`](docs/INTEGRATION_VERIFICATION.md)
- [`docs/SECURITY_VALIDATION.md`](docs/SECURITY_VALIDATION.md)
- [`docs/PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md)
- [`docs/GITHUB_WEBHOOK_TUNNEL.md`](docs/GITHUB_WEBHOOK_TUNNEL.md)
- [`docs/production-deployment.md`](docs/production-deployment.md)
- [`DEVELOPMENT_LOG.md`](DEVELOPMENT_LOG.md)
