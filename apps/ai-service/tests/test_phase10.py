import pytest
from app.agents.graph import estimate_cost, select_collaborators
from app.agents.memory import clear_local_memory, retrieve_memory, store_memory


def test_collaborative_fanout_selects_multiple_specialists():
    agents = select_collaborators(
        "Review PR security vulnerability and write regression test coverage"
    )
    assert len(agents) >= 2
    assert "security" in agents
    assert "code_review" in agents or "qa" in agents


def test_cost_estimation():
    assert estimate_cost("gemini", 1000) == 0.00035
    assert estimate_cost("ollama", 10000) == 0.0
    assert estimate_cost(None, 500) == 0.0


def test_workspace_memory_strict_isolation():
    clear_local_memory()
    store_memory(org_id="org-a", workspace_id="ws-1", agent="sre", summary="Org A secret note")
    store_memory(org_id="org-b", workspace_id="ws-1", agent="security", summary="Org B note")
    store_memory(org_id="org-a", workspace_id="ws-2", agent="qa", summary="Org A WS2 note")

    ws1_a = retrieve_memory(org_id="org-a", workspace_id="ws-1")
    assert len(ws1_a) == 1
    assert ws1_a[0]["summary"] == "Org A secret note"

    ws1_b = retrieve_memory(org_id="org-b", workspace_id="ws-1")
    assert len(ws1_b) == 1
    assert ws1_b[0]["summary"] == "Org B note"

    with pytest.raises(ValueError):
        retrieve_memory(org_id="", workspace_id="ws-1")
