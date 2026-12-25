# OpsPilot — Incident Response Procedure

## 1. Severity Levels
| Severity | Definition | Target Ack | Target Mitigation |
| --- | --- | --- | --- |
| **SEV-1 (Critical)** | Complete outage, confirmed cross-tenant leak, secret compromise, or unauthorized HITL bypass | 10 min | 30 min |
| **SEV-2 (High)** | Core API/DB degraded, webhook processing halted, or Prometheus alerts firing continuously | 30 min | 2 hr |
| **SEV-3 (Medium)** | Single non-critical module degraded, AI latency spike, Redis running in inline fallback | 2 hr | 1 business day |
| **SEV-4 (Low)** | Minor UI glitch, cosmetic warning, or non-production CI flake | Next business day | Planned sprint |

## 2. Immediate Triage Checklist
1. **Assess blast radius:** Check `GET /ready` on API (`4000`) and AI service (`8010`), Prometheus (`9091`), and container health.
2. **Isolate security incidents immediately:**
   - Suspected **secret exposure**: rotate affected key/PEM/webhook secret immediately; revoke compromised JWTs/API keys; audit `AuditLog` entries.
   - Suspected **cross-tenant leak or HITL bypass**: disable affected org API key / GitHub installation, capture request trace IDs, preserve logs without redacting evidence internally (never publish secrets externally).
3. **Mitigate service outages:**
   - Bad release → roll back to previous image tag immediately.
   - Runaway AI cost / abuse → revoke org API keys or temporarily disable AI invocation route while keeping core ops read paths online.
   - Webhook flood → verify HMAC & rate limiting (`express-rate-limit`), inspect `WebhookEvent` backlog.

## 3. Recovery & Post-Incident Review
- Confirm all containers return to `healthy` and `GET /ready` returns `200`.
- Re-run targeted smoke tests (`GET /health`, `GET /ready`, login, org isolation check).
- Document root cause, timeline (UTC), impact, detection gap, and preventive action items with owners and due dates within 48 hours of resolution.
