# GitHub Event Loop

- Local HMAC raw-body validation, delivery ID deduplication, and webhook test scripts pass (`npm run webhook:test`, `apps/api/src/github.test.js`).
- Status for live external GitHub delivery: `BLOCKED` until a public HTTPS URL (`SMEE_URL` or Cloudflare Tunnel) is configured on the GitHub App settings (`docs/GITHUB_WEBHOOK_TUNNEL.md`).
