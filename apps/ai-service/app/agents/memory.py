"""Workspace-isolated episodic & procedural agent memory backed by MongoDB.

Features:
- Strict `(org_id, workspace_id)` isolation, provenance, TTL expiry, and reviewable deletion.
- Non-blocking async API (`astore_memory`, `aretrieve_memory`, `adelete_memory`) via
  `asyncio.to_thread()` so sync pymongo never stalls the FastAPI event loop.
- Semantic retrieval via MongoDB Atlas `$vectorSearch` when embeddings are available,
  with tag-filtering + recency fallback when offline or index is absent.
- Explicit warning logs on MongoDB errors (never silent `except Exception: pass`).
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from app.config import get_secret, settings
from app.db import get_db, ping_mongo

logger = logging.getLogger(__name__)

MEMORY_VECTOR_INDEX = "agent_memory_vector_index"

# In-memory fallback strictly keyed by (org_id, workspace_id)
_LOCAL_MEMORY: dict[tuple[str, str], list[dict[str, Any]]] = {}
_COLLECTION_CACHE = None


def _scope_key(org_id: str, workspace_id: str | None) -> tuple[str, str]:
    if not org_id:
        raise ValueError("org_id is required for workspace-isolated agent memory")
    return (org_id, workspace_id or "__default__")


def _get_mongo_collection():
    global _COLLECTION_CACHE
    if not get_secret(settings.mongodb_uri):
        return None
    if _COLLECTION_CACHE is not None:
        return _COLLECTION_CACHE
    try:
        if not ping_mongo(timeout_ms=2500):
            return None
        db = get_db(server_selection_timeout_ms=2500)
        if db is None:
            return None
        col = db["agent_memory"]
        col.create_index([("orgId", 1), ("workspaceId", 1), ("createdAt", -1)])
        col.create_index("expireAt", expireAfterSeconds=0)
        _COLLECTION_CACHE = col
        return col
    except Exception as exc:
        logger.warning("MongoDB agent_memory unavailable (%s); using local ring buffer", exc)
        return None


def _build_memory_vector_pipeline(
    *,
    org_id: str,
    workspace_key: str,
    query_embedding: list[float],
    limit: int,
    memory_type: str | None = None,
    tags: list[str] | None = None,
) -> list[dict[str, Any]]:
    filters: dict[str, Any] = {"orgId": org_id, "workspaceId": workspace_key}
    if memory_type:
        filters["memoryType"] = memory_type
    if tags:
        filters["tags"] = {"$in": tags}
    return [
        {
            "$vectorSearch": {
                "index": MEMORY_VECTOR_INDEX,
                "path": "embedding",
                "queryVector": query_embedding,
                "numCandidates": max(limit * 8, 32),
                "limit": limit,
                "filter": filters,
            }
        },
        {
            "$project": {
                "_id": 0,
                "expireAt": 0,
                "embedding": 0,
                "score": {"$meta": "vectorSearchScore"},
            }
        },
    ]


def store_memory(
    *,
    org_id: str,
    workspace_id: str | None,
    agent: str,
    summary: str,
    tags: list[str] | None = None,
    memory_type: str = "episodic",
    provenance: str | None = None,
    ttl_days: int = 30,
    embedding: list[float] | None = None,
    task_id: str | None = None,
    confidence: float | None = None,
) -> dict[str, Any]:
    key = _scope_key(org_id, workspace_id)
    now = datetime.now(timezone.utc)
    fingerprint = hashlib.sha256(" ".join(summary.lower().split()).encode("utf-8")).hexdigest()
    entry: dict[str, Any] = {
        "memoryId": f"mem_{uuid.uuid4().hex[:12]}",
        "orgId": org_id,
        "workspaceId": key[1],
        "agent": agent,
        "memoryType": memory_type if memory_type in ("episodic", "procedural") else "episodic",
        "summary": summary[:1000],
        "tags": tags or [],
        "provenance": provenance or f"agent:{agent}",
        "taskId": task_id,
        "confidence": max(0.0, min(1.0, confidence)) if confidence is not None else None,
        "fingerprint": fingerprint,
        "createdAt": now.isoformat(),
        "expireAt": now + timedelta(days=max(1, ttl_days)),
    }
    if embedding is not None:
        entry["embedding"] = embedding

    col = _get_mongo_collection()
    if col is not None:
        try:
            existing = col.find_one({"orgId": org_id, "workspaceId": key[1], "fingerprint": fingerprint})
            if existing:
                return {k: v for k, v in existing.items() if k not in ("_id", "expireAt", "embedding")}
            col.insert_one(dict(entry))
            entry.pop("expireAt", None)
            entry.pop("embedding", None)
            return entry
        except Exception as exc:
            logger.warning("Failed to persist agent memory to MongoDB: %s", exc)

    bucket = _LOCAL_MEMORY.setdefault(key, [])
    for existing in bucket:
        if existing.get("fingerprint") == fingerprint:
            return existing
    local_entry = {k: v for k, v in entry.items() if k not in ("expireAt", "embedding")}
    bucket.append(local_entry)
    if len(bucket) > 50:
        _LOCAL_MEMORY[key] = bucket[-50:]
    return local_entry


def retrieve_memory(
    *,
    org_id: str,
    workspace_id: str | None,
    limit: int = 5,
    memory_type: str | None = None,
    tags: list[str] | None = None,
    query_embedding: list[float] | None = None,
) -> list[dict[str, Any]]:
    key = _scope_key(org_id, workspace_id)
    col = _get_mongo_collection()
    if col is not None:
        # 1. Semantic Atlas Vector Search when query embedding is supplied
        if query_embedding:
            try:
                pipeline = _build_memory_vector_pipeline(
                    org_id=org_id,
                    workspace_key=key[1],
                    query_embedding=query_embedding,
                    limit=limit,
                    memory_type=memory_type,
                    tags=tags,
                )
                docs = list(col.aggregate(pipeline))
                if docs:
                    return docs
            except Exception as exc:
                logger.warning(
                    "Semantic agent memory search unavailable (%s); falling back to recency", exc
                )

        # 2. Tag-filtered recency fallback
        try:
            query: dict[str, Any] = {"orgId": org_id, "workspaceId": key[1]}
            if memory_type:
                query["memoryType"] = memory_type
            if tags:
                query["tags"] = {"$in": tags}
            return list(
                col.find(query, {"_id": 0, "expireAt": 0, "embedding": 0})
                .sort("createdAt", -1)
                .limit(limit)
            )
        except Exception as exc:
            logger.warning("MongoDB agent memory read failed (%s); using local fallback", exc)

    bucket = _LOCAL_MEMORY.get(key, [])
    if memory_type:
        bucket = [d for d in bucket if d.get("memoryType") == memory_type]
    if tags:
        tag_set = set(tags)
        bucket = [d for d in bucket if tag_set.intersection(d.get("tags") or [])]
    return list(reversed(bucket[-limit:]))


def delete_memory(*, org_id: str, workspace_id: str | None, memory_id: str) -> bool:
    key = _scope_key(org_id, workspace_id)
    col = _get_mongo_collection()
    if col is not None:
        try:
            res = col.delete_one({"orgId": org_id, "workspaceId": key[1], "memoryId": memory_id})
            return res.deleted_count > 0
        except Exception as exc:
            logger.warning("MongoDB agent memory delete failed: %s", exc)

    bucket = _LOCAL_MEMORY.get(key, [])
    before = len(bucket)
    _LOCAL_MEMORY[key] = [d for d in bucket if d.get("memoryId") != memory_id]
    return len(_LOCAL_MEMORY[key]) < before


async def _embed_memory_text(text: str) -> list[float] | None:
    provider = settings.agent_memory_embedding_provider
    if not provider or not text.strip():
        return None
    try:
        from app.providers.factory import get_embedding_provider

        vectors = await asyncio.wait_for(get_embedding_provider(provider).embed([text[:4000]]), timeout=20)
        return vectors[0] if vectors and vectors[0] else None
    except Exception as exc:
        logger.warning("Agent memory embedding unavailable (%s); using recency", type(exc).__name__)
        return None


async def astore_memory(**kwargs: Any) -> dict[str, Any]:
    if "embedding" not in kwargs:
        kwargs["embedding"] = await _embed_memory_text(str(kwargs.get("summary") or ""))
    return await asyncio.to_thread(store_memory, **kwargs)


async def aretrieve_memory(**kwargs: Any) -> list[dict[str, Any]]:
    query = kwargs.pop("query", None)
    if query and "query_embedding" not in kwargs:
        kwargs["query_embedding"] = await _embed_memory_text(str(query))
    return await asyncio.to_thread(retrieve_memory, **kwargs)


async def adelete_memory(**kwargs: Any) -> bool:
    return await asyncio.to_thread(delete_memory, **kwargs)


def clear_local_memory() -> None:
    _LOCAL_MEMORY.clear()
