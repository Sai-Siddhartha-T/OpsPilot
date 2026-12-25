from datetime import datetime, timezone
from typing import Any
from pymongo import MongoClient
from app.config import settings

VECTOR_INDEX_NAME = "vector_index"

_client: MongoClient | None = None


def get_chunks_collection():
    global _client
    if not settings.mongodb_uri:
        raise RuntimeError("MONGODB_URI is not configured")
    if _client is None:
        _client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=8000)
    db = _client[settings.mongodb_db_name]
    return db["knowledge_chunks"]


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
    now = datetime.now(timezone.utc)
    docs: list[dict[str, Any]] = []
    for idx, (content, vector) in enumerate(zip(chunks, embeddings)):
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
