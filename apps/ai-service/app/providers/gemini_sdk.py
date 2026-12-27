import asyncio
import json
import random
from typing import Any, AsyncIterator, Awaitable, Callable, TypeVar
from pydantic import BaseModel
from app.config import settings

try:
    from google import genai
    from google.genai import errors as genai_errors
    from google.genai import types
    GENAI_SDK_AVAILABLE = True
except ImportError:
    genai = None
    genai_errors = None
    types = None
    GENAI_SDK_AVAILABLE = False

T = TypeVar("T")


def _extract_usage(response: Any) -> dict[str, Any]:
    usage_meta = getattr(response, "usage_metadata", None)
    if usage_meta is None:
        return {}
    return {
        "promptTokenCount": getattr(usage_meta, "prompt_token_count", None),
        "candidatesTokenCount": getattr(usage_meta, "candidates_token_count", None),
        "totalTokenCount": getattr(usage_meta, "total_token_count", None),
    }


def _is_transient_error(exc: Exception) -> bool:
    if isinstance(exc, (TimeoutError, asyncio.TimeoutError, ConnectionError)):
        return True
    if genai_errors is not None and isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        return code == 429 or (isinstance(code, int) and code >= 500)
    return False


def _is_model_unavailable_error(exc: Exception) -> bool:
    if genai_errors is not None and isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        return code == 404
    msg = str(exc)
    return "404" in msg and "NOT_FOUND" in msg


def _candidate_models(requested: str | None, default_model: str) -> list[str]:
    """Builds deduplicated ordered model candidates restricted to Gemini 3 / 4 Hydrogen."""
    fallbacks = getattr(settings, "gemini_fallback_models", ()) or ()
    candidates: list[str] = []
    for raw in (requested, default_model, *fallbacks):
        name = (raw or "").strip()
        if not name or name in candidates:
            continue
        if name.startswith("models/"):
            name = name[len("models/") :]
        # Block retired gemini-2.x / gemini-1.x models from ever being invoked
        if not (name.startswith("gemini-3") or name == "gemini-4-hydrogen"):
            continue
        candidates.append(name)
    return candidates or [fallbacks[0] if fallbacks else "gemini-3.5-flash-lite"]


async def _with_retries(fn: Callable[[], Awaitable[T]], max_attempts: int = 3) -> T:
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return await fn()
        except Exception as exc:
            last_exc = exc
            if not _is_transient_error(exc) or attempt >= max_attempts:
                raise
            # Exponential backoff with jitter
            delay = 0.5 * (2 ** (attempt - 1)) + random.uniform(0.0, 0.25)
            await asyncio.sleep(delay)
    assert last_exc is not None
    raise last_exc


class GeminiSDKClient:
    """Thin async-compatible wrapper around the official google-genai SDK."""

    default_embed_model = "gemini-embedding-001"

    def __init__(self, api_key: str, timeout_ms: int = 20_000):
        if not GENAI_SDK_AVAILABLE:
            raise RuntimeError("google-genai SDK is not installed")
        self.api_key = api_key
        self.default_model = settings.gemini_model
        self._client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=timeout_ms),
        )

    async def _call_with_model_fallback(
        self,
        model: str | None,
        fn: Callable[[str], Awaitable[T]],
    ) -> tuple[str, T]:
        candidates = _candidate_models(model, self.default_model)
        last_exc: Exception | None = None
        for idx, candidate in enumerate(candidates):
            try:
                # Single fast attempt per candidate when other models exist to fall back to
                attempts = 1 if idx < len(candidates) - 1 else 2
                res = await _with_retries(lambda m=candidate: fn(m), max_attempts=attempts)
                return candidate, res
            except Exception as exc:
                last_exc = exc
                should_fallback = (
                    _is_model_unavailable_error(exc) or _is_transient_error(exc)
                )
                if not should_fallback or idx == len(candidates) - 1:
                    raise
        assert last_exc is not None
        raise last_exc

    async def generate(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> dict[str, Any]:
        config = types.GenerateContentConfig(temperature=temperature)
        if system:
            config.system_instruction = system

        selected, response = await self._call_with_model_fallback(
            model,
            lambda m: self._client.aio.models.generate_content(
                model=m,
                contents=prompt,
                config=config,
            ),
        )
        return {
            "text": response.text or "",
            "provider": "gemini",
            "model": selected,
            "usage": _extract_usage(response),
            "sdk": "google-genai",
        }

    async def stream(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        """Yields real token chunks from Gemini's async streaming API with model fallback."""
        config = types.GenerateContentConfig(temperature=temperature)
        if system:
            config.system_instruction = system

        _, response_stream = await self._call_with_model_fallback(
            model,
            lambda m: self._client.aio.models.generate_content_stream(
                model=m,
                contents=prompt,
                config=config,
            ),
        )
        async for chunk in response_stream:
            text = getattr(chunk, "text", None)
            if text:
                yield text

    async def generate_structured(
        self,
        prompt: str,
        response_schema: type[BaseModel],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        config = types.GenerateContentConfig(
            temperature=temperature,
            response_mime_type="application/json",
            response_schema=response_schema,
        )
        if system:
            config.system_instruction = system

        selected, response = await self._call_with_model_fallback(
            model,
            lambda m: self._client.aio.models.generate_content(
                model=m,
                contents=prompt,
                config=config,
            ),
        )
        raw_text = response.text or "{}"
        parsed = response_schema.model_validate_json(raw_text)
        return {
            "data": parsed.model_dump(),
            "provider": "gemini",
            "model": selected,
            "usage": _extract_usage(response),
            "sdk": "google-genai",
        }

    async def generate_with_tools(
        self,
        prompt: str,
        function_declarations: list[dict[str, Any]],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        declarations = [
            types.FunctionDeclaration(
                name=d["name"],
                description=d.get("description", ""),
                parameters=d.get("parameters"),
            )
            for d in function_declarations
        ]
        config = types.GenerateContentConfig(
            temperature=temperature,
            tools=[types.Tool(function_declarations=declarations)],
        )
        if system:
            config.system_instruction = system

        selected, response = await self._call_with_model_fallback(
            model,
            lambda m: self._client.aio.models.generate_content(
                model=m,
                contents=prompt,
                config=config,
            ),
        )
        tool_calls: list[dict[str, Any]] = []
        if getattr(response, "function_calls", None):
            for fc in response.function_calls:
                tool_calls.append(
                    {
                        "name": fc.name,
                        "args": dict(fc.args) if fc.args else {},
                    }
                )
        return {
            "text": response.text or "",
            "toolCalls": tool_calls,
            "provider": "gemini",
            "model": selected,
            "usage": _extract_usage(response),
            "sdk": "google-genai",
        }

    async def embed(
        self,
        texts: list[str],
        model: str | None = None,
        output_dimensionality: int = 768,
    ) -> list[list[float]]:
        """Batched embedding call chunked to <=100 items per Gemini API request."""
        if not texts:
            return []
        selected = model or self.default_embed_model
        all_vectors: list[list[float]] = []
        batch_size = 100
        for offset in range(0, len(texts), batch_size):
            batch = texts[offset : offset + batch_size]
            res = await _with_retries(
                lambda b=batch: self._client.aio.models.embed_content(
                    model=selected,
                    contents=b,
                    config=types.EmbedContentConfig(output_dimensionality=output_dimensionality),
                )
            )
            embeddings = getattr(res, "embeddings", None) or []
            batch_vectors = [list(e.values) for e in embeddings if getattr(e, "values", None)]
            if len(batch_vectors) != len(batch):
                raise ValueError(
                    f"Embedding count mismatch in batch: expected {len(batch)}, got {len(batch_vectors)}"
                )
            all_vectors.extend(batch_vectors)
        return all_vectors
