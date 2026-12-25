# OpsPilot — Final Completion Roadmap (Stages 1–6)

| Stage | Scope | Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| **Stage 1** | Complete Phase 8: Live Integration Verification | `LIVE_VERIFIED` | `verify:live` `6 PASS \| 0 FAIL`; `verify:rag-queue` `BullMQ=PASS \| AtlasRAG=PASS`; Compose `8010:8000` + `.pem` mount |
| **Stage 2** | Autonomous Developer Workforce Validation | `TESTED` | `coderRunner.js`, `isSensitivePath` guard, `coder.e2e.test.js` (6 disposable-repo scenarios) |
| **Stage 3** | Advanced Multi-Agent Reliability + MCP + UI Upgrades | `TESTED` | `POST /api/v1/mcp` JSON-RPC 2.0, `permissions.py`, 4-agent fan-out, `cmdk` + `sonner` + `@xyflow/react` + `react-markdown` |
| **Stage 4** | Operational Intelligence (ML, SRE, Workflows) | `TESTED` | `githubActions.js`, workflow `idempotencyKey` + `/trigger-event`, `opspilot-ml-v1.1` |
| **Stage 5** | Enterprise Hardening | `TESTED` | `apiKeyAuth.js`, SSRF `isSafeExternalUrl`, `security.stage5.test.js`, `security-audit.js` |
| **Stage 6** | Phase 15: Final Production Validation | `TESTED` | `.github/workflows/ci.yml`, full docs, final sweep green |

> **Honest External Items (Non-Code):**
> - Public HTTPS GitHub webhook delivery requires a public tunnel URL pointed at `/api/v1/webhooks/github`.
> - Full Compose `--profile full` container runtime boot awaits starting `opspilot-api`, `opspilot-ai-service` (`8010:8000`), and `opspilot-web` (`5173:80`) while keeping unrelated `railway-*` containers untouched.
