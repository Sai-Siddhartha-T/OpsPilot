from app.config import settings
from app.providers.factory import get_embedding_provider, get_llm_provider


def test_ollama_provider_uses_configured_local_model(monkeypatch):
    monkeypatch.setattr(settings, "ollama_base_url", "http://localhost:11434")
    monkeypatch.setattr(settings, "ollama_model", "llama3.2:latest")

    llm = get_llm_provider("ollama")
    embeddings = get_embedding_provider("ollama")

    assert llm.base_url == "http://localhost:11434"
    assert llm.default_model == "llama3.2:latest"
    assert embeddings.default_model == "llama3.2:latest"
    assert embeddings.default_embed_model == "nomic-embed-text"
