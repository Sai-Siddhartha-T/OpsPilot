from datetime import datetime, timezone
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from app.agents.coder_graph import CODER_TOOL_DECLARATIONS, coder_graph
from app.agents.graph import AGENT_SPECS, agent_graph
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
    prompt: str = Field(..., min_length=1, max_length=8000)
    requested_agent: str | None = None
    collaborative: bool = False
    llm_provider: str | None = None
    context: str | None = None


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
