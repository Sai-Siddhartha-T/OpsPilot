"""Versioned SSE event normalizer for LangGraph streaming (contract v1)."""

from __future__ import annotations

import json
import uuid
from typing import Any

SSE_CONTRACT_VERSION = 1


def make_event(
    event_type: str,
    *,
    thread_id: str,
    run_id: str,
    message_id: str,
    data: dict[str, Any] | None = None,
    event_id: str | None = None,
) -> dict[str, Any]:
    return {
        "version": SSE_CONTRACT_VERSION,
        "eventId": event_id or f"evt_{uuid.uuid4().hex[:12]}",
        "type": event_type,
        "threadId": thread_id,
        "runId": run_id,
        "messageId": message_id,
        "data": data or {},
    }


def format_sse_frame(event: dict[str, Any]) -> str:
    """Formats a normalized event dictionary as a standard SSE frame."""
    event_type = str(event.get("type") or "message")
    event_id = event.get("eventId")
    payload = json.dumps(event, ensure_ascii=False)
    lines: list[str] = []
    if event_id:
        lines.append(f"id: {event_id}")
    lines.append(f"event: {event_type}")
    lines.append(f"data: {payload}")
    return "\n".join(lines) + "\n\n"


def format_heartbeat() -> str:
    """SSE comment line keeping long-running HTTP connections alive."""
    return ": ping\n\n"
