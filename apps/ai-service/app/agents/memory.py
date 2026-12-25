from datetime import datetime, timezone
from typing import Any

# In-memory fallback strictly keyed by (org_id, workspace_id) when MongoDB is unreachable.
_LOCAL_MEMORY: dict[tuple[str, str], list[dict[str, Any]]] = {}


def _scope_key(org_id: str, workspace_id: str | None) -> tuple[str, str]:
    if not org_id:
        raise ValueError("org_id is required for workspace-isolated agent memory")
    return (org_id, workspace_id or "__default__")


def store_memory(
    *,
    org_id: str,
    workspace_id: str | None,
    agent: str,
    summary: str,
    tags: list[str] | None = None,
) -> dict[str, Any]:
    key = _scope_key(org_id, workspace_id)
    entry = {
        "orgId": org_id,
        "workspaceId": key[1],
        "agent": agent,
        "summary": summary[:1000],
        "tags": tags or [],
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    bucket = _LOCAL_MEMORY.setdefault(key, [])
    bucket.append(entry)
    # Cap per-workspace ring buffer to keep memory bounded
    if len(bucket) > 50:
        _LOCAL_MEMORY[key] = bucket[-50:]
    return entry


def retrieve_memory(
    *,
    org_id: str,
    workspace_id: str | None,
    limit: int = 5,
) -> list[dict[str, Any]]:
    key = _scope_key(org_id, workspace_id)
    bucket = _LOCAL_MEMORY.get(key, [])
    return list(reversed(bucket[-limit:]))


def clear_local_memory() -> None:
    _LOCAL_MEMORY.clear()
