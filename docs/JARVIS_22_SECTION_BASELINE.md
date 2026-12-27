# OpsPilot JARVIS — 22-Section Baseline & Environment Discovery

**Captured:** 2026-12-27T23:59+05:30
**Repository:** `E:\OpsPilot` (`Sai-Siddhartha-T/OpsPilot`)
**Branch:** `main` (HEAD `2847fbe overall upgrades`)

## 1. Preserved Working Tree State
Existing uncommitted work preserved untouched:
- `M apps/ai-service/app/agents/graph.py`
- `M apps/ai-service/app/config.py`
- `M apps/ai-service/app/providers/factory.py`
- `M apps/ai-service/app/routes/health.py`
- `M apps/ai-service/tests/test_agent_tools.py`
- `M infra/docker/docker-compose.yml`
- `?? apps/ai-service/tests/test_ollama_config.py`
- `?? docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json`

No destructive Git commands, staging, commits, pushes, or deployments performed.

## 2. Live Running Services & Health Baseline

| Service | Container | Port | Status | Key Checks |
|---|---|---|---|---|
| Web UI | `opspilot-web` | `http://localhost:5173` | healthy | HTTP `200` |
| API | `opspilot-api` | `http://localhost:4000` | healthy | `mongodb: up`, `redis: up`, `socketAdapter: redis`, `githubAppConfigured: true`, `geminiConfigured: true` |
| AI Service | `opspilot-ai-service` | `http://localhost:8010` | healthy | `defaultLlmProvider: gemini`, `defaultGeminiModel: gemini-3.5-flash-lite`, `ollamaDefaultModel: llama3.2:latest`, `mongodbStatus: up` |
| Redis | `opspilot-redis` | `6379` | healthy | Connected by API & Socket.IO Redis adapter |
| Prometheus | `opspilot-prometheus` | `9091` | healthy | Metrics scrape ready |

Secrets were **never** printed or exposed.

## 3. Authoritative Sidebar Sections (22 Total)

The actual sidebar (`apps/web/src/components/layout/AppShell.jsx`) defines **22 sections** — Command Center (`/`) plus the 21 module sections:

| # | Section | Route | Category / Group | Primary Canonical Read Tools | Primary Canonical Write / Proposal Tools |
|---|---|---|---|---|---|
| 1 | Command Center | `/` | Command | `command.get_overview` | `nav.open_route` |
| 2 | Projects | `/projects` | Engineering | `project.list`, `project.summary` | `project.create`, `workspace.create`, `project.delete` (R4 HITL) |
| 3 | Kanban Board | `/board` | Engineering | `workitem.list` | `workitem.create_direct`, `workitem.update`, `workitem.update_status`, `workitem.create` (HITL) |
| 4 | Sprints | `/sprints` | Engineering | `sprint.list` | `sprint.create`, `sprint.update`, `sprint.bulk_reassign` (R3 HITL) |
| 5 | Bugs & Issues | `/issues` | Engineering | `workitem.list` (`type: 'bug'`) | `workitem.create_direct`, `workitem.update`, `workitem.update_status` |
| 6 | Incidents | `/incidents` | Engineering | `incident.list`, `sre.get_summary` | `incident.create`, `incident.update`, `incident.remediation_proposal` (R3 HITL) |
| 7 | Agent Monitor | `/agents` | Intelligence | `agents.list_runs` | `agents.dispatch_run` |
| 8 | Trace Explorer | `/traces` | Intelligence | `trace.list` | — (read-only) |
| 9 | Company Brain | `/brain` | Intelligence | `brain.list_documents`, `brain.search` | — (read-only via JARVIS) |
| 10 | Forecasts (ML) | `/predictions` | Intelligence | `predictions.get_status` | — (read-only) |
| 11 | Analytics | `/analytics` | Intelligence | `analytics.get_summary` | — (read-only) |
| 12 | GitHub Intel | `/github` | Development | `github.list_repositories`, `github.list_pull_requests`, `github.list_commits`, `github.list_webhook_events`, `github.list_installations`, `github.inspect_repository`, `github.get_repo_readme` | `github.sync_now`, `github.create_comment` (R3 HITL), `github.create_pr` (R3 HITL) |
| 13 | Dev Workforce | `/coder` | Development | `coder.list_sessions` | `coder.launch_session` (PR remains R3 HITL) |
| 14 | Workflows | `/workflows` | Development | `workflow.list` | `POST /api/v1/jarvis/workflows/run` (4 deterministic workflows) |
| 15 | Releases | `/releases` | Development | `release.list` | `release.create`, `release.update`, `release.rollback` (R3 HITL) |
| 16 | AI Approvals | `/approvals` | Governance | `approvals.list` | Human approve/reject via `/api/v1/ai/actions/:id/{approve,reject}` |
| 17 | Team & RBAC | `/team` | Governance | `team.list_members` | `team.create` |
| 18 | Audit Logs | `/audit` | Governance | `audit.list_logs` | — (immutable) |
| 19 | Security | `/security` | Governance | `security.list_findings` | `security.create_finding`, `security.update_finding` |
| 20 | Enterprise | `/enterprise` | Governance | `enterprise.get_summary` | — (read-only; SSO/SCIM config protected) |
| 21 | Services & SLOs | `/services` | Infrastructure | `service.list`, `alert.list` | `service.create`, `service.update` |
| 22 | System Status | `/status` | Infrastructure | `system.get_status` | — (read-only) |

## 4. Available Execution Paths
- **Text JARVIS UI:** `apps/web/src/features/jarvis/hooks/useJarvisStream.js`
  - Direct governed tool routing via `POST /api/v1/jarvis/tools/execute` and `POST /api/v1/jarvis/workflows/run` for matched intents.
  - Fallback streaming orchestration via `POST /api/v1/ai/stream` (LangGraph).
- **Voice JARVIS (Gemini Live):** `POST /api/v1/voice/session` → Gemini Live ephemeral token → `POST /api/v1/voice/tool-call` → canonical `dispatchTool`.
- **MCP JSON-RPC 2.0:** `POST /api/v1/mcp` (`initialize`, `tools/list`, `tools/call`) → 9 bound aliases dispatched through canonical `dispatchTool`.
- **Canonical Tool Registry:** 58 tools in `apps/api/src/jarvis/toolRegistry.js` (detailed JSON inventory in `docs/JARVIS_22_TOOL_CAPABILITY_INVENTORY.json`).

## 5. Initial Gaps & Environment Blockers Identified
1. **Text Router Coverage (`useJarvisStream.js`):** Regex router currently handles create/nav/repo-report/risks/overview, but does not directly dispatch many R0 reads (`traces`, `brain`, `analytics`, `audit`, `team`, `enterprise`, `status`, `services`, `security`, `predictions`, `workflows`, `approvals`) or R2 updates (`workitem.update`, `sprint.update`, `incident.update`, `release.update`, `security.create_finding/update_finding`, `service.create/update`) — those rely on LangGraph `/api/v1/ai/stream`. Will be tested live and fixed if LangGraph fails to invoke tools!
2. **MCP Coverage:** Only 9/58 canonical tools are bound in `apps/api/src/routes/mcp.js`.
3. **Physical Microphone (Voice E2E):** Automated browser sessions typically lack physical microphone hardware; voice backend dispatch (`POST /api/v1/voice/tool-call`), session issuance (`POST /api/v1/voice/session`), and schema parity (`apps/ai-service/app/prompts/voice.py`) will be tested directly, and physical mic interaction will be honestly marked `BLOCKED` if unavailable.
4. **Remote Sandbox Isolation:** Remains policy-only (no gVisor/Firecracker/Docker socket inside `opspilot-api`).
5. **Existing Unverified State:** Live acceptance tests across all 22 sections and Workflows A–F have not yet been executed in this run.
