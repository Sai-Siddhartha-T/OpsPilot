"""Tests for durable MongoDB LangGraph checkpointer and W3C tracing."""

import time
from app.agents.mongo_checkpointer import MongoCheckpointer
from app.observability.tracing import make_span_record, parse_traceparent


class _InMemoryMongoCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, key, direction):
        self._docs.sort(key=lambda d: d.get(key, ""), reverse=(direction < 0))
        return self

    def limit(self, n):
        self._docs = self._docs[:n]
        return self

    def __iter__(self):
        return iter(self._docs)


class _FakeMongoCollection:
    """Shared backing store simulating MongoDB across checkpointer restarts."""

    def __init__(self):
        self.docs = []

    def create_index(self, *args, **kwargs):
        return None

    def _matches(self, doc, query):
        for k, v in query.items():
            if isinstance(v, dict) and "$lt" in v:
                if not (doc.get(k, "") < v["$lt"]):
                    return False
            elif doc.get(k) != v:
                return False
        return True

    def find_one(self, query):
        for d in self.docs:
            if self._matches(d, query):
                return dict(d)
        return None

    def find(self, query):
        return _InMemoryMongoCursor([dict(d) for d in self.docs if self._matches(d, query)])

    def update_one(self, query, update, upsert=False):
        target = None
        for d in self.docs:
            if self._matches(d, query):
                target = d
                break
        if target is None:
            if not upsert:
                return
            target = dict(query)
            if "$setOnInsert" in update:
                target.update(update["$setOnInsert"])
            self.docs.append(target)
        if "$set" in update:
            target.update(update["$set"])
        if "$push" in update:
            for field, spec in update["$push"].items():
                arr = target.setdefault(field, [])
                if isinstance(spec, dict) and "$each" in spec:
                    arr.extend(spec["$each"])
                else:
                    arr.append(spec)


def test_mongo_checkpointer_survives_instance_restart():
    shared_col = _FakeMongoCollection()
    saver_before_restart = MongoCheckpointer(shared_col)

    cfg = {"configurable": {"thread_id": "thread_durable_1", "checkpoint_ns": ""}}
    checkpoint = {"v": 1, "id": "cp_001", "ts": "2026-12-25T00:00:00Z", "channel_values": {"step": 2}, "channel_versions": {}, "versions_seen": {}, "pending_sends": []}
    saver_before_restart.put(cfg, checkpoint, {"source": "loop", "step": 2}, {})
    saver_before_restart.put_writes(
        {"configurable": {"thread_id": "thread_durable_1", "checkpoint_ns": "", "checkpoint_id": "cp_001"}},
        [("approval", {"status": "pending"})],
        task_id="task_abc",
    )

    # Simulate AI-service restart with a brand new checkpointer instance
    saver_after_restart = MongoCheckpointer(shared_col)
    restored = saver_after_restart.get_tuple(cfg)
    assert restored is not None
    assert restored.checkpoint["id"] == "cp_001"
    assert restored.checkpoint["channel_values"] == {"step": 2}
    assert restored.metadata["step"] == 2
    assert len(restored.pending_writes) == 1
    assert restored.pending_writes[0][1] == "approval"


def test_w3c_traceparent_and_secret_redaction():
    header = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
    ctx = parse_traceparent(header)
    assert ctx["traceId"] == "4bf92f3577b34da6a3ce929d0e0e4736"
    assert ctx["parentSpanId"] == "00f067aa0ba902b7"

    span = make_span_record(
        "agent.supervisor",
        trace_ctx=ctx,
        started_at=time.perf_counter(),
        attributes={"agent": "sre", "api_token": "MUST_NOT_LEAK", "secretKey": "NOPE", "tokens": 120},
    )
    assert span["traceId"] == ctx["traceId"]
    assert span["parentSpanId"] == ctx["parentSpanId"]
    assert "api_token" not in span["attributes"]
    assert "secretKey" not in span["attributes"]
    assert span["attributes"]["agent"] == "sre"
