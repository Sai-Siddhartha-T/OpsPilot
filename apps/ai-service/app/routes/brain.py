"""Company Brain RAG ingestion & Atlas Vector Search routes (non-blocking, safe regex, atomic re-ingest)."""

import asyncio
import logging
import re
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.deps import verify_internal_token
from app.providers.factory import get_embedding_provider, get_llm_provider
from app.rag.chunker import chunk_text
from app.rag.store import (
    build_chunk_documents,
    build_vector_search_pipeline,
    get_chunks_collection,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/v1/brain", tags=["brain"])


class IngestRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    doc_id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1, max_length=250)
    content: str = Field(..., min_length=1, max_length=500_000)
    source_type: str = Field(default="doc")
    workspace_id: str | None = None
    source_url: str | None = None
    embedding_provider: str | None = None


class SearchRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    query: str = Field(..., min_length=1, max_length=500)
    limit: int = Field(default=6, ge=1, le=20)
    workspace_id: str | None = None
    source_type: str | None = None
    synthesize: bool = True
    llm_provider: str | None = None
    embedding_provider: str | None = None


def _store_chunks_sync(org_id: str, doc_id: str, docs: list[dict]) -> None:
    """Atomic re-ingestion: insert new generation first, then delete previous chunks on success."""
    col = get_chunks_collection()
    if not docs:
        return
    # Snapshot previous IDs so a failed insert never wipes existing knowledge
    existing_ids = [
        d["_id"] for d in col.find({"orgId": org_id, "docId": doc_id}, {"_id": 1})
    ]
    col.insert_many(docs)
    if existing_ids:
        col.delete_many({"_id": {"$in": existing_ids}, "orgId": org_id, "docId": doc_id})


def _vector_search_sync(pipeline: list[dict]) -> list[dict]:
    col = get_chunks_collection()
    return list(col.aggregate(pipeline))


def _keyword_search_sync(req: SearchRequest) -> list[dict]:
    col = get_chunks_collection()
    escaped_query = re.escape(req.query)
    query_filter: dict = {
        "orgId": req.org_id,
        "$or": [
            {"content": {"$regex": escaped_query, "$options": "i"}},
            {"title": {"$regex": escaped_query, "$options": "i"}},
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
    return [{**doc, "score": None} for doc in cursor]


@router.post("/ingest", dependencies=[Depends(verify_internal_token)])
async def ingest_document(req: IngestRequest) -> dict:
    chunks = chunk_text(req.content)
    if not chunks:
        raise HTTPException(status_code=400, detail="Document produced zero chunks")

    try:
        embedder = get_embedding_provider(req.embedding_provider)
        embeddings = await embedder.embed(chunks)
    except Exception as exc:
        logger.warning("Embedding provider failed during ingest: %s", exc)
        raise HTTPException(status_code=502, detail="Embedding service failed") from exc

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
        await asyncio.to_thread(_store_chunks_sync, req.org_id, req.doc_id, docs)
    except Exception as exc:
        logger.error("Failed to store chunks for doc %s: %s", req.doc_id, exc)
        raise HTTPException(status_code=500, detail="Failed to store document chunks") from exc

    return {
        "ok": True,
        "docId": req.doc_id,
        "chunksStored": len(docs),
        "embeddingProvider": embedder.name,
    }


@router.post("/search", dependencies=[Depends(verify_internal_token)])
async def search_brain(req: SearchRequest) -> dict:
    mode = "vector"
    results: list[dict] = []

    try:
        embedder = get_embedding_provider(req.embedding_provider)
        [query_vector] = await embedder.embed([req.query])
        pipeline = build_vector_search_pipeline(
            org_id=req.org_id,
            query_embedding=query_vector,
            limit=req.limit,
            workspace_id=req.workspace_id,
            source_type=req.source_type,
        )
        results = await asyncio.to_thread(_vector_search_sync, pipeline)
    except Exception as exc:
        logger.warning("Atlas vector search unavailable (%s); falling back to keyword search", exc)
        mode = "keyword-fallback"
        try:
            results = await asyncio.to_thread(_keyword_search_sync, req)
        except Exception as db_exc:
            logger.error("Company Brain database unavailable during keyword search: %s", db_exc)
            raise HTTPException(status_code=503, detail="Knowledge store unavailable") from db_exc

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
        except Exception as exc:
            logger.warning("Company Brain synthesis failed: %s", exc)
            answer = None

    return {
        "mode": mode,
        "citations": results,
        "answer": answer,
        "provider": provider_used,
        "model": model_used,
    }
