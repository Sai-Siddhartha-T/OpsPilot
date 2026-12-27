"""Gemini Live ephemeral voice token provisioning route (non-blocking, pooled client, safe errors)."""

import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.config import get_secret, settings
from app.deps import verify_internal_token
from app.prompts.voice import (
    DIRECT_ACTION_TOOL_NAMES,
    PROPOSED_ACTION_TOOL_NAMES,
    READ_TOOL_NAMES,
    SERVER_VOICE_SYSTEM_INSTRUCTION,
    build_voice_function_declarations,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/v1/voice", tags=["voice"])

_VOICE_CLIENT_CACHE: dict[str, object] = {}


def _get_voice_client(api_key: str):
    client = _VOICE_CLIENT_CACHE.get(api_key)
    if client is None:
        from google import genai

        client = genai.Client(
            api_key=api_key,
            http_options={"api_version": "v1beta"},
        )
        _VOICE_CLIENT_CACHE[api_key] = client
    return client


class VoiceTokenRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    workspace_id: str | None = None
    user_id: str | None = None
    tool_names: list[str] = Field(default_factory=lambda: [
        *READ_TOOL_NAMES,
        *DIRECT_ACTION_TOOL_NAMES,
        *PROPOSED_ACTION_TOOL_NAMES,
        "nav.open_route",
        "github.list_repositories",
        "github.get_repo_readme",
        "coder.launch_session",
    ])


@router.post("/token", dependencies=[Depends(verify_internal_token)])
async def create_voice_token(req: VoiceTokenRequest) -> dict:
    """Issues a short-lived constrained ephemeral Gemini Live token via google-genai auth_tokens (v1beta)."""
    api_key = get_secret(settings.gemini_api_key)
    raw_model = (settings.gemini_live_model or "").strip()
    if not api_key:
        raise HTTPException(status_code=503, detail="GEMINI_API_KEY is not configured")
    if not raw_model:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_LIVE_MODEL is not configured. Set a Live-capable model in .env.",
        )

    normalized_model = raw_model if raw_model.startswith("models/") else f"models/{raw_model}"
    session_id = f"voice_{uuid.uuid4().hex[:12]}"
    voice_tools = build_voice_function_declarations(req.tool_names)
    now = datetime.now(timezone.utc)
    new_session_expires_at = (now + timedelta(seconds=60)).isoformat()
    expires_at = (now + timedelta(minutes=10)).isoformat()

    logger.info(
        "Minting Gemini Live ephemeral token session_id=%s org_id=%s workspace_id=%s user_id=%s",
        session_id,
        req.org_id,
        req.workspace_id,
        req.user_id,
    )

    try:
        client = _get_voice_client(api_key)
        tok = await asyncio.to_thread(
            client.auth_tokens.create,
            config={
                "uses": 1,
                "new_session_expire_time": new_session_expires_at,
                "expire_time": expires_at,
                "live_connect_constraints": {
                    "model": normalized_model,
                    "config": {
                        "response_modalities": ["AUDIO"],
                        "system_instruction": SERVER_VOICE_SYSTEM_INSTRUCTION,
                        "tools": [{"function_declarations": voice_tools}],
                    },
                },
            },
        )
        token_name = getattr(tok, "name", None) or str(tok)
        return {
            "sessionId": session_id,
            "token": token_name,
            "model": normalized_model,
            "expiresAt": expires_at,
            "newSessionExpiresAt": new_session_expires_at,
            "responseModalities": ["AUDIO"],
            "systemInstruction": SERVER_VOICE_SYSTEM_INSTRUCTION,
            "tools": [{"functionDeclarations": voice_tools}],
            "audioFormat": {
                "sampleRate": 16000,
                "inputSampleRate": 16000,
                "outputSampleRate": 24000,
                "channels": 1,
                "encoding": "pcm16",
            },
        }
    except Exception as exc:
        logger.error("Failed to issue Gemini Live token for session %s: %s", session_id, exc)
        raise HTTPException(
            status_code=502,
            detail="Failed to issue Gemini Live ephemeral token",
        ) from exc
