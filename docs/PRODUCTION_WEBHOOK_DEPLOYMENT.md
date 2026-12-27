# Production GitHub Webhook Deployment Guide (Provider-Agnostic)

OpsPilot uses **direct HTTPS delivery** from GitHub to `POST /api/v1/webhooks/github` in production.
Smee (`npm run webhook:tunnel`, `scripts/webhook-tunnel.js`) is strictly restricted to **local development and testing**.

## 1. Required Production Architecture
`GitHub App → Permanent HTTPS DNS → TLS Terminator / Reverse Proxy (nginx.prod.conf or Ingress) → opspilot-api:4000/api/v1/webhooks/github → Raw-body HMAC SHA-256 → Event Allowlist → Delivery ID Dedup (MongoDB E11000) → BullMQ (Redis) → Worker`

### Reverse Proxy / Ingress Requirements
- **TLS 1.2 / 1.3** with HSTS enabled (see `infra/docker/nginx.prod.conf`).
- **Preserve raw request body** byte-for-byte — never transform, re-serialize, or strip whitespace before proxying to `api:4000`.
- **Body size limit:** `client_max_body_size 5m` on `/api/v1/webhooks/` (Express also enforces `2mb` JSON limit in `app.js`).
- **Timeouts:** fast acknowledgment (`HTTP 202` queued asynchronously via BullMQ); `proxy_read_timeout 15s`.
- **Forwarding headers:** `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto: https`.

## 2. Environment & Secret Management
Configure via your hosting provider's secret manager (never commit `.env` or `*.pem`):
- `NODE_ENV=production`
- `GITHUB_WEBHOOK_SECRET` — high-entropy random secret matching GitHub App Webhook Secret
- `GITHUB_APP_ID`
- `GITHUB_PRIVATE_KEY_PATH` — read-only mounted secret file
- `REDIS_URL` — durable Redis instance for BullMQ queue & retry handling

## 3. Event Allowlist & Security Controls
Only allowlisted events (`ALLOWED_GITHUB_EVENTS` in `apps/api/src/routes/github.js`) are persisted and queued:
`ping`, `push`, `pull_request`, `issues`, `check_run`, `workflow_run`, `workflow_job`, `installation`, `installation_repositories`.
- Unsupported events return `202 { ok: true, ignored: true }` without queuing.
- Invalid or missing `x-hub-signature-256` returns `401` using constant-time `crypto.timingSafeEqual`.
- Missing or malformed `x-github-delivery` returns `400`.
- Concurrent duplicate deliveries hit MongoDB unique index (`E11000`) and return `200 { ok: true, duplicate: true }`.
- Queue enqueue failures transition the `WebhookEvent` record to `status: 'failed'` so operators can observe and replay safely.

## 4. Cutover & Verification Checklist
1. Point your DNS record (`api.<your-domain>`) to your TLS-terminated ingress.
2. Confirm `GET https://api.<your-domain>/ready` returns `200` with `mongodb: "up"`, `redis: "up"`, and `githubAppConfigured: true`.
3. Update the GitHub App **Webhook URL** to `https://api.<your-domain>/api/v1/webhooks/github`.
4. Send a GitHub **Ping** / test **push** from GitHub App → Advanced → Recent Deliveries and verify `202` + `processed` status under the target tenant `orgId`.
5. Keep `scripts/webhook-tunnel.js` stopped in production environments.

## 5. Rollback Procedure
1. In GitHub App settings, pause webhook deliveries or revert Webhook URL to the previous verified HTTPS endpoint.
2. Keep `WEBHOOK_SECRET` rotated smoothly if compromised (update secret store → restart `api` → update GitHub App).
3. Any deliveries missed during cutover can be redelivered directly from GitHub App → **Advanced → Recent Deliveries → Redeliver**; OpsPilot's delivery-ID idempotency guarantees no duplicate side effects.
