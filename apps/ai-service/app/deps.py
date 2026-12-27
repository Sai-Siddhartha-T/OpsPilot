"""Shared FastAPI dependencies for internal service authentication."""

from __future__ import annotations

import hmac
from fastapi import Header, HTTPException
from app.config import get_secret, settings


def verify_internal_token(x_service_token: str | None = Header(default=None)) -> None:
    """Constant-time verification of the internal API->AI service token."""
    expected = get_secret(settings.ai_service_token).encode("utf-8")
    provided = (x_service_token or "").encode("utf-8")
    if not provided or not expected or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Invalid internal service token")
