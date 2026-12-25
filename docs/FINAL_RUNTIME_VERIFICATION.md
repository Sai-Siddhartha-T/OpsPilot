# Final Runtime Verification Report

## Automated Checks
- **Playwright E2E (`npm run test:e2e`):** Covers auth, `Ctrl+J` vs `Ctrl+K`, streaming, inline HITL, diff dialog, approve/reject, dual-browser Socket.IO sync, HTTP `409` race, RBAC (`developer` + `viewer`), and reconnect recovery.
- **API Suite (`npm run test:api`):** Covers `voice.test.js` (auth/RBAC/HITL on voice endpoints), `github.test.js` (HMAC, dedup, `workflow_run` failure triage), `ai.hitl.test.js` (concurrent approve `[200, 409]`), `procedural.test.js`, `sre.proactive.test.js`, and `clientIp.test.js`.
- **AI Service (`pytest`):** Covers durable checkpointer, W3C tracing, SSE normalizer, LangGraph interrupt/resume, RAG isolation, and memory isolation.
- **Live Evals (`evals/run_live_evals.py`):** Verified against `gemini-3.5-flash-lite` (`avgFaithfulnessScore: 1.0`).

## Manual External Steps Remaining
- Trigger a real GitHub Actions failure while `npm run dev:api` and `npm run webhook:tunnel` are running to observe live end-to-end delivery.
- Set `GEMINI_LIVE_MODEL` to a Live-capable model enabled on your Google AI account to issue real ephemeral Live tokens.
