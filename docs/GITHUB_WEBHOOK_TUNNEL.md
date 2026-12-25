# OpsPilot — Public HTTPS GitHub Webhook Tunnel Setup

Point your **GitHub App** webhook URL to your live public HTTPS tunnel endpoint ending in `/api/v1/webhooks/github`.

## Option A — Smee.io (Recommended, Zero Binary Install)
1. Open [https://smee.io/new](https://smee.io/new) and copy the generated HTTPS URL (e.g. `https://smee.io/abc123xyz`).
2. Add it to your local `.env` (never commit `.env`):
   ```env
   SMEE_URL=https://smee.io/abc123xyz
   ```
3. Start the OpsPilot API (`npm run dev:api`) and in a second terminal start the tunnel:
   ```bash
   npm run webhook:tunnel
   ```
4. In GitHub → **Settings → Developer settings → GitHub Apps → OpsPilot Integration**:
   - **Webhook URL:** `https://smee.io/abc123xyz`
   - **Webhook secret:** same value as `GITHUB_WEBHOOK_SECRET` in `.env`
   - **Subscribe to events:** `pull_request`, `push`, `issues`, `check_run`, `workflow_run`

## Option B — Cloudflare Quick Tunnel
```bash
cloudflared tunnel --url http://localhost:4000
```
Set GitHub App Webhook URL to:
`https://<generated-subdomain>.trycloudflare.com/api/v1/webhooks/github`

## Option C — ngrok
```bash
ngrok http 4000
```
Set GitHub App Webhook URL to:
`https://<generated-subdomain>.ngrok-free.app/api/v1/webhooks/github`

## Verify Delivery End-to-End
1. Run the signed HMAC + idempotency smoke test against your local API or public tunnel URL:
   ```bash
   npm run webhook:test
   # or against a public tunnel:
   node scripts/send-signed-webhook.js https://<tunnel-url>/api/v1/webhooks/github
   ```
2. Expected results:
   - Invalid HMAC signature → `HTTP 401`
   - Valid signed webhook → `HTTP 202`
   - Repeat `x-github-delivery` → `HTTP 200` (`"duplicate": true`)
3. Trigger a real event (or **Redeliver** a ping from GitHub App → **Advanced → Recent Deliveries**) and confirm it appears in **GitHub Intel → Webhook Deliveries** inside OpsPilot.
