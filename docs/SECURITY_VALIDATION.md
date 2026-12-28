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

## Current backend remediation controls

- Production API startup and readiness require a transaction-capable MongoDB replica set or sharded deployment. Declared model indexes are created without dropping existing indexes.
- Sandbox worker capacity is transactionally reserved with lease creation; expired leases are bounded and recoverable, and active cancellation requires a signed worker acknowledgment before the API reports terminal cancellation.
- Coding changes must have successful test evidence before commit or PR approval; Git writes are scoped to explicit session files and branch creation refuses an existing branch.
- Invalid explicit JARVIS resource references fail instead of selecting a different project/workspace by fallback. Both coder launch paths require an exact organization-linked repository and active GitHub App installation.
- Tool mutations get a scoped idempotency key when older callers omit one. Unknown timeout outcomes become `ambiguous` and are not retried using the same key.
- Versioned tenant outbox events and replay are implemented for selected flows. The outbox is not yet atomic with every domain handler; see [remaining audit work](audit/REMAINING_WORK.md).

Automated validation for this remediation is recorded in [the final remediation report](audit/FINAL_REMEDIATION_REPORT.md). No claim of exhaustive security certification is made by this document.
