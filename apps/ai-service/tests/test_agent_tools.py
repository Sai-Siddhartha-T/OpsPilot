import asyncio

from app.agents import graph
from app.prompts.voice import build_voice_function_declarations


def test_voice_declarations_are_filtered_from_node_authorized_catalog():
    declarations = build_voice_function_declarations([
        "project.list",
        "github.list_repositories",
        "nav.open_route",
        "coder.launch_session",
    ])
    by_name = {entry["name"]: entry for entry in declarations}
    assert "github_list_repositories" in by_name
    assert "github_get_repo_readme" not in by_name
    assert by_name["opspilot_execute_action"]["parameters"]["properties"]["toolName"]["enum"] == ["coder.launch_session"]
    assert by_name["opspilot_query"]["parameters"]["properties"]["toolName"]["enum"] == ["project.list"]
    assert "coder_launch_session" in by_name


def test_langgraph_specialist_executes_authorized_tools_and_replans_with_evidence(monkeypatch):
    calls = []

    class FakeProvider:
        name = "test-provider"
        default_model = "test-model"

        def __init__(self):
            self.turn = 0

        async def generate_structured(self, **kwargs):
            self.turn += 1
            if self.turn == 1:
                return {
                    "data": {
                        "response": "",
                        "tool_calls": [{"name": "project.list", "args": {"limit": "1"}}],
                    },
                    "provider": self.name,
                    "model": self.default_model,
                }
            return {
                "data": {
                    "response": "The tenant has one project. This is based on the retrieved project list.",
                    "tool_calls": [],
                },
                "provider": self.name,
                "model": self.default_model,
            }

    async def fake_execute(**kwargs):
        calls.append(kwargs)
        return {
            "status": "succeeded",
            "toolName": "project.list",
            "executionId": "exec-1",
            "evidence": {
                "toolName": "project.list",
                "executionId": "exec-1",
                "sourceModule": "projects",
                "retrievedAt": "2026-12-27T00:00:00Z",
                "status": "succeeded",
                "provenance": "mongodb",
                "recordCount": 1,
            },
            "data": {"count": 1, "projects": [{"name": "Alpha"}]},
        }

    monkeypatch.setattr(graph, "get_llm_provider", lambda _provider: FakeProvider())
    monkeypatch.setattr(graph, "execute_authorized_tool", fake_execute)

    result = asyncio.run(
        graph._run_single_specialist(
            agent_key="engineering_manager",
            prompt="Investigate the active project and report the facts.",
            context=None,
            llm_provider=None,
            tool_catalog=[{
                "name": "project.list",
                "description": "List projects",
                "category": "projects",
                "operation": "read",
                "risk": "R0",
                "inputSchema": {
                    "type": "object",
                    "properties": {"limit": {"type": "integer"}},
                },
            }],
            delegation_token="signed-test-delegation",
            thread_id="thread-test",
            run_id="run-test",
        )
    )

    assert len(calls) == 1
    assert calls[0]["args"] == {"limit": 1}
    assert result["status"] == "completed"
    assert result["toolResults"][0]["executionId"] == "exec-1"
    assert result["evidence"][0]["provenance"] == "mongodb"
    assert "one project" in result["content"]


def test_model_tool_argument_normalization_only_coerces_numeric_schema_fields():
    schema = {
        "type": "object",
        "properties": {
            "limit": {"type": "integer"},
            "ratio": {"type": "number"},
            "title": {"type": "string"},
        },
    }

    assert graph._normalize_model_tool_args(
        {"limit": "25", "ratio": "1.5", "title": "25"}, schema
    ) == {"limit": 25, "ratio": 1.5, "title": "25"}
    assert graph._normalize_model_tool_args({"limit": "2.5"}, schema) == {"limit": "2.5"}


def test_langgraph_does_not_expose_write_tools_without_explicit_mutation(monkeypatch):
    executed = []

    class FakeProvider:
        name = "test-provider"
        default_model = "test-model"

        async def generate(self, **kwargs):
            return type("LLMResponse", (), {
                "text": "No write was performed.",
                "provider": self.name,
                "model": self.default_model,
                "usage": {},
            })()

        async def generate_structured(self, **kwargs):
            return {
                "data": {"response": "No write was performed.", "tool_calls": []},
                "provider": self.name,
                "model": self.default_model,
            }

    async def fake_execute(**kwargs):
        executed.append(kwargs)
        return {"status": "succeeded"}

    monkeypatch.setattr(graph, "get_llm_provider", lambda _provider: FakeProvider())
    monkeypatch.setattr(graph, "execute_authorized_tool", fake_execute)

    result = asyncio.run(
        graph._run_single_specialist(
            agent_key="engineering_manager",
            prompt="Investigate overdue tasks; do not modify anything.",
            context=None,
            llm_provider=None,
            tool_catalog=[{
                "name": "workitem.update_status",
                "description": "Update status",
                "category": "engineering",
                "operation": "write",
                "risk": "R2",
                "inputSchema": {"type": "object"},
            }],
            delegation_token="signed-test-delegation",
            thread_id="thread-test",
            run_id="run-test",
            allow_writes=False,
        )
    )

    assert executed == []
    assert result["toolResults"] == []
    assert result["content"] == "No write was performed."


def test_explicit_project_inventory_request_overrides_security_router_choice(monkeypatch):
    router_calls = []

    class MisroutingProvider:
        async def generate_structured(self, **kwargs):
            router_calls.append(kwargs)
            return {"data": {"primary_agent": "security", "collaborators": []}}

    monkeypatch.setattr(graph, "get_llm_provider", lambda _provider: MisroutingProvider())

    targets = asyncio.run(
        graph.classify_agent_async(
            'JARVIS, list all projects I am authorized to access.',
            llm_provider="gemini",
            collaborative=False,
        )
    )

    assert targets == ["engineering_manager"]
    assert router_calls == []
