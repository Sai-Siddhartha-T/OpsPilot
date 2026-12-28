# Backend durability foundations

This note describes the database and backend changes in the current remediation pass. It records the implemented contracts and their current boundaries; it does not claim a production deployment or external audit certification.

## MongoDB topology and indexes

- Production API startup checks MongoDB's `hello` response and requires a replica set or sharded cluster before serving traffic.
- Multi-record operations use Mongoose sessions with snapshot reads and majority writes through `withDatabaseTransaction()`.
- `/ready` reports the detected MongoDB topology and transaction capability. A reachable standalone server is not considered ready for the production transaction baseline.
- API startup creates indexes declared by registered Mongoose models. The operation is non-destructive and does not remove existing indexes.
- API test setup uses a single-node `MongoMemoryReplSet`, so transaction-dependent tests exercise transaction semantics.

MongoDB replica-set backups, restore drills, shard deployment, index migration review, and failover behavior still require environment-specific operational validation.

## Durable events

`OutboxEvent` stores schema-versioned, organization-scoped events with an entity ID/version, correlation ID, occurrence time, and filtered metadata. The publisher claims events with an expiring lease, retries with bounded backoff, records dead letters after the retry limit, and expires published events after 90 days. Authenticated clients can request events after an encoded `(occurredAt, eventId)` cursor.

The transactional outbox is wired into sandbox lifecycle transitions, JARVIS approval creation, and successful writes finalized by the canonical tool dispatcher. Direct Socket.IO emissions remain for low-latency delivery; clients deduplicate replayed event IDs and invalidate relevant TanStack Query keys.

Not every existing domain handler has been migrated. Several handlers mutate a business record before the dispatcher writes its execution/outbox transaction, so a process crash in that interval can still leave a changed record without an outbox event. Treat outbox coverage as selected, not universal.

## Tool execution and idempotency

Write calls with an explicit idempotency key retain tenant, actor, tool, and request-hash scoping. Legacy callers receive a deterministic key over validated arguments, actor, tenant, tool, workspace/thread, and a one-minute bucket. A reused key with different request intent is rejected. Unknown write outcomes after timeout or expired execution leases are represented as `ambiguous`; the same key does not start another side effect.

This policy provides bounded duplicate suppression. It is not a substitute for domain-level idempotency across separate time buckets or for reconciliation of external provider side effects.

## Shared sandbox scheduling

Workers remain platform-managed and shared. Each claim transaction reserves worker capacity and assigns all lease fields together. Scheduling uses the auditable policy ID `shared-tenant-round-robin-v1` and stores the selected organization and policy on the job. Ordinary tenant-facing worker inventory exposes aggregate availability rather than platform worker identifiers.

Expired leases are reaped idempotently, lease credentials are invalidated, attempts are bounded, and worker capacity is released. Active cancellation remains pending until the owning worker stops the child process and signs a cancellation acknowledgment. A lost acknowledgment can leave cancellation pending until the lease recovery path acts; this is surfaced as operational work rather than asserted as a completed cancellation.

Worker containers continue to run with the existing hardened Compose configuration. The API does not receive a Docker socket mount.

## Coding repository authority

Synced `Repository` records retain the GitHub installation ID that supplied them. Both the direct coder API and JARVIS resolve an exact repository name inside the authenticated organization and require that repository's installation ID to be active before creating a coding session. Unlinked, ambiguous, or stale records fail without creating a session.

## Agent checkpoint policy

`AGENT_CHECKPOINT_MODE` can require MongoDB or allow an in-memory development fallback. Production defaults to `require_mongodb` and rejects an explicit fallback setting. Required MongoDB checkpoint initialization fails closed when the connection or collection setup is unavailable. `/ready` exposes checkpoint mode and status.

## Review evidence

See the [comprehensive audit](audit/COMPREHENSIVE_CODE_AUDIT.md), [final remediation report](audit/FINAL_REMEDIATION_REPORT.md), [remaining work](audit/REMAINING_WORK.md), and [repository inventory](audit/REPOSITORY_INVENTORY.md). Regression results are listed only after they have completed in the remediation report.
