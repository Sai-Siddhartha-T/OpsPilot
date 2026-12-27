import asyncio

from app.agents import memory


def test_memory_deduplicates_normalized_summaries(monkeypatch):
    monkeypatch.setattr(memory, "_get_mongo_collection", lambda: None)
    memory.clear_local_memory()
    try:
        first = memory.store_memory(org_id="test", workspace_id="workspace", agent="developer", summary="Use a queue")
        second = memory.store_memory(org_id="test", workspace_id="workspace", agent="developer", summary=" use  a queue ")
        assert first["memoryId"] == second["memoryId"]
        assert len(memory.retrieve_memory(org_id="test", workspace_id="workspace")) == 1
    finally:
        memory.clear_local_memory()


def test_async_memory_uses_embeddings_for_storage_and_queries(monkeypatch):
    calls = []

    async def embed(text):
        calls.append(text)
        return [0.25, 0.75]

    def store(**kwargs):
        assert kwargs["embedding"] == [0.25, 0.75]
        return {"memoryId": "example"}

    def retrieve(**kwargs):
        assert kwargs["query_embedding"] == [0.25, 0.75]
        return []

    monkeypatch.setattr(memory, "_embed_memory_text", embed)
    monkeypatch.setattr(memory, "store_memory", store)
    monkeypatch.setattr(memory, "retrieve_memory", retrieve)
    asyncio.run(memory.astore_memory(org_id="test", workspace_id="ws", agent="developer", summary="Decision"))
    asyncio.run(memory.aretrieve_memory(org_id="test", workspace_id="ws", query="Relevant decision"))
    assert calls == ["Decision", "Relevant decision"]
