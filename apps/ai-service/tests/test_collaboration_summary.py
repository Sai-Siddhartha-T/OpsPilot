import asyncio

from app.agents import graph


def test_collaboration_preserves_disagreements_and_gaps(monkeypatch):
    async def empty_memory(**kwargs):
        return []

    async def store_memory(**kwargs):
        return None

    async def specialist(*, agent_key, **kwargs):
        return {
            "agent": agent_key,
            "agentTitle": agent_key,
            "status": "completed",
            "content": f"Finding from {agent_key}",
            "provider": "test",
            "model": "test",
            "latencyMs": 1,
            "tokens": 2,
            "estimatedCostUsd": 0,
        }

    class Provider:
        async def generate_structured(self, **kwargs):
            return {"data": {"summary": "Proceed with review", "disagreements": ["Scope differs"], "gaps": ["Tests missing"]}}

    monkeypatch.setattr(graph, "aretrieve_memory", empty_memory)
    monkeypatch.setattr(graph, "astore_memory", store_memory)
    monkeypatch.setattr(graph, "_run_single_specialist", specialist)
    monkeypatch.setattr(graph, "get_llm_provider", lambda *_: Provider())
    state = {
        "org_id": "org", "workspace_id": "workspace", "prompt": "Compare findings",
        "selected_agent": "developer", "target_agents": ["developer", "qa"], "proposed_actions": [],
    }
    result = asyncio.run(graph.specialists_parallel_node(state))
    assert result["collaboration_summarized"]
    assert "Scope differs" in result["response"]
    assert "Tests missing" in result["response"]
    assert asyncio.run(graph.synthesizer_node({**state, **result})) == {}


def test_collaboration_keeps_specialist_output_when_summary_fails(monkeypatch):
    async def empty_memory(**kwargs):
        return []

    async def store_memory(**kwargs):
        return None

    async def specialist(*, agent_key, **kwargs):
        return {
            "agent": agent_key, "agentTitle": agent_key, "status": "completed",
            "content": f"Finding from {agent_key}", "provider": "test", "model": "test",
            "latencyMs": 1, "tokens": 2, "estimatedCostUsd": 0,
        }

    def unavailable(*args):
        raise RuntimeError("Provider unavailable")

    monkeypatch.setattr(graph, "aretrieve_memory", empty_memory)
    monkeypatch.setattr(graph, "astore_memory", store_memory)
    monkeypatch.setattr(graph, "_run_single_specialist", specialist)
    monkeypatch.setattr(graph, "get_llm_provider", unavailable)
    result = asyncio.run(graph.specialists_parallel_node({
        "org_id": "org", "prompt": "Compare findings", "selected_agent": "developer",
        "target_agents": ["developer", "qa"], "proposed_actions": [],
    }))
    assert not result["collaboration_summarized"]
    assert "Finding from developer" in result["response"]
    assert any(e["node"] == "collaboration_summary" and e["status"] == "incomplete" for e in result["events"])
