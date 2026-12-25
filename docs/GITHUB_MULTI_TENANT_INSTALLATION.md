# Multi-Tenant GitHub App Installation & Production Webhooks

## Local Development vs. Production

| Aspect | Local Development | Production |
|---|---|---|
| Webhook Endpoint | `SMEE_URL` forwarded via `npm run webhook:tunnel` | Permanent HTTPS URL (`https://<api-domain>/api/v1/webhooks/github`) |
| Queue | Redis + BullMQ (inline fallback if Redis offline) | Persistent Redis + BullMQ Worker |
| Database | MongoDB Atlas | MongoDB Atlas |

> **Never use Smee in production.**

## Self-Service Onboarding Endpoints
- `POST /api/v1/github/installations/link` (`github:manage`) — maps a GitHub App `installationId` to `orgId` + optional `workspaceId`. Rejects cross-tenant hijacking with `409 Conflict`.
- `DELETE /api/v1/github/installations/:installationId` (`github:manage`) — marks installation `disconnected` and records an audit log.
- `GET /api/v1/github/commits` (`github:read`) — org-scoped commit history (`?repositoryId=&branch=`).
- `GET /api/v1/github/webhooks` (`github:read`) — strictly scoped to `orgId` (unassigned `orgId: null` events are never exposed across tenants).

## Supported Webhook Events
- `push` — persists commits idempotently in `Commit` (**no expensive AI investigation on normal pushes**).
- `pull_request` — syncs PR metadata (`opened`, `edited`, `synchronize`, `closed`, `reopened`).
- `workflow_run` / `check_run` / `check_suite` — correlates failing CI with open PRs, deduplicates `Alert`, and creates a single `pending_approval` HITL proposal.
- `installation` — updates installation status (`active | suspended | disconnected`).
- `installation_repositories` — adds/removes accessible repositories for the mapped `orgId`.
