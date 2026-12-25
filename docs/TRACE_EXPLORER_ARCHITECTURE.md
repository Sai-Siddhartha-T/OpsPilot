# Trace Explorer Architecture

- **Propagation:** W3C `traceparent` (`00-<traceId>-<spanId>-01`) via `apps/api/src/middleware/tracing.js` and `apps/ai-service/app/observability/tracing.py`.
- **Persistence:** `TraceSpan` MongoDB model (7-day TTL, fire-and-forget writes, zero secret attributes).
- **API:** `GET /api/v1/sre/traces` and `GET /api/v1/sre/traces/:traceId` (org-scoped).
- **UI:** `apps/web/src/pages/TraceExplorerPage.jsx` (`/traces`).
- **Optional Jaeger:** `docker compose -f infra/docker/docker-compose.yml --profile observability up -d jaeger` (UI on `http://localhost:16686`, OTLP on `4317`/`4318`).
