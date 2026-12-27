"""Regression tests for the 20-file security, correctness, and hardening audit."""

from __future__ import annotations

import asyncio
import time
from pathlib import Path
from unittest.mock import MagicMock, patch
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.agents.graph import resume_agent_graph
from app.config import Settings
from app.observability.tracing import make_span_record, parse_traceparent
from app.rag.chunker import chunk_text
from app.rag.store import build_chunk_documents
from app.routes.brain import SearchRequest, _keyword_search_sync, _store_chunks_sync
from app.routes.coder import CoderPlanRequest, _validate_workspace_dir
from app.routes.health import ready
from app.routes.ml import ForecastRequest, ml_forecast
from app.routes.voice import VoiceTokenRequest, create_voice_token


def test_config_blocks_default_token_in_production():
    with pytest.raises(ValidationError, match="AI_SERVICE_TOKEN"):
        Settings(ai_service_env="production", ai_service_token="dev-internal-ai-token")

    ok = Settings(ai_service_env="production", ai_service_token="super-strong-prod-secret-999")
    assert ok.ai_service_token.get_secret_value() == "super-strong-prod-secret-999"


def test_tracing_preserves_llm_tokens_scrubs_secrets_and_validates_traceparent():
    # Rejects uppercase / zero traceId / version ff
    bad = parse_traceparent("ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
    assert bad["parentSpanId"] == ""
    zero = parse_traceparent("00-00000000000000000000000000000000-00f067aa0ba902b7-01")
    assert zero["parentSpanId"] == ""
    good = parse_traceparent("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")
    assert good["traceId"] == "4bf92f3577b34da6a3ce929d0e0e4736"

    span = make_span_record(
        "agent.call",
        trace_ctx=good,
        started_at=time.perf_counter(),
        attributes={
            "totalTokens": 450,
            "promptTokens": 300,
            "api_token": "MUST_DROP",
            "nested": {"access_token": "MUST_DROP", "note": "Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456"},
        },
    )
    assert span["startedAt"] and span["endedAt"]
    assert span["attributes"]["totalTokens"] == 450
    assert span["attributes"]["promptTokens"] == 300
    assert "api_token" not in span["attributes"]
    assert "access_token" not in span["attributes"]["nested"]
    assert span["attributes"]["nested"]["note"] == "[REDACTED]"


def test_chunker_validation_priority_and_word_boundary():
    with pytest.raises(ValueError):
        chunk_text("abc", chunk_size=0)
    with pytest.raises(ValueError):
        chunk_text("abc", chunk_size=100, overlap=100)

    sample = (
        "Alpha section intro sentence here with enough characters to fill.\n\n"
        "Beta paragraph starts right after double newline with clear words.\n\n"
        "Gamma closing text finishes the document cleanly."
    )
    chunks = chunk_text(sample, chunk_size=90, overlap=20)
    assert len(chunks) >= 2
    # Second chunk must not start mid-word
    first_word = chunks[1].split()[0]
    assert first_word in sample.split()


def test_store_strict_zip_and_org_required():
    with pytest.raises(ValueError):
        build_chunk_documents(
            org_id="", doc_id="d1", title="T", source_type="doc", chunks=["a"], embeddings=[[0.1]]
        )
    with pytest.raises(ValueError):
        build_chunk_documents(
            org_id="org1", doc_id="d1", title="T", source_type="doc", chunks=["a", "b"], embeddings=[[0.1]]
        )


def test_coder_workspace_containment_and_repo_pattern(tmp_path: Path, monkeypatch):
    from app.routes import coder as coder_route

    monkeypatch.setattr(coder_route.settings, "coder_workspace_root", str(tmp_path))
    sub = tmp_path / "repo-a"
    sub.mkdir()
    assert _validate_workspace_dir(str(sub)) == str(sub.resolve())

    with pytest.raises(HTTPException) as exc:
        _validate_workspace_dir("/")
    assert exc.value.status_code == 403

    with pytest.raises(ValidationError):
        CoderPlanRequest(org_id="o1", repo_full_name="../evil/repo", task_prompt="hi")


def test_brain_regex_escape_and_atomic_reingest():
    mock_col = MagicMock()
    mock_col.find.return_value = [{"_id": "old_1"}]
    with patch("app.routes.brain.get_chunks_collection", return_value=mock_col):
        _store_chunks_sync("org_1", "doc_1", [{"orgId": "org_1", "docId": "doc_1"}])
        # Insert MUST happen before delete of previous IDs
        call_order = [c[0] for c in mock_col.method_calls]
        assert call_order.index("insert_many") < call_order.index("delete_many")

    mock_col2 = MagicMock()
    mock_col2.find.return_value.limit.return_value = []
    with patch("app.routes.brain.get_chunks_collection", return_value=mock_col2):
        _keyword_search_sync(SearchRequest(org_id="org_1", query="foo(bar[0])+.*"))
        q_filter = mock_col2.find.call_args[0][0]
        assert r"foo\(bar\[0\]\)\+\.\*" == q_filter["$or"][0]["content"]["$regex"]


def test_resume_blocks_cross_org_access():
    fake_snapshot = MagicMock()
    fake_snapshot.values = {"org_id": "org_owner"}
    with patch("app.agents.graph.agent_checkpoint_graph.aget_state", return_value=fake_snapshot):
        with pytest.raises(PermissionError):
            asyncio.run(
                resume_agent_graph(
                    thread_id="thread_xyz",
                    org_id="org_attacker",
                    decision={"status": "approved"},
                )
            )


def test_health_ready_returns_503_when_degraded(monkeypatch):
    from app.routes import health as health_route

    monkeypatch.setattr(health_route.settings, "gemini_api_key", None)
    monkeypatch.setattr(health_route.settings, "openai_api_key", None)
    monkeypatch.setattr(health_route.settings, "anthropic_api_key", None)
    monkeypatch.setattr(health_route.settings, "ollama_base_url", None)
    monkeypatch.setattr(health_route.settings, "mongodb_uri", None)

    resp = asyncio.run(ready())
    assert resp.status_code == 503


def test_voice_returns_generic_502_on_upstream_error(monkeypatch):
    from app.routes import voice as voice_route

    monkeypatch.setattr(voice_route.settings, "gemini_api_key", "fake-key")
    monkeypatch.setattr(voice_route.settings, "gemini_live_model", "gemini-live-1")
    voice_route._VOICE_CLIENT_CACHE.clear()

    fake_client = MagicMock()
    fake_client.auth_tokens.create.side_effect = RuntimeError("SECRET_UPSTREAM_DETAIL_XYZ")
    with patch("app.routes.voice._get_voice_client", return_value=fake_client):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(create_voice_token(VoiceTokenRequest(org_id="org_1")))
    assert exc.value.status_code == 502
    assert "SECRET_UPSTREAM_DETAIL_XYZ" not in exc.value.detail


def test_ml_route_sync_and_none_safe_release_risk():
    req = ForecastRequest(
        org_id="org_1",
        releaseSignals={"openCriticalBugs": None, "openIncidents": 1, "totalRecords": 5},
    )
    out = ml_forecast(req)
    assert out["releaseRisk"]["status"] == "ok"
    assert out["releaseRisk"]["riskScore"] == 30
