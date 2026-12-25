# OpsPilot — Production Deployment Checklist (Phase 6)

## Security
- [ ] TLS termination configured at reverse proxy / load balancer (HTTPS only, HSTS enabled).
- [ ] `COOKIE_SECURE=true` and strict `CORS_ORIGINS` set to production frontend origin only.
- [ ] `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `AI_SERVICE_TOKEN` rotated to strong 32+ char CSPRNG secrets.
- [ ] `GITHUB_PRIVATE_KEY_PATH` mounted read-only (`:ro`) from secret manager (never baked into images or committed).
- [ ] `GEMINI_API_KEY` restricted to server-side `ai-service` only; never exposed in `apps/web`.
- [ ] Permanent HTTPS webhook URL configured on GitHub App (do **not** use Smee in production). *(Local Smee E2E delivery verified 2026-12-26 for `push` SHA `847f96cad47e73602496cfcfdebb2064b9718bf5`, PR #3 `opened`/`closed`/`merged`, and 15 `workflow_run`/`workflow_job` events — production HTTPS cutover still required.)*
- [ ] MongoDB Atlas IP access list / PrivateLink configured (do not leave `0.0.0.0/0` open in production).
- [ ] Redis deployed on private network only (never publicly exposed); auth/TLS enabled.
- [ ] `node scripts/security-audit.js` and `node scripts/validate-env.js` pass in CI.

## Reliability
- [ ] All services expose and use meaningful readiness checks (`api /ready`, `ai-service /ready`, `redis-cli ping`, `prometheus /-/ready`).
- [ ] Container restart policies (`unless-stopped`) and `depends_on: condition: service_healthy` active.
- [ ] BullMQ queue depth and failed-job counts monitored; Redis AOF persistence (`--appendonly yes`) enabled.
- [ ] Graceful shutdown hooks drain HTTP, Socket.IO, BullMQ workers, and Mongoose connections.
- [ ] Idempotency verified for GitHub webhooks (`deliveryId`), CI failure alerts (`fingerprint`), and HITL approval execution (`409` on concurrent races).

## Observability
- [ ] Prometheus scrapes `api:4000/metrics`; dashboards and alerts configured for error rate, latency, queue failures, and MongoDB readiness.
- [ ] W3C `traceparent` propagation enabled across API ↔ AI service.
- [ ] Optional Jaeger/OTLP profile enabled in staging/production for trace exploration.
- [ ] Structured JSON logs collected with secret/signature redaction verified (`x-hub-signature-256`, `authorization`, tokens).
- [ ] AI token/cost tracking and audit logs retained per org compliance policy.

## Operations
- [ ] MongoDB Atlas automated continuous backups and tested point-in-time restore verified.
- [ ] Secret rotation runbook reviewed and scheduled.
- [ ] Rollback procedure tested against previous container image tags.
- [ ] Staging deployment verified end-to-end before production promotion.
