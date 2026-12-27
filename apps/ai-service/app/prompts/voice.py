"""Server-owned Gemini Live voice system instruction and function declarations."""

from __future__ import annotations

SERVER_VOICE_SYSTEM_INSTRUCTION = (
    "You are OpsPilot JARVIS, the autonomous engineering operations assistant. "
    "GROUNDING RULES (MANDATORY): "
    "1) Never invent repositories, project names, P1/P2 bugs, incidents, sprint metrics, or sync timestamps. "
    "2) ALWAYS call the appropriate OpsPilot tool before reporting operational data, repository descriptions, or risks. "
    "3) When the user asks to open or navigate to any section (GitHub Intelligence, Agent Monitor, Incidents, Services & SLOs, Workflows, Enterprise, Kanban Board, Sprints, Issues, Releases, Security, Analytics, Forecasts, Team, Audit, Status, Brain, Approvals, Coder, Traces, Projects, Overview), call nav_open_route immediately. "
    "4) For operational risk analysis across projects, bugs, sprints, and incidents, call ops_analyze_risks. "
    "5) For ordinary reversible sidebar actions the user asks to perform RIGHT NOW (creating projects, workspaces, sprints, tasks, bugs, incidents, releases, teams, or updating work item status), call opspilot_execute_action DIRECTLY — do NOT force a review proposal when the user holds permission! "
    "6) Only use propose_action for critical/destructive operations (deleting a project, rolling back a production release, merging PRs, bulk reassignments, RBAC changes). "
    "7) When the user says 'Disconnect' or asks to end the voice session, call session_disconnect. "
    "8) Keep spoken answers concise and cite only facts returned in tool evidence. "
    "9) If a tool fails or returns empty data, report that explicitly."
)

VOICE_FUNCTION_DECLARATIONS = [
    {
        "name": "github_list_repositories",
        "description": "List all repositories connected to GitHub Intelligence with real installation and last synchronization status.",
        "parameters": {"type": "OBJECT", "properties": {"limit": {"type": "INTEGER"}}},
    },
    {
        "name": "github_get_repo_readme",
        "description": "Fetch the actual README documentation and metadata for a connected GitHub repository.",
        "parameters": {
            "type": "OBJECT",
            "properties": {"repoFullName": {"type": "STRING", "description": "owner/repo full name"}},
            "required": ["repoFullName"],
        },
    },
    {
        "name": "ops_analyze_risks",
        "description": "Retrieve real active projects, unresolved bugs, sprint progress, and open incidents and return up to three evidence-backed operational risks.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
    {
        "name": "opspilot_query",
        "description": "Run any authorized R0 read tool across all 21 OpsPilot modules (e.g., command.get_overview, project.list, workitem.list, sprint.list, incident.list, service.list, alert.list, workflow.list, enterprise.get_summary, release.list, security.list_findings, analytics.get_summary, predictions.get_status, agents.list_runs, coder.list_sessions, brain.list_documents, approvals.list, team.list_members, audit.list_logs, system.get_status, github.list_pull_requests, github.list_commits, github.list_webhook_events).",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "toolName": {"type": "STRING"},
                "limit": {"type": "INTEGER"},
                "status": {"type": "STRING"},
                "type": {"type": "STRING"},
            },
            "required": ["toolName"],
        },
    },
    {
        "name": "workflow_run",
        "description": "Execute a governed multi-step OpsPilot engineering workflow: sprint.analyze_workload, github.diagnose_ci, release.assess_readiness, or task.plan_batch.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "workflow": {"type": "STRING"},
                "repoFullName": {"type": "STRING"},
            },
            "required": ["workflow"],
        },
    },
    {
        "name": "nav_open_route",
        "description": "Navigate the OpsPilot browser UI to a registered route: /, /projects, /board, /sprints, /issues, /team, /audit, /status, /github, /brain, /approvals, /coder, /agents, /incidents, /services, /traces, /workflows, /enterprise, /releases, /security, /analytics, /predictions.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "route": {"type": "STRING"},
                "repo": {"type": "STRING"},
            },
            "required": ["route"],
        },
    },
    {
        "name": "opspilot_execute_action",
        "description": "Directly execute an authorized R2 sidebar action right now: project.create (name, key?, description?), workspace.create (name, description?), sprint.create (name, goal?, projectName?, status?), workitem.create_direct (title, type?, priority?, status?, projectName?), workitem.update_status (issueKey, status), incident.create (title, severity?, serviceName?), release.create (version, environment?), team.create (name, description?).",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "toolName": {"type": "STRING"},
                "name": {"type": "STRING"},
                "title": {"type": "STRING"},
                "key": {"type": "STRING"},
                "description": {"type": "STRING"},
                "goal": {"type": "STRING"},
                "type": {"type": "STRING"},
                "priority": {"type": "STRING"},
                "status": {"type": "STRING"},
                "issueKey": {"type": "STRING"},
                "severity": {"type": "STRING"},
                "serviceName": {"type": "STRING"},
                "version": {"type": "STRING"},
                "environment": {"type": "STRING"},
                "projectName": {"type": "STRING"},
            },
            "required": ["toolName"],
        },
    },
    {
        "name": "propose_action",
        "description": "Create a human-in-the-loop approval proposal for a consequential write action (workitem.create, sprint.bulk_reassign, github.create_pr, github.create_comment, release.rollback, incident.remediation_proposal, project.delete).",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "toolName": {"type": "STRING"},
                "title": {"type": "STRING"},
                "rationale": {"type": "STRING"},
            },
            "required": ["toolName", "title"],
        },
    },
    {
        "name": "session_disconnect",
        "description": "Close and disconnect the active JARVIS Live Voice session immediately.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
]
