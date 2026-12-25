# OpsPilot — Gemini Live Voice Integration Validation (Phase 3)

**Date:** 2026-12-26  
**Overall Gate Status:** **BLOCKED** (Backend auth/RBAC/HITL **PASS**; browser WebSocket audio loop **PARTIAL**; live Gemini Live session **BLOCKED**)

---

## 1. Current Implementation Audit

| Component | File | Status | Findings |
| --- | --- | --- | --- |
| API Session Endpoint | `apps/api/src/routes/voice.js` (`POST /api/v1/voice/session`) | **PASS** (automated) | Enforces `requireAuth`, `requireTenant`, `requirePermission('ai:invoke')`, rate limit (`10/min` prod, `60/min` dev), audit log (`voice.session.created`), 15s timeout |
| AI Ephemeral Token Endpoint | `apps/ai-service/app/main.py` (`POST /v1/voice/token`) | **PASS** (code audited) | Uses `google.genai.Client(..., http_options={"api_version": "v1alpha"}).auth_tokens.create(...)` with `uses: 1`, 10-min `expire_time`, `live_connect_constraints: { model: live_model }`; permanent `GEMINI_API_KEY` never leaves server |
| Voice Tool-Call HITL Gate | `apps/api/src/routes/voice.js` (`POST /api/v1/voice/tool-call`) | **PASS** (automated) | Enforces `ai:invoke`; write tools (`workitem.create`, `github.create_comment`, `github.create_pr`, `release.rollback`, `incident.remediation_proposal`) always create `AIActionRequest` (`pending_approval`, `requestedByAgent: 'jarvis_voice'`) and return `202` |
| Browser Voice Hook | `apps/web/src/features/jarvis/voice/useJarvisVoice.js` | **PARTIAL** | Handles mic permission (`getUserMedia`), ephemeral token fetch, `AudioContext` setup, inactivity timeout, timer, and clean teardown (`cleanup()`). **Gap:** `wsRef.current` is never connected to a live Gemini Live WebSocket endpoint yet, and PCM streaming/audio playback handlers are not wired |

---

## 2. Security & HITL Verification (Automated)
Covered by `apps/api/src/voice.test.js` (passed in `npm run test:api`):
- Unauthenticated `POST /api/v1/voice/session` → blocked (`401`).
- Viewer role `POST /api/v1/voice/session` → blocked (`403`).
- Consequential tool call (`workitem.create` / high-risk actions) → `202 approval_required`, creates `AIActionRequest` with `payloadHash`.
- Safe read-only tool call → `200 allowed_read` within RBAC role.
- Permanent `GEMINI_API_KEY` is never returned in API responses or bundled into `apps/web/dist`.

---

## 3. Exact Prerequisites to Unblock Live Validation (`BLOCKED`)
1. **Configure `GEMINI_LIVE_MODEL`** in `.env` with a Gemini Live–capable model enabled on your Google AI account (currently **empty/unset** — `/v1/voice/token` intentionally returns `503 GEMINI_LIVE_MODEL is not configured`).
2. **Complete WebSocket media transport in `useJarvisVoice.js`:** open the Gemini Live WebSocket using the returned `ephemeralToken`, stream 16 kHz PCM16 audio frames from `AudioContext`, play returned audio chunks, and wire barge-in cancellation to the socket.
3. **Run live test matrix:** ephemeral token issuance, real mic input, model audio response & playback, interruption, expiry, reconnection, read-only tool call, consequential HITL proposal + approval, and unauthorized rejection.
