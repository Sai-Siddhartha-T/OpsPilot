"""Tenant-isolated Company Brain RAG storage backed by the shared MongoDB client pool."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any
from app.db import get_db

logger = logging.getLogger(__name__)

VECTOR_INDEX_NAME = "vector_index"
_index_ensured = False


def get_chunks_collection():
    global _index_ensured
    db = get_db(server_selection_timeout_ms=8000)
    if db is None:
        raise RuntimeError("MONGODB_URI is not configured")
    col = db["knowledge_chunks"]
    if not _index_ensured:
        try:
            col.create_index([("orgId", 1), ("docId", 1)])
            _index_ensured = True
        except Exception as exc:
            logger.warning("Failed to ensure knowledge_chunks compound index: %s", exc)
    return col


def build_vector_search_pipeline(
    org_id: str,
    query_embedding: list[float],
    limit: int = 6,
    workspace_id: str | None = None,
    source_type: str | None = None,
) -> list[dict[str, Any]]:
    """Build a strictly tenant-isolated MongoDB Atlas $vectorSearch aggregation pipeline."""
    if not org_id:
        raise ValueError("org_id is required for tenant-isolated vector search")

    filters: dict[str, Any] = {"orgId": org_id}
    if workspace_id:
        filters["workspaceId"] = workspace_id
    if source_type:
        filters["sourceType"] = source_type

    return [
        {
            "$vectorSearch": {
                "index": VECTOR_INDEX_NAME,
                "path": "embedding",
                "queryVector": query_embedding,
                "numCandidates": max(limit * 10, 50),
                "limit": limit,
                "filter": filters,
            }
        },
        {
            "$project": {
                "_id": 0,
                "docId": 1,
                "orgId": 1,
                "workspaceId": 1,
                "title": 1,
                "sourceType": 1,
                "sourceUrl": 1,
                "chunkIndex": 1,
                "content": 1,
                "score": {"$meta": "vectorSearchScore"},
            }
        },
    ]


def build_chunk_documents(
    *,
    org_id: str,
    doc_id: str,
    title: str,
    source_type: str,
    chunks: list[str],
    embeddings: list[list[float]],
    workspace_id: str | None = None,
    source_url: str | None = None,
) -> list[dict[str, Any]]:
    if not org_id:
        raise ValueError("org_id is required to build tenant-isolated chunk documents")
    now = datetime.now(timezone.utc)
    docs: list[dict[str, Any]] = []
    for idx, (content, vector) in enumerate(zip(chunks, embeddings, strict=True)):
        docs.append(
            {
                "orgId": org_id,
                "workspaceId": workspace_id,
                "docId": doc_id,
                "title": title,
                "sourceType": source_type,
                "sourceUrl": source_url,
                "chunkIndex": idx,
                "content": content,
                "embedding": vector,
                "updatedAt": now,
            }
        )
    return docs
