"""Unit tests for FastAPI /v1/voice/token (v1beta constrained ephemeral tokens)."""

from datetime import datetime
from unittest.mock import MagicMock, patch
import asyncio
from fastapi import HTTPException
import pytest

from app.prompts.voice import REGISTERED_ROUTES, SERVER_VOICE_SYSTEM_INSTRUCTION
from app.routes.voice import VoiceTokenRequest, create_voice_token
from app.config import settings


def test_voice_token_returns_503_when_model_unset(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "fake-test-key")
    monkeypatch.setattr(settings, "gemini_live_model", None)

    with pytest.raises(HTTPException) as exc:
        asyncio.run(create_voice_token(VoiceTokenRequest(org_id="org_1")))

    assert exc.value.status_code == 503
    assert "GEMINI_LIVE_MODEL" in exc.value.detail


def test_voice_token_issues_constrained_v1beta_token(monkeypatch, caplog):
    monkeypatch.setattr(settings, "gemini_api_key", "fake-test-key")
    monkeypatch.setattr(settings, "gemini_live_model", "gemini-live-1")

    captured = {}

    class FakeAuthTokens:
        def create(self, *, config):
            captured["config"] = config
            tok = MagicMock()
            tok.name = "auth_tokens/mock_ephemeral_12345"
            return tok

    class FakeClient:
        def __init__(self, *, api_key, http_options):
            captured["api_key"] = api_key
            captured["http_options"] = http_options
            self.auth_tokens = FakeAuthTokens()

    with patch("google.genai.Client", FakeClient):
        res = asyncio.run(create_voice_token(VoiceTokenRequest(org_id="org_1")))

    assert captured["http_options"] == {"api_version": "v1beta"}
    cfg = captured["config"]
    assert cfg["uses"] == 1
    assert cfg["live_connect_constraints"]["model"] == "models/gemini-live-1"
    assert cfg["live_connect_constraints"]["config"]["response_modalities"] == ["AUDIO"]
    assert cfg["live_connect_constraints"]["config"]["system_instruction"] == SERVER_VOICE_SYSTEM_INSTRUCTION
    declared_tools = cfg["live_connect_constraints"]["config"]["tools"][0]["function_declarations"]
    declared_names = {t["name"] for t in declared_tools}
    assert {
        "github_list_repositories",
        "github_get_repo_readme",
        "ops_analyze_risks",
        "nav_open_route",
        "coder_launch_session",
        "session_disconnect",
    }.issubset(declared_names)
    assert res["tools"][0]["functionDeclarations"] == declared_tools

    # Verify exact sidebar route order (/coder directly below /github) and disambiguation rules
    assert REGISTERED_ROUTES.index("/coder") == REGISTERED_ROUTES.index("/github") + 1
    assert "Dev Workforce (/coder)" in SERVER_VOICE_SYSTEM_INSTRUCTION
    assert "NEVER '/team'" in SERVER_VOICE_SYSTEM_INSTRUCTION

    # Verify coder_launch_session exposes required & optional parameters
    coder_tool = next(t for t in declared_tools if t["name"] == "coder_launch_session")
    assert set(coder_tool["parameters"]["required"]) == {"repoFullName", "taskPrompt"}
    assert "requestPr" in coder_tool["parameters"]["properties"]
    assert "llmProvider" in coder_tool["parameters"]["properties"]

    # Verify opspilot_execute_action fallback also accepts coder.launch_session fields
    exec_tool = next(t for t in declared_tools if t["name"] == "opspilot_execute_action")
    assert {"repoFullName", "taskPrompt", "requestPr"}.issubset(set(exec_tool["parameters"]["properties"]))

    # Verify expiration windows (~60s new session, ~10m expire)
    new_exp = datetime.fromisoformat(cfg["new_session_expire_time"])
    exp = datetime.fromisoformat(cfg["expire_time"])
    delta_secs = (exp - new_exp).total_seconds()
    assert 500 <= delta_secs <= 560

    # Verify response contract & no secret/token leakage in logs
    assert res["model"] == "models/gemini-live-1"
    assert res["token"] == "auth_tokens/mock_ephemeral_12345"
    assert res["audioFormat"]["inputSampleRate"] == 16000
    assert res["audioFormat"]["outputSampleRate"] == 24000
    assert "mock_ephemeral_12345" not in caplog.text
