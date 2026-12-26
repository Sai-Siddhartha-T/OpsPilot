---
description: OpsPilot engineering invariants for HITL approvals, SOC 2 guardrails, live UI state, and stack conventions.
---

# OpsPilot Engineering Rules

## 1. Stack & Security Boundaries
- Keep `packages/shared`, `apps/api`, and `apps/web` in JavaScript/JSX (`.js`/`.jsx`). Do not migrate to TypeScript unless explicitly requested.
- Never print, log, or commit `.env`, `*.pem`, `*.key`, API keys, tokens, or webhook signatures.
- Never touch unrelated Docker containers (e.g., `railway-*`).
- Keep `/var/run/docker.sock` unmounted inside `opspilot-api`; report honest sandbox status (`sandboxMode` / `sandboxNote`) from the backend.

## 2. Complete HITL Action Lifecycle (Mandatory)
Whenever creating or modifying an `AIActionRequest` `actionType`:
1. **Approve executor:** Implement a real execution branch inside `apps/api/src/routes/ai.js` (`POST /actions/:actionId/approve`). Never leave a placeholder like `'Approved; external executor pending'`.
2. **Reject & cancel sync:** Update the originating entity (e.g., `CodingSession`) inside `POST /actions/:actionId/reject` so records never remain stuck in `awaiting_approval`.
3. **Integrity & policy:** Attach canonical `payloadHash` + `payloadVersion` when creating consequential `AIActionRequest` records, and re-run deterministic SOC 2 policy/secret checks (`evaluateCoderPolicy`) immediately before execution.
4. **Honest failures:** If required payload data is missing (e.g., legacy planner-only session with no generated `content`), fail with HTTP `400` and a clear `errorMessage` instead of claiming success.
5. **Actionable UI:** Every `awaiting_approval` view must expose working Approve, Reject, or `/approvals` navigation controls — never a dead disabled button.

## 3. Live UI Sync & Accurate Runtime Metadata
- After any client mutation or tool execution (including JARVIS Voice `/api/v1/voice/tool-call`), invalidate the affected TanStack Query keys so newly created or updated entities appear without a manual page refresh.
- Display active LLM model names from backend `/status` or response metadata rather than hardcoding model strings in JSX.
- Keep desktop `AppShell` content padding synced with `jarvisOpen` / `jarvisWidth` so the JARVIS drawer never overlaps workspace content (`lg:pr-[var(--jarvis-offset)]`).

## 4. Verification Before Claiming Done
- Run targeted API tests (`npm run test:api -- ...`), Python tests from `apps/ai-service` (`.\.venv\Scripts\python.exe -m pytest -v`), and `npm run build:web` (confirm zero chunk-size warnings).
- Rebuild affected Docker services (`ai-service`, `api`, `web`) and verify UI changes live at `http://localhost:5173`.
