# OpsPilot — Production Readiness Audit (Phase 0)

**Date:** 2026-12-26  
**Repository:** `Sai-Siddhartha-T/OpsPilot` (`E:\OpsPilot`)  
**Baseline commit:** `2055ede` (+ uncommitted hardening edits documented below)

---

## 1. Current Architecture Summary

| Layer | Technology | Entry / Location | Responsibility |
| --- | --- | --- | --- |
| Frontend | React 18, Vite, JS/JSX, Tailwind, Framer Motion, TanStack Query, Zustand, Recharts, assistant-ui, Socket.IO client | `apps/web` | Command center UI, lazy-loaded routes, JARVIS drawer, HITL diffs, voice controls |
| Backend API | Node.js 22, Express, MongoDB Atlas, Mongoose, Socket.IO, BullMQ, Redis, GitHub App, MCP JSON-RPC 2.0 | `apps/api` | **Authoritative auth, RBAC, tenant-isolation, audit & HITL boundary** |
| AI Service | Python 3.12, FastAPI, Google Gemini SDK, LangGraph, RAG, MongoDB checkpointer, predictive ML | `apps/ai-service` | Agent orchestration, RAG retrieval, ephemeral voice token issuance, ML forecasting |
| Shared | JS + Zod + RBAC permissions + Socket.IO event contracts | `packages/shared` | Cross-service schema and permission definitions |
| Infra | Docker, Docker Compose, Nginx, Prometheus, Jaeger (optional profile) | `infra/docker`, `infra/observability` | Containerized deployment, metrics scraping, tracing |

---

## 2. Ten Required Audit Answers

1. **Services in `full` Compose profile:** `redis` (default profile), `ai-service` (`8010:8000`), `api` (`4000:4000`), `web` (`5173:80`), `prometheus` (`9091:9090`). Optional profiles: `local-ai` (`ollama`), `observability` (`jaeger`).
2. **MongoDB Atlas dependents:** `api` (authoritative app DB via Mongoose) and `ai-service` (`MongoCheckpointer` + persistent memory via `pymongo`).
3. **Redis dependents:** `api` (BullMQ `github-events` queue & worker with automatic inline fallback if Redis is down).
4. **API → AI service communication:** Internal HTTP (`AI_SERVICE_URL=http://ai-service:8000` in Compose) authenticated with shared `x-service-token` (`AI_SERVICE_TOKEN`).
5. **Environment variable injection:** Compose injects `../../.env` via `env_file` and overrides container-internal hostnames (`REDIS_URL`, `AI_SERVICE_URL`, `OLLAMA_BASE_URL`, `GITHUB_PRIVATE_KEY_PATH`).
6. **GitHub installation → org mapping:** `GitHubInstallation` model keyed by `{ orgId, installationId }`. `POST /api/v1/github/installations/link` prevents cross-tenant hijacking (`409 Conflict` if already linked to another non-disconnected org).
7. **Webhook receipt → queue pipeline:** `POST /api/v1/webhooks/github` → raw-body HMAC-SHA256 verification → `x-github-delivery` deduplication → `WebhookEvent.create` (`received`) → `enqueueWebhookEvent` (BullMQ `github-events` or inline fallback) → `processWebhookEvent` → domain DB updates → Socket.IO `org:<orgId>` emit.
8. **JARVIS → agent → execution:** Web UI → `POST /api/v1/ai/...` (auth + tenant) → FastAPI LangGraph → consequential actions create `AIActionRequest` (`pending_approval`, hashed payload) → Socket.IO broadcasts → authorized human approves → backend executes atomically and logs audit entry.
9. **Voice auth & tool permissions:** `POST /api/v1/voice/session` enforces `requireAuth`, `requireTenant`, `requirePermission('ai:invoke')`, and rate limiting, then fetches a single-use 10-minute token from `POST /v1/voice/token`. Consequential calls via `POST /api/v1/voice/tool-call` create HITL `AIActionRequest` rows (`requestedByAgent: 'jarvis_voice'`).
10. **GitHub Actions workflows:** `.github/workflows/ci.yml` (`push`/`pull_request` on `main`: `node-build-and-test`, `ai-service-tests`, `docker-compose-validate`, `playwright-e2e`) and `.github/workflows/nightly-live-evals.yml` (daily cron + `workflow_dispatch`).

---

## 3. Verified Baseline Results (Current Local Run)

| Check | Result | Notes |
| --- | --- | --- |
| `node scripts/security-audit.js` | **PASS** | **239 tracked files checked**, 0 secrets (authoritative current run count) |
| `node scripts/validate-env.js` | **PASS** | 32 keys checked, all 8 required present, 0 real secrets in `.env.example` |
| `npm run test:api` | **PASS** | 17/17 suites, 37/37 tests (×2 consecutive runs, `MONGOMS_VERSION=7.0.24`) |
| `apps/ai-service/.venv` `pytest -v` | **PASS** | 24/24 tests, `pip check` clean, no legacy `langchain` |
| `npm run build:web` | **PASS** | Entry bundle `329.36 kB` (`98.70 kB` gzip), 0 chunk-size warnings |
| `npm run test:e2e` | **PASS** | 7/7 Chromium tests |
| `docker compose --profile full config --quiet` | **PASS** | Valid YAML & interpolation |

---

## 4. Known Gaps Found During Audit

| # | Area | Finding | Impact | Phase |
| --- | --- | --- | --- | --- |
| 1 | Docker (`ai-service`) | `apps/ai-service/app/config.py:4` did `Path(__file__).resolve().parents[3]`, crashing with `IndexError: 3` inside `/app/app/config.py` | **Fixed in Phase 1** | 1 |
| 2 | Docker (`api`, `web`) | Missing `healthcheck` blocks; `web` did not wait for `api` `service_healthy` | **Fixed in Phase 1** | 1 |
| 3 | Voice (`useJarvisVoice.js`) | Captures mic + fetches ephemeral token + creates `AudioContext`, **but never opens a Gemini Live WebSocket (`wsRef.current` unused)** | Partial implementation | 3 |
| 4 | Voice (`.env`) | `GEMINI_LIVE_MODEL` is **NOT SET** in `.env` | Blocks live audio verification | 3 |
| 5 | CI (`.github/workflows/`) | Missing least-privilege `permissions: contents: read` on both workflows; `nightly-live-evals.yml` missing `pip check` | **Fixed in Phase 4** | 4 |
| 6 | Hosted CI | Latest local commits/fixes have not been pushed to a branch and run on GitHub Actions | `NOT VERIFIED` | 4 |
| 7 | GitHub Webhooks (live) | Local HMAC/dedup/multi-tenant tests pass; live public delivery via `SMEE_URL` or staging HTTPS endpoint not captured in this session | `BLOCKED` (external event) | 2 |

---

## 5. Security Considerations
- Permanent `GEMINI_API_KEY` stays server-side; never exposed in browser bundle or logs.
- `opspilot-integration.2026-12-24.private-key.pem` is untracked in git and mounted `:ro` into `opspilot-api`.
- All 239 tracked files pass secret scanning.
- Unrelated `railway-*` containers on the host are strictly untouched.
