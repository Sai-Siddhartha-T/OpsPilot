import pytest
from app.agents.permissions import assert_tool_allowed, is_tool_allowed_for_agent
from app.agents.graph import select_collaborators


def test_agent_tool_permissions_enforce_least_privilege():
    assert is_tool_allowed_for_agent("developer", "edit_file") is True
    assert is_tool_allowed_for_agent("documentation", "edit_file") is False
    assert is_tool_allowed_for_agent("code_review", "create_pull_request") is False
    assert is_tool_allowed_for_agent("security", "opspilot_propose_work_item") is True

    with pytest.raises(PermissionError):
        assert_tool_allowed("documentation", "create_commit")

    with pytest.raises(PermissionError):
        assert_tool_allowed("unknown_agent", "read_file")


def test_collaboration_auth_feature_and_incident_scenarios():
    auth_team = select_collaborators(
        "Implement new auth endpoint, review PR security, and write regression tests"
    )
    assert len(auth_team) >= 2
    assert "security" in auth_team

    sre_team = select_collaborators(
        "Investigate production outage 500 latency spike after docker deploy"
    )
    assert len(sre_team) >= 2
    assert "sre" in sre_team
