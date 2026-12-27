"""OpsPilot AI Service entrypoint (modular routers, tracing middleware, pooled HTTP & Mongo lifespan)."""

from contextlib import asynccontextmanager
import logging
import time
from fastapi import FastAPI, Request
from app.config import settings
from app.db import close_mongo_client
from app.deps import verify_internal_token  # noqa: F401 (backwards-compatible re-export)
from app.observability.tracing import make_span_record, parse_traceparent
from app.providers.factory import close_http_client, init_http_client
from app.routes import agents, brain, coder, health, ml, voice

logger = logging.getLogger(__name__)
_IS_PROD = settings.ai_service_env.lower() == "production"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_http_client()
    try:
        yield
    finally:
        await close_http_client()
        close_mongo_client()


app = FastAPI(
    title="OpsPilot AI Service",
    version="0.3.0",
    description=(
        "Dedicated FastAPI service for LangGraph multi-agent orchestration, "
        "provider-independent streaming LLMs, semantic memory, Company Brain RAG, "
        "predictive ML, and Gemini Live voice."
    ),
    docs_url=None if _IS_PROD else "/docs",
    redoc_url=None if _IS_PROD else "/redoc",
    openapi_url=None if _IS_PROD else "/openapi.json",
    lifespan=lifespan,
)


@app.middleware("http")
async def request_tracing_middleware(request: Request, call_next):
    trace_ctx = parse_traceparent(request.headers.get("traceparent"))
    started = time.perf_counter()
    status_label = "ok"
    try:
        response = await call_next(request)
        if response.status_code >= 500:
            status_label = "error"
        response.headers["x-trace-id"] = trace_ctx["traceId"]
        span = make_span_record(
            f"http {request.method} {request.url.path}",
            trace_ctx=trace_ctx,
            started_at=started,
            status=status_label,
            attributes={"httpStatus": response.status_code, "method": request.method, "path": request.url.path},
        )
        logger.debug("trace_span=%s", span)
        return response
    except Exception:
        span = make_span_record(
            f"http {request.method} {request.url.path}",
            trace_ctx=trace_ctx,
            started_at=started,
            status="error",
            attributes={"method": request.method, "path": request.url.path},
        )
        logger.debug("trace_span=%s", span)
        raise


app.include_router(health.router)
app.include_router(voice.router)
app.include_router(agents.router)
app.include_router(brain.router)
app.include_router(coder.router)
app.include_router(ml.router)
