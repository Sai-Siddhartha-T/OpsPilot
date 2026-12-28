# Remaining audit work

These items remain after the current remediation pass. They are kept explicit so the implemented protections are not overstated.

## Product and backend changes still required

1. **Complete transactional outbox coverage (OP-013):** Move domain entity updates and outbox writes into the same MongoDB transaction for all routes and tools that promise reconnect-safe change delivery. Add crash-window and duplicate-publisher tests.
2. **Bounded engineering list APIs (OP-015):** Add stable cursor pagination and compound indexes for project and sprint lists, then test large tenant fixtures.
3. **Outcome reconciliation (OP-016):** Add per-handler reconciliation for external writes that can finish after timeout or process loss. A generic `ambiguous` state prevents unsafe same-key retries but does not determine whether a GitHub/provider side effect happened.
4. **JARVIS resource matrix (OP-010):** Expand tests to cross-tenant IDs, ambiguous names, mismatched project/workspace/sprint parents, and each tool accepting optional resource context.
5. **Transaction protocol evidence (OP-002, OP-012):** Add fault injection around lease creation, assert rollback of outbox/business records, and add readiness tests against standalone and replica-set MongoDB.
6. **Sandbox limits (OP-003, OP-005):** Test maximum-attempt exhaustion, process cancellation with a real child process, lost cancellation acknowledgments, and multi-instance reaper behavior.

## Environment validation

- Run the updated workflow on GitHub-hosted Linux and confirm the Redis adapter uses the provisioned service and the sandbox worker exits with the actual npm script result.
- Rebuild `ai-service`, `api`, and `web` in the intended Docker Compose environment; verify `/ready`, replica-set transaction support, authenticated UI flows, outbox replay after reconnect, and worker cancellation in the running application.
- Exercise production MongoDB failover, backup/restore, index build behavior, and transaction capacity in the target deployment topology.
- Review operational thresholds (outbox backlog, dead-letter count, transaction retries, queue age, worker lease age, and timeout ambiguity) and define alerting/runbooks.

## Audit coverage

The checked-in inventory describes the baseline tracked files. The audit reviewed the implementation surfaces named in [the comprehensive audit](COMPREHENSIVE_CODE_AUDIT.md) and this remediation report. It did not inspect every line of every tracked source, test, configuration, and documentation file. A full per-file review remains open if that literal coverage is still required.
