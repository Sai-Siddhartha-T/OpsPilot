"""Regression tests for production secret enforcement in Settings."""

import pytest
from pydantic import ValidationError
from app.config import Settings


def test_production_rejects_default_ai_service_token():
    with pytest.raises(ValidationError, match="AI_SERVICE_TOKEN"):
        Settings(
            _env_file=None,
            ai_service_env="production",
            ai_service_token="dev-internal-ai-token",
        )


def test_production_accepts_strong_non_default_token():
    cfg = Settings(
        _env_file=None,
        ai_service_env="production",
        ai_service_token="strong-non-default-test-token-32chars",
    )
    assert cfg.ai_service_env == "production"


def test_development_allows_default_token():
    cfg = Settings(
        _env_file=None,
        ai_service_env="development",
        ai_service_token="dev-internal-ai-token",
    )
    assert cfg.ai_service_env == "development"
