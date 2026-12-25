# OpsPilot — Security Validation

## Checks Passed
- `node scripts/security-audit.js`: **PASS** (`123` tracked files scanned; zero `.env`/`.pem`/`.key` or hardcoded secret patterns).
- Tenant Isolation: Verified server-side via `Membership` lookup (`api.test.js`), Atlas `$vectorSearch` pre-filter (`test_phase4.py`, `test_security_phase15.py`, live `leakedHits=0`), and workspace-isolated agent memory (`test_phase10.py`, `test_security_phase15.py`).
- RBAC & HITL Approval Gating: Unauthorized approve/resume blocked with `403` (`ai.test.js`, `workflows.test.js`, `ops.test.js`, `api.test.js`); prompt-injection instructions cannot bypass HITL (`test_security_phase15.py`).
- Controlled Repo Tools: `resolveSafePath` blocks `../` traversal and absolute paths (`coder.test.js`); unauthorized tool names rejected; `create_pull_request` always requires `high_risk` approval.
- Docker Sandbox: Configured with `--rm --network=none --memory=512m --cpus=1 --pids-limit=128 --read-only`, zero forwarded host credentials.
- Webhook HMAC: Constant-time SHA-256 verification on raw request body + unique `deliveryId` dedup (`github.test.js`).
- Scoped API Keys: SHA-256 hashed at rest; plaintext returned once on creation (`enterprise.test.js`).
- Meeting Consent: Rejects transcripts without `participantConsent: true` (`enterprise.test.js`).
