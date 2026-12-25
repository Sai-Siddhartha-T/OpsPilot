# OpsPilot — End-to-End GitHub App & Webhook Validation (Phase 2)

**Date:** 2026-12-26  
**Overall Gate Status:** **PARTIAL** (Automated & multi-tenant isolation **PASS**; live external GitHub delivery **BLOCKED** pending active public event trigger)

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

## 5. Live External Delivery Status
- **Status:** **BLOCKED** (not executed in this session)
- **Prerequisite to move to `PASS`:**
  1. Ensure `opspilot-api` is running with `GITHUB_WEBHOOK_SECRET` set.
  2. Start the local dev forwarder (`npm run webhook:tunnel`) pointed at `http://localhost:4000/api/v1/webhooks/github` (or deploy staging behind a permanent HTTPS webhook endpoint).
  3. Trigger 1 real `push`, 1 real `pull_request`, and 1 real `workflow_run` event from GitHub.
  4. Verify delivery IDs, `WebhookEvent.status === 'processed'`, persisted `Commit`/`PullRequest`, and UI visibility via redacted logs.
