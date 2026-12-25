# Playwright E2E Plan

- Config: [`playwright.config.js`](../playwright.config.js)
- Specs: [`e2e/jarvis-hitl.spec.js`](../e2e/jarvis-hitl.spec.js)
- Target scenarios: Auth bootstrap, `Ctrl/Cmd+J` JARVIS drawer, inline HITL approval card, dual-tab live sync, concurrent `409` refresh, and unauthorized role button lock.
- Execution: Install `@playwright/test` + Chromium (`npx playwright install chromium`), start API + Web servers, and run `npx playwright test`.
