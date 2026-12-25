from typing import Any

# Least-privilege per-agent tool allowlist
AGENT_TOOL_PERMISSIONS: dict[str, set[str]] = {
    "engineering_manager": {"opspilot_list_projects", "opspilot_list_work_items", "opspilot_propose_work_item"},
    "developer": {
        "list_files", "read_file", "search_code", "create_file", "edit_file",
        "run_tests", "run_build", "inspect_errors", "git_status",
        "create_branch", "create_commit", "create_pull_request",
        "opspilot_list_projects", "opspilot_list_work_items",
    },
    "code_review": {"list_files", "read_file", "search_code", "git_status", "opspilot_list_work_items"},
    "qa": {"list_files", "read_file", "search_code", "run_tests", "inspect_errors", "opspilot_propose_work_item"},
    "devops": {"list_files", "read_file", "run_build", "inspect_errors", "opspilot_get_sre_summary"},
    "sre": {"opspilot_get_sre_summary", "inspect_errors", "opspilot_propose_work_item"},
    "security": {"list_files", "read_file", "search_code", "inspect_errors", "opspilot_propose_work_item"},
    "documentation": {"list_files", "read_file", "search_code", "opspilot_list_projects"},
}


def is_tool_allowed_for_agent(agent: str, tool_name: str) -> bool:
    allowed = AGENT_TOOL_PERMISSIONS.get(agent)
    if not allowed:
        return False
    return tool_name in allowed


def assert_tool_allowed(agent: str, tool_name: str) -> None:
    if not is_tool_allowed_for_agent(agent, tool_name):
        raise PermissionError(f"Agent '{agent}' is not authorized to invoke tool '{tool_name}'")


def filter_tools_for_agent(agent: str, declarations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    allowed = AGENT_TOOL_PERMISSIONS.get(agent, set())
    return [d for d in declarations if d.get("name") in allowed]
