"""Gemini Live ephemeral voice token provisioning route."""

import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.config import settings
from app.deps import verify_internal_token
from app.prompts.voice import SERVER_VOICE_SYSTEM_INSTRUCTION, VOICE_FUNCTION_DECLARATIONS

router = APIRouter(prefix="/v1/voice", tags=["voice"])


class VoiceTokenRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    workspace_id: str | None = None
    user_id: str | None = None


@router.post("/token", dependencies=[Depends(verify_internal_token)])
async def create_voice_token(req: VoiceTokenRequest) -> dict:
    """Issues a short-lived constrained ephemeral Gemini Live token via google-genai auth_tokens (v1beta)."""
    raw_model = (settings.gemini_live_model or "").strip()
    if not settings.gemini_api_key:
        raise HTTPException(status_code=503, detail="GEMINI_API_KEY is not configured")
    if not raw_model:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_LIVE_MODEL is not configured. Set a Live-capable model in .env.",
        )

    normalized_model = raw_model if raw_model.startswith("models/") else f"models/{raw_model}"
    session_id = f"voice_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc)
    new_session_expires_at = (now + timedelta(seconds=60)).isoformat()
    expires_at = (now + timedelta(minutes=10)).isoformat()

    try:
        from google import genai

        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options={"api_version": "v1beta"},
        )
        tok = client.auth_tokens.create(
            config={
                "uses": 1,
                "new_session_expire_time": new_session_expires_at,
                "expire_time": expires_at,
                "live_connect_constraints": {
                    "model": normalized_model,
                    "config": {
                        "response_modalities": ["AUDIO"],
                        "system_instruction": SERVER_VOICE_SYSTEM_INSTRUCTION,
                        "tools": [{"function_declarations": VOICE_FUNCTION_DECLARATIONS}],
                    },
                },
            }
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
            "tools": [{"functionDeclarations": VOICE_FUNCTION_DECLARATIONS}],
            "audioFormat": {
                "sampleRate": 16000,
                "inputSampleRate": 16000,
                "outputSampleRate": 24000,
                "channels": 1,
                "encoding": "pcm16",
            },
        }
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to issue Gemini Live ephemeral token: {str(exc)[:180]}",
        ) from exc
