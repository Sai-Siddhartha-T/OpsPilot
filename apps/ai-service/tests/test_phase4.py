import pytest
from app.rag.chunker import chunk_text
from app.rag.store import build_vector_search_pipeline, build_chunk_documents
from app.providers.factory import get_llm_provider, get_embedding_provider


def test_chunk_text_overlapping():
    sample = ("Paragraph one with important architecture details. " * 25) + "\n\n" + (
        "Paragraph two about webhook verification. " * 25
    )
    chunks = chunk_text(sample, chunk_size=400, overlap=80)
    assert len(chunks) >= 3
    assert all(len(c) > 0 for c in chunks)


def test_vector_search_pipeline_enforces_org_id():
    with pytest.raises(ValueError):
        build_vector_search_pipeline(org_id="", query_embedding=[0.1, 0.2])

    pipeline = build_vector_search_pipeline(
        org_id="org-123",
        workspace_id="ws-1",
        source_type="runbook",
        query_embedding=[0.1, 0.2, 0.3],
        limit=5,
    )
    stage = pipeline[0]["$vectorSearch"]
    assert stage["index"] == "vector_index"
    assert stage["filter"]["orgId"] == "org-123"
    assert stage["filter"]["workspaceId"] == "ws-1"
    assert stage["filter"]["sourceType"] == "runbook"
    assert stage["limit"] == 5


def test_build_chunk_documents_metadata():
    docs = build_chunk_documents(
        org_id="org-1",
        doc_id="doc-1",
        title="Runbook",
        source_type="runbook",
        chunks=["a", "b"],
        embeddings=[[0.1], [0.2]],
    )
    assert len(docs) == 2
    assert docs[0]["orgId"] == "org-1"
    assert docs[1]["chunkIndex"] == 1


def test_provider_factory_rejects_unknown_provider():
    with pytest.raises(ValueError, match="Unsupported LLM provider"):
        get_llm_provider("unknown-llm")
    with pytest.raises(ValueError, match="Unsupported embedding provider"):
        get_embedding_provider("anthropic")
