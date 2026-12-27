"""W3C Trace Context propagation & sanitized OpenTelemetry-compatible span records."""

from __future__ import annotations

import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any

# Strict lowercase hex W3C traceparent (`<version>-<traceId>-<parentSpanId>-<flags>`)
_HEX_2 = re.compile(r"^[0-9a-f]{2}$")
_HEX_16 = re.compile(r"^[0-9a-f]{16}$")
_HEX_32 = re.compile(r"^[0-9a-f]{32}$")
_ZERO_16 = "0" * 16
_ZERO_32 = "0" * 32

# Specific auth/credential key substrings (avoids dropping LLM metrics like totalTokens/promptTokens)
_SENSITIVE_KEY_TERMS = (
    "secret",
    "password",
    "passwd",
    "access_token",
    "auth_token",
    "api_token",
    "refresh_token",
    "id_token",
    "service_token",
    "bearer",
    "api_key",
    "apikey",
    "secretkey",
    "private_key",
    "credential",
    "authorization",
    "cookie",
    "x-service-token",
    "x-goog-api-key",
)

# Value-level secret detection (catches leaked keys even under benign attribute names)
_SENSITIVE_VALUE_PATTERNS = (
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]{16,}"),
)


def parse_traceparent(header: str | None) -> dict[str, str]:
    """Validates W3C traceparent strictly or generates a fresh root trace context."""
    if header:
        parts = header.strip().split("-")
        if len(parts) == 4:
            version, trace_id, parent_id, flags = parts
            if (
                _HEX_2.match(version)
                and version != "ff"
                and _HEX_32.match(trace_id)
                and trace_id != _ZERO_32
                and _HEX_16.match(parent_id)
                and parent_id != _ZERO_16
                and _HEX_2.match(flags)
            ):
                return {
                    "traceId": trace_id,
                    "parentSpanId": parent_id,
                    "flags": flags,
                }
    return {
        "traceId": secrets.token_hex(16),
        "parentSpanId": "",
        "flags": "01",
    }


def _is_sensitive_key(key: str) -> bool:
    norm = key.lower().replace("-", "_")
    # Normalize camelCase -> snake_case tokens for matching
    snake = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", key).lower().replace("-", "_")
    return any(term in norm or term in snake for term in _SENSITIVE_KEY_TERMS)


def _is_sensitive_value(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    return any(pat.search(value) for pat in _SENSITIVE_VALUE_PATTERNS)


def sanitize_attributes(value: Any) -> Any:
    """Recursively strips sensitive keys and secret-looking values from dicts/lists."""
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            if _is_sensitive_key(str(k)):
                continue
            if _is_sensitive_value(v):
                cleaned[k] = "[REDACTED]"
            else:
                cleaned[k] = sanitize_attributes(v)
        return cleaned
    if isinstance(value, list):
        return [
            "[REDACTED]" if _is_sensitive_value(item) else sanitize_attributes(item)
            for item in value
        ]
    return value


def make_span_record(
    name: str,
    *,
    trace_ctx: dict[str, str],
    started_at: float,
    status: str = "ok",
    attributes: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Creates a sanitized span record preserving safe LLM telemetry like totalTokens."""
    now_utc = datetime.now(timezone.utc)
    duration_ms = max(0, int((time.perf_counter() - started_at) * 1000))
    started_utc = now_utc - timedelta(milliseconds=duration_ms)
    span_id = secrets.token_hex(8)

    return {
        "traceId": trace_ctx.get("traceId"),
        "spanId": span_id,
        "parentSpanId": trace_ctx.get("parentSpanId") or None,
        "name": name,
        "status": status,
        "startedAt": started_utc.isoformat(),
        "endedAt": now_utc.isoformat(),
        "durationMs": duration_ms,
        "attributes": sanitize_attributes(attributes or {}),
    }
