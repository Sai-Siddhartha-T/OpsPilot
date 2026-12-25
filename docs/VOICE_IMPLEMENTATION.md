# Voice Implementation Plan (P2/P3)

- Status: `NOT_STARTED`.
- Planned transport: Gemini Live API over WebRTC with streaming STT/TTS and barge-in.
- Security rule: Voice commands MUST traverse the exact same Node.js JWT auth, RBAC, and HITL approval gates as text messages.
