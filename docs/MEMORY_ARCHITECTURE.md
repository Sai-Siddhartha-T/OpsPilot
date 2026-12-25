# OpsPilot Memory Architecture

OpsPilot separates three memory tiers:
1. **Semantic Memory (Company Brain):** Technical docs and ADRs in MongoDB Atlas Vector Search (`knowledge_chunks`, `vector_index`).
2. **Episodic Memory:** Past incident outcomes, agent runs, and approved/rejected proposals in MongoDB `agent_memory` (`apps/ai-service/app/agents/memory.py`) strictly scoped by `(orgId, workspaceId)` with `provenance` and `expireAt` TTL.
3. **Procedural Memory:** Engineering policies and runbooks stored with `memoryType: "procedural"` and explicit review/deletion via `delete_memory()`.
