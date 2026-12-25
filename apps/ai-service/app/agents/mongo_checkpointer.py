"""Durable LangGraph checkpointer backed by MongoDB (with MemorySaver fallback).

Uses `pymongo` (already installed) so interrupted LangGraph threads survive AI-service
restarts without adding an extra database service. Falls back cleanly to `MemorySaver`
when MONGODB_URI is not configured (e.g., offline unit tests).
"""

from __future__ import annotations

import base64
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Iterator, Optional, Sequence
from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import (
    BaseCheckpointSaver,
    ChannelVersions,
    Checkpoint,
    CheckpointMetadata,
    CheckpointTuple,
)
from langgraph.checkpoint.memory import MemorySaver
from app.config import settings


def _encode_bytes(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def _decode_bytes(text: str) -> bytes:
    return base64.b64decode(text.encode("ascii"))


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
        except Exception:
            # Mock/in-memory collections may not implement create_index
            pass

    def _serialize_typed(self, value: Any) -> dict[str, str]:
        type_tag, payload = self.serde.dumps_typed(value)
        return {"type": type_tag, "data": _encode_bytes(payload)}

    def _deserialize_typed(self, doc: dict[str, str]) -> Any:
        return self.serde.loads_typed((doc["type"], _decode_bytes(doc["data"])))

    def _doc_to_tuple(self, doc: dict[str, Any]) -> CheckpointTuple:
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

        query: dict[str, Any] = {"thread_id": thread_id, "checkpoint_ns": checkpoint_ns}
        if checkpoint_id:
            query["checkpoint_id"] = checkpoint_id
            doc = self._col.find_one(query)
        else:
            docs = list(self._col.find(query).sort("checkpoint_id", -1).limit(1))
            doc = docs[0] if docs else None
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
            yield self._doc_to_tuple(doc)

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
        encoded_writes = [
            {
                "task_id": task_id,
                "channel": channel,
                "value": self._serialize_typed(value),
            }
            for channel, value in writes
        ]
        self._col.update_one(
            {
                "thread_id": thread_id,
                "checkpoint_ns": checkpoint_ns,
                "checkpoint_id": checkpoint_id,
            },
            {"$push": {"writes": {"$each": encoded_writes}}},
            upsert=True,
        )

    # Async wrappers required by LangGraph `ainvoke` / `astream` / `aget_state`
    async def aget_tuple(self, config: RunnableConfig) -> Optional[CheckpointTuple]:
        return self.get_tuple(config)

    async def aput(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        return self.put(config, checkpoint, metadata, new_versions)

    async def aput_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        self.put_writes(config, writes, task_id, task_path)


def build_checkpointer(*, force_memory: bool = False) -> BaseCheckpointSaver:
    """Returns a durable MongoDB checkpointer when MONGODB_URI is configured, else MemorySaver."""
    if force_memory or not settings.mongodb_uri:
        return MemorySaver()
    try:
        from pymongo import MongoClient

        client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=3000)
        db = client[settings.mongodb_db_name]
        return MongoCheckpointer(db["langgraph_checkpoints"])
    except Exception:
        return MemorySaver()
