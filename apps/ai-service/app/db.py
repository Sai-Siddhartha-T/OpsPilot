"""Single shared MongoDB client pool for OpsPilot AI Service.

Consolidates RAG store, agent memory, LangGraph checkpoints, and readiness pings
onto one connection-pooled `MongoClient` closed cleanly during FastAPI lifespan shutdown.
"""

from __future__ import annotations

import logging
from typing import Any
from pymongo import MongoClient
from app.config import get_secret, settings

logger = logging.getLogger(__name__)

_client: MongoClient | None = None
_client_uri: str | None = None


def get_mongo_client(*, server_selection_timeout_ms: int = 3000) -> MongoClient | None:
    """Returns the shared pooled MongoClient when MONGODB_URI is configured."""
    global _client, _client_uri
    uri = get_secret(settings.mongodb_uri).strip()
    if not uri:
        return None
    if _client is not None and _client_uri == uri:
        return _client
    if _client is not None:
        close_mongo_client()
    _client = MongoClient(uri, serverSelectionTimeoutMS=server_selection_timeout_ms)
    _client_uri = uri
    return _client


def get_db(*, server_selection_timeout_ms: int = 3000) -> Any | None:
    client = get_mongo_client(server_selection_timeout_ms=server_selection_timeout_ms)
    if client is None:
        return None
    return client[settings.mongodb_db_name]


def ping_mongo(*, timeout_ms: int = 3000) -> bool:
    """Actively pings MongoDB (pymongo connects lazily otherwise)."""
    client = get_mongo_client(server_selection_timeout_ms=timeout_ms)
    if client is None:
        return False
    try:
        client.admin.command("ping")
        return True
    except Exception as exc:
        logger.warning("MongoDB ping failed: %s", exc)
        return False


def close_mongo_client() -> None:
    """Gracefully closes the shared MongoClient on shutdown."""
    global _client, _client_uri
    if _client is not None:
        try:
            _client.close()
        except Exception as exc:
            logger.debug("Error closing MongoClient: %s", exc)
    _client = None
    _client_uri = None
