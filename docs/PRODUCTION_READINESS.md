# OpsPilot — Production Readiness Checklist

- [x] Pure JavaScript/JSX across `packages/shared`, `apps/api`, `apps/web`
- [x] Multi-stage non-root Dockerfiles (`api`, `web`, `ai-service`)
- [x] Production HTTPS Nginx config (`infra/docker/nginx.prod.conf`) with HSTS & private-CIDR `/metrics`
- [x] Docker Compose host port `8000` conflict resolved (`8010:8000` for `ai-service`)
- [x] GitHub App `.pem` mounted read-only into `api` container
- [x] Prometheus `/metrics` & `/health` / `/ready` endpoints
- [x] Secret scan (`node scripts/security-audit.js`) passing
- [x] Scoped API-key auth middleware (`apiKeyAuth.js`) & SSRF guard (`security.js`)
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] Model Context Protocol (MCP) JSON-RPC 2.0 endpoint (`POST /api/v1/mcp`)
- [x] UI Upgrades (`cmdk`, `sonner`, `@xyflow/react`, `react-markdown`, `@tanstack/react-table`, `@dnd-kit/core`)
- [x] Live Atlas, Redis/BullMQ, Gemini (`gemini-3.5-flash-lite` + `gemini-embedding-001`), GitHub App verified
- [ ] Public HTTPS GitHub webhook tunnel live delivery test (external tunnel required)
- [ ] Full Docker Compose `--profile full` container startup smoke test (runtime)
