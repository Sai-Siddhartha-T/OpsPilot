"""Comprehensive regression tests for OpsPilot AI Service Priorities 1-4 upgrades."""

from __future__ import annotations

import asyncio
import base64
from pathlib import Path
from unittest.mock import MagicMock, patch
import pytest
from bson import Binary
from fastapi import HTTPException
from langgraph.checkpoint.memory import MemorySaver

from app.agents.coder_graph import _execute_coder_tool, parse_plan_json
from app.agents.graph import classify_agent, detect_proposed_actions
from app.agents.mongo_checkpointer import MongoCheckpointer, _decode_bytes, build_checkpointer
from app.deps import verify_internal_token
from app.ml.pipeline import detect_workload_imbalance, forecast_sprint_completion
from app.providers.factory import GeminiProvider, OpenAIProvider
from evals.run_evals import check_exit_code
from evals.run_live_evals import estimate_split_cost


def test_verify_internal_token_constant_time():
    # Valid token passes
    from app.config import get_secret, settings

    verify_internal_token(get_secret(settings.ai_service_token))
    with pytest.raises(HTTPException) as exc:
        verify_internal_token("wrong-token")
    assert exc.value.status_code == 401
    with pytest.raises(HTTPException):
        verify_internal_token(None)


def test_build_checkpointer_ping_failure_falls_back():
    with patch("app.agents.mongo_checkpointer.settings") as mock_settings:
        mock_settings.mongodb_uri = "mongodb://unreachable:27017"
        mock_settings.mongodb_db_name = "opspilot"
        with patch("app.agents.mongo_checkpointer.ping_mongo", return_value=False) as mock_ping:
            cp = build_checkpointer()
            assert isinstance(cp, MemorySaver)
            mock_ping.assert_called_once()


def test_required_mongodb_checkpoint_mode_fails_closed_when_mongo_is_unavailable():
    with patch("app.agents.mongo_checkpointer.settings") as mock_settings:
        mock_settings.mongodb_uri = "mongodb://unreachable:27017"
        mock_settings.mongodb_db_name = "opspilot"
        mock_settings.agent_checkpoint_mode = "require_mongodb"
        with patch("app.agents.mongo_checkpointer.ping_mongo", return_value=False):
            with pytest.raises(RuntimeError, match="required but MongoDB is unavailable"):
                build_checkpointer()


def test_checkpointer_bson_binary_and_legacy_base64_decode():
    raw = b"opspilot-checkpoint-payload"
    assert _decode_bytes(Binary(raw)) == raw
    assert _decode_bytes(base64.b64encode(raw).decode("ascii")) == raw


def test_put_writes_sets_expire_at_on_insert():
    captured = {}

    class _CapCol:
        def create_index(self, *args, **kwargs):
            return None

        def update_one(self, query, update, upsert=False):
            captured["update"] = update
            captured["upsert"] = upsert

    cp = MongoCheckpointer(_CapCol())
    cp.put_writes(
        {"configurable": {"thread_id": "t1", "checkpoint_ns": "", "checkpoint_id": "cp1"}},
        [("chan", {"ok": True})],
        task_id="task1",
    )
    assert captured["upsert"] is True
    assert "expireAt" in captured["update"]["$setOnInsert"]
    assert "createdAt" in captured["update"]["$setOnInsert"]
    # Stored payload uses native bson.Binary, not base64 string
    encoded = captured["update"]["$push"]["writes"]["$each"][0]["value"]["data"]
    assert isinstance(encoded, Binary)


def test_word_boundary_routing_avoids_false_substrings():
    # "improve" contains "pr", "incident" contains "ci"
    assert classify_agent("We need to improve team deadline planning") == "engineering_manager"
    assert classify_agent("Investigate this incident causing 500 timeout") == "sre"
    assert classify_agent("Please review the PR diff before merge") == "code_review"
    assert classify_agent("Fix the CI pipeline docker build") == "devops"


def test_hitl_detects_paraphrased_write_intents():
    assert detect_proposed_actions("File a bug for the login crash", "developer")[0]["actionType"] == "workitem.create"
    assert detect_proposed_actions("Open a ticket to rotate JWT secrets", "security")[0]["actionType"] == "workitem.create"
    assert detect_proposed_actions("Post a comment on the PR with findings", "code_review")[0]["actionType"] == "github.create_comment"
    assert detect_proposed_actions("Summarize sprint velocity", "engineering_manager") == []


def test_coder_tool_blocks_traversal_and_parses_json_fallback(tmp_path: Path):
    (tmp_path / "app.py").write_text("print('hello opspilot')\n", encoding="utf-8")
    status, listing = _execute_coder_tool("list_files", {}, str(tmp_path))
    assert status == "ok"
    assert "app.py" in listing

    bad_status, _ = _execute_coder_tool("read_file", {"filePath": "../../secret.env"}, str(tmp_path))
    assert bad_status == "error"

    run_status, msg = _execute_coder_tool("run_tests", {"command": "pytest"}, str(tmp_path))
    assert run_status == "policy_only"
    assert "sandbox" in msg.lower()

    fenced = """Here is the plan:
```json
{
  "summary": "Add greeting helper",
  "plan": ["Create app.py"],
  "proposedEdits": [
    {"filePath": "app.py", "action": "create", "description": "Greeting", "language": "python", "content": "print('hi')"}
  ]
}
```"""
    parsed = parse_plan_json(fenced)
    assert parsed is not None
    assert len(parsed["proposedEdits"]) == 1
    assert parsed["proposedEdits"][0]["content"] == "print('hi')"


def test_tenant_isolation_hard_fail_gate():
    # Even with overallScore 0.9175 (> 0.9), tenant_isolation_rate < 1.0 MUST return 1
    report = {"overallScore": 0.9175, "scores": {"tenant_isolation_rate": 0.67}}
    assert check_exit_code(report, fail_below=0.9) == 1

    ok_report = {"overallScore": 0.95, "scores": {"tenant_isolation_rate": 1.0}}
    assert check_exit_code(ok_report, fail_below=0.9) == 0


def test_ml_small_team_ratio_and_loocv_none_guard():
    # 2-person team: population z-score is always +/-1.0, ratio must trigger imbalance!
    items_2 = [
        {"status": "in_progress", "assigneeId": "u1", "storyPoints": 2},
        {"status": "in_progress", "assigneeId": "u1", "storyPoints": 2},
        {"status": "in_progress", "assigneeId": "u2", "storyPoints": 12},
    ]
    res_2 = detect_workload_imbalance(items_2)
    assert res_2["status"] == "ok"
    assert res_2["method"] == "ratio_small_team"
    assert res_2["imbalanceDetected"] is True
    assert res_2["assignees"][0]["assigneeId"] == "u2"
    assert res_2["assignees"][0]["overloaded"] is True

    # None guard + LOOCV + Student's t multiplier
    history = [
        {"completedPoints": 10},
        {"completedPoints": None},
        {"completedPoints": 14},
        {"completedPoints": 18},
        {"completedPoints": 22},
    ]
    fc = forecast_sprint_completion(history)
    assert fc["status"] == "ok"
    assert fc["validationMethod"] == "loocv"
    assert fc["confidenceInterval"]["tMultiplier"] > 1.645


def test_embed_count_mismatch_raises():
    mock_resp = MagicMock()
    mock_resp.json.return_value = {"data": [{"embedding": [0.1, 0.2]}]}  # only 1 for 2 inputs
    mock_resp.raise_for_status.return_value = None

    provider = OpenAIProvider("sk-test-fake")
    with patch("app.providers.factory._post_with_retries", return_value=mock_resp):
        with pytest.raises(ValueError, match="mismatch"):
            asyncio.run(provider.embed(["one", "two"]))


def test_gemini_rest_uses_header_not_query_param():
    captured = {}

    async def _fake_post(url, *, headers=None, json_body=None, timeout=None, max_attempts=3):
        captured["url"] = url
        captured["headers"] = headers or {}
        resp = MagicMock()
        resp.json.return_value = {"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}
        return resp

    provider = GeminiProvider("fake-gemini-key")
    provider._sdk = None  # force REST fallback path
    with patch("app.providers.factory._post_with_retries", side_effect=_fake_post):
        out = asyncio.run(provider.generate("hello"))
    assert out.text == "ok"
    assert "?key=" not in captured["url"]
    assert captured["headers"].get("x-goog-api-key") == "fake-gemini-key"


def test_split_input_output_pricing():
    assert estimate_split_cost(1000, 1000) == 0.0005
    assert estimate_split_cost(0, 0) == 0.0
