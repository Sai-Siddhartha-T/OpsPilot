# OpsPilot — Production Deployment & Operations Runbook

## 1. Prerequisites
- Docker Engine 24+ with Docker Compose v2
- MongoDB Atlas cluster with `vector_index` created from [`docs/atlas-vector-index.json`](file:///e:/OpsPilot/docs/atlas-vector-index.json)
- TLS certificates mounted at `/etc/nginx/certs/{fullchain,privkey}.pem` for [`infra/docker/nginx.prod.conf`](file:///e:/OpsPilot/infra/docker/nginx.prod.conf)
- Strong secrets in `.env` (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `AI_SERVICE_TOKEN`, `GITHUB_WEBHOOK_SECRET`, `GEMINI_API_KEY`)

## 2. Launch Full Stack
```bash
docker compose -f infra/docker/docker-compose.yml --profile full up --build -d
```

## 3. Health, Readiness & Metrics
- API Liveness: `GET /health`
- API Readiness: `GET /ready` (MongoDB, Redis, GitHub App, LLM providers)
- AI Service Readiness: `GET http://ai-service:8000/ready`
- Prometheus Metrics: `GET /metrics` (restricted to private CIDRs in `nginx.prod.conf`)

## 4. Backup & Recovery
- Enable continuous point-in-time backups on MongoDB Atlas (M10+ clusters) or schedule `mongodump` snapshots.
- Persist `redis_data` Docker volume (AOF enabled in `docker-compose.yml`).
- Store `.env` and GitHub App `.pem` private key in a dedicated secret manager (never git).

## 5. Pre-Flight Security Checklist
```bash
node scripts/security-audit.js
npm run verify:live
npm run test:api
cd apps/ai-service && .venv\Scripts\python.exe -m pytest -v
```
