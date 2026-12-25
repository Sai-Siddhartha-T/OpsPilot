from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any
import httpx
from pydantic import BaseModel
from app.config import settings
from app.providers.gemini_sdk import GENAI_SDK_AVAILABLE, GeminiSDKClient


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


class EmbeddingProvider(ABC):
    name: str
    default_model: str

    @abstractmethod
    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        raise NotImplementedError


class GeminiProvider(LLMProvider, EmbeddingProvider):
    name = "gemini"
    default_model = "gemini-3.5-flash-lite"
    default_embed_model = "gemini-embedding-001"

    def __init__(self, api_key: str):
        self.api_key = api_key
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
            f"{selected}:generateContent?key={self.api_key}"
        )
        body: dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": temperature},
        }
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}

        async with httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=30.0, pool=10.0)
        ) as client:
            res = await client.post(url, json=body)
            res.raise_for_status()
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
        if self._sdk is not None:
            return await self._sdk.generate_structured(
                prompt=prompt,
                response_schema=response_schema,
                system=system,
                model=model,
                temperature=temperature,
            )
        raise RuntimeError("Structured outputs require the google-genai SDK")

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        if self._sdk is not None:
            return await self._sdk.embed(texts=texts, model=model)

        selected = model or self.default_embed_model
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{selected}:batchEmbedContents?key={self.api_key}"
        )
        requests_payload = [
            {"model": f"models/{selected}", "content": {"parts": [{"text": t}]}}
            for t in texts
        ]
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=30.0, pool=10.0)
        ) as client:
            res = await client.post(url, json={"requests": requests_payload})
            res.raise_for_status()
            data = res.json()
        return [e.get("values", []) for e in data.get("embeddings", [])]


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

        async with httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=30.0, pool=10.0)
        ) as client:
            res = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={"model": selected, "messages": messages, "temperature": temperature},
            )
            res.raise_for_status()
            data = res.json()

        text = data["choices"][0]["message"]["content"]
        return LLMResponse(
            text=text,
            provider=self.name,
            model=selected,
            usage=data.get("usage") or {},
        )

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        selected = model or self.default_embed_model
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=30.0, pool=10.0)
        ) as client:
            res = await client.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={"model": selected, "input": texts},
            )
            res.raise_for_status()
            data = res.json()
        return [item["embedding"] for item in data.get("data", [])]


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

        async with httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=60.0, write=30.0, pool=10.0)
        ) as client:
            res = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": self.api_key,
                    "anthropic-version": "2023-06-01",
                },
                json=body,
            )
            res.raise_for_status()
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


class OllamaProvider(LLMProvider, EmbeddingProvider):
    name = "ollama"
    default_model = "llama3.1"
    default_embed_model = "nomic-embed-text"

    def __init__(self, base_url: str):
        self.base_url = base_url.rstrip("/")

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

        async with httpx.AsyncClient(timeout=120) as client:
            res = await client.post(f"{self.base_url}/api/generate", json=body)
            res.raise_for_status()
            data = res.json()

        return LLMResponse(
            text=data.get("response", ""),
            provider=self.name,
            model=selected,
            usage={},
        )

    async def embed(self, texts: list[str], model: str | None = None) -> list[list[float]]:
        selected = model or self.default_embed_model
        vectors: list[list[float]] = []
        async with httpx.AsyncClient(timeout=120) as client:
            for t in texts:
                res = await client.post(
                    f"{self.base_url}/api/embeddings",
                    json={"model": selected, "prompt": t},
                )
                res.raise_for_status()
                vectors.append(res.json().get("embedding", []))
        return vectors


def get_llm_provider(name: str | None = None) -> LLMProvider:
    target = (name or settings.default_llm_provider).lower()
    if target == "gemini":
        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is not configured")
        return GeminiProvider(settings.gemini_api_key)
    if target == "openai":
        if not settings.openai_api_key:
            raise ValueError("OPENAI_API_KEY is not configured")
        return OpenAIProvider(settings.openai_api_key)
    if target == "anthropic":
        if not settings.anthropic_api_key:
            raise ValueError("ANTHROPIC_API_KEY is not configured")
        return AnthropicProvider(settings.anthropic_api_key)
    if target == "ollama":
        return OllamaProvider(settings.ollama_base_url)
    raise ValueError(f"Unsupported LLM provider: {target}")


def get_embedding_provider(name: str | None = None) -> EmbeddingProvider:
    target = (name or settings.default_embedding_provider).lower()
    if target == "gemini":
        if not settings.gemini_api_key:
            raise ValueError("GEMINI_API_KEY is not configured")
        return GeminiProvider(settings.gemini_api_key)
    if target == "openai":
        if not settings.openai_api_key:
            raise ValueError("OPENAI_API_KEY is not configured")
        return OpenAIProvider(settings.openai_api_key)
    if target == "ollama":
        return OllamaProvider(settings.ollama_base_url)
    raise ValueError(f"Unsupported embedding provider: {target}")
