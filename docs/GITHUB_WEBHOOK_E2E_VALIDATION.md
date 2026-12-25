# OpsPilot — End-to-End GitHub App & Webhook Validation (Phase 2)

**Date:** 2026-12-26  
**Overall Gate Status:** **PASS (Local Smee E2E)** — Automated, multi-tenant isolation, **and genuine live GitHub `push`, `pull_request`, `workflow_run`, and `workflow_job` deliveries** verified end-to-end against MongoDB Atlas. *(Production permanent HTTPS webhook endpoint remains a separate operational requirement before cutover — do not use Smee in production.)*

---

## 1. Pipeline Architecture Audited
1. **Ingress:** `POST /api/v1/webhooks/github` (`apps/api/src/routes/github.js`)
2. **Signature verification:** Raw request body validated with `verifyWebhookSignature(rawBody, x-hub-signature-256, GITHUB_WEBHOOK_SECRET)` (HMAC-SHA256). Missing/invalid signature returns `401`.
3. **Deduplication:** `x-github-delivery` required (`400` if missing); existing `WebhookEvent.deliveryId` returns `200 { ok: true, duplicate: true }` without re-enqueueing.
4. **Persistence & Queueing:** Persists `WebhookEvent` (`status: 'received'`), dispatches via `enqueueWebhookEvent` to BullMQ queue `github-events` (when Redis is ready) or resilient inline fallback.
5. **Worker processing (`apps/api/src/queues/githubQueue.js`):**
   - Resolves `orgId` from server-controlled `GitHubInstallation` mapping (never trusts payload org claims).
   - Emits Socket.IO updates strictly to `org:<orgId>`.
   - Guards failure-path `WebhookEvent.updateOne` with `mongoose.connection.readyState === 1`.

---

## 2. Event Coverage Matrix

| Event | Handler Present | Behavior Verified | Status |
| --- | --- | --- | --- |
| `ping` | Yes | Persisted & marked `processed` | PASS (automated) |
| `installation` | Yes | Maps `deleted` → `disconnected`, `suspend` → `suspended`, others → `active` | PASS (automated) |
| `installation_repositories` | Yes | Upserts added repos, deletes removed repos scoped by `orgId` | PASS (automated) |
| `push` | Yes | Upserts `Repository` & `Commit` idempotently; **intentionally skips expensive AI investigation** | PASS (automated) |
| `pull_request` | Yes | Upserts `PullRequest` state (`open`/`closed`/`merged`), emits `GITHUB_PR_UPDATED` | PASS (automated) |
| `workflow_run` | Yes | Deduplicated `Alert` by fingerprint; creates `AIActionRequest` (`incident.remediation_proposal`, `high`) **only on first occurrence** | PASS (automated) |
| `check_run` | Yes | Same failure correlation + deduplicated HITL proposal path | PASS (automated) |
| `check_suite` | Yes | Same failure correlation + deduplicated HITL proposal path | PASS (automated) |

---

## 3. Multi-Tenant Isolation Controls Verified
- `GET /api/v1/github/webhooks` strictly filters `{ orgId: req.tenant.orgId }` (never exposes unassigned `orgId: null` events).
- `POST /api/v1/github/installations/link` rejects (`409 Conflict`) linking an `installationId` already active on another organization.
- `DELETE /api/v1/github/installations/:installationId` marks `status: 'disconnected'` scoped by `orgId` and writes an audit log.
- `GET /api/v1/github/repositories`, `/pull-requests`, `/commits` strictly scope queries by `req.tenant.orgId`.
- Verified by automated suites: `apps/api/src/github.test.js` and `apps/api/src/github.multitenant.test.js` (included in `npm run test:api`, 17/17 suites, 37/37 tests passed).

---

## 4. Configuration Status (Values Redacted)
- `GITHUB_APP_ID`: **SET**
- `GITHUB_CLIENT_ID`: **SET**
- `GITHUB_CLIENT_SECRET`: **SET**
- `GITHUB_PRIVATE_KEY_PATH`: **SET** (`opspilot-integration.2026-12-24.private-key.pem` present on disk, mounted `:ro` in Docker)
- `GITHUB_WEBHOOK_SECRET`: **SET**
- `GITHUB_INSTALLATION_ID`: **SET**
- `SMEE_URL`: **SET** (development forwarder only — **not** for production)

---

## 5. Live External Delivery Verification: **PASS (Local Smee Tunnel)**

### A. Genuine `push` Webhook & Commit Persistence
- **Delivery ID:** `3b0284d8-00a3-11f2-9e42-3dd3e0ffac05`
- **Installation ID:** `197098147` (`status: "active"`) → **`orgId`:** `6b2ec78395f2da70873f3371` (`SidDev`)
- **Repository:** `Sai-Siddhartha-T/OpsPilot` (`repositoryId: 6b2ed12902e95fddd5efb261`, `githubRepoId: 1510615750`)
- **Branch:** `test/live-webhook-verify-20261226-020902`
- **Exact Commit SHA:** `847f96cad47e73602496cfcfdebb2064b9718bf5`
- **Message:** `chore: verify live GitHub webhook delivery`
- **Timestamps:** `committedAt: 2026-12-25T20:39:02.000Z` | `receivedAt: 2026-12-25T20:39:08.504Z` | Commit persisted `2026-12-25T20:39:09.133Z` | `processedAt: 2026-12-25T20:39:09.161Z` (**657 ms** end-to-end)
- **Matching `create` event:** `3aedca70-00a3-11f2-9634-732fa2caffd1` (`status: "processed"`, same `orgId`)

### B. Genuine `pull_request` Lifecycle (PR #3)
| Delivery ID | Action | Status | `receivedAt` (UTC) | `processedAt` (UTC) | Latency |
| --- | --- | --- | --- | --- | --- |
| `b59d4852-00a5-11f2-9a18-bc76f9a96bff` | `opened` | `processed` | `2026-12-25T20:56:53.161Z` | `2026-12-25T20:56:53.322Z` | **161 ms** |
| `fbab3cd2-00a5-11f2-8b15-60a4ffeb5ab3` | `closed` | `processed` | `2026-12-25T20:58:50.752Z` | `2026-12-25T20:58:50.885Z` | **133 ms** |

- **Persisted `PullRequest #3`:** `githubPrId: 6053707559`, `orgId: 6b2ec78395f2da70873f3371`, `repositoryId: 6b2ed12902e95fddd5efb261`, `state: "merged"`, `headBranch: "test/live-webhook-verify-20261226-020902"`, `baseBranch: "main"`, `mergedAt: 2026-12-25T20:58:49.000Z`, `updatedAtRemote: 2026-12-25T20:58:49.000Z`.
- **Proven webhook-driven (not manual sync):** Installation `lastSyncedAt` was `20:40:35.992Z` (16 min earlier). `PullRequest #3.createdAt` (`20:56:53.272Z`) landed **+111 ms** after `opened` receipt, and `PullRequest #3.updatedAt` (`20:58:50.854Z`) / `Repository.lastSyncedAt` (`20:58:50.847Z`) landed **+95–102 ms** after `closed` receipt.

### C. GitHub Actions Events (Distinct from `pull_request`)
- `workflow_run` (`requested`, `in_progress`, `completed`) and `workflow_job` (`queued`, `in_progress`, `completed`) arrived separately from `2026-12-25T20:58:52.361Z` through `2026-12-25T21:00:20.991Z`.
- All **15 inspected recent CI events** completed with `status: "processed"` and `orgId: "6b2ec78395f2da70873f3371"`.

### D. Local Smee vs. Production Permanent HTTPS Requirement
- **Verified above:** Genuine GitHub → Smee local tunnel → Docker `opspilot-api` (`:4000`) → BullMQ → MongoDB Atlas.
- **Still required for production:** Replace Smee with a permanent public HTTPS webhook URL (`https://<YOUR_API_HOST>/api/v1/webhooks/github`) behind TLS termination. Do **not** use Smee in production.

---

## 6. Historical Audit Note (Pre-Link Deliveries & Fixes)
- **Diagnostic tool added:** `npm run webhook:inspect` ([inspect-webhook-events.js](file:///e:/OpsPilot/scripts/inspect-webhook-events.js), read-only).
- **Queue bugs fixed in [githubQueue.js](file:///e:/OpsPilot/apps/api/src/queues/githubQueue.js):**
  1. Tenant-scoped events with `orgId: null` now record `status: 'failed'` with a sanitized reason instead of falsely `status: 'processed'`.
  2. `enqueueWebhookEvent` only transitions `status: 'received'` → `'queued'`, preventing fast worker completions from being overwritten back to `'queued'`.
  3. Regression test added in [github.test.js](file:///e:/OpsPilot/apps/api/src/github.test.js).
- Earlier deliveries prior to linking `197098147` (`cda4f24c…`, `cd93f7bc…`, `d5e5db54…`, `55afeba0…`, `da50f71a…`) remain preserved in Atlas as historical unmapped audit rows (`orgId: null`).
