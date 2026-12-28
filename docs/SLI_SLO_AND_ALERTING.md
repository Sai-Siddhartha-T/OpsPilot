# OpsPilot SLIs, SLOs & Alerting Model

> Grounded in [Google SRE: Implementing SLOs](https://sre.google/workbook/implementing-slos/) and [Google SRE: Monitoring](https://sre.google/workbook/monitoring/).  
> SLOs guide engineering reliability decisions and release pacing — they are **not** a claim of 100% uptime.

## User-Facing SLIs & SLOs

| Service Level Indicator (SLI) | Measurement Source | 30-Day SLO Target | Error Budget |
| --- | --- | --- | --- |
| **API Availability** | `1 - (5xx / total)` via `opspilot_http_requests_total` | **99.9%** | `43.2 min/mo` |
| **Durable Event Delivery** | Outbox pending age (`opspilot_outbox_oldest_pending_age_seconds`) | **99.5% < 60s** | `~3.6 hr/mo` |
| **Outbox Dead-Letter Rate** | `opspilot_outbox_dead_letter_total` | **0 sustained** | Page on-call immediately |
| **Sandbox Queue Wait Time** | `opspilot_sandbox_queue_oldest_age_seconds` | **99% < 120s** | `~7.2 hr/mo` |
| **Lease Recovery Hygiene** | `opspilot_sandbox_expired_leases_total` | **0 sustained > 2m** | Escalate reaper health |
| **External Write Clarity** | `opspilot_tool_executions_ambiguous_total` | **Reconciled < 15m** | Operator review queue |

## Alerting Rules

Implemented in [`infra/observability/alerts.yml`](../infra/observability/alerts.yml) and loaded by [`infra/observability/prometheus.yml`](../infra/observability/prometheus.yml):

| Alert | Condition | Severity | Action |
| --- | --- | --- | --- |
| `OpsPilotErrorBudgetFastBurn` | `5xx > 1.44%` for `2m` (`14.4×` burn rate) | `critical` | Freeze risky deploys, inspect API/DB latency & recent commits |
| `OpsPilotErrorBudgetSlowBurn` | `5xx > 0.30%` for `15m` (`3×` burn rate) | `warning` | Triage failing routes and check error logs |
| `OpsPilotOutboxBacklogHigh` | `pending > 50` or oldest age `> 60s` for `2m` | `warning` | Verify outbox publisher interval and Socket.IO/Redis adapter |
| `OpsPilotOutboxDeadLetters` | `dead_letter > 0` for `1m` | `critical` | Inspect dead-lettered events, fix cause, replay via cursor |
| `OpsPilotSandboxQueueAgeHigh` | oldest queued job `> 120s` for `2m` | `warning` | Check `sandbox-worker` liveness and capacity |
| `OpsPilotSandboxExpiredLeases` | expired active leases `> 0` for `2m` | `warning` | Verify sandbox lease reaper & MongoDB transaction health |
| `OpsPilotAmbiguousWritesPending` | ambiguous executions `> 0` for `5m` | `warning` | Inspect `GET /api/v1/jarvis/executions/ambiguous` and reconcile |
