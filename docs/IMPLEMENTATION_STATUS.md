# OpsPilot — Implementation Status Matrix

Allowed statuses: `NOT_STARTED` | `IN_PROGRESS` | `IMPLEMENTED` | `TESTED` | `LIVE_VERIFIED` | `BLOCKED`

| Module | Files | Status | Automated Evidence | Live Evidence | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Multi-Tenant Auth & RBAC (7 roles, 23 perms) | `packages/shared/src/rbac.js`, `apps/api/src/middleware/auth.js`, `apps/api/src/routes/auth.js` | `TESTED` | `api.test.js` PASS | — | Refresh rotation & org isolation verified |
| Projects, Sprints, Kanban, Comments | `apps/api/src/routes/engineering.js`, `apps/web/src/pages/BoardPage.jsx` | `TESTED` | `api.test.js` PASS | — | Atomic `KEY-N` numbering |
| Socket.IO Tenant-Scoped Rooms | `apps/api/src/realtime/socket.js`, `apps/web/src/hooks/useSocket.js` | `TESTED` | `npm run test:e2e` dual-browser sync & reconnect PASS | — | Live E2E round-trip verified in Chromium |
| Playwright Browser E2E Suite | `playwright.config.js`, `e2e/start-e2e-api.js`, `e2e/helpers.js`, `e2e/jarvis-hitl.spec.js` | `TESTED` | `npm run test:e2e` (`5/5` passed in `56.2s`) | — | Isolated MongoDB 7.0.24 + deterministic mock AI service; CI job uploads HTML/screenshots/traces on failure |
| MongoDB Atlas & Vector Index | `apps/api/src/config/db.js`, `docs/atlas-vector-index.json` | `LIVE_VERIFIED` | `api.test.js` PASS | `ping ok; vector_index status=READY` | 0 real docs indexed |
| Redis & BullMQ | `apps/api/src/queues/githubQueue.js` | `LIVE_VERIFIED` | `github.test.js` PASS | `PING -> PONG`; live BullMQ job round-trip PASS | `opspilot-redis` healthy |
| GitHub App Auth & Sync | `apps/api/src/services/github.js`, `apps/api/src/routes/github.js` | `LIVE_VERIFIED` | `github.test.js` PASS | Auth `"OpsPilot Integration"`, `2` repos | — |
| GitHub Public Webhook Delivery | `apps/api/src/routes/github.js`, `queues/githubQueue.js` | `TESTED` | `github.test.js` + `github.multitenant.test.js` PASS | Local HMAC PASS | Supports `push`, `pull_request`, `workflow_run`, `check_run`, `check_suite`, `installation`, `installation_repositories`; unassigned `orgId: null` leak closed |
| Self-Service Multi-Tenant GitHub Install | `apps/api/src/models/github.js`, `routes/github.js` | `TESTED` | `github.multitenant.test.js` + `e2e/github.spec.js` PASS | — | `workspaceId` mapping + `409` cross-tenant hijack guard + `Commit` model |
| Gemini Generation (Structured JSON) | `apps/ai-service/app/providers/gemini_sdk.py`, `factory.py` | `LIVE_VERIFIED` | `pytest` PASS | `gemini-3.5-flash-lite` in `1054ms` | IPv4 + 60s timeout + bounded retries |
| Gemini Embeddings (`gemini-embedding-001`) | `apps/ai-service/app/providers/gemini_sdk.py` | `LIVE_VERIFIED` | `pytest` PASS | `768`-dim live vector PASS | Fixed retired `text-embedding-004` (404) |
| Company Brain RAG | `apps/ai-service/app/rag/*`, `apps/api/src/routes/brain.js` | `IMPLEMENTED` | `test_phase4.py` PASS | Insert + cross-tenant `leakedHits=0` + cleanup PASS | Re-run with longer wait for Atlas index visibility |
| 8-Agent LangGraph Workforce & Memory | `apps/ai-service/app/agents/graph.py`, `memory.py`, `AgentMonitorPage.jsx` | `TESTED` | `test_phase5.py`, `test_phase10.py` PASS | — | Parallel fan-out, retries, cost tracking |
| HITL Approval Engine | `apps/api/src/routes/ai.js`, `ApprovalsPage.jsx` | `TESTED` | `ai.test.js`, `test_security_phase15.py` PASS | — | Prompt injection cannot bypass gate |
| Autonomous Developer Workforce | `apps/api/src/services/repoTools.js`, `sandbox.js`, `coder.js`, `coder_graph.py` | `TESTED` | `coder.test.js`, `test_phase9.py` PASS | — | Stage 2 will run full disposable-repo loop |
| Predictive ML (OLS, Z-Score, Defects, Risk) | `apps/ai-service/app/ml/pipeline.py`, `predictions.js`, `PredictionsPage.jsx` | `TESTED` | `test_phase11.py` PASS | — | Honest `insufficient_data` |
| DevOps / SRE / SLOs / Prometheus / Commander | `apps/api/src/routes/sre.js`, `metrics.js`, `ServiceMapPage.jsx` | `TESTED` | `sre.test.js` PASS | — | — |
| Workflow Automation Studio | `apps/api/src/routes/workflows.js`, `WorkflowStudioPage.jsx` | `TESTED` | `workflows.test.js` PASS | — | Pause/resume & RBAC tested |
| MongoDB transaction baseline, indexes, and durable outbox | `apps/api/src/config/db.js`, `config/indexes.js`, `models/outboxEvent.js`, `services/outbox.js`, `routes/realtime.js` | `TESTED` | Full API suite: 41 files / 121 tests passed | — | Production requires replica-set or sharded transaction support; outbox covers selected flows, not all domain mutations |
| Shared sandbox scheduling and recovery | `apps/api/src/routes/sandbox.js`, `services/sandboxQueue.js`, `services/sandboxReaper.js`, `apps/sandbox-worker/worker.js` | `TESTED` | Full API suite: 41 files / 121 tests passed; worker checks: 2 passed | — | Platform-managed, tenant round-robin metadata, atomic capacity, lease/queue expiry recovery, signed cancellation acknowledgment |
| AI checkpoint durability policy | `apps/ai-service/app/agents/mongo_checkpointer.py`, `app/config.py`, `app/routes/health.py` | `TESTED` | `pytest -v`: 68 passed | — | Production defaults to required MongoDB; development fallback is configurable |
| Coder repository authorization | `apps/api/src/routes/coder.js`, `apps/api/src/jarvis/actionTools.js`, `apps/api/src/models/github.js` | `TESTED` | Full API suite: 41 files / 121 tests; final voice/GitHub suites: 3 files / 9 tests passed | — | Repository is tied to its GitHub installation ID; direct and JARVIS launches require an active matching installation |
| Enterprise (FinOps, Meetings, Voice, Governance) | `apps/api/src/routes/enterprise.js`, `EnterprisePage.jsx`, `VoiceCommandButton.jsx` | `TESTED` | `enterprise.test.js` PASS | — | Consent gate & hashed API keys tested |
| Docker Compose Full Stack | `infra/docker/docker-compose.yml` | `IMPLEMENTED` | `compose config` PASS | `opspilot-redis` healthy | Host port remapped `8010:8000` (avoids `railway-ai`); `.pem` mounted read-only |
