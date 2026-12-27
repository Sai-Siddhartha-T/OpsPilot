"""OpsPilot AI Service entrypoint (modular routers + pooled HTTP lifespan)."""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from app.deps import verify_internal_token  # noqa: F401 (backwards-compatible re-export)
from app.providers.factory import close_http_client, init_http_client
from app.routes import agents, brain, coder, health, ml, voice


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_http_client()
    try:
        yield
    finally:
        await close_http_client()


app = FastAPI(
    title="OpsPilot AI Service",
    version="0.3.0",
    description=(
        "Dedicated FastAPI service for LangGraph multi-agent orchestration, "
        "provider-independent streaming LLMs, semantic memory, Company Brain RAG, "
        "predictive ML, and Gemini Live voice."
    ),
    lifespan=lifespan,
)

app.include_router(health.router)
app.include_router(voice.router)
app.include_router(agents.router)
app.include_router(brain.router)
app.include_router(coder.router)
app.include_router(ml.router)
