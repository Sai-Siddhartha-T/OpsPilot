# JARVIS Autonomous Engineering Agent — Architecture (Phase 3 Foundation)

## Overview
JARVIS operates as OpsPilot's governed AI operating interface across both **text** (`assistant-ui` + FastAPI LangGraph) and **real-time voice** (Gemini Live 1, Phases 1–2).

## Security Boundary
- **Node.js API (`apps/api`) is the sole authorization & execution authority.**
- **FastAPI AI service (`apps/ai-service`) proposes; it never mutates MongoDB business collections directly.**
- All tool calls — whether from text, Gemini Live Voice, MCP, or API — pass through the single **`dispatchTool`** pipeline (`apps/api/src/jarvis/toolDispatcher.js`).

## Core Phase 3 Components
| Component | Path | Responsibility |
| --- | --- | --- |
| Tool Registry | `apps/api/src/jarvis/toolRegistry.js` | Centralized `R0`–`R4` catalog with Zod input schemas & exact RBAC permissions |
| Tool Dispatcher | `apps/api/src/jarvis/toolDispatcher.js` | Allowlist check, RBAC, Zod validation, idempotency, HITL gating, timeout, `ToolExecution` & `AuditLog` |
| Execution Model | `apps/api/src/models/toolExecution.js` | Persistent tenant-scoped execution history with sparse unique `idempotencyKey` |
| JARVIS API Routes | `apps/api/src/routes/jarvis.js` | `GET /api/v1/jarvis/tools`, `POST /api/v1/jarvis/tools/execute`, `GET /api/v1/jarvis/executions` |
| Unified Voice Gate | `apps/api/src/routes/voice.js` | `POST /api/v1/voice/tool-call` delegates directly to `dispatchTool` (no denylist fallthrough) |
| 21-Module Read Tools | `apps/api/src/jarvis/moduleTools.js` | Phase 4 live MongoDB `R0` read coverage across all 21 OpsPilot modules |
| Navigation Registry | `apps/web/src/features/jarvis/navigation/navigationRegistry.js` | Phase 5 controlled React Router allowlist (22 routes) & XSS/open-redirect guard |
| Engineering Workflows | `apps/api/src/jarvis/workflows.js` | Phase 6 multi-step workflows (`sprint.analyze_workload`, `github.diagnose_ci`, `release.assess_readiness`, `task.plan_batch`) |
| Proactive Insights | `apps/api/src/jarvis/insights.js` | Phase 7 evidence-backed insights via `GET /api/v1/jarvis/insights` |
| Hardening Suite | `apps/api/src/jarvis.hardening.test.js` | Phase 8 RBAC bypass, tenant isolation, redaction, concurrent voice+text, & audit tests |

## Phase Completion Status (Phases 1–8)
- **Phase 1 (Gemini Live Voice Core):** PASS (automated + real browser HTTP 101 reported)
- **Phase 2 (JARVIS Conversational Integration):** PASS (automated + build)
- **Phase 3 (Autonomous Agent Foundation):** PASS (`19/19` API baseline + unified voice gate)
- **Phase 4 (21-Module Application Intelligence):** PASS (`21/21` modules live-queried)
- **Phase 5 (Application Navigation & Control):** PASS (`22/22` routes validated)
- **Phase 6 (Autonomous Engineering Execution):** PASS (4 multi-step workflows)
- **Phase 7 (Advanced Intelligence & Insights):** PASS (`GET /api/v1/jarvis/insights`)
- **Phase 8 (Security, Reliability & Hardening):** PASS (`22/22` API suites, `26/26` pytest, `14/14` web node tests, build & secret audit clean)
