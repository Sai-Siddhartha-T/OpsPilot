# OpsPilot P1 Implementation Report

**Date:** 2026-12-27  
**Baseline:** `main` at `e6b45a4`, clean worktree before implementation  
**Current HEAD:** `ef853c8` (`overall upgrades`)
**Current state:** Local architecture and visual changes, automated verification, Compose rebuild, service health, and browser verification complete.

## Status and level

OpsPilot now has a unified, bounded agent execution path that reuses the existing Node tool registry and its authorization and HITL controls. The highest risk architecture gaps in the plan are closed. The P1 is **substantially implemented, but not production-complete**: two approval actions intentionally return a clear error until their real executor/policy is available, and durable realtime delivery, cancellation, claim-level evidence checks, and operational metrics remain follow-up work.

This is an engineering maturity assessment, not a score: **integrated P1 foundation; production-hardening remains**.

## Delivered

### Unified agent execution

- Added short-lived, audience-scoped signed delegation from the authenticated Node API to the AI service. Node rechecks that the originating user still has active membership on every catalog and execution request.
- Added internal AI-service endpoints in `apps/api/src/routes/internalAgent.js`. The catalog is generated from the 58 canonical tools and filtered by the current member role. Execution validates the shared request schema and calls the same `dispatchTool` used by JARVIS.
- Reworked the LangGraph specialist path to discover authorized tools, plan structured calls, execute through Node, retain tool results and errors, replan with evidence, and return a final response. Bounds include at most 3 planning turns, 5 tool calls, 120 seconds, and 12,000 characters per result.
- Delegated runs use the checkpointed graph path. Collaborative specialists can contribute analysis, while only the primary agent executes the shared tool loop to avoid duplicate mutations.
- Tool results are treated as untrusted input in the agent instructions. Explicit write intent is required before write tools are offered; consequential writes still create approval requests through the canonical dispatcher.

### MCP, voice, and Company Brain

- Replaced MCP's duplicate switch executor with aliases into the canonical 58-tool registry and dispatcher. MCP now gets canonical Zod validation, role permissions, idempotency, persisted `ToolExecution`, audit, and a production rate limit.
- Routed MCP `brain.search` to the existing Company Brain vector search with the existing keyword fallback and tenant/workspace filtering.
- Voice model declarations are derived from the caller's current role-authorized tool catalog. Node continues to recheck all calls during execution.

### Approval integrity and execution

- Agent approval proposals must identify a canonical approval-gated tool and pass its schema before persistence. Consequential requests carry canonical `payloadHash` and `payloadVersion`.
- Approval execution validates stored payload integrity and re-runs deterministic coder policy/secret checks immediately before execution. Rejection synchronizes the originating tool execution and supported coding session state.
- Concrete execution paths cover work-item creation, sprint reassignment, GitHub comment, GitHub pull request, and incident remediation proposal records. Work-item execution requires a valid active project; bulk reassignment validates sprint, tenant, work items, and assignee memberships.
- `release.rollback` and `project.delete` return HTTP 400 with a clear unsupported-executor/policy message. No success is reported and no destructive operation is performed for these types.

### UI state and shared contracts

- Added one shared query invalidation map for tool mutations, voice calls, and realtime entity events.
- JARVIS run-completed messages retain tool results, evidence, and replanning count. Tool activity UI surfaces tool status, risk, evidence names, and replanning count.
- Added shared schemas for internal agent execution requests, evidence, and tool results.

### Visual system

- Preserved the existing local infrastructure artwork used by the command-center hero and shared empty states; no remote image dependency was added.
- Removed the CSS grid overlay and lower-left glow. The backdrop now uses two restrained static blue/cyan radial washes over the obsidian base.
- Raised the remaining explicit 10–11px JSX labels to 12px, including navigation group labels, hero/core labels, and JARVIS evidence text. The 16px root size and existing elevated card, button, input, KPI, and workspace styles remain the shared visual foundation.
- Reviewed the requested design references: Linear, Vercel Observability, Sentry, and Raycast.

## Requirement status

| Area | Status | Notes |
|---|---|---|
| Node as execution authority | Implemented | AI, MCP, and voice dispatch through Node canonical tooling. |
| Dynamic authorized tool registry | Implemented | Role-filtered catalog plus fresh active-membership check at execution. |
| Bounded LangGraph execution and replanning | Implemented | Call, iteration, time, result-size, and idempotency bounds. |
| Approval payload integrity and policy | Implemented | Canonical hash/version, schema validation, integrity recheck, deterministic policy recheck. |
| Approval executor coverage | Partial | 5 of 7 approval action types have concrete behavior; rollback and project deletion fail honestly pending required product integrations/policy. |
| MCP validation, RBAC, audit, rate limit | Implemented | Shared registry and dispatcher. |
| Voice/text authorization parity | Implemented | Dynamic voice declarations; shared Node dispatcher enforces at call time. |
| Shared visual system and artwork | Implemented | Obsidian surfaces, larger text, cyan/blue accents, local hero/empty-state artwork, no grid overlay. |
| Evidence and factuality | Partial | Tool evidence/results and errors persist through completed runs; facts/inference distinction is prompted but not verified per claim. |
| Live progress and reconnect recovery | Partial | Completed-run activity is visible and reconnect invalidates current queries. Tool execution events are not streamed as each call happens. |
| Durable realtime ordering/replay | Not implemented | Transactional outbox, event IDs/versions, replay cursor, and durable consumer idempotency remain. |
| Cancellation and leases | Not implemented | Graph deadline bounds the request, but does not reliably cancel an already-running external side effect. |
| Metrics | Partial | Tool execution/evidence/replanning data is retained; dedicated operational metrics for approval wait, cancellation, and partial completion are not added. |

## Verification

- `npm run test:api`: **103 passed** across 36 test files.
- `apps/ai-service/.venv/Scripts/python.exe -m pytest -v`: **57 passed**. One upstream LangGraph serializer deprecation warning was emitted.
- `npm run lint -w @opspilot/api`: passed.
- No standalone web test files exist under `apps/web`; the web test command from the brief had no suite to run.
- Deterministic `evals/run_evals.py`: **1.00 overall** on 23 dataset cases (routing 10, collaboration 2, HITL 7, tenant isolation 4); each reported metric was 1.00. This is a deterministic local evaluation, not a live provider evaluation.
- Canonical registry schemas: valid JSON Schema conversion for all **58 tools**.
- `npm run build:web`: passed; no chunk-size warnings. Rollup emitted two dependency-source annotation warnings from Zod, and removed those comments from the bundle.
- `docker compose -f infra/docker/docker-compose.yml up -d --build ai-service api web`: passed; only the three requested OpsPilot services were rebuilt.
- Runtime checks: API `/health`, AI `/health`, AI `/ready`, and web `/` all returned HTTP 200. Compose reports `ai-service`, `api`, and `web` healthy.
- Browser check: inspected `/`, `/github`, `/coder`, `/projects`, and `/board`. The local hero artwork is visible; the coder status bar is unclipped; route layouts load with the refreshed card surfaces; opening JARVIS reduces workspace width without overlap. The final overview header shows **Live**, and the browser console error count was **0**. An intermediate reload briefly showed Offline while Socket.IO reconnected after the service restart.

## Remaining work to call this P1 production-complete

1. Connect rollback to a supported deployment executor and define an approved, tenant-safe project archival/deletion policy; then add complete approval/rejection tests for each action type.
2. Add a transactional event outbox with stable event IDs, entity/org versions, ordered replay cursors, and idempotent clients.
3. Add cancellable leases so request timeouts and user cancellation stop pending tool work before new side effects begin.
4. Persist partial results across process failure and add deterministic claim-level fact/inference/provenance checks.
5. Add explicit operational metrics and live per-tool progress events, then run provider-backed evaluations in a configured environment.

## Change boundary

The current repository HEAD is `ef853c8` (`overall upgrades`). I did not run a commit or push command during this pass. Final working-tree inspection also found a modified `README.md` and an untracked `docs/assets/opspilot-workflow-demo.mp4`; I left both untouched while updating this report. No deploy or infrastructure provisioning was performed. The local rebuild covered the `ai-service`, `api`, and `web` OpsPilot services.
