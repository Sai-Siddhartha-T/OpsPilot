"""W3C Trace Context propagation & lightweight OpenTelemetry-compatible span records."""

from __future__ import annotations

import secrets
import time
from typing import Any


def parse_traceparent(header: str | None) -> dict[str, str]:
    """Extracts W3C traceparent (`00-<traceId>-<parentSpanId>-<flags>`) or generates a fresh root."""
    if header:
        parts = header.strip().split("-")
        if len(parts) == 4 and len(parts[1]) == 32 and len(parts[2]) == 16:
            return {
                "traceId": parts[1],
                "parentSpanId": parts[2],
                "flags": parts[3],
            }
    return {
        "traceId": secrets.token_hex(16),
        "parentSpanId": "",
        "flags": "01",
    }


def make_span_record(
    name: str,
    *,
    trace_ctx: dict[str, str],
    started_at: float,
    status: str = "ok",
    attributes: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Creates a sanitized span record (never store secrets, keys, or raw prompt tokens)."""
    duration_ms = max(0, int((time.perf_counter() - started_at) * 1000))
    span_id = secrets.token_hex(8)
    safe_attrs = {}
    for k, v in (attributes or {}).items():
        if any(bad in k.lower() for bad in ("secret", "token", "key", "password", "auth", "cookie")):
            continue
        safe_attrs[k] = v

    return {
        "traceId": trace_ctx.get("traceId"),
        "spanId": span_id,
        "parentSpanId": trace_ctx.get("parentSpanId") or None,
        "name": name,
        "status": status,
        "durationMs": duration_ms,
        "attributes": safe_attrs,
    }
