# GitHub App Self-Service Installation & Multi-Tenant Onboarding

## Overview
OpsPilot uses a **single consistent GitHub App OAuth installation flow**:
`OpsPilot login → Connect GitHub → GitHub account & repo selection → Callback verification → Tenant association → Automatic repo sync → Connected status`.

Customers **never** need to know or enter a numeric installation ID.

---

## Required GitHub App Settings
Configure these exact settings in **GitHub → Settings → Developer settings → GitHub Apps → OpsPilot Integration**:

1. **Callback URL** (matches `GITHUB_CALLBACK_URL`):
   - Local dev: `http://localhost:4000/api/v1/github/callback`
   - Staging / Prod: `https://<YOUR_API_HOST>/api/v1/github/callback`
2. **Request user authorization (OAuth) during installation:** **ENABLED** ✅
3. **Setup URL:** **LEAVE BLANK** (do not mix Setup URL and OAuth Callback URL).
4. **Permissions (least privilege):**
   - Repository: `Metadata: Read-only`, `Contents: Read-only`, `Pull requests: Read & write`, `Actions: Read-only`, `Checks: Read-only`
   - Account: `Email addresses: Read-only` (optional)
5. **Webhook URL:**
   - Local dev: your `SMEE_URL` channel (forwarded to `http://localhost:4000/api/v1/webhooks/github`)
   - Staging / Prod: `https://<YOUR_API_HOST>/api/v1/webhooks/github` (**never** Smee in production)
6. **Subscribed Events:**
   - `push`, `pull_request`, `workflow_run`, `check_run`, `check_suite`, `installation`, `installation_repositories`

---

## Security Architecture
- **`POST /api/v1/github/connect`** (`requireAuth`, `requireTenant`, `requirePermission('github:manage')`):
  - Generates a 32-byte CSPRNG `state` stored server-side in `GitHubOAuthState` (10-minute TTL, single-use `usedAt`).
  - Derives `orgId` and `userId` strictly from the verified session — never from browser input.
- **`GET /api/v1/github/callback`**:
  - Atomically consumes `state` (blocks CSRF and replay).
  - Exchanges OAuth `code` for a user token, verifies the user belongs to `installation_id` (`GET /user/installations`), fetches authoritative account metadata (`GET /app/installations/:id`), and verifies `role === 'admin'` for organization accounts (`GET /user/memberships/orgs/:org`).
  - Blocks cross-tenant hijacking if `installation_id` is actively linked to another org.
  - Handles `setup_action=request` by recording `status: 'pending_approval'`.
  - Automatically syncs repositories and pull requests after linking.
- **Administrative fallback:** `POST /api/v1/github/installations/link` remains available strictly for internal/admin testing and is not part of normal customer onboarding.

---

## Verification
- Automated security test suite: `apps/api/src/github.install.test.js` (covers all 12 security scenarios).
- Read-only webhook diagnostic: `npm run webhook:inspect`.
