from datetime import datetime, timezone
from fastapi import FastAPI
from app.config import settings

app = FastAPI(
    title="OpsPilot AI Service",
    version="0.1.0",
    description="Dedicated FastAPI service for LangGraph multi-agent orchestration, provider-independent LLMs, and Company Brain RAG.",
)


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "opspilot-ai-service",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/ready")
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
        "providersConfigured": providers,
        "mongodbConfigured": bool(settings.mongodb_uri),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
