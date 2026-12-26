# JARVIS Tool Registry (Phase 3 Seed Catalog)

Every registered tool declares: `name`, `description`, `category`, `operation`, `permissions`, `tenantScoped`, `resourceScoped`, `risk` (`R0`–`R4`), `requiresApproval`, `idempotent`, `timeoutMs`, `inputSchema` (Zod), and `handler`.

| Tool Name | Category | Operation | Risk | Permissions | Approval | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `project.list` | `projects` | `read` | `R0` | `project:read` | Auto | Implemented |
| `project.summary` | `projects` | `read` | `R0` | `project:read` | Auto | Implemented |
| `workitem.list` | `engineering` | `read` | `R0` | `project:read` | Auto | Implemented |
| `github.list_repositories` | `github` | `read` | `R0` | `github:read` | Auto | Implemented |
| `github.list_pull_requests` | `github` | `read` | `R0` | `github:read` | Auto | Implemented |
| `sre.get_summary` | `sre` | `read` | `R0` | `project:read` | Auto | Implemented |
| `nav.open_route` | `navigation` | `navigate` | `R1` | `org:read` | Auto | Implemented (intent only) |
| `workitem.create` | `engineering` | `write` | `R2` | `workitem:create` | HITL (`standard`) | Implemented (proposal) |
| `sprint.bulk_reassign` | `sprints` | `write` | `R3` | `sprint:manage` | HITL (`high_risk`) | Implemented (proposal) |
| `github.create_comment` | `github` | `write` | `R3` | `github:manage` | HITL (`high_risk`) | Implemented (proposal) |
| `github.create_pr` | `github` | `write` | `R3` | `github:manage` | HITL (`high_risk`) | Implemented (proposal) |
| `release.rollback` | `releases` | `write` | `R3` | `release:manage` | HITL (`high_risk`) | Implemented (proposal) |
| `incident.remediation_proposal` | `incidents` | `write` | `R3` | `incident:manage` | HITL (`high_risk`) | Implemented (proposal) |
| `project.delete` | `projects` | `write` | `R4` | `project:manage`, `ai:approve_high_risk` | HITL (`high_risk`) | Implemented (proposal) |
