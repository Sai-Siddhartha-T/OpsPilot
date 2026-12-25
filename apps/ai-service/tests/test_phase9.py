from app.agents.coder_graph import CODER_TOOL_DECLARATIONS


def test_all_twelve_coder_tools_declared():
    names = {t["name"] for t in CODER_TOOL_DECLARATIONS}
    expected = {
        "list_files",
        "read_file",
        "search_code",
        "create_file",
        "edit_file",
        "run_tests",
        "run_build",
        "inspect_errors",
        "git_status",
        "create_branch",
        "create_commit",
        "create_pull_request",
    }
    assert expected.issubset(names)
    assert len(names) == 12
