# LangGraph Durability & Checkpoint Architecture

- **Checkpointer:** `apps/ai-service/app/agents/mongo_checkpointer.py` (`MongoCheckpointer`, `build_checkpointer()`).
- **Storage:** MongoDB collection `langgraph_checkpoints` with unique index `(thread_id, checkpoint_ns, checkpoint_id)` and TTL index on `expireAt` (14-day default).
- **Fallback:** Production defaults to `require_mongodb` and fails closed; development may use `allow_memory_fallback` when MongoDB is unavailable or unset.
- **HITL Integration:** `hitl_gate_node` pauses via `interrupt()`; Node.js persists `AIActionRequest` before broadcasting; authorized decision resumes via `Command(resume=decision)` on the original `thread_id`.
- **Verification:** `apps/ai-service/tests/test_durability.py` verifies restoration across fresh checkpointer instances (simulating AI-service restart).
# Checkpoint policy update

The API configuration now exposes `AGENT_CHECKPOINT_MODE`. Production defaults to `require_mongodb`, rejects an explicit memory-only mode, and fails checkpoint initialization if MongoDB is unavailable. Development can use `allow_memory_fallback`. AI `/ready` returns checkpoint mode and availability so a memory-backed development process is not represented as durable.

See [backend durability foundations](ENTERPRISE_BACKEND_FOUNDATIONS.md) for the operational boundaries and [the remediation report](audit/FINAL_REMEDIATION_REPORT.md) for current test evidence.
