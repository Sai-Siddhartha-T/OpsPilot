"""Workspace-isolated episodic & procedural agent memory backed by MongoDB.

Falls back cleanly to bounded in-memory ring buffer when MONGODB_URI is unset
(offline unit tests). Enforces strict `(org_id, workspace_id)` isolation, provenance,
expiry (`expireAt` TTL), and reviewable deletion.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from app.config import settings

# In-memory fallback strictly keyed by (org_id, workspace_id)
_LOCAL_MEMORY: dict[tuple[str, str], list[dict[str, Any]]] = {}
_COLLECTION_CACHE = None


def _scope_key(org_id: str, workspace_id: str | None) -> tuple[str, str]:
    if not org_id:
        raise ValueError("org_id is required for workspace-isolated agent memory")
    return (org_id, workspace_id or "__default__")


def _get_mongo_collection():
    global _COLLECTION_CACHE
    if not settings.mongodb_uri:
        return None
    if _COLLECTION_CACHE is not None:
        return _COLLECTION_CACHE
    try:
        from pymongo import MongoClient

        client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=2500)
        col = client[settings.mongodb_db_name]["agent_memory"]
        col.create_index([("orgId", 1), ("workspaceId", 1), ("createdAt", -1)])
        col.create_index("expireAt", expireAfterSeconds=0)
        _COLLECTION_CACHE = col
        return col
    except Exception:
        return None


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
) -> dict[str, Any]:
    key = _scope_key(org_id, workspace_id)
    now = datetime.now(timezone.utc)
    entry = {
        "memoryId": f"mem_{uuid.uuid4().hex[:12]}",
        "orgId": org_id,
        "workspaceId": key[1],
        "agent": agent,
        "memoryType": memory_type if memory_type in ("episodic", "procedural") else "episodic",
        "summary": summary[:1000],
        "tags": tags or [],
        "provenance": provenance or f"agent:{agent}",
        "createdAt": now.isoformat(),
        "expireAt": now + timedelta(days=max(1, ttl_days)),
    }

    col = _get_mongo_collection()
    if col is not None:
        try:
            col.insert_one(dict(entry))
            entry.pop("expireAt", None)
            return entry
        except Exception:
            pass

    bucket = _LOCAL_MEMORY.setdefault(key, [])
    local_entry = {**entry}
    local_entry.pop("expireAt", None)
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
) -> list[dict[str, Any]]:
    key = _scope_key(org_id, workspace_id)
    col = _get_mongo_collection()
    if col is not None:
        try:
            query: dict[str, Any] = {"orgId": org_id, "workspaceId": key[1]}
            if memory_type:
                query["memoryType"] = memory_type
            docs = list(
                col.find(query, {"_id": 0, "expireAt": 0})
                .sort("createdAt", -1)
                .limit(limit)
            )
            return docs
        except Exception:
            pass

    bucket = _LOCAL_MEMORY.get(key, [])
    if memory_type:
        bucket = [d for d in bucket if d.get("memoryType") == memory_type]
    return list(reversed(bucket[-limit:]))


def delete_memory(*, org_id: str, workspace_id: str | None, memory_id: str) -> bool:
    key = _scope_key(org_id, workspace_id)
    col = _get_mongo_collection()
    if col is not None:
        try:
            res = col.delete_one({"orgId": org_id, "workspaceId": key[1], "memoryId": memory_id})
            return res.deleted_count > 0
        except Exception:
            pass

    bucket = _LOCAL_MEMORY.get(key, [])
    before = len(bucket)
    _LOCAL_MEMORY[key] = [d for d in bucket if d.get("memoryId") != memory_id]
    return len(_LOCAL_MEMORY[key]) < before


def clear_local_memory() -> None:
    _LOCAL_MEMORY.clear()
