# JARVIS Module Capability Matrix

*(Status as of **Phase 3 Foundation** — full Phase 4 read coverage awaits approval.)*

| # | Module | Route | Phase 3 Tools | Phase 4 Planned | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Command Center | `/` | `project.summary`, `sre.get_summary` | Cross-module KPIs | Partial |
| 2 | Projects | `/projects` | `project.list`, `project.summary`, `project.delete` (R4) | Detail/search | Partial |
| 3 | Kanban Board | `/board` | `workitem.list`, `workitem.create` (R2) | Move/update | Partial |
| 4 | Sprints | `/sprints` | `sprint.bulk_reassign` (R3) | Read/list sprints | Partial |
| 5 | Bugs & Issues | `/issues` | `workitem.list` (type filter) | Search/detail | Partial |
| 6 | Team & RBAC | `/team` | — | Member/workload read | Phase 4 |
| 7 | Audit Logs | `/audit` | — | Audit query tool | Phase 4 |
| 8 | System Status | `/status` | — | Readiness tool | Phase 4 |
| 9 | GitHub Intelligence | `/github` | `github.list_repositories`, `github.list_pull_requests`, `github.create_pr` (R3), `github.create_comment` (R3) | Commits/branches/workflows | Partial |
| 10 | Company Brain | `/brain` | — | RAG search tool | Phase 4 |
| 11 | AI Approvals | `/approvals` | HITL creation on R2–R4 | List/inspect approvals | Partial |
| 12 | Dev Workforce | `/coder` | — | Sandbox task status | Phase 4 |
| 13 | Agent Monitor | `/agents` | `GET /api/v1/jarvis/executions` | Agent run metrics | Partial |
| 14 | Incidents | `/incidents` | `sre.get_summary`, `incident.remediation_proposal` (R3) | Incident list/detail | Partial |
| 15 | Services & SLOs | `/services` | — | SLO/error-budget read | Phase 4 |
| 16 | Workflows | `/workflows` | — | Workflow list/status | Phase 4 |
| 17 | Enterprise | `/enterprise` | — | FinOps/governance read | Phase 4 |
| 18 | Releases | `/releases` | `sre.get_summary`, `release.rollback` (R3) | Readiness check | Partial |
| 19 | Security | `/security` | — | Findings read | Phase 4 |
| 20 | Analytics | `/analytics` | — | Metrics aggregation | Phase 4 |
| 21 | Forecasts (ML) | `/predictions` | — | Forecast query tool | Phase 4 |
