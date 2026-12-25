# Public GitHub Webhook Testing Guide (Development via Smee)

> **Important:** Smee.io is strictly for **local development and testing** — use a real HTTPS reverse proxy / load balancer for production webhooks.

## 1. GitHub App Configuration
- **Webhook URL:** Your `SMEE_URL` channel (never commit private channel URLs to git).
- **Content type:** `application/json`.
- **Webhook secret:** Reuse `GITHUB_WEBHOOK_SECRET` from your `.env`.
- **Subscribed events:** `pull_request`, `push`, `workflow_run`, `check_run`, `check_suite`.

## 2. Start Local Forwarding
```bash
npm run dev:api
npm run webhook:tunnel   # forwards SMEE_URL -> http://localhost:4000/api/v1/webhooks/github
```

## 3. Verify HMAC, Deduplication & CI Failure Triage
```bash
npm run webhook:test
```
Expected behavior:
- Invalid/missing HMAC signature → `401`.
- Valid delivery → `202` and persisted in `WebhookEvent`.
- Duplicate `x-github-delivery` → `200` (`duplicate: true`).
- Failed `workflow_run` / `check_run` / `check_suite` → deduplicated `Alert` + **single** `pending_approval` `AIActionRequest` (`incident.remediation_proposal`) broadcast to JARVIS via Socket.IO.
