from app.agents.graph import AGENT_SPECS, classify_agent, detect_proposed_actions


def test_all_eight_agents_defined():
    expected = {
        "engineering_manager",
        "developer",
        "code_review",
        "qa",
        "devops",
        "sre",
        "security",
        "documentation",
    }
    assert set(AGENT_SPECS.keys()) == expected


def test_supervisor_routes_intents_accurately():
    assert classify_agent("Triage this production 500 outage and latency spike") == "sre"
    assert classify_agent("Audit RBAC permissions and HMAC secret rotation") == "security"
    assert classify_agent("Review PR diff for edge cases") == "code_review"
    assert classify_agent("Write a regression test plan for checkout") == "qa"
    assert classify_agent("Fix Docker CI pipeline deploy failure") == "devops"
    assert classify_agent("Draft an RFC runbook document") == "documentation"
    assert classify_agent("Help me sprint plan capacity and risk") == "engineering_manager"


def test_hitl_detects_consequential_actions():
    task_actions = detect_proposed_actions("Please create task to add rate limiting", "developer")
    assert len(task_actions) == 1
    assert task_actions[0]["actionType"] == "workitem.create"
    assert task_actions[0]["riskLevel"] == "standard"

    gh_actions = detect_proposed_actions("Please comment on PR #42 with LGTM", "code_review")
    assert len(gh_actions) == 1
    assert gh_actions[0]["actionType"] == "github.create_comment"
    assert gh_actions[0]["riskLevel"] == "high_risk"
