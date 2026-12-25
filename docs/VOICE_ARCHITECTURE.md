# Voice Architecture (Planned — P2/P3)

- **Status:** `NOT_STARTED` (deferred until core durability, tracing, evaluations, and proactive ops are complete).
- **Target Architecture:** Microphone → Voice Session Manager → Gemini Live API / WebRTC → Streaming Audio/Text → JARVIS Voice UI.
- **Security Boundary:** Voice commands must route through the exact same Node.js auth, RBAC, and HITL approval gates as text chat — zero elevated authority.
