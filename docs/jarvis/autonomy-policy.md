# JARVIS Autonomy & Risk Policy

| Risk Class | Label | Execution Policy | Examples |
| --- | --- | --- | --- |
| **R0** | Read | Automatic when authorized | `project.list`, `workitem.list`, `github.list_repositories`, `sre.get_summary` |
| **R1** | Navigation | Automatic validated route intent only (no DOM/JS execution) | `nav.open_route` |
| **R2** | Reversible Write | Policy-gated (`workitem.create` currently HITL-gated as `standard`) | Create ordinary task |
| **R3** | Consequential | **Always** creates `AIActionRequest` (`pending_approval`, `high_risk`) | `sprint.bulk_reassign`, `release.rollback`, `github.create_pr`, `github.create_comment`, `incident.remediation_proposal` |
| **R4** | Critical | **Always** requires explicit elevated HITL approval (`project:manage` + `ai:approve_high_risk`) | `project.delete` |

No global "high autonomy" setting may bypass R3/R4 approval requirements.
