"""Health and readiness endpoints."""

from datetime import datetime, timezone
from fastapi import APIRouter
from app.config import settings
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
async def ready() -> dict:
    providers = {
        "gemini": bool(settings.gemini_api_key),
        "openai": bool(settings.openai_api_key),
        "anthropic": bool(settings.anthropic_api_key),
        "ollama": bool(settings.ollama_base_url),
    }
    return {
        "status": "ready" if any(providers.values()) else "degraded",
        "service": "opspilot-ai-service",
        "defaultLlmProvider": settings.default_llm_provider,
        "defaultEmbeddingProvider": settings.default_embedding_provider,
        "defaultGeminiModel": settings.gemini_model,
        "geminiSdkAvailable": GENAI_SDK_AVAILABLE,
        "providersConfigured": providers,
        "mongodbConfigured": bool(settings.mongodb_uri),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
