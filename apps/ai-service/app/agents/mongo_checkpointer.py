"""LangGraph checkpointer backed by MongoDB with an explicit fallback policy.

Features:
- Non-blocking async wrappers via `asyncio.to_thread()` so sync pymongo never blocks
  the FastAPI event loop.
- Eager startup connectivity probe in `build_checkpointer()`; production can
  require MongoDB and fail closed while development may explicitly use `MemorySaver()`.
- Safe `put_writes()` upsert with `$setOnInsert` setting `createdAt` + `expireAt`
  (no TTL-less skeleton documents) and defensive `_doc_to_tuple()` guard.
- Native `bson.Binary` storage for checkpoint & write payloads (~33% smaller than
  base64), with backwards-compatible decoding for legacy base64 string documents.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, AsyncIterator, Iterator, Optional, Sequence
from bson import Binary
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import (
    BaseCheckpointSaver,
    ChannelVersions,
    Checkpoint,
    CheckpointMetadata,
    CheckpointTuple,
)
from langgraph.checkpoint.memory import MemorySaver
from app.config import get_secret, settings
from app.db import get_db, ping_mongo

logger = logging.getLogger(__name__)


def _encode_bytes(data: bytes) -> Binary:
    return Binary(data)


def _decode_bytes(raw: Any) -> bytes:
    if isinstance(raw, (bytes, bytearray, Binary)):
        return bytes(raw)
    if isinstance(raw, str):
        # Legacy base64 string backwards compatibility
        return base64.b64decode(raw.encode("ascii"))
    raise TypeError(f"Unsupported serialized checkpoint payload type: {type(raw).__name__}")


class MongoCheckpointer(BaseCheckpointSaver):
    """Lightweight MongoDB BaseCheckpointSaver keyed by (thread_id, checkpoint_ns, checkpoint_id)."""

    def __init__(self, collection: Any, *, ttl_days: int = 14):
        super().__init__()
        self._col = collection
        self._ttl_days = ttl_days
        try:
            self._col.create_index(
                [("thread_id", 1), ("checkpoint_ns", 1), ("checkpoint_id", -1)],
                unique=True,
            )
            self._col.create_index("expireAt", expireAfterSeconds=0)
        except Exception as exc:
            # Mock/in-memory collections may not implement create_index
            logger.debug("Checkpointer index setup skipped: %s", exc)

    def _serialize_typed(self, value: Any) -> dict[str, Any]:
        type_tag, payload = self.serde.dumps_typed(value)
        return {"type": type_tag, "data": _encode_bytes(payload)}

    def _deserialize_typed(self, doc: dict[str, Any]) -> Any:
        return self.serde.loads_typed((doc["type"], _decode_bytes(doc["data"])))

    def _doc_to_tuple(self, doc: dict[str, Any]) -> Optional[CheckpointTuple]:
        if not doc or "checkpoint" not in doc or doc["checkpoint"] is None:
            return None
        config: RunnableConfig = {
            "configurable": {
                "thread_id": doc["thread_id"],
                "checkpoint_ns": doc.get("checkpoint_ns", ""),
                "checkpoint_id": doc["checkpoint_id"],
            }
        }
        parent_config: Optional[RunnableConfig] = None
        if doc.get("parent_checkpoint_id"):
            parent_config = {
                "configurable": {
                    "thread_id": doc["thread_id"],
                    "checkpoint_ns": doc.get("checkpoint_ns", ""),
                    "checkpoint_id": doc["parent_checkpoint_id"],
                }
            }
        pending_writes = [
            (
                w["task_id"],
                w["channel"],
                self._deserialize_typed(w["value"]),
            )
            for w in doc.get("writes", [])
        ]
        return CheckpointTuple(
            config=config,
            checkpoint=self._deserialize_typed(doc["checkpoint"]),
            metadata=json.loads(doc.get("metadata_json", "{}")),
            parent_config=parent_config,
            pending_writes=pending_writes,
        )

    def get_tuple(self, config: RunnableConfig) -> Optional[CheckpointTuple]:
        cfg = config.get("configurable", {})
        thread_id = cfg.get("thread_id")
        checkpoint_ns = cfg.get("checkpoint_ns", "")
        checkpoint_id = cfg.get("checkpoint_id")
        if not thread_id:
            return None

        query: dict[str, Any] = {
            "thread_id": thread_id,
            "checkpoint_ns": checkpoint_ns,
        }
        if checkpoint_id:
            query["checkpoint_id"] = checkpoint_id
            doc = self._col.find_one(query)
        else:
            docs = list(self._col.find(query).sort("checkpoint_id", -1))
            doc = next((d for d in docs if d.get("checkpoint") is not None), None)
        return self._doc_to_tuple(doc) if doc else None

    def list(
        self,
        config: Optional[RunnableConfig],
        *,
        filter: Optional[dict[str, Any]] = None,
        before: Optional[RunnableConfig] = None,
        limit: Optional[int] = None,
    ) -> Iterator[CheckpointTuple]:
        query: dict[str, Any] = {}
        if config:
            cfg = config.get("configurable", {})
            if cfg.get("thread_id"):
                query["thread_id"] = cfg["thread_id"]
            if "checkpoint_ns" in cfg:
                query["checkpoint_ns"] = cfg["checkpoint_ns"]
        if before:
            before_id = before.get("configurable", {}).get("checkpoint_id")
            if before_id:
                query["checkpoint_id"] = {"$lt": before_id}

        cursor = self._col.find(query).sort("checkpoint_id", -1)
        if limit is not None:
            cursor = cursor.limit(limit)
        for doc in cursor:
            if filter:
                meta = json.loads(doc.get("metadata_json", "{}"))
                if any(meta.get(k) != v for k, v in filter.items()):
                    continue
            tup = self._doc_to_tuple(doc)
            if tup is not None:
                yield tup

    def put(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        cfg = config.get("configurable", {})
        thread_id = cfg["thread_id"]
        checkpoint_ns = cfg.get("checkpoint_ns", "")
        checkpoint_id = checkpoint["id"]
        parent_checkpoint_id = cfg.get("checkpoint_id")
        now = datetime.now(timezone.utc)

        doc = {
            "thread_id": thread_id,
            "checkpoint_ns": checkpoint_ns,
            "checkpoint_id": checkpoint_id,
            "parent_checkpoint_id": parent_checkpoint_id,
            "checkpoint": self._serialize_typed(checkpoint),
            "metadata_json": json.dumps(metadata or {}, default=str),
            "createdAt": now,
            "expireAt": now + timedelta(days=self._ttl_days),
        }
        self._col.update_one(
            {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint_id,
            },
            {"$set": doc, "$setOnInsert": {"writes": []}},
            upsert=True,
        )
        return {
            "configurable": {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint_id,
            }
        }

    def put_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        cfg = config.get("configurable", {})
        thread_id = cfg["thread_id"]
        checkpoint_ns = cfg.get("checkpoint_ns", "")
        checkpoint_id = cfg.get("checkpoint_id")
        if not checkpoint_id:
            return
        now = datetime.now(timezone.utc)
        encoded_writes = [
            {
                "task_id": task_id,
                "channel": channel,
                "value": self._serialize_typed(value),
            }
            for channel, value in writes
        ]
        # Ensure any early intermediate write document still carries valid TTL timestamps
        self._col.update_one(
            {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint_id,
            },
            {
                "$push": {"writes": {"$each": encoded_writes}},
                "$setOnInsert": {
                    "createdAt": now,
                    "expireAt": now + timedelta(days=self._ttl_days),
                },
            },
            upsert=True,
        )

    # Non-blocking async wrappers required by LangGraph `ainvoke` / `astream` / `aget_state`
    async def aget_tuple(self, config: RunnableConfig) -> Optional[CheckpointTuple]:
        return await asyncio.to_thread(self.get_tuple, config)

    async def alist(
        self,
        config: Optional[RunnableConfig],
        *,
        filter: Optional[dict[str, Any]] = None,
        before: Optional[RunnableConfig] = None,
        limit: Optional[int] = None,
    ) -> AsyncIterator[CheckpointTuple]:
        items = await asyncio.to_thread(
            lambda: list(self.list(config, filter=filter, before=before, limit=limit))
        )
        for item in items:
            yield item

    async def aput(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        return await asyncio.to_thread(self.put, config, checkpoint, metadata, new_versions)

    async def aput_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        await asyncio.to_thread(self.put_writes, config, writes, task_id, task_path)


def build_checkpointer(*, force_memory: bool = False) -> BaseCheckpointSaver:
    """Build the configured checkpoint backend and never hide a production durability failure."""
    if force_memory:
        return MemorySaver()
    mode = getattr(settings, "agent_checkpoint_mode", None)
    if mode not in {"require_mongodb", "allow_memory_fallback"}:
        env_name = str(getattr(settings, "ai_service_env", "development")).lower()
        mode = "require_mongodb" if env_name == "production" else "allow_memory_fallback"
    if not get_secret(settings.mongodb_uri):
        if mode == "require_mongodb":
            raise RuntimeError("MongoDB checkpointing is required but MONGODB_URI is not configured")
        return MemorySaver()
    try:
        mongo_up = ping_mongo(timeout_ms=3000)
    except Exception as exc:
        if mode == "require_mongodb":
            raise RuntimeError("MongoDB checkpoint initialization failed while durable checkpoints are required") from exc
        logger.warning("MongoDB checkpointer ping failed (%s); falling back to MemorySaver", exc)
        return MemorySaver()
    if not mongo_up:
        if mode == "require_mongodb":
            raise RuntimeError("MongoDB checkpointing is required but MongoDB is unavailable")
        logger.warning("MongoDB checkpointer ping failed; falling back to MemorySaver")
        return MemorySaver()

    try:
        db = get_db(server_selection_timeout_ms=3000)
        if db is None:
            if mode == "require_mongodb":
                raise RuntimeError("MongoDB checkpointing is required but the database client is unavailable")
            return MemorySaver()
        return MongoCheckpointer(db["langgraph_checkpoints"])
    except Exception as exc:
        if mode == "require_mongodb":
            raise RuntimeError("MongoDB checkpoint initialization failed while durable checkpoints are required") from exc
        logger.warning(
            "MongoDB checkpointer unavailable (%s); falling back to MemorySaver", exc
        )
        return MemorySaver()
