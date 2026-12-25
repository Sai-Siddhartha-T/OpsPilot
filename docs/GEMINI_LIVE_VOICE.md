# Full-Duplex JARVIS Voice (Gemini Live API)

## Security Architecture
- The permanent `GEMINI_API_KEY` **never** leaves the server.
- Browser requests `POST /api/v1/voice/session` (JWT auth, active org membership, `ai:invoke` RBAC, rate-limited, audit-logged).
- Node.js calls internal `POST /v1/voice/token` on FastAPI (`google-genai 3.12.0` `client.auth_tokens.create(...)`, constrained to `uses: 1`, 10-min TTL, and `GEMINI_LIVE_MODEL`).
- Consequential voice tool calls route through `POST /api/v1/voice/tool-call`, enforcing the **exact same RBAC & HITL `AIActionRequest` approval engine** as text chat.

## Configuration
Set in `.env` (never commit):
```bash
GEMINI_API_KEY=<your-key>
GEMINI_LIVE_MODEL=<live-capable-model-id>
```

## Privacy & Cleanup
- Raw microphone audio is never persisted by default.
- Explicit `Disconnect` button stops all `MediaStream` tracks, closes `AudioContext`, and clears session timers.
- Inactivity timeout auto-disconnects after 120 seconds.
