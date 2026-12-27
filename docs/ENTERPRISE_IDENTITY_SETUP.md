# Enterprise Identity Integration Guide (OIDC SSO + SCIM 2.0)

> **Current Live Status:** Backend SCIM 2.0 lifecycle, token management, and OIDC PKCE/RS256/nonce/email-verified verification are **implemented and automated-tested**. Live external IdP sign-in remains **pending** until tenant IdP credentials are configured in your secrets manager / `.env`.

## 1. Required Environment Variables (OIDC IdP)
Never commit credentials or secrets to Git. Configure for your chosen IdP (**Okta**, **Microsoft Entra ID**, **Auth0**, or **Keycloak**):

| Variable | Purpose | Example |
| :--- | :--- | :--- |
| `OIDC_ISSUER_URL` | IdP issuer (`iss` claim; HTTPS in prod) | `https://<tenant>.okta.com/oauth2/default` |
| `OIDC_CLIENT_ID` | Registered confidential client ID | *(from IdP console)* |
| `OIDC_CLIENT_SECRET` | Client secret (secret manager only) | *(from IdP console)* |
| `OIDC_REDIRECT_URI` | Exact callback registered at IdP | `https://api.<domain>/api/v1/auth/sso/callback` |
| `OIDC_JWKS_URI` | Public JWKS endpoint for RS256/ES256 verification | `https://<tenant>.okta.com/oauth2/default/v1/keys` |

## 2. Per-Tenant Configuration (Governance API)
1. **Enable SSO / SCIM** (`PATCH /api/v1/enterprise/governance/policy`, requires `member:manage`):
   ```json
   {
     "ssoEnabled": true,
     "ssoProvider": "oidc",
     "ssoIssuerUrl": "https://<tenant>.okta.com/oauth2/default",
     "scimEnabled": true
   }
   ```
2. **Mint a SCIM 2.0 Bearer Token** (`POST /api/v1/enterprise/governance/scim-tokens`, returned **once**, stored SHA-256 hashed at rest):
   - Configure your IdP SCIM Base URL: `https://api.<domain>/api/v1/scim/v2`
   - Configure Bearer Token: `scim_...` (never log in plaintext)
   - Revoke immediately if rotated/compromised: `DELETE /api/v1/enterprise/governance/scim-tokens/:id`

## 3. Supported SCIM 2.0 Endpoints
- `GET /api/v1/scim/v2/Users` (pagination + `filter=userName eq "email"`)
- `GET /api/v1/scim/v2/Users/:id`
- `POST /api/v1/scim/v2/Users` (idempotent + concurrent duplicate safe)
- `PATCH /api/v1/scim/v2/Users/:id` (`active: false` suspends & revokes all active `RefreshToken`s; `active: true` reactivates)
- `DELETE /api/v1/scim/v2/Users/:id` (suspends & revokes sessions)
- `GET / POST / PATCH / DELETE /api/v1/scim/v2/Groups` (least-privilege `mappedRole`: `viewer | developer | pm | admin` — **blocks `owner` escalation**)

## 4. Security Controls Enforced
- **OIDC:** PKCE `S256`, single-use `state` & `nonce` (`SsoAuthState` TTL), explicit `RS256`/`ES256` verification, `iss`/`aud`/`exp`, and **`email_verified === false` rejection** to prevent unsafe email-based account takeover.
- **SCIM:** SHA-256 hashed bearer tokens, `scimEnabled` policy gate, strict `orgId` tenant isolation, immediate refresh-token revocation on deprovisioning, and immutable `AuditLog` events for every create/update/deprovision/token-revoke.
