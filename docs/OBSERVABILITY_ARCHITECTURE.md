# Distributed Observability Architecture

- **Standard:** W3C Trace Context (`traceparent: 00-<traceId>-<spanId>-<flags>`).
- **Node.js (`apps/api/src/middleware/tracing.js`):** Parses/generates trace context per request, sets `x-trace-id`, and propagates `traceparent` to FastAPI AI Service calls.
- **Python (`apps/ai-service/app/observability/tracing.py`):** Extracts `traceparent`, emits structured span records (`traceId`, `spanId`, `parentSpanId`, `name`, `durationMs`, `status`, sanitized `attributes`).
- **Redaction:** Attribute keys containing `secret`, `token`, `key`, `password`, `auth`, or `cookie` are stripped automatically.
- **Metrics:** Prometheus `/metrics` endpoint already exposed by `apps/api/src/middleware/metrics.js`.
