# OpsPilot — Enterprise Release Readiness Matrix (M1–M6)

> **Release Verdict:** **READY FOR CONTROLLED STAGING** — **NOT** declared full global production until external hosting/TLS, live IdP credentials, and dedicated gVisor/Firecracker workers are provisioned.

## 1. Final Acceptance Matrix (10/10 Capabilities)
| # | Capability | Status | Evidence |
| :- | :--- | :--- | :--- |
| 1 | Multi-tenant application operation | **PASS** | `api.test.js`, `remediation.p0p1.test.js`, live Docker stack (`5/5` healthy) |
| 2 | Enterprise identity (SSO + SCIM 2.0) | **PARTIAL** | SCIM 2.0 CRUD/group sync/deprovisioning/token API + OIDC crypto/state/email-verified guards verified; live IdP env vars `MISSING` ([ENTERPRISE_IDENTITY_SETUP.md](ENTERPRISE_IDENTITY_SETUP.md)) |
| 3 | Governed autonomous JARVIS execution | **PASS** | `46` tools, `planner.js`, durable `WorkflowRun`, `24h` default HITL `expiresAt` TTL (`jarvis.autonomous.test.js` `4/4` + live Docker checks) |
| 4 | Text & voice interaction | **PASS** | Live `models/gemini-live-1` `v1beta` token & tool-call parity verified; **manual Chrome live voice commands verified PASS by user** (2026-12-27) |
| 5 | Real engineering tool execution | **PASS** | `coder.test.js`, `coder.e2e.test.js`, `coder.policy.test.js` (SOC 2 CC6.8 gate + Draft PR lifecycle) |
| 6 | Isolated remote execution | **PARTIAL** | `SandboxWorker`/`SandboxJob` control plane, HMAC signing, sanitization & single-claim race verified; dedicated gVisor/Firecracker worker host pending ([REMOTE_SANDBOX_DEPLOYMENT.md](REMOTE_SANDBOX_DEPLOYMENT.md)) |
| 7 | GitHub integration | **PARTIAL** | Raw-body HMAC, allowlist, rate limit, `E11000` dedup, multi-tenant partial unique index & [docker-compose.prod.yml](../infra/docker/docker-compose.prod.yml) validated; live prod DNS/TLS cutover pending |
| 8 | Cross-module intelligence | **PASS** | All `5` deterministic workflows (`ops.analyze_risks`, `sprint.analyze_workload`, `github.diagnose_ci`, `release.assess_readiness`, `task.plan_batch`) verified live |
| 9 | Auditable workflows | **PASS** | `WorkflowRun`, `ToolExecution`, `AuditLog` with secret redaction verified across tests & live Docker |
| 10 | Production monitoring & recovery | **PASS** | Prometheus `/-/ready`, Redis Socket.IO adapter (`"socketAdapter":"redis"`), graceful shutdown, `/health` & `/ready` probes |

## 2. Verified Performance & Security Snapshot
- **Live concurrency latency (`n=20`):** API `/ready` `p50=21.4ms` / `p95=43.3ms`; API `/health` `p50=73.8ms` / `p95=124.0ms`; AI `/health` `p50=55.0ms` / `p95=88.4ms`.
- **Container memory:** `api` `58.9 MiB`, `ai-service` `184.7 MiB`, `web` `14.5 MiB`, `redis` `16.6 MiB`, `prometheus` `65.0 MiB`.
- **Security:** `305` tracked files clean (`security-audit.js`), `33` env keys valid (`validate-env.js`), zero `/var/run/docker.sock` mount, `privileged=false` on all 5 OpsPilot containers.
- **Dependencies (`npm audit --omit=dev --audit-level=high`):** `0` high/critical prod vulnerabilities (`3` moderate transitive advisories in `bullmq`: `cron-parser <=5.10.0`, `semver 7.0.0–7.8.5`).

## 3. Backup, Recovery & Incident Response
- **Backups:** Enable automated daily MongoDB Atlas snapshots + Redis AOF (`--appendonly yes`).
- **Rollback:** Revert GitHub App Webhook URL or container image tag; redeliver missed webhooks safely (delivery-ID idempotency).
- **Incident runbooks:** [PRODUCTION_RUNBOOK.md](PRODUCTION_RUNBOOK.md), [PRODUCTION_WEBHOOK_DEPLOYMENT.md](PRODUCTION_WEBHOOK_DEPLOYMENT.md), [ENTERPRISE_IDENTITY_SETUP.md](ENTERPRISE_IDENTITY_SETUP.md), [REMOTE_SANDBOX_DEPLOYMENT.md](REMOTE_SANDBOX_DEPLOYMENT.md), [TYPESCRIPT_MIGRATION.md](TYPESCRIPT_MIGRATION.md).
