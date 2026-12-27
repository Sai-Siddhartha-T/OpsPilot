"""LangGraph multi-agent orchestration routes (real token streaming + tenant-verified /resume)."""

import asyncio
import logging
import time
import uuid
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.agents.graph import (
    AGENT_SPECS,
    agent_checkpoint_graph,
    agent_graph,
    classify_agent_async,
    detect_proposed_actions_async,
    estimate_cost,
    resume_agent_graph,
)
from app.agents.memory import aretrieve_memory, astore_memory
from app.agents.sse_normalizer import format_heartbeat, format_sse_frame, make_event
from app.deps import verify_internal_token
from app.providers.factory import get_llm_provider

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/v1/agents", tags=["agents"])


class AgentRunRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    user_id: str | None = None
    delegation_token: str | None = None
    workspace_id: str | None = None
    thread_id: str | None = None
    run_id: str | None = None
    message_id: str | None = None
    prompt: str = Field(..., min_length=1, max_length=8000)
    requested_agent: str | None = None
    collaborative: bool = False
    llm_provider: str | None = None
    context: str | None = None


class AgentResumeRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    thread_id: str = Field(..., min_length=1)
    run_id: str | None = None
    message_id: str | None = None
    decision: Literal["approved", "rejected"]
    actor_id: str | None = None
    note: str | None = None


@router.get("")
async def list_agents() -> dict:
    return {
        "agents": [
            {"id": key, "title": spec["title"]} for key, spec in AGENT_SPECS.items()
        ]
    }


@router.get("/memory", dependencies=[Depends(verify_internal_token)])
async def get_agent_memory(
    org_id: str,
    workspace_id: str | None = None,
    limit: int = 10,
    memory_type: str | None = None,
) -> dict:
    entries = await aretrieve_memory(
        org_id=org_id,
        workspace_id=workspace_id,
        limit=min(max(limit, 1), 50),
        memory_type=memory_type,
    )
    return {"entries": entries}


@router.post("/run", dependencies=[Depends(verify_internal_token)])
async def run_agent(req: AgentRunRequest) -> dict:
    final_state = await agent_graph.ainvoke(
        {
            "org_id": req.org_id,
            "user_id": req.user_id,
            "delegation_token": req.delegation_token,
            "workspace_id": req.workspace_id,
            "run_id": req.run_id,
            "prompt": req.prompt,
            "requested_agent": req.requested_agent,
            "collaborative": req.collaborative,
            "llm_provider": req.llm_provider,
            "context": req.context,
            "events": [],
        }
    )
    return {
        "selectedAgent": final_state.get("selected_agent"),
        "targetAgents": final_state.get("target_agents", []),
        "agentTitle": AGENT_SPECS.get(final_state.get("selected_agent", ""), {}).get("title"),
        "agentMessages": final_state.get("agent_messages", []),
        "response": final_state.get("response", ""),
        "provider": final_state.get("provider"),
        "model": final_state.get("model"),
        "totalLatencyMs": final_state.get("total_latency_ms", 0),
        "totalTokens": final_state.get("total_tokens", 0),
        "estimatedCostUsd": final_state.get("estimated_cost_usd", 0.0),
        "events": final_state.get("events", []),
        "proposedActions": final_state.get("proposed_actions", []),
        "toolResults": final_state.get("tool_results", []),
        "evidence": final_state.get("evidence", []),
        "replanningCount": final_state.get("replanning_count", 0),
    }


@router.post("/stream", dependencies=[Depends(verify_internal_token)])
async def stream_agent(req: AgentRunRequest):
    thread_id = req.thread_id or f"thread_{uuid.uuid4().hex[:12]}"
    run_id = req.run_id or f"run_{uuid.uuid4().hex[:12]}"
    message_id = req.message_id or f"msg_{uuid.uuid4().hex[:12]}"

    async def event_generator():
        yield format_sse_frame(
            make_event(
                "run.started",
                thread_id=thread_id,
                run_id=run_id,
                message_id=message_id,
                data={"prompt": req.prompt[:120]},
            )
        )
        yield format_sse_frame(
            make_event(
                "agent.status",
                thread_id=thread_id,
                run_id=run_id,
                message_id=message_id,
                data={
                    "node": "supervisor",
                    "status": "routing",
                    "message": "Routing request to specialized agent(s)...",
                },
            )
        )

        try:
            precomputed_primary = None
            precomputed_targets = None
            precomputed_proposed = None

            # Fast single-agent path: true token-by-token LLM streaming without slicing completed text
            if not req.collaborative and not req.delegation_token:
                targets = await classify_agent_async(
                    req.prompt,
                    requested_agent=req.requested_agent,
                    llm_provider=req.llm_provider,
                    collaborative=False,
                )
                primary = targets[0]
                spec = AGENT_SPECS[primary]
                proposed = await detect_proposed_actions_async(
                    req.prompt, primary, llm_provider=req.llm_provider
                )
                precomputed_primary = primary
                precomputed_targets = targets
                precomputed_proposed = proposed

                if not proposed:
                    started = time.perf_counter()
                    mem_entries = await aretrieve_memory(
                        org_id=req.org_id, workspace_id=req.workspace_id, limit=3
                    )
                    mem_context = "\n".join(f"- [{m['agent']}] {m['summary']}" for m in mem_entries)
                    combined_context = "\n\n".join(
                        part for part in (req.context, mem_context) if part
                    ) or None
                    full_prompt = (
                        f"Relevant Org Context:\n{combined_context}\n\nRequest:\n{req.prompt}"
                        if combined_context
                        else req.prompt
                    )
                    yield format_sse_frame(
                        make_event(
                            "agent.status",
                            thread_id=thread_id,
                            run_id=run_id,
                            message_id=message_id,
                            data={
                                "node": "supervisor",
                                "status": "routed",
                                "selectedAgent": primary,
                                "targetAgents": targets,
                                "agentTitle": spec["title"],
                            },
                        )
                    )
                    chunks: list[str] = []
                    provider_name = None
                    model_name = None
                    degraded = False
                    try:
                        llm = get_llm_provider(req.llm_provider)
                        provider_name = llm.name
                        model_name = llm.default_model
                        async for token in llm.stream(prompt=full_prompt, system=spec["system"]):
                            chunks.append(token)
                            yield format_sse_frame(
                                make_event(
                                    "message.delta",
                                    thread_id=thread_id,
                                    run_id=run_id,
                                    message_id=message_id,
                                    data={"delta": token},
                                )
                            )
                    except Exception as stream_err:
                        degraded = True
                        logger.warning("Live token streaming failed (%s); emitting degraded status", stream_err)
                        chunks = [
                            f"[{spec['title']}] LLM provider unavailable. "
                            "Configure GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or Ollama for live responses."
                        ]
                        yield format_sse_frame(
                            make_event(
                                "message.delta",
                                thread_id=thread_id,
                                run_id=run_id,
                                message_id=message_id,
                                data={"delta": chunks[0]},
                            )
                        )

                    full_text = "".join(chunks)
                    latency_ms = int((time.perf_counter() - started) * 1000)
                    est_tokens = 0 if degraded else (len(full_prompt) + len(full_text)) // 4
                    status_label = "degraded" if degraded else "completed"

                    # Never pollute workspace memory with error text from degraded runs
                    if not degraded and full_text.strip():
                        await astore_memory(
                            org_id=req.org_id,
                            workspace_id=req.workspace_id,
                            agent=primary,
                            summary=f"Q: {req.prompt[:120]} -> {full_text[:220]}",
                            tags=targets,
                        )
                    yield format_heartbeat()
                    yield format_sse_frame(
                        make_event(
                            "run.completed",
                            thread_id=thread_id,
                            run_id=run_id,
                            message_id=message_id,
                            data={
                                "selectedAgent": primary,
                                "targetAgents": targets,
                                "agentTitle": spec["title"],
                                "agentMessages": [
                                    {
                                        "agent": primary,
                                        "agentTitle": spec["title"],
                                        "status": status_label,
                                        "content": full_text,
                                        "provider": None if degraded else provider_name,
                                        "model": None if degraded else model_name,
                                        "latencyMs": latency_ms,
                                        "tokens": est_tokens,
                                        "estimatedCostUsd": 0.0 if degraded else estimate_cost(provider_name, est_tokens),
                                    }
                                ],
                                "response": full_text,
                                "provider": None if degraded else provider_name,
                                "model": None if degraded else model_name,
                                "totalLatencyMs": latency_ms,
                                "totalTokens": est_tokens,
                                "estimatedCostUsd": 0.0 if degraded else estimate_cost(provider_name, est_tokens),
                                "events": [
                                    {"node": "supervisor", "status": "routed", "selectedAgent": primary},
                                    {"node": primary, "status": status_label, "latencyMs": latency_ms},
                                ],
                                "interrupted": False,
                            },
                        )
                    )
                    return

            # Collaborative or HITL-checkpointed execution path (reuses precomputed routing/HITL)
            config = {"configurable": {"thread_id": thread_id}}
            initial_input: dict = {
                "org_id": req.org_id,
                "user_id": req.user_id,
                "delegation_token": req.delegation_token,
                "workspace_id": req.workspace_id,
                "thread_id": thread_id,
                "run_id": run_id,
                "message_id": message_id,
                "prompt": req.prompt,
                "requested_agent": req.requested_agent,
                "collaborative": req.collaborative,
                "llm_provider": req.llm_provider,
                "context": req.context,
                "events": [],
            }
            if precomputed_primary and precomputed_targets is not None:
                initial_input["selected_agent"] = precomputed_primary
                initial_input["target_agents"] = precomputed_targets
            if precomputed_proposed is not None:
                initial_input["proposed_actions"] = precomputed_proposed

            interrupted_payload = None
            last_state: dict = {}

            async for chunk in agent_checkpoint_graph.astream(
                initial_input,
                config=config,
                stream_mode="updates",
            ):
                if isinstance(chunk, dict) and "__interrupt__" in chunk:
                    raw_interrupts = chunk.get("__interrupt__") or []
                    if raw_interrupts:
                        first = raw_interrupts[0]
                        interrupted_payload = getattr(first, "value", first)
                    continue

                if not isinstance(chunk, dict):
                    continue

                for node_name, update in chunk.items():
                    if not isinstance(update, dict):
                        continue
                    last_state.update(update)

                    if node_name == "supervisor":
                        selected = update.get("selected_agent")
                        yield format_sse_frame(
                            make_event(
                                "agent.status",
                                thread_id=thread_id,
                                run_id=run_id,
                                message_id=message_id,
                                data={
                                    "node": "supervisor",
                                    "status": "routed",
                                    "selectedAgent": selected,
                                    "targetAgents": update.get("target_agents", []),
                                    "agentTitle": AGENT_SPECS.get(selected or "", {}).get("title"),
                                    "events": update.get("events", []),
                                },
                            )
                        )
                    elif node_name == "synthesizer":
                        final_text = update.get("response") or last_state.get("response") or ""
                        if final_text:
                            yield format_sse_frame(
                                make_event(
                                    "message.delta",
                                    thread_id=thread_id,
                                    run_id=run_id,
                                    message_id=message_id,
                                    data={"delta": final_text},
                                )
                            )
                    elif node_name == "specialists":
                        yield format_sse_frame(
                            make_event(
                                "agent.status",
                                thread_id=thread_id,
                                run_id=run_id,
                                message_id=message_id,
                                data={
                                    "node": "specialists",
                                    "status": "completed",
                                    "events": update.get("events", []),
                                    "selectedAgent": last_state.get("selected_agent"),
                                    "agentTitle": AGENT_SPECS.get(
                                        last_state.get("selected_agent") or "", {}
                                    ).get("title"),
                                },
                            )
                        )
                        if len(update.get("agent_messages") or []) == 1:
                            full_text = update.get("response") or ""
                            if full_text:
                                yield format_sse_frame(
                                    make_event(
                                        "message.delta",
                                        thread_id=thread_id,
                                        run_id=run_id,
                                        message_id=message_id,
                                        data={"delta": full_text},
                                    )
                                )
                                await asyncio.sleep(0)

            yield format_heartbeat()

            if interrupted_payload:
                proposed_list = (
                    interrupted_payload.get("proposedActions", [])
                    if isinstance(interrupted_payload, dict)
                    else []
                )
                for idx, action in enumerate(proposed_list):
                    tool_call_id = f"tc_{uuid.uuid4().hex[:10]}"
                    yield format_sse_frame(
                        make_event(
                            "tool.started",
                            thread_id=thread_id,
                            run_id=run_id,
                            message_id=message_id,
                            data={
                                "toolCallId": tool_call_id,
                                "toolName": "request_human_approval",
                                "index": idx,
                            },
                        )
                    )
                    yield format_sse_frame(
                        make_event(
                            "approval.required",
                            thread_id=thread_id,
                            run_id=run_id,
                            message_id=message_id,
                            data={
                                "toolCallId": tool_call_id,
                                "proposal": action,
                            },
                        )
                    )
                yield format_sse_frame(
                    make_event(
                        "run.interrupted",
                        thread_id=thread_id,
                        run_id=run_id,
                        message_id=message_id,
                        data={"reason": "human_approval_required", "count": len(proposed_list)},
                    )
                )

            yield format_sse_frame(
                make_event(
                    "run.completed",
                    thread_id=thread_id,
                    run_id=run_id,
                    message_id=message_id,
                    data={
                        "selectedAgent": last_state.get("selected_agent"),
                        "targetAgents": last_state.get("target_agents", []),
                        "agentTitle": AGENT_SPECS.get(
                            last_state.get("selected_agent") or "", {}
                        ).get("title"),
                        "agentMessages": last_state.get("agent_messages", []),
                        "response": last_state.get("response", ""),
                        "provider": last_state.get("provider"),
                        "model": last_state.get("model"),
                        "totalLatencyMs": last_state.get("total_latency_ms", 0),
                        "totalTokens": last_state.get("total_tokens", 0),
                        "estimatedCostUsd": last_state.get("estimated_cost_usd", 0.0),
                        "events": last_state.get("events", []),
                        "toolResults": last_state.get("tool_results", []),
                        "evidence": last_state.get("evidence", []),
                        "replanningCount": last_state.get("replanning_count", 0),
                        "interrupted": bool(interrupted_payload),
                    },
                )
            )
        except Exception as exc:
            logger.error("Agent stream failed for run %s: %s", run_id, exc)
            yield format_sse_frame(
                make_event(
                    "run.failed",
                    thread_id=thread_id,
                    run_id=run_id,
                    message_id=message_id,
                    data={"message": "Agent execution failed"},
                )
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
        },
    )


@router.post("/resume", dependencies=[Depends(verify_internal_token)])
async def resume_agent(req: AgentResumeRequest) -> dict:
    try:
        final_state = await resume_agent_graph(
            thread_id=req.thread_id,
            org_id=req.org_id,
            decision={
                "status": req.decision,
                "actorId": req.actor_id,
                "note": req.note,
            },
        )
        return {
            "ok": True,
            "threadId": req.thread_id,
            "executionStatus": final_state.get("execution_status", req.decision),
            "events": final_state.get("events", []),
        }
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except Exception as exc:
        logger.warning("Unable to resume thread %s: %s", req.thread_id, exc)
        raise HTTPException(status_code=409, detail="Unable to resume thread") from exc
