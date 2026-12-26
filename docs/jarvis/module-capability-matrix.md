# JARVIS Module Capability Matrix (Phase 4 — Complete Read Coverage)

All **21 OpsPilot modules** now have real, tenant-scoped, RBAC-gated, bounded `R0` read tools backed by live MongoDB collections (zero fabricated records).

| # | Module | Route | Read Tools (`R0`) | Nav (`R1`) | Write / HITL (`R2`–`R4`) | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Command Center | `/` | `command.get_overview`, `project.summary` | `nav.open_route` | — | **PASS (Read)** |
| 2 | Projects | `/projects` | `project.list`, `project.summary` | `nav.open_route` | `project.delete` (R4) | **PASS (Read)** |
| 3 | Kanban Board | `/board` | `workitem.list` | `nav.open_route` | `workitem.create` (R2) | **PASS (Read)** |
| 4 | Sprints | `/sprints` | `sprint.list` | `nav.open_route` | `sprint.bulk_reassign` (R3) | **PASS (Read)** |
| 5 | Bugs & Issues | `/issues` | `workitem.list` (`type: 'bug'`) | `nav.open_route` | `workitem.create` (R2) | **PASS (Read)** |
| 6 | Team & RBAC | `/team` | `team.list_members` | `nav.open_route` | — | **PASS (Read)** |
| 7 | Audit Logs | `/audit` | `audit.list_logs` (`audit:read`) | `nav.open_route` | — | **PASS (Read)** |
| 8 | System Status | `/status` | `system.get_status` | `nav.open_route` | — | **PASS (Read)** |
| 9 | GitHub Intelligence | `/github` | `github.list_repositories`, `github.list_pull_requests`, `github.list_commits`, `github.list_webhook_events`, `github.list_installations` | `nav.open_route` | `github.create_pr` (R3), `github.create_comment` (R3) | **PASS (Read)** |
| 10 | Company Brain | `/brain` | `brain.list_documents` | `nav.open_route` | — | **PASS (Read)** |
| 11 | AI Approvals | `/approvals` | `approvals.list` | `nav.open_route` | HITL approve API | **PASS (Read)** |
| 12 | Dev Workforce | `/coder` | `coder.list_sessions` | `nav.open_route` | — | **PASS (Read)** |
| 13 | Agent Monitor | `/agents` | `agents.list_runs`, `GET /api/v1/jarvis/executions` | `nav.open_route` | — | **PASS (Read)** |
| 14 | Incidents | `/incidents` | `incident.list`, `sre.get_summary` | `nav.open_route` | `incident.remediation_proposal` (R3) | **PASS (Read)** |
| 15 | Services & SLOs | `/services` | `service.list`, `alert.list` | `nav.open_route` | — | **PASS (Read)** |
| 16 | Workflows | `/workflows` | `workflow.list` | `nav.open_route` | — | **PASS (Read)** |
| 17 | Enterprise | `/enterprise` | `enterprise.get_summary` | `nav.open_route` | — | **PASS (Read)** |
| 18 | Releases | `/releases` | `release.list`, `sre.get_summary` | `nav.open_route` | `release.rollback` (R3) | **PASS (Read)** |
| 19 | Security | `/security` | `security.list_findings` | `nav.open_route` | — | **PASS (Read)** |
| 20 | Analytics | `/analytics` | `analytics.get_summary` | `nav.open_route` | — | **PASS (Read)** |
| 21 | Forecasts (ML) | `/predictions` | `predictions.get_status` | `nav.open_route` | — | **PASS (Read)** |
