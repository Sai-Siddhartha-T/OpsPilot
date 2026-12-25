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

## 5. Preflight Audit & Live External Delivery Status
- **Status:** **BLOCKED** (awaiting `GitHubInstallation` link for `197098147` → `SidDev` + post-link live event)
- **Diagnostic tool added:** `npm run webhook:inspect` ([inspect-webhook-events.js](file:///e:/OpsPilot/scripts/inspect-webhook-events.js), read-only).
- **Queue bugs fixed in [githubQueue.js](file:///e:/OpsPilot/apps/api/src/queues/githubQueue.js):**
  1. Tenant-scoped events with `orgId: null` now record `status: 'failed'` with a sanitized reason instead of falsely `status: 'processed'`.
  2. `enqueueWebhookEvent` only transitions `status: 'received'` → `'queued'`, preventing fast worker completions from being overwritten back to `'queued'`.
  3. Regression test added in [github.test.js](file:///e:/OpsPilot/apps/api/src/github.test.js) (`38/38` API tests passing).

### Historical Real Deliveries Observed Before Linking (All Unmapped)
| Delivery ID | Event | Installation ID | Repo | Status | `orgAssigned` | Received (UTC) |
| --- | --- | --- | --- | --- | --- | --- |
| `cda4f24c-00a0-11f2-80a4-7f6102dc020e` | `create` | `197098147` | `Sai-Siddhartha-T/OpsPilot` | `processed` (flagged) | `NO` | `2026-12-25T20:21:45.771Z` |
| `cd93f7bc-00a0-11f2-9a77-9cacbb34b759` | `push` | `197098147` | `Sai-Siddhartha-T/OpsPilot` | `processed` (flagged) | `NO` | `2026-12-25T20:21:45.640Z` |
| `d5e5db54-007f-11f2-9e95-495885a343cf` | `push` | `197098147` | `Sai-Siddhartha-T/OpsPilot` | `processed` (flagged) | `NO` | `2026-12-25T16:25:46.287Z` |
| `55afeba0-007f-11f2-87ca-47c71105ed52` | `installation_repositories:added` | `197098147` | `n/a` | `processed` (flagged) | `NO` | `2026-12-25T16:22:11.218Z` |
| `da50f71a-007e-11f2-98d9-cf01e1cbe186` | `installation:new_permissions_accepted` | `197098147` | `n/a` | `processed` (flagged) | `NO` | `2026-12-25T16:18:44.274Z` |
| `c025aa7c-007c-11f2-9089-a534640fad2d` | `ping` | `n/a` | `n/a` | `processed` | `NO` (expected) | `2026-12-25T16:03:41.301Z` |

### Prerequisites to Move Gate to `PASS`
1. Sign in to `http://localhost:5173` as **`SidDev`** (`6b2ec78395f2da70873f3371`), open **GitHub Intelligence**, and link installation **`197098147`**.
2. Start `npm run webhook:tunnel` (targets existing Docker API `http://localhost:4000/api/v1/webhooks/github`).
3. Trigger a genuine `push` / `pull_request` / `workflow_run` event on `Sai-Siddhartha-T/OpsPilot`.
4. Run `npm run webhook:inspect` and verify `status=processed`, `orgAssigned=YES`, and persisted `commits` / `prs` > 0.
5. Rebuild `opspilot-api` (`docker compose -f infra/docker/docker-compose.yml --profile full up --build -d api`) when ready so the running container picks up the `githubQueue.js` fix.
