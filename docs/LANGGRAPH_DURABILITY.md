# LangGraph Durability & Checkpoint Architecture

- **Checkpointer:** `apps/ai-service/app/agents/mongo_checkpointer.py` (`MongoCheckpointer`, `build_checkpointer()`).
- **Storage:** MongoDB collection `langgraph_checkpoints` with unique index `(thread_id, checkpoint_ns, checkpoint_id)` and TTL index on `expireAt` (14-day default).
- **Fallback:** `MemorySaver` when `MONGODB_URI` is unset (offline unit tests).
- **HITL Integration:** `hitl_gate_node` pauses via `interrupt()`; Node.js persists `AIActionRequest` before broadcasting; authorized decision resumes via `Command(resume=decision)` on the original `thread_id`.
- **Verification:** `apps/ai-service/tests/test_durability.py` verifies restoration across fresh checkpointer instances (simulating AI-service restart).
