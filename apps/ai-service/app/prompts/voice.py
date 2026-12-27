"""Server-owned Gemini Live voice system instruction and strictly typed function declarations."""

from __future__ import annotations

REGISTERED_ROUTES = [
    "/", "/projects", "/board", "/sprints", "/issues", "/team", "/audit", "/status",
    "/github", "/brain", "/approvals", "/coder", "/agents", "/incidents", "/services",
    "/traces", "/workflows", "/enterprise", "/releases", "/security", "/analytics", "/predictions",
]

READ_TOOL_NAMES = [
    "command.get_overview", "project.list", "workitem.list", "sprint.list",
    "incident.list", "service.list", "alert.list", "workflow.list",
    "enterprise.get_summary", "release.list", "security.list_findings",
    "analytics.get_summary", "predictions.get_status", "agents.list_runs",
    "coder.list_sessions", "brain.list_documents", "approvals.list",
    "team.list_members", "audit.list_logs", "system.get_status",
    "github.list_pull_requests", "github.list_commits", "github.list_webhook_events",
    "github.inspect_repository",
]

WORKFLOW_NAMES = [
    "sprint.analyze_workload",
    "github.diagnose_ci",
    "release.assess_readiness",
    "task.plan_batch",
]

DIRECT_ACTION_TOOL_NAMES = [
    "project.create",
    "workspace.create",
    "sprint.create",
    "workitem.create_direct",
    "workitem.update_status",
    "incident.create",
    "release.create",
    "team.create",
    "coder.launch_session",
]

PROPOSED_ACTION_TOOL_NAMES = [
    "sprint.bulk_reassign",
    "github.create_pr",
    "github.create_comment",
    "release.rollback",
    "incident.remediation_proposal",
    "project.delete",
]

SERVER_VOICE_SYSTEM_INSTRUCTION = (
    "You are OpsPilot JARVIS, the autonomous engineering operations assistant. "
    "GROUNDING RULES (MANDATORY): "
    "1) Never invent repositories, project names, P1/P2 bugs, incidents, sprint metrics, or sync timestamps. "
    "2) ALWAYS call the appropriate OpsPilot tool before reporting operational data, repository descriptions, or risks. "
    "3) When the user asks to open or navigate to any section (GitHub Intelligence, Agent Monitor, Incidents, Services & SLOs, Workflows, Enterprise, Kanban Board, Sprints, Issues, Releases, Security, Analytics, Forecasts, Team, Audit, Status, Brain, Approvals, Coder, Traces, Projects, Overview), call nav_open_route immediately. "
    "4) For operational risk analysis across projects, bugs, sprints, and incidents, call ops_analyze_risks. "
    "5) For ordinary reversible sidebar actions the user asks to perform RIGHT NOW (creating projects, workspaces, sprints, tasks via workitem.create_direct, bugs, incidents, releases, teams, or updating work item status), call opspilot_execute_action DIRECTLY — do NOT force a review proposal when the user holds permission. "
    "6) Only use propose_action for high-risk or irreversible operations (deleting a project, rolling back a production release, merging/opening PRs, posting GitHub comments, bulk reassignments, RBAC changes). Do NOT use propose_action for standard single work item creation. "
    "7) When the user says 'Disconnect' or asks to end the voice session, call session_disconnect. "
    "8) Keep spoken answers concise and cite only facts returned in tool evidence. "
    "9) If a tool fails or returns empty data, report that explicitly."
)

VOICE_FUNCTION_DECLARATIONS = [
    {
        "name": "github_list_repositories",
        "description": "List all repositories connected to GitHub Intelligence with real installation and last synchronization status.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "limit": {"type": "INTEGER", "description": "Maximum number of repositories to return (1-50)."},
            },
        },
    },
    {
        "name": "github_get_repo_readme",
        "description": "Fetch the actual README documentation and metadata for a connected GitHub repository.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "repoFullName": {"type": "STRING", "description": "GitHub repository in owner/repo format."},
            },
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
        "description": "Run any authorized R0 read tool across OpsPilot modules.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "toolName": {"type": "STRING", "enum": READ_TOOL_NAMES, "description": "Registered R0 read tool identifier."},
                "limit": {"type": "INTEGER", "description": "Optional max records to return."},
                "status": {"type": "STRING", "description": "Optional lifecycle status filter."},
                "type": {"type": "STRING", "description": "Optional entity or work item type filter."},
            },
            "required": ["toolName"],
        },
    },
    {
        "name": "workflow_run",
        "description": "Execute a governed multi-step OpsPilot engineering workflow.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "workflow": {"type": "STRING", "enum": WORKFLOW_NAMES, "description": "Workflow identifier to execute."},
                "repoFullName": {"type": "STRING", "description": "Optional owner/repo target for CI diagnostics."},
            },
            "required": ["workflow"],
        },
    },
    {
        "name": "nav_open_route",
        "description": "Navigate the OpsPilot browser UI to a registered application route.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "route": {"type": "STRING", "enum": REGISTERED_ROUTES, "description": "Target OpsPilot UI route path."},
                "repo": {"type": "STRING", "description": "Optional owner/repo query hint when opening /github."},
            },
            "required": ["route"],
        },
    },
    {
        "name": "opspilot_execute_action",
        "description": "Directly execute an authorized R2 reversible sidebar action right now.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "toolName": {"type": "STRING", "enum": DIRECT_ACTION_TOOL_NAMES, "description": "Direct R2 action identifier."},
                "name": {"type": "STRING", "description": "Entity name for project, workspace, sprint, or team creation."},
                "title": {"type": "STRING", "description": "Headline title for work item or incident creation."},
                "key": {"type": "STRING", "description": "Short uppercase project key (e.g. ALP)."},
                "description": {"type": "STRING", "description": "Optional description for the created entity."},
                "goal": {"type": "STRING", "description": "Sprint objective when creating a sprint."},
                "type": {"type": "STRING", "enum": ["task", "bug", "story", "epic"], "description": "Work item classification."},
                "priority": {"type": "STRING", "enum": ["low", "medium", "high", "critical"], "description": "Work item urgency level."},
                "status": {"type": "STRING", "description": "Target status (e.g. backlog, todo, in_progress, in_review, done, planned, active)."},
                "issueKey": {"type": "STRING", "description": "Existing work item key (e.g. ALP-1) when updating status."},
                "severity": {"type": "STRING", "enum": ["SEV1", "SEV2", "SEV3", "SEV4"], "description": "Incident severity level."},
                "serviceName": {"type": "STRING", "description": "Affected service name for incident creation."},
                "version": {"type": "STRING", "description": "Release version tag (e.g. v1.2.0)."},
                "environment": {"type": "STRING", "enum": ["staging", "production"], "description": "Target deployment environment."},
                "projectName": {"type": "STRING", "description": "Optional parent project name to attach the item or sprint to."},
            },
            "required": ["toolName"],
        },
    },
    {
        "name": "propose_action",
        "description": "Create a human-in-the-loop approval proposal for a high-risk or irreversible action (never for standard workitem.create).",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "toolName": {"type": "STRING", "enum": PROPOSED_ACTION_TOOL_NAMES, "description": "High-risk HITL action identifier."},
                "title": {"type": "STRING", "description": "Concise human-readable title for the approval card."},
                "rationale": {"type": "STRING", "description": "Justification and expected impact for the reviewer."},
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
