# OpsPilot — Playwright E2E Testing

## Overview

OpsPilot includes a **self-contained Playwright E2E suite** (`e2e/jarvis-hitl.spec.js`) that runs against:
- An **isolated in-memory MongoDB** (`mongodb-memory-server`) — zero production data.
- A **deterministic local mock AI Service** emitting normalized `version: 1` SSE events — zero live LLM quota required in CI.
- The **real Express API + Socket.IO server** (`e2e/start-e2e-api.js`) on `http://127.0.0.1:4000`.
- The **real Vite React frontend** (`npm run dev:web`) on `http://localhost:5173`.

## Scripts

```bash
npm run test:e2e         # Run headless Chromium suite
npm run test:e2e:headed  # Run with visible browser window
npm run test:e2e:ui      # Launch interactive Playwright UI mode
npm run test:e2e:report  # Open latest HTML report
```

## Covered Journeys

1. Registration, login, and dashboard navigation (`/approvals`, `/traces`, `/projects`).
2. `Ctrl/Cmd+J` JARVIS drawer toggle, SSE streaming, and agent activity rendering.
3. Inline HITL approval cards, `Inspect Changes` diff dialog, approve execution, and reject with feedback.
4. Two-browser Socket.IO approval synchronization and concurrent approval race (`[200, 409]`).
5. RBAC enforcement (`viewer` disabled UI buttons + backend `403`).
6. Socket.IO offline/reconnect and authoritative state recovery.

## CI Integration

`.github/workflows/ci.yml` includes the `playwright-e2e` job and uploads `playwright-report/` and `test-results/` (screenshots & traces) on failure.
