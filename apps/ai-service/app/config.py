from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

_PARENTS = Path(__file__).resolve().parents
ROOT_ENV = (_PARENTS[3] / ".env") if len(_PARENTS) > 3 else (_PARENTS[-1] / ".env")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV) if ROOT_ENV.exists() else ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_service_env: str = "development"
    ai_service_token: str = "dev-internal-ai-token"
    default_llm_provider: str = "gemini"
    default_embedding_provider: str = "gemini"

    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.5-flash"
    gemini_live_model: str | None = None
    openai_api_key: str | None = None
    anthropic_api_key: str | None = None
    ollama_base_url: str = "http://localhost:11434"

    mongodb_uri: str | None = None
    mongodb_db_name: str = "opspilot"


settings = Settings()
