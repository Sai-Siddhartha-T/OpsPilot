# OpsPilot P1 remediation report

## Scope and result

This pass implements database and backend foundations first, then addresses the selected P0/P1 findings recorded in [the comprehensive audit](COMPREHENSIVE_CODE_AUDIT.md). It preserves MongoDB/Mongoose, JavaScript/JSX, shared platform-managed sandbox workers, and a replica-set transaction baseline.

The repository inventory covers 402 files tracked at the baseline. The source audit focused on the API transaction setup, sandbox lifecycle, coding workflow, JARVIS dispatcher/resource lookup, AI checkpointing, CI, and related UI invalidation. It was not a literal line-by-line review of all tracked text files; the report does not claim that.

## Implemented in this pass

- Added MongoDB topology/capability inspection, production transaction gating, majority/snapshot transaction helper, explicit non-destructive index creation, and readiness reporting.
- Switched API test setup to a single-node Mongo replica set.
- Added a tenant-scoped, versioned outbox with leased retry publishing, dead-letter state, retention, authenticated replay cursors, and web reconnect replay/query invalidation. Wired it to sandbox lifecycle, approval creation, and dispatcher execution finalization.
- Added atomic worker capacity reservation and lease creation, persisted tenant scheduling policy metadata, tenant-safe aggregate worker inventory, an expired-lease reaper with attempt limits/history, queued-job expiry handling, and worker-signed cancellation acknowledgment.
- Made test evidence a gate before coder commit/approval; branch creation refuses existing refs and records/validates the base; Git staging is restricted to explicit session files and new file creation will not overwrite an existing file.
- Made explicit JARVIS workspace/project/resource references fail closed and reject missing or ambiguous names instead of silently selecting another record.
- Derived a scoped idempotency key for legacy write callers and represented unknown mutation timeouts as `ambiguous`.
- Made production AI checkpointing require MongoDB and expose checkpoint mode/availability through readiness.
- Added Redis 7 to the API CI job and resolved npm through the active Node CLI path in the sandbox worker when available.
- Updated README, backend durability, security, LangGraph durability, and audit status documentation.

## Finding status

| Audit IDs | Status | Evidence / boundary |
| --- | --- | --- |
| OP-001 | Implemented and regression-tested | Concurrent claims are checked against max concurrency in replica-set API tests. |
| OP-002 | Implemented | Lease and capacity are committed in one transaction; an explicit injected-crash test is still needed. |
| OP-003 | Implemented and regression-tested | Expired active leases and queued jobs are recovered/expired idempotently. Retry exhaustion needs an additional dedicated boundary test. |
| OP-004 | Implemented and regression-tested | Tenant inventory is aggregate-only. |
| OP-005 | Implemented and API regression-tested | API state remains pending until signed worker acknowledgment. A full worker-process termination integration test is still needed. |
| OP-006 | Implemented and regression-tested | Failed or missing check evidence blocks the normal commit/approval path. |
| OP-007 | Implemented and regression-tested | Existing branch refs are rejected and base commit is checked. |
| OP-008 | Implemented and regression-tested | Explicit session file list required; unrelated staged/untracked work is preserved. |
| OP-009 | Implemented and regression-tested | Both direct and JARVIS coding launches require an exact tenant-linked repository and an active GitHub App installation; tests confirm unlinked and stale records create no session. |
| OP-010 | Partially implemented | Invalid and missing references fail closed. Cross-tenant, ambiguous-name, and every parent/child mismatch combination need broader tests. |
| OP-011 | Implemented and regression-tested | Dispatcher derives a scoped key for no-key writes and rejects conflicting request hashes. Window-boundary behavior remains bounded to a one-minute bucket. |
| OP-012 | Implemented, partially evidenced | Production topology is gated and tests use a replica set. Dedicated rollback and readiness-topology tests remain. |
| OP-013 | Partially implemented | Selected flows use the outbox. Not all domain handlers atomically write their entity mutation and event. |
| OP-014 | Implemented and regression-tested | Production-required mode fails closed; development fallback is explicit and health is informative. |
| OP-015 | Open | Project and sprint list pagination/bounds are still outstanding. |
| OP-016 | Partially implemented | Unknown write timeout state is ambiguous and blocks same-key retry. External side-effect reconciliation and cooperative cancellation remain handler-specific. |
| OP-017 | Partially implemented | Redis is provisioned in CI and local worker npm resolution was fixed. GitHub-hosted Linux CI was not run from this workspace. |

## Validation

| Check | Result |
| --- | --- |
| Full API suite | **41 test files / 121 tests passed** after limiting parallel workers. Vitest emitted a non-fatal shutdown warning that one child process needed SIGKILL after 10 seconds; command exit code was 0. |
| Final coder repository guard | **`voice.test.js`, `github.test.js`, `github.multitenant.test.js`: 3 files / 9 tests passed** after linking repositories to installation IDs and requiring an active installation for both direct and JARVIS launch paths. |
| AI service `pytest -v` | **68 passed**; one upstream LangChain pending-deprecation warning. |
| Sandbox worker checks | **2 passed** before the final queued-expiry API regression was added. |
| Web production build | **Passed**, with no chunk-size warnings. Rollup reported dependency annotation comments that it removed. |
| `git diff --check` | Passed after docs whitespace cleanup. |
| Docker Compose config | Passed with `--profile full config --quiet`. |
| Docker image rebuild and live UI/API verification | Not run: Docker Desktop engine was unavailable and ports 5173/4000 had no listener. |
| GitHub Actions | Not run from this workspace. |

The full API pass includes the queued-job expiry regression. Repository-to-installation linkage was added after that full run and the focused voice/GitHub suites passed afterward. The worker test pass was run after the npm CLI resolution change; later queue-reaper and repository-authorization changes do not modify worker code.

## Change boundary

No stage, commit, push, deployment, cloud provisioning, or unrelated Docker operation was performed. See [remaining work](REMAINING_WORK.md) for outstanding audit closure and runtime validation.
