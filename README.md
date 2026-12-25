# OpsPilot

AI-native Engineering Operations and Autonomous Intelligence Platform.

## Architecture

- **`apps/web`** — React 18, Vite, Tailwind CSS, Framer Motion, TanStack Query, Zustand, Recharts, Socket.IO client (Command Center, Projects, Kanban, Sprints, Bugs, GitHub Intel, Company Brain, JARVIS Drawer, AI Approvals, Incidents, Releases, Security, Analytics, Team & RBAC, Audit Logs).
- **`apps/api`** — Node.js, Express, MongoDB Atlas (Mongoose), Socket.IO, BullMQ + Redis, GitHub App RS256 client & HMAC-verified webhooks, HITL AI Approval Engine, Enterprise Operations APIs.
- **`apps/ai-service`** — Python 3.12, FastAPI, LangGraph multi-agent orchestration (8 specialized agents), provider-independent LLM/Embedding layer (Gemini, OpenAI, Anthropic, Ollama), Company Brain RAG (Atlas Vector Search + keyword fallback).
- **`packages/shared`** — Shared RBAC permission matrix (7 roles, 23 permissions), Zod schemas, and Socket.IO event contracts.
- **`infra/docker`** — Production Dockerfiles (`Dockerfile.api`, `Dockerfile.web`, `Dockerfile.ai`), Nginx reverse proxy, and `docker-compose.yml`.
- **`docs/atlas-vector-index.json`** — MongoDB Atlas Vector Search index definition for `knowledge_chunks`.

## Local Development

1. Copy `.env.example` to `.env` and fill in your credentials (never commit `.env` or `*.pem` keys).
2. Start Redis:
   ```bash
   npm run infra:up
   ```
3. Install & build all Node workspaces:
   ```bash
   npm install
   npm run build
   ```
4. Start the API (`http://localhost:4000`):
   ```bash
   npm run dev:api
   ```
5. Start the Web UI (`http://localhost:5173`):
   ```bash
   npm run dev:web
   ```
6. Start the Python AI Service (`http://localhost:8000`):
   ```bash
   cd apps/ai-service
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```

## Full Docker Compose Stack

```bash
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d
```

Optional local Ollama model runtime:
```bash
docker compose -f infra/docker/docker-compose.yml --profile full --profile local-ai up --build -d
```

## Verification Tests

```bash
npm run build
npm run test:api
cd apps/ai-service && .venv\Scripts\python.exe -m pytest -v
```

## Security Model

- Multi-tenant isolation enforced server-side on every collection (`orgId` leading index) and inside Atlas `$vectorSearch` pre-filters.
- Strict 7-role RBAC matrix enforced via Express middleware.
- Constant-time HMAC-SHA256 verification on raw webhook bodies + unique `deliveryId` idempotency.
- Least-privilege AI service: `apps/ai-service` never holds GitHub App private keys or executes mutating writes. All consequential actions pause as `AIActionRequest` (`pending_approval`) until an authorized human approves in `apps/api`.
