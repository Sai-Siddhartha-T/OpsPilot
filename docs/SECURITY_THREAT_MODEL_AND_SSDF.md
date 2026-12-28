# OpsPilot Threat Model & NIST SSDF Supply-Chain Evidence

> Aligned to [NIST SSDF (SP 800-218)](https://csrc.nist.gov/pubs/sp/800/218/final).

## 1. Threat-Model Review (STRIDE)

| Surface | Key Threats | Controls Implemented | Verification |
| --- | --- | --- | --- |
| **Tenant Boundaries** | Cross-org IDOR, header spoofing (`x-org-id`), cross-tenant cursors | Server-derived `req.tenant.orgId` on every query/cursor; `403` on spoofed org headers; `404` on foreign resource IDs | `performance.multiorg.test.js` (`0` leaks), `pagination.cursor.test.js`, `reconciliation.test.js` |
| **Auth / OIDC / Sessions** | CSRF/replay on SSO callback, insecure cookies, unverified email takeover | Atomic single-use `SsoAuthState`, PKCE + RS256/ES256 JWKS verification, `email_verified` gate, `COOKIE_SECURE=true` hard-fail in production | `sso.oidc.callback.test.js`, `apps/api/src/config/env.js` |
| **Background Jobs & Outbox** | Lost events on crash, duplicate publish, stuck leases | Atomic `withDatabaseTransaction` + `createOutboxEvent`; lease-owner CAS; dead-letter cap (`MAX_ATTEMPTS = 10`) | `outbox.atomicity.test.js`, `db.transactions.test.js` |
| **Sandbox Worker** | Host escape, secret exfiltration, egress, forged completion, replay | Unmounted `docker.sock`, `read_only: true`, `UID 1001`, `cap_drop: [ALL]`, `pids_limit: 128`, `internal: true` network, proxy/`NODE_OPTIONS` scrubbing, HMAC completion envelope + single-use nonce | `sandbox.reliability.matrix.test.js`, `infra/docker/docker-compose.yml` |
| **Socket.IO & Realtime** | Unauthorized room join, missed events on reconnect | Org-scoped rooms (`org:${orgId}`), cursor-based replay (`GET /api/v1/realtime/events`), Redis pub/sub adapter | `socket.adapter.test.js`, `outbox.atomicity.test.js` |
| **HITL Approval Paths** | Double approval race, tampered payload, stuck ambiguous writes | Canonical SHA-256 `payloadHash`, atomic CAS (`1×200, 9×409`), `evaluateCoderPolicy()` re-check on execute, per-operation reconciliation registry | `reliability.benchmark.test.js`, `reconciliation.test.js` |

## 2. NIST SSDF (SP 800-218) Mapping

| SSDF Practice | OpsPilot Control | Artifact / Command |
| --- | --- | --- |
| **PO.3 / PW.8 (Automated Security Checks)** | Secret scanning, static hygiene, ESM import resolution, `console.log` ban | `node scripts/security-audit.js`, `npm run lint -w @opspilot/api` |
| **PS.3 (Software Supply Chain / SBOM)** | CycloneDX 1.5 JSON SBOM with npm integrity & PyPI versions + git commit ref | `node scripts/generate-sbom.mjs` → `docs/supply-chain/sbom.cdx.json` |
| **PW.7 (Peer & Automated Review)** | Full Vitest, Pytest, worker, Playwright E2E, and Compose validation in CI | `.github/workflows/ci.yml` |
| **RV.1 / RV.2 (Vulnerability Response)** | Dependency inventory via SBOM + Prometheus alert rules for anomaly detection | `docs/supply-chain/sbom.cdx.json`, `infra/observability/alerts.yml` |

## 3. MongoDB Failover & Backup Restoration Drill Evidence

> **Status:** Executed and verified locally against an isolated **3-node MongoDB `7.0` replica set (`rs0`)** in Docker (zero impact to `railway-*`, `opspilot-*`, or production Atlas).  
> **Note:** Atlas cloud-managed primary failover and automated point-in-time snapshot restore (M10+ dedicated tiers) still require Atlas Console/API credentials and are not claimed as executed here.

### Executed 3-Node Replica-Set Drill Results (2026-12-29)

| Step | Measured Result |
| --- | --- |
| Topology | 3-node MongoDB `7.0` replica set (`rs0`: `opspilot-drill-m1` priority 2, `m2`/`m3` priority 1) |
| Initial primary & seed | `opspilot-drill-m1` · **115 docs** (`projects: 50`, `sprints: 20`, `outbox: 30`, `tools: 15`) + 4 compound tenant indexes |
| Backup (`mongodump --archive --gzip`) | **`391 ms`** · **`2,057 bytes`** (`0` errors) |
| Primary failover (`rs.stepDown(60, 10)`) | `opspilot-drill-m1` → **`opspilot-drill-m2`** elected in **`1,867 ms`** |
| Post-failover `retryWrites=true` write | Succeeded — `POST_FAILOVER_PROJECTS=51` (`0` lost writes) |
| Restore (`mongorestore --nsFrom --nsTo`) | **`983 ms`** · **`115` docs restored, `0` failures** (`projects: 50`, `sprints: 20`, `outbox: 30`, `tools: 15`) |
| Restored index plan check | All 4 compound indexes restored · **`IXSCAN_VERIFIED=true`** |
| Cleanup | All 3 temporary drill containers & `opspilot-mongo-drill` network removed |

### Atlas Cloud Runbook (Optional M10+ Operator Step)
1. **Failover drill (staging Atlas replica set):**
   - Trigger `db.adminCommand({ replSetStepDown: 60 })` on primary (or Atlas **Test Failover**).
   - Confirm API `/ready` briefly degrades (`503`) during election and automatically recovers (`200`) via `retryWrites`/`retryReads` without restarting containers.
2. **Backup & restore drill:**
   - Capture snapshot via `mongodump --uri="$STAGING_URI" --archive=backup.gz --gzip`.
   - Restore to an isolated test cluster: `mongorestore --uri="$RESTORE_URI" --archive=backup.gz --gzip --nsFrom="opspilot.*" --nsTo="opspilot_restore.*"`.
   - Validate document counts and `IXSCAN` indexes before closing the drill.
