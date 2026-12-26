import asyncio
import uuid
from datetime import datetime, timezone
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.agents.coder_graph import CODER_TOOL_DECLARATIONS, coder_graph
from app.agents.graph import (
    AGENT_SPECS,
    agent_checkpoint_graph,
    agent_graph,
    resume_agent_graph,
)
from app.agents.sse_normalizer import format_heartbeat, format_sse_frame, make_event
from app.agents.memory import retrieve_memory
from app.config import settings
from app.ml.pipeline import run_all_forecasts
from app.providers.factory import get_embedding_provider, get_llm_provider
from app.providers.gemini_sdk import GENAI_SDK_AVAILABLE
from app.rag.chunker import chunk_text
from app.rag.store import (
    build_chunk_documents,
    build_vector_search_pipeline,
    get_chunks_collection,
)

app = FastAPI(
    title="OpsPilot AI Service",
    version="0.2.0",
    description="Dedicated FastAPI service for LangGraph multi-agent orchestration, provider-independent LLMs, and Company Brain RAG.",
)


def verify_internal_token(x_service_token: str | None = Header(default=None)):
    if not x_service_token or x_service_token != settings.ai_service_token:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


class IngestRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    doc_id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1, max_length=250)
    content: str = Field(..., min_length=1)
    source_type: str = Field(default="doc")
    workspace_id: str | None = None
    source_url: str | None = None
    embedding_provider: str | None = None


class SearchRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    query: str = Field(..., min_length=1)
    limit: int = Field(default=6, ge=1, le=20)
    workspace_id: str | None = None
    source_type: str | None = None
    synthesize: bool = True
    llm_provider: str | None = None
    embedding_provider: str | None = None


class AgentRunRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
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
    decision: str = Field(..., min_length=1)  # approved | rejected
    actor_id: str | None = None
    note: str | None = None


class VoiceTokenRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    workspace_id: str | None = None
    user_id: str | None = None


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


@app.post("/v1/voice/token", dependencies=[Depends(verify_internal_token)])
async def create_voice_token(req: VoiceTokenRequest) -> dict:
    """Issues a short-lived constrained ephemeral Gemini Live token via google-genai auth_tokens (v1beta)."""
    from datetime import timedelta

    raw_model = (settings.gemini_live_model or "").strip()
    if not settings.gemini_api_key:
        raise HTTPException(status_code=503, detail="GEMINI_API_KEY is not configured")
    if not raw_model:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_LIVE_MODEL is not configured. Set a Live-capable model in .env.",
        )

    normalized_model = raw_model if raw_model.startswith("models/") else f"models/{raw_model}"
    session_id = f"voice_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc)
    new_session_expires_at = (now + timedelta(seconds=60)).isoformat()
    expires_at = (now + timedelta(minutes=10)).isoformat()

    try:
        from google import genai

        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options={"api_version": "v1beta"},
        )
        tok = client.auth_tokens.create(
            config={
                "uses": 1,
                "new_session_expire_time": new_session_expires_at,
                "expire_time": expires_at,
                "live_connect_constraints": {
                    "model": normalized_model,
                    "config": {
                        "response_modalities": ["AUDIO"],
                        "system_instruction": SERVER_VOICE_SYSTEM_INSTRUCTION,
                        "tools": [{"function_declarations": VOICE_FUNCTION_DECLARATIONS}],
                    },
                },
            }
        )
        token_name = getattr(tok, "name", None) or str(tok)
        return {
            "sessionId": session_id,
            "token": token_name,
            "model": normalized_model,
            "expiresAt": expires_at,
            "newSessionExpiresAt": new_session_expires_at,
            "responseModalities": ["AUDIO"],
            "systemInstruction": SERVER_VOICE_SYSTEM_INSTRUCTION,
            "tools": [{"functionDeclarations": VOICE_FUNCTION_DECLARATIONS}],
            "audioFormat": {
                "sampleRate": 16000,
                "inputSampleRate": 16000,
                "outputSampleRate": 24000,
                "channels": 1,
                "encoding": "pcm16",
            },
        }
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to issue Gemini Live ephemeral token: {str(exc)[:180]}",
        ) from exc


@app.get("/v1/agents")
async def list_agents() -> dict:
    return {
        "agents": [
            {"id": key, "title": spec["title"]} for key, spec in AGENT_SPECS.items()
        ]
    }


@app.get("/v1/agents/memory", dependencies=[Depends(verify_internal_token)])
async def get_agent_memory(org_id: str, workspace_id: str | None = None, limit: int = 10) -> dict:
    entries = retrieve_memory(org_id=org_id, workspace_id=workspace_id, limit=min(max(limit, 1), 50))
    return {"entries": entries}


@app.post("/v1/agents/run", dependencies=[Depends(verify_internal_token)])
async def run_agent(req: AgentRunRequest) -> dict:
    final_state = await agent_graph.ainvoke(
        {
            "org_id": req.org_id,
            "workspace_id": req.workspace_id,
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
    }


@app.post("/v1/agents/stream", dependencies=[Depends(verify_internal_token)])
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
                data={"node": "supervisor", "status": "routing", "message": "Routing request to specialized agent(s)..."},
            )
        )

        try:
            config = {"configurable": {"thread_id": thread_id}}
            initial_input = {
                "org_id": req.org_id,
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
                        full_text = update.get("response") or ""
                        chunk_size = 80
                        for i in range(0, len(full_text), chunk_size):
                            yield format_sse_frame(
                                make_event(
                                    "message.delta",
                                    thread_id=thread_id,
                                    run_id=run_id,
                                    message_id=message_id,
                                    data={"delta": full_text[i : i + chunk_size]},
                                )
                            )
                            await asyncio.sleep(0)

            yield format_heartbeat()

            if interrupted_payload:
                proposed = (
                    interrupted_payload.get("proposedActions", [])
                    if isinstance(interrupted_payload, dict)
                    else []
                )
                for idx, action in enumerate(proposed):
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
                        data={"reason": "human_approval_required", "count": len(proposed)},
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
                        "interrupted": bool(interrupted_payload),
                    },
                )
            )
        except Exception as exc:
            yield format_sse_frame(
                make_event(
                    "run.failed",
                    thread_id=thread_id,
                    run_id=run_id,
                    message_id=message_id,
                    data={"message": str(exc)[:240]},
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


@app.post("/v1/agents/resume", dependencies=[Depends(verify_internal_token)])
async def resume_agent(req: AgentResumeRequest) -> dict:
    try:
        final_state = await resume_agent_graph(
            thread_id=req.thread_id,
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
    except Exception as exc:
        raise HTTPException(status_code=409, detail=f"Unable to resume thread: {exc}") from exc


class CoderPlanRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    repo_full_name: str = Field(..., min_length=1)
    task_prompt: str = Field(..., min_length=1, max_length=6000)
    base_branch: str = Field(default="main")
    llm_provider: str | None = None


@app.get("/v1/coder/tools")
async def list_coder_tools() -> dict:
    return {"tools": CODER_TOOL_DECLARATIONS}


@app.post("/v1/coder/plan", dependencies=[Depends(verify_internal_token)])
async def plan_coding_session(req: CoderPlanRequest) -> dict:
    final_state = await coder_graph.ainvoke(
        {
            "org_id": req.org_id,
            "repo_full_name": req.repo_full_name,
            "task_prompt": req.task_prompt,
            "base_branch": req.base_branch,
            "llm_provider": req.llm_provider,
            "tool_steps": [],
        }
    )
    return {
        "summary": final_state.get("summary", ""),
        "plan": final_state.get("plan", []),
        "proposedEdits": final_state.get("proposed_edits", []),
        "toolSteps": final_state.get("tool_steps", []),
        "provider": final_state.get("provider"),
        "model": final_state.get("model"),
    }


class ForecastRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    workItems: list[dict] = Field(default_factory=list)
    sprintHistory: list[dict] = Field(default_factory=list)
    releaseSignals: dict = Field(default_factory=dict)


@app.post("/v1/ml/forecast", dependencies=[Depends(verify_internal_token)])
async def ml_forecast(req: ForecastRequest) -> dict:
    return run_all_forecasts(
        {
            "workItems": req.workItems,
            "sprintHistory": req.sprintHistory,
            "releaseSignals": req.releaseSignals,
        }
    )


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "opspilot-ai-service",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/ready")
async def ready() -> dict:
    providers = {
        "gemini": bool(settings.gemini_api_key),
        "openai": bool(settings.openai_api_key),
        "anthropic": bool(settings.anthropic_api_key),
        "ollama": bool(settings.ollama_base_url),
    }
    return {
        "status": "ready" if any(providers.values()) else "degraded",
        "service": "opspilot-ai-service",
        "defaultLlmProvider": settings.default_llm_provider,
        "defaultEmbeddingProvider": settings.default_embedding_provider,
        "geminiSdkAvailable": GENAI_SDK_AVAILABLE,
        "providersConfigured": providers,
        "mongodbConfigured": bool(settings.mongodb_uri),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/v1/brain/ingest", dependencies=[Depends(verify_internal_token)])
async def ingest_document(req: IngestRequest) -> dict:
    chunks = chunk_text(req.content)
    if not chunks:
        raise HTTPException(status_code=400, detail="Document produced zero chunks")

    try:
        embedder = get_embedding_provider(req.embedding_provider)
        embeddings = await embedder.embed(chunks)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Embedding failed: {exc}") from exc

    docs = build_chunk_documents(
        org_id=req.org_id,
        doc_id=req.doc_id,
        title=req.title,
        source_type=req.source_type,
        workspace_id=req.workspace_id,
        source_url=req.source_url,
        chunks=chunks,
        embeddings=embeddings,
    )

    try:
        col = get_chunks_collection()
        col.delete_many({"orgId": req.org_id, "docId": req.doc_id})
        col.insert_many(docs)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to store chunks: {exc}") from exc

    return {
        "ok": True,
        "docId": req.doc_id,
        "chunksStored": len(docs),
        "embeddingProvider": embedder.name,
    }


@app.post("/v1/brain/search", dependencies=[Depends(verify_internal_token)])
async def search_brain(req: SearchRequest) -> dict:
    mode = "vector"
    results: list[dict] = []

    try:
        embedder = get_embedding_provider(req.embedding_provider)
        [query_vector] = await embedder.embed([req.query])
        col = get_chunks_collection()
        pipeline = build_vector_search_pipeline(
            org_id=req.org_id,
            query_embedding=query_vector,
            limit=req.limit,
            workspace_id=req.workspace_id,
            source_type=req.source_type,
        )
        results = list(col.aggregate(pipeline))
    except Exception:
        # Honest fallback when Atlas Vector Search index is not yet created
        mode = "keyword-fallback"
        col = get_chunks_collection()
        query_filter: dict = {
            "orgId": req.org_id,
            "$or": [
                {"content": {"$regex": req.query, "$options": "i"}},
                {"title": {"$regex": req.query, "$options": "i"}},
            ],
        }
        if req.workspace_id:
            query_filter["workspaceId"] = req.workspace_id
        if req.source_type:
            query_filter["sourceType"] = req.source_type
        cursor = col.find(
            query_filter,
            {
                "_id": 0,
                "docId": 1,
                "orgId": 1,
                "title": 1,
                "sourceType": 1,
                "sourceUrl": 1,
                "chunkIndex": 1,
                "content": 1,
            },
        ).limit(req.limit)
        results = [{**doc, "score": None} for doc in cursor]

    answer = None
    provider_used = None
    model_used = None
    if req.synthesize and results:
        context_block = "\n\n".join(
            f"[{i + 1}] {r.get('title', 'Untitled')} ({r.get('sourceType', 'doc')}):\n{r.get('content', '')}"
            for i, r in enumerate(results)
        )
        system_prompt = (
            "You are OpsPilot Company Brain. Answer the user's question concisely using ONLY "
            "the provided context excerpts. Cite sources inline using [1], [2], etc."
        )
        try:
            llm = get_llm_provider(req.llm_provider)
            llm_res = await llm.generate(
                prompt=f"Context:\n{context_block}\n\nQuestion: {req.query}",
                system=system_prompt,
            )
            answer = llm_res.text
            provider_used = llm_res.provider
            model_used = llm_res.model
        except Exception:
            answer = None

    return {
        "mode": mode,
        "citations": results,
        "answer": answer,
        "provider": provider_used,
        "model": model_used,
    }
