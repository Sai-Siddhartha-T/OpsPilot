"""Application configuration with SecretStr protection & production guardrails."""

from pathlib import Path
from typing import Literal
from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_PARENTS = Path(__file__).resolve().parents
ROOT_ENV = (_PARENTS[3] / ".env") if len(_PARENTS) > 3 else (_PARENTS[-1] / ".env")

ProviderName = Literal["gemini", "openai", "anthropic", "ollama"]
_DEFAULT_DEV_TOKEN = "dev-internal-ai-token"

# Strictly live-verified Gemini 3 models + Gemini 4 Hydrogen (zero retired gemini-2.5-* models).
# Fastest currently responding models are ordered first for snappy UX and reliable fallbacks.
GEMINI_ALLOWED_MODELS: tuple[str, ...] = (
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.1-flash-lite-preview",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.5-flash",
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV) if ROOT_ENV.exists() else ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_service_env: str = "development"
    ai_service_token: SecretStr = SecretStr(_DEFAULT_DEV_TOKEN)
    default_llm_provider: ProviderName = "gemini"
    default_embedding_provider: ProviderName = "gemini"
    agent_memory_embedding_provider: ProviderName | None = None
    agent_checkpoint_mode: Literal["require_mongodb", "allow_memory_fallback"] | None = None

    gemini_api_key: SecretStr | None = None
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_fallback_models: tuple[str, ...] = GEMINI_ALLOWED_MODELS
    gemini_live_model: str | None = None
    openai_api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = None
    ollama_base_url: str | None = None
    ollama_model: str = "llama3.2:latest"

    mongodb_uri: SecretStr | None = None
    mongodb_db_name: str = "opspilot"
    opspilot_api_url: str = "http://localhost:4000"
    coder_workspace_root: str | None = None

    @model_validator(mode="after")
    def _enforce_production_secrets(self) -> "Settings":
        if self.agent_checkpoint_mode is None:
            self.agent_checkpoint_mode = (
                "require_mongodb" if self.ai_service_env.lower() == "production" else "allow_memory_fallback"
            )
        if self.ai_service_env.lower() == "production":
            if self.agent_checkpoint_mode != "require_mongodb":
                raise ValueError("Production requires AGENT_CHECKPOINT_MODE=require_mongodb")
            token = self.ai_service_token.get_secret_value().strip()
            if not token or token == _DEFAULT_DEV_TOKEN:
                raise ValueError(
                    "AI_SERVICE_TOKEN must be set to a strong non-default secret in production"
                )
        return self


def get_secret(value: SecretStr | str | None) -> str:
    """Safely unwraps SecretStr (or plain str in unit test monkeypatches)."""
    if value is None:
        return ""
    if isinstance(value, SecretStr):
        return value.get_secret_value()
    return str(value)


settings = Settings()
