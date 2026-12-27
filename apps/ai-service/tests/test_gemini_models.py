"""Unit tests ensuring Gemini defaults and fallback chain stay strictly on Gemini 3 + 4 Hydrogen."""

import asyncio
from unittest.mock import MagicMock
from pydantic import BaseModel

from app.config import GEMINI_ALLOWED_MODELS, settings
from app.providers.gemini_sdk import GeminiSDKClient, _candidate_models


class _DummyPlan(BaseModel):
    summary: str


def test_default_and_allowed_gemini_models_exclude_retired_2x():
    assert settings.gemini_model == "gemini-3.5-flash-lite"
    assert not settings.gemini_model.startswith("gemini-2.")
    assert "gemini-4-hydrogen" in GEMINI_ALLOWED_MODELS
    for m in GEMINI_ALLOWED_MODELS:
        assert m.startswith("gemini-3") or m == "gemini-4-hydrogen"


def test_candidate_models_drops_retired_requests_and_deduplicates():
    cands = _candidate_models("gemini-2.5-flash", "gemini-3.5-flash-lite")
    assert "gemini-2.5-flash" not in cands
    assert cands[0] == "gemini-3.5-flash-lite"
    assert "gemini-4-hydrogen" in cands
    assert len(cands) == len(set(cands))


def test_generate_structured_falls_back_on_404_to_hydrogen(monkeypatch):
    monkeypatch.setattr(settings, "gemini_fallback_models", ("gemini-3.5-flash-lite", "gemini-4-hydrogen"))
    client = object.__new__(GeminiSDKClient)
    client.default_model = "gemini-3.5-flash-lite"

    calls = []

    class FakeModels:
        async def generate_content(self, *, model, contents, config):
            calls.append(model)
            if model == "gemini-3.5-flash-lite":
                raise RuntimeError("404 NOT_FOUND. models/gemini-3.5-flash-lite unavailable")
            resp = MagicMock()
            resp.text = '{"summary": "Generated via hydrogen"}'
            resp.usage_metadata = None
            return resp

    fake_genai_client = MagicMock()
    fake_genai_client.aio.models = FakeModels()
    client._client = fake_genai_client

    res = asyncio.run(client.generate_structured("hi", _DummyPlan))
    assert calls == ["gemini-3.5-flash-lite", "gemini-4-hydrogen"]
    assert res["model"] == "gemini-4-hydrogen"
    assert res["data"]["summary"] == "Generated via hydrogen"
