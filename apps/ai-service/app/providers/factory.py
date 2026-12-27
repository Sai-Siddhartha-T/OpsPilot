from abc import ABC, abstractmethod
import asyncio
from dataclasses import dataclass
import json
import random
from typing import Any, AsyncIterator
import httpx
from pydantic import BaseModel
from app.config import get_secret, settings
from app.providers.gemini_sdk import GENAI_SDK_AVAILABLE, GeminiSDKClient

_SHARED_HTTP_CLIENT: httpx.AsyncClient | None = None
_GEMINI_PROVIDER_CACHE: dict[str, "GeminiProvider"] = {}

_DEFAULT_TIMEOUT = httpx.Timeout(connect=10.0, read=60.0, write=30.0, pool=10.0)


async def init_http_client() -> httpx.AsyncClient:
    """Initializes the process-wide pooled httpx.AsyncClient (call from FastAPI lifespan)."""
    global _SHARED_HTTP_CLIENT
    if _SHARED_HTTP_CLIENT is None or _SHARED_HTTP_CLIENT.is_closed:
        _SHARED_HTTP_CLIENT = httpx.AsyncClient(
            timeout=_DEFAULT_TIMEOUT,
            limits=httpx.Limits(max_keepalive_connections=20, max_connections=50),
        )
    return _SHARED_HTTP_CLIENT


async def close_http_client() -> None:
    """Gracefully closes the shared httpx.AsyncClient on shutdown."""
    global _SHARED_HTTP_CLIENT
    if _SHARED_HTTP_CLIENT is not None and not _SHARED_HTTP_CLIENT.is_closed:
        await _SHARED_HTTP_CLIENT.aclose()
    _SHARED_HTTP_CLIENT = None


def _get_http_client() -> httpx.AsyncClient:
    """Returns the shared pooled client, lazily creating one for standalone scripts/tests."""
    global _SHARED_HTTP_CLIENT
    if _SHARED_HTTP_CLIENT is None or _SHARED_HTTP_CLIENT.is_closed:
        _SHARED_HTTP_CLIENT = httpx.AsyncClient(
            timeout=_DEFAULT_TIMEOUT,
            limits=httpx.Limits(max_keepalive_connections=20, max_connections=50),
        )
    return _SHARED_HTTP_CLIENT


def get_http_client() -> httpx.AsyncClient:
    """Returns the shared pooled client to internal service integrations."""
    return _get_http_client()


async def _stream_with_startup_retry(
    url: str,
    *,
    headers: dict[str, str] | None = None,
    json_body: dict[str, Any] | None = None,
    timeout: float | httpx.Timeout | None = None,
    max_attempts: int = 3,
):
    """Opens an HTTP stream with exponential backoff + jitter for pre-token 429/5xx/connect errors."""
    client = _get_http_client()
    for attempt in range(1, max_attempts + 1):
        req = client.build_request("POST", url, headers=headers, json=json_body, timeout=timeout)
        try:
            res = await client.send(req, stream=True)
            if res.status_code == 429 or res.status_code >= 500:
                await res.aclose()
                if attempt >= max_attempts:
                    res.raise_for_status()
                delay = 0.5 * (2 ** (attempt - 1)) + random.uniform(0.0, 0.25)
                await asyncio.sleep(delay)
                continue
            res.raise_for_status()
            return res
        except (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError, TimeoutError, ConnectionError):
            if attempt >= max_attempts:
                raise
            delay = 0.5 * (2 ** (attempt - 1)) + random.uniform(0.0, 0.25)
            await asyncio.sleep(delay)
    raise RuntimeError("Failed to open streaming HTTP connection")


async def _parse_structured_via_generate(
    provider: "LLMProvider",
    prompt: str,
    response_schema: type[BaseModel],
    system: str | None = None,
    model: str | None = None,
    temperature: float = 0.1,
) -> dict[str, Any]:
    """Portable generate_structured() fallback for OpenAI, Anthropic, and Ollama."""
    schema_json = json.dumps(response_schema.model_json_schema())
    sys_prompt = (
        (f"{system}\n\n" if system else "")
        + "Respond ONLY with valid JSON matching this JSON Schema (no markdown fences):\n"
        + schema_json
    )
    res = await provider.generate(
        prompt=prompt,
        system=sys_prompt,
        model=model,
        temperature=temperature,
    )
    raw = (res.text or "{}").strip()
    if raw.startswith("```"):
        lines = raw.splitlines()
        raw = "\n".join(ln for ln in lines if not ln.strip().startswith("```")).strip()
    parsed = response_schema.model_validate_json(raw)
    return {
        "data": parsed.model_dump(),
        "provider": res.provider,
        "model": res.model,
        "usage": res.usage or {},
    }


def _is_transient_http(exc: Exception) -> bool:
    if isinstance(exc, (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError, TimeoutError, ConnectionError)):
        return True
    if isinstance(exc, httpx.HTTPStatusError):
        code = exc.response.status_code
        return code == 429 or code >= 500
    return False


async def _post_with_retries(
    url: str,
    *,
    headers: dict[str, str] | None = None,
    json_body: dict[str, Any] | None = None,
    timeout: float | httpx.Timeout | None = None,
    max_attempts: int = 3,
) -> httpx.Response:
    """Unified POST helper with connection pooling and exponential backoff + jitter."""
    client = _get_http_client()
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            res = await client.post(url, headers=headers, json=json_body, timeout=timeout)
            res.raise_for_status()
            return res
        except Exception as exc:
            last_exc = exc
            if not _is_transient_http(exc) or attempt >= max_attempts:
                raise
            delay = 0.5 * (2 ** (attempt - 1)) + random.uniform(0.0, 0.25)
            await asyncio.sleep(delay)
    assert last_exc is not None
    raise last_exc


@dataclass
class LLMResponse:
    text: str
    provider: str
    model: str
    usage: dict[str, Any]


class LLMProvider(ABC):
    name: str
    default_model: str

    @abstractmethod
    async def generate(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> LLMResponse:
        raise NotImplementedError

    async def generate_structured(
        self,
        prompt: str,
        response_schema: type[BaseModel],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        """Default structured JSON generator (overridden by Gemini SDK)."""
        return await _parse_structured_via_generate(
            self,
            prompt=prompt,
            response_schema=response_schema,
            system=system,
            model=model,
            temperature=temperature,
        )

    async def stream(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        """Default streaming fallback yields the generated text once if not overridden."""
        res = await self.generate(prompt=prompt, system=system, model=model, temperature=temperature)
        if res.text:
            yield res.text


class EmbeddingProvider(ABC):
    name: str
    default_model: str

    @abstractmethod
    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        raise NotImplementedError


class GeminiProvider(LLMProvider, EmbeddingProvider):
    name = "gemini"
    default_embed_model = "gemini-embedding-001"

    def __init__(self, api_key: str):
        self.api_key = api_key
        self.default_model = settings.gemini_model
        self._sdk = GeminiSDKClient(api_key) if GENAI_SDK_AVAILABLE else None

    async def generate(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> LLMResponse:
        if self._sdk is not None:
            res = await self._sdk.generate(
                prompt=prompt,
                system=system,
                model=model,
                temperature=temperature,
            )
            return LLMResponse(
                text=res["text"],
                provider=res["provider"],
                model=res["model"],
                usage=res.get("usage") or {},
            )

        selected = model or self.default_model
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{selected}:generateContent"
        )
        body: dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": temperature},
        }
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}

        # API key passed strictly via header (never ?key= URL query param)
        res = await _post_with_retries(
            url,
            headers={"x-goog-api-key": self.api_key},
            json_body=body,
        )
        data = res.json()

        candidates = data.get("candidates") or []
        text = ""
        if candidates:
            parts = candidates[0].get("content", {}).get("parts") or []
            text = "".join(p.get("text", "") for p in parts)

        return LLMResponse(
            text=text,
            provider=self.name,
            model=selected,
            usage=data.get("usageMetadata") or {},
        )

    async def generate_structured(
        self,
        prompt: str,
        response_schema: type[BaseModel],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        """Default structured JSON generator (overridden by Gemini SDK)."""
        return await _parse_structured_via_generate(
            self,
            prompt=prompt,
            response_schema=response_schema,
            system=system,
            model=model,
            temperature=temperature,
        )

    async def stream(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        if self._sdk is not None:
            async for chunk in self._sdk.stream(
                prompt=prompt,
                system=system,
                model=model,
                temperature=temperature,
            ):
                yield chunk
            return

        selected = model or self.default_model
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{selected}:streamGenerateContent?alt=sse"
        )
        body: dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": temperature},
        }
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}

        res = await _stream_with_startup_retry(
            url,
            headers={"x-goog-api-key": self.api_key},
            json_body=body,
        )
        try:
            async for line in res.aiter_lines():
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload or payload == "[DONE]":
                    continue
                data = json.loads(payload)
                candidates = data.get("candidates") or []
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts") or []
                    chunk_text = "".join(p.get("text", "") for p in parts)
                    if chunk_text:
                        yield chunk_text
        finally:
            await res.aclose()

    async def generate_structured(
        self,
        prompt: str,
        response_schema: type[BaseModel],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        if self._sdk is not None:
            return await self._sdk.generate_structured(
                prompt=prompt,
                response_schema=response_schema,
                system=system,
                model=model,
                temperature=temperature,
            )
        return await _parse_structured_via_generate(
            self,
            prompt=prompt,
            response_schema=response_schema,
            system=system,
            model=model,
            temperature=temperature,
        )

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        if not texts:
            return []
        if self._sdk is not None:
            return await self._sdk.embed(texts=texts, model=model)

        selected = model or self.default_embed_model
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{selected}:batchEmbedContents"
        )
        requests_payload = [
            {"model": f"models/{selected}", "content": {"parts": [{"text": t}]}}
            for t in texts
        ]
        res = await _post_with_retries(
            url,
            headers={"x-goog-api-key": self.api_key},
            json_body={"requests": requests_payload},
        )
        data = res.json()
        vectors = [e.get("values", []) for e in data.get("embeddings", [])]
        if len(vectors) != len(texts):
            raise ValueError(
                f"Gemini batch embedding count mismatch: expected {len(texts)}, got {len(vectors)}"
            )
        return vectors


class OpenAIProvider(LLMProvider, EmbeddingProvider):
    name = "openai"
    default_model = "gpt-4o-mini"
    default_embed_model = "text-embedding-3-small"

    def __init__(self, api_key: str):
        self.api_key = api_key

    async def generate(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> LLMResponse:
        selected = model or self.default_model
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        res = await _post_with_retries(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json_body={"model": selected, "messages": messages, "temperature": temperature},
        )
        data = res.json()
        text = data["choices"][0]["message"]["content"]
        return LLMResponse(
            text=text,
            provider=self.name,
            model=selected,
            usage=data.get("usage") or {},
        )

    async def generate_structured(
        self,
        prompt: str,
        response_schema: type[BaseModel],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        """Default structured JSON generator (overridden by Gemini SDK)."""
        return await _parse_structured_via_generate(
            self,
            prompt=prompt,
            response_schema=response_schema,
            system=system,
            model=model,
            temperature=temperature,
        )

    async def stream(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        selected = model or self.default_model
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        res = await _stream_with_startup_retry(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json_body={
                "model": selected,
                "messages": messages,
                "temperature": temperature,
                "stream": True,
            },
        )
        try:
            async for line in res.aiter_lines():
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload or payload == "[DONE]":
                    break
                data = json.loads(payload)
                choices = data.get("choices") or []
                if choices:
                    delta = choices[0].get("delta", {}).get("content")
                    if delta:
                        yield delta
        finally:
            await res.aclose()

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        if not texts:
            return []
        selected = model or self.default_embed_model
        res = await _post_with_retries(
            "https://api.openai.com/v1/embeddings",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json_body={"model": selected, "input": texts},
        )
        data = res.json()
        vectors = [item["embedding"] for item in data.get("data", [])]
        if len(vectors) != len(texts):
            raise ValueError(
                f"OpenAI embedding count mismatch: expected {len(texts)}, got {len(vectors)}"
            )
        return vectors


class AnthropicProvider(LLMProvider):
    name = "anthropic"
    default_model = "claude-3-5-sonnet-latest"

    def __init__(self, api_key: str):
        self.api_key = api_key

    async def generate(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> LLMResponse:
        selected = model or self.default_model
        body: dict[str, Any] = {
            "model": selected,
            "max_tokens": 2048,
            "temperature": temperature,
            "messages": [{"role": "user", "content": prompt}],
        }
        if system:
            body["system"] = system

        res = await _post_with_retries(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
            },
            json_body=body,
        )
        data = res.json()
        text = "".join(
            block.get("text", "") for block in data.get("content", []) if block.get("type") == "text"
        )
        return LLMResponse(
            text=text,
            provider=self.name,
            model=selected,
            usage=data.get("usage") or {},
        )

    async def generate_structured(
        self,
        prompt: str,
        response_schema: type[BaseModel],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        """Default structured JSON generator (overridden by Gemini SDK)."""
        return await _parse_structured_via_generate(
            self,
            prompt=prompt,
            response_schema=response_schema,
            system=system,
            model=model,
            temperature=temperature,
        )

    async def stream(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        selected = model or self.default_model
        body: dict[str, Any] = {
            "model": selected,
            "max_tokens": 2048,
            "temperature": temperature,
            "stream": True,
            "messages": [{"role": "user", "content": prompt}],
        }
        if system:
            body["system"] = system

        res = await _stream_with_startup_retry(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
            },
            json_body=body,
        )
        try:
            async for line in res.aiter_lines():
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload:
                    continue
                data = json.loads(payload)
                if data.get("type") == "content_block_delta":
                    delta_text = data.get("delta", {}).get("text")
                    if delta_text:
                        yield delta_text
        finally:
            await res.aclose()


class OllamaProvider(LLMProvider, EmbeddingProvider):
    name = "ollama"
    default_model = "llama3.1"
    default_embed_model = "nomic-embed-text"

    def __init__(self, base_url: str, default_model: str | None = None):
        self.base_url = base_url.rstrip("/")
        if default_model and default_model.strip():
            self.default_model = default_model.strip()

    async def generate(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> LLMResponse:
        selected = model or self.default_model
        body: dict[str, Any] = {
            "model": selected,
            "prompt": prompt,
            "stream": False,
            "options": {"temperature": temperature},
        }
        if system:
            body["system"] = system

        res = await _post_with_retries(
            f"{self.base_url}/api/generate",
            json_body=body,
            timeout=120.0,
        )
        data = res.json()
        return LLMResponse(
            text=data.get("response", ""),
            provider=self.name,
            model=selected,
            usage={},
        )

    async def generate_structured(
        self,
        prompt: str,
        response_schema: type[BaseModel],
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        """Default structured JSON generator (overridden by Gemini SDK)."""
        return await _parse_structured_via_generate(
            self,
            prompt=prompt,
            response_schema=response_schema,
            system=system,
            model=model,
            temperature=temperature,
        )

    async def stream(
        self,
        prompt: str,
        system: str | None = None,
        model: str | None = None,
        temperature: float = 0.2,
    ) -> AsyncIterator[str]:
        selected = model or self.default_model
        body: dict[str, Any] = {
            "model": selected,
            "prompt": prompt,
            "stream": True,
            "options": {"temperature": temperature},
        }
        if system:
            body["system"] = system

        res = await _stream_with_startup_retry(
            f"{self.base_url}/api/generate",
            json_body=body,
            timeout=120.0,
        )
        try:
            async for line in res.aiter_lines():
                if not line.strip():
                    continue
                data = json.loads(line)
                token = data.get("response")
                if token:
                    yield token
                if data.get("done"):
                    break
        finally:
            await res.aclose()

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        if not texts:
            return []
        selected = model or self.default_embed_model
        # Use Ollama's batched /api/embed endpoint when available, falling back to /api/embeddings
        try:
            res = await _post_with_retries(
                f"{self.base_url}/api/embed",
                json_body={"model": selected, "input": texts},
                timeout=120.0,
            )
            vectors = res.json().get("embeddings", [])
            if len(vectors) != len(texts):
                raise ValueError(
                    f"Ollama batch embedding count mismatch: expected {len(texts)}, got {len(vectors)}"
                )
            return vectors
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code != 404:
                raise

        vectors: list[list[float]] = []
        for t in texts:
            res = await _post_with_retries(
                f"{self.base_url}/api/embeddings",
                json_body={"model": selected, "prompt": t},
                timeout=120.0,
            )
            vec = res.json().get("embedding", [])
            if not vec:
                raise ValueError("Ollama returned empty embedding vector")
            vectors.append(vec)
        return vectors


def _get_cached_gemini(api_key: str) -> GeminiProvider:
    cached = _GEMINI_PROVIDER_CACHE.get(api_key)
    if cached is not None:
        return cached
    provider = GeminiProvider(api_key)
    _GEMINI_PROVIDER_CACHE[api_key] = provider
    return provider


def get_llm_provider(name: str | None = None) -> LLMProvider:
    target = (name or settings.default_llm_provider).lower()
    if target == "gemini":
        key = get_secret(settings.gemini_api_key)
        if not key:
            raise ValueError("GEMINI_API_KEY is not configured")
        return _get_cached_gemini(key)
    if target == "openai":
        key = get_secret(settings.openai_api_key)
        if not key:
            raise ValueError("OPENAI_API_KEY is not configured")
        return OpenAIProvider(key)
    if target == "anthropic":
        key = get_secret(settings.anthropic_api_key)
        if not key:
            raise ValueError("ANTHROPIC_API_KEY is not configured")
        return AnthropicProvider(key)
    if target == "ollama":
        if not settings.ollama_base_url:
            raise ValueError("OLLAMA_BASE_URL is not configured")
        return OllamaProvider(settings.ollama_base_url, settings.ollama_model)
    raise ValueError(f"Unsupported LLM provider: {target}")


def get_embedding_provider(name: str | None = None) -> EmbeddingProvider:
    target = (name or settings.default_embedding_provider).lower()
    if target == "gemini":
        key = get_secret(settings.gemini_api_key)
        if not key:
            raise ValueError("GEMINI_API_KEY is not configured")
        return _get_cached_gemini(key)
    if target == "openai":
        key = get_secret(settings.openai_api_key)
        if not key:
            raise ValueError("OPENAI_API_KEY is not configured")
        return OpenAIProvider(key)
    if target == "ollama":
        if not settings.ollama_base_url:
            raise ValueError("OLLAMA_BASE_URL is not configured")
        return OllamaProvider(settings.ollama_base_url, settings.ollama_model)
    raise ValueError(f"Unsupported embedding provider: {target}")
