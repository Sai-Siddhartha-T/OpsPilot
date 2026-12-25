"""Tests for versioned SSE normalizer and LangGraph HITL interrupt/resume."""

import asyncio
import json
from app.agents.graph import agent_checkpoint_graph, resume_agent_graph
from app.agents.sse_normalizer import (
    SSE_CONTRACT_VERSION,
    format_heartbeat,
    format_sse_frame,
    make_event,
)


def test_sse_normalizer_envelope_and_frame():
    evt = make_event(
        "approval.required",
        thread_id="thread_1",
        run_id="run_1",
        message_id="msg_1",
        data={"requestId": "apr_123"},
        event_id="evt_fixed",
    )
    assert evt["version"] == SSE_CONTRACT_VERSION
    assert evt["eventId"] == "evt_fixed"
    assert evt["type"] == "approval.required"
    assert evt["data"] == {"requestId": "apr_123"}

    frame = format_sse_frame(evt)
    assert "id: evt_fixed\n" in frame
    assert "event: approval.required\n" in frame
    data_line = [ln for ln in frame.splitlines() if ln.startswith("data: ")][0]
    assert json.loads(data_line[6:]) == evt
    assert format_heartbeat() == ": ping\n\n"


def test_langgraph_interrupt_and_resume():
    async def _run():
        thread_id = "thread_hitl_pytest_001"
        config = {"configurable": {"thread_id": thread_id}}

        paused = await agent_checkpoint_graph.ainvoke(
            {
                "org_id": "org_test",
                "thread_id": thread_id,
                "run_id": "run_hitl_1",
                "message_id": "msg_hitl_1",
                "prompt": "Please create task to fix auth token validation",
                "events": [],
            },
            config=config,
        )
        snapshot = await agent_checkpoint_graph.aget_state(config)
        interrupts = [
            intr
            for task in (snapshot.tasks or ())
            for intr in (getattr(task, "interrupts", ()) or ())
        ]
        assert paused.get("proposed_actions")
        assert len(interrupts) >= 1 or "__interrupt__" in paused

        resumed = await resume_agent_graph(
            thread_id=thread_id,
            decision={"status": "executed", "actorId": "user_42", "note": "Approved"},
        )
        assert resumed["execution_status"] == "executed"
        assert resumed["human_decision"]["actorId"] == "user_42"
        assert any(e.get("status") == "resumed_executed" for e in resumed.get("events", []))

    asyncio.run(_run())
