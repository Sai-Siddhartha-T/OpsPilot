"""Health and readiness endpoints (HTTP 503 when degraded, live MongoDB ping)."""

import asyncio
from datetime import datetime, timezone
from fastapi import APIRouter
from fastapi.responses import JSONResponse
from app.config import GEMINI_ALLOWED_MODELS, get_secret, settings
from app.db import ping_mongo
from app.providers.gemini_sdk import GENAI_SDK_AVAILABLE

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "opspilot-ai-service",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/ready")
async def ready():
    providers = {
        "gemini": bool(get_secret(settings.gemini_api_key)),
        "openai": bool(get_secret(settings.openai_api_key)),
        "anthropic": bool(get_secret(settings.anthropic_api_key)),
        "ollama": bool((settings.ollama_base_url or "").strip()),
    }
    mongo_configured = bool(get_secret(settings.mongodb_uri))
    mongo_up = await asyncio.to_thread(ping_mongo, timeout_ms=2000) if mongo_configured else False
    is_ready = any(providers.values()) and (not mongo_configured or mongo_up)

    payload = {
        "status": "ready" if is_ready else "degraded",
        "service": "opspilot-ai-service",
        "defaultLlmProvider": settings.default_llm_provider,
        "defaultEmbeddingProvider": settings.default_embedding_provider,
        "defaultGeminiModel": settings.gemini_model,
        "ollamaDefaultModel": settings.ollama_model,
        "allowedGeminiModels": list(GEMINI_ALLOWED_MODELS),
        "geminiSdkAvailable": GENAI_SDK_AVAILABLE,
        "providersConfigured": providers,
        "mongodbConfigured": mongo_configured,
        "mongodbStatus": "up" if mongo_up else ("down" if mongo_configured else "not_configured"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    return JSONResponse(status_code=200 if is_ready else 503, content=payload)
