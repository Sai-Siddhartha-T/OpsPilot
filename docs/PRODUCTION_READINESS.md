# OpsPilot — Production Readiness Checklist

- [x] Pure JavaScript/JSX across `packages/shared`, `apps/api`, `apps/web`
- [x] Multi-stage non-root Dockerfiles (`api`, `web`, `ai-service`)
- [x] Production HTTPS Nginx config (`infra/docker/nginx.prod.conf`) with HSTS & private-CIDR `/metrics`
- [x] Docker Compose host port `8000` conflict resolved (`8010:8000` for `ai-service`)
- [x] GitHub App `.pem` mounted read-only into `api` container
- [x] Prometheus `/metrics` & `/health` / `/ready` endpoints
- [x] Secret scan (`node scripts/security-audit.js`) passing
- [x] Deployment runbook (`docs/production-deployment.md`)
- [ ] Full Compose `--profile full` runtime smoke test
- [ ] Public HTTPS GitHub webhook delivery verification
- [ ] GitHub Actions CI workflow (`.github/workflows/ci.yml`) — Stage 6
- [ ] Scoped API-key auth middleware & expiry enforcement — Stage 5
