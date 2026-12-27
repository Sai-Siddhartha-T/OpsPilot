# OpsPilot P1 Architecture Audit

**Audit date:** 2026-12-27  
**Repository:** `E:\OpsPilot`  
**Baseline:** branch `main`, commit `e6b45a4`; worktree clean before this P1 implementation.

This document records the initial audit and the implementation that followed. The status of each finding is summarized in [P1_IMPLEMENTATION_REPORT.md](P1_IMPLEMENTATION_REPORT.md).

## Scope and method

Reviewed the P1 architecture request and its separate assessment, repository guidance, service boundaries, tool/action registries, approval lifecycle, LangGraph orchestration, AI service APIs, JARVIS text and voice paths, MCP, realtime delivery, shared contracts, evaluation scripts, tests, and Docker Compose configuration. The project has hundreds of source and test files; the review follows execution and trust boundaries across the codebase rather than claiming a manual character-by-character read of generated/vendor assets.

## Existing architecture

### Application and trust boundaries

- `apps/api` is the authoritative Node/Express boundary for user authentication, membership resolution, RBAC, MongoDB mutations, approvals, GitHub integration, tool execution, and audit records.
- `apps/ai-service` is a FastAPI/Python service with provider adapters, LangGraph specialist orchestration, Company Brain RAG, memory, coder planning, voice token issuance, ML, and tracing.
- `apps/web` is a React application with TanStack Query, Socket.IO realtime listeners, JARVIS text and voice clients, approval UI, and feature routes.
- `packages/shared` contains JavaScript contracts, permissions, and socket event names. Workspace code is JS/JSX except the AI service.
- Docker Compose runs Redis, AI service, API, and web. The API service does not mount the Docker socket.

### Current execution paths

1. Text JARVIS discovers tools from `GET /api/v1/jarvis/tools` and executes through `POST /api/v1/jarvis/tools/execute`.
2. `apps/api/src/jarvis/toolRegistry.js` combines the base registry, 22 module tools, and action tools into 58 canonical entries. `toolDispatcher.js` enforces role permissions, Zod input validation, tenant scope, idempotency lookup, risk/HITL creation, execution persistence, audit, and mutation broadcasts.
3. Voice requests use `/api/v1/voice/tool-call` and dispatch through the same Node dispatcher for registered tools. Some voice aliases invoke existing workflow orchestration.
4. At audit time, MCP used a separate nine-entry registry and switch-based implementation. It performed role checks, but bypassed canonical Zod schemas, `ToolExecution`, dispatcher idempotency, and common execution audit for most calls. Its work-item proposal omitted `payloadVersion` and `payloadHash`. **Implemented:** MCP now aliases the canonical registry and sends calls through the shared dispatcher; it persists execution records, uses canonical validation and idempotency, adds an MCP audit record, and rate-limits production calls.
5. At audit time, `/api/v1/ai/stream` and `/run` called the Python multi-agent service, which did not discover or call the Node tool registry; a single-agent SSE fast path bypassed LangGraph. **Implemented:** authenticated runs now receive a short-lived Node-signed delegation; LangGraph discovers the current user's role-filtered catalog and calls back into Node for each execution, where membership, RBAC, validation, risk, and persistence are checked again. Delegated runs use the checkpointed graph path.
6. At audit time, AI approval proposals could omit canonical integrity data and several action types could reach a placeholder success result. **Implemented:** agent proposals are checked against the canonical registry and schema; approval records carry payload hash/version, stored integrity is rechecked, and deterministic coder policy is evaluated immediately before execution. Supported types have real execution branches. `release.rollback` and `project.delete` fail clearly with HTTP 400 until their deployment integration and safe tenant-scoped deletion policy exist.
7. Socket.IO authenticates membership and scopes organization, user, workspace, and project rooms. Redis adapter support exists. Broadcasts remain ephemeral and lack a durable event outbox/cursor; clients recover current state by invalidating queries on reconnect, but cannot replay missed event history. **Not implemented:** transactional outbox, ordered event versions, replay cursors, and cancellation leases.
8. Browser query invalidation previously had overlapping maps and tool-specific voice handling. **Implemented:** text/voice mutations and realtime entity events now use one shared query invalidation map.

## Inventory snapshot

- Canonical JARVIS registry: **58 tools**.
- Approval-gated action types: **7** (`workitem.create`, `sprint.bulk_reassign`, `github.create_comment`, `github.create_pr`, `release.rollback`, `incident.remediation_proposal`, `project.delete`).
- Python LangGraph graph: supervisor, parallel specialists, synthesizer, and checkpointed HITL gate. Existing bounded workspace exploration is present only in the coder graph; agent execution has no unified authorized application tool loop.
- Existing evidence: dispatcher results include a basic evidence envelope; workflows collect coverage; coder sessions persist tool steps and policy reports. **Implemented:** the agent loop retains tool results, source evidence, errors, and replanning count through the completed run and JARVIS activity view. Claim-level evidence enforcement remains incomplete; facts/inference separation is currently an instruction to the model rather than a deterministic verifier.
- Existing deterministic evaluation: Python `evals/run_evals.py`, `run_live_evals.py`, golden dataset, API security and integration suites, and stage-specific tests.

## Gaps prioritized for P1

### P0 safety and contract gaps

1. **Closed:** MCP execution uses the Node registry and dispatcher, canonical validation, persisted execution records, idempotency, audit, and a production rate limit.
2. **Closed:** agent-created approval requests require registered approval tools and validated payloads and carry canonical hash/version.
3. **Partially closed:** implemented action types execute concrete branches, and unsupported rollback/delete operations fail honestly. Full completion requires deployment rollback integration and an approved tenant-safe delete/archive policy.
4. **Closed for the bounded loop:** a role-filtered catalog and fresh Node-side authorization guard every call. The graph caps calls, iterations, output, and elapsed time. Durable cancellation and streaming progress remain open.
5. **Closed:** one query invalidation mapping serves tool mutations and realtime entity events.

### P1 execution quality and security

1. **Partial:** tool results/errors and evidence are retained in completed run state and the UI; deterministic claim-level grounding and durable partial results after process failure remain open.
2. **Implemented:** call, iteration, elapsed-time, and result-size limits are enforced; tool results are marked untrusted in the agent instruction. Individual action risk is still enforced by Node's canonical dispatcher and approval gate.
3. **Implemented for audited mutations:** active organization membership is rechecked for delegated execution; work-item approval requires an explicit, active project; bulk reassignment validates each item and assignee. Continue expanding failure-path coverage for every nested resource type.
4. **Implemented:** MCP and voice use the canonical Node dispatcher; LangGraph callbacks use the same dispatcher with a signed, short-lived delegation.
5. **In verification:** deterministic API and Python suites, production build, service health, and browser pass are tracked in the implementation report.

### P2 reliability work

- Add durable realtime outbox events with event IDs, per-entity/org versions, replay cursors, and idempotent processing. Current Mongo execution history and reconnect query invalidation are useful but do not meet this requirement.
- Add persistent leases/cancellation propagation for long-running multi-step work. Existing Promise timeouts do not stop an underlying external request.
- Add metrics for replanning, partial completion, approval wait, and cancellation. Existing request tracing and execution records provide a foundation but do not expose all requested operational metrics.

## Assessment of the separate review

The review's nested-action risk, transactional outbox/event ordering, shared query invalidation, MCP schema/auth/rate limiting/audit, Brain RAG reuse, active-project validation, factuality categories, and trace redaction concerns are reflected in these priorities. MCP `brain.search` now delegates to the existing Company Brain vector search with its keyword fallback and tenant/workspace filters. Claim-level facts/inference verification and durable event ordering remain open.

## Verification plan

Run targeted API suites, the complete AI-service pytest suite and deterministic evaluation, the web production build, compose service health checks, and a local browser pass at `http://localhost:5173`. Preserve exact command outputs and clearly distinguish verified implementation from partial or blocked work in `docs/P1_IMPLEMENTATION_REPORT.md`.

## Change-control boundary

Do not stage, commit, push, merge, deploy, provision infrastructure, or touch unrelated containers. Preserve local repository state and report honestly when a P1 requirement remains partial.
