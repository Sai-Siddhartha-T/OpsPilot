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
