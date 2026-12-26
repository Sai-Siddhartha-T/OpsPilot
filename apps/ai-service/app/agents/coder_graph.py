from typing import Any, TypedDict
from pydantic import BaseModel, Field
from langgraph.graph import END, START, StateGraph
from app.providers.factory import get_llm_provider

CODER_TOOL_DECLARATIONS: list[dict[str, Any]] = [
    {
        "name": "list_files",
        "description": "List files inside the scoped repository workspace.",
        "parameters": {"type": "object", "properties": {"subDir": {"type": "string"}}},
    },
    {
        "name": "read_file",
        "description": "Read a UTF-8 file from the scoped repository workspace.",
        "parameters": {
            "type": "object",
            "properties": {"filePath": {"type": "string"}},
            "required": ["filePath"],
        },
    },
    {
        "name": "search_code",
        "description": "Case-insensitive code search inside the workspace.",
        "parameters": {
            "type": "object",
            "properties": {"query": {"type": "string"}},
            "required": ["query"],
        },
    },
    {
        "name": "create_file",
        "description": "Create a new file inside the scoped workspace.",
        "parameters": {
            "type": "object",
            "properties": {"filePath": {"type": "string"}, "content": {"type": "string"}},
            "required": ["filePath", "content"],
        },
    },
    {
        "name": "edit_file",
        "description": "Replace a target snippet inside an existing workspace file.",
        "parameters": {
            "type": "object",
            "properties": {
                "filePath": {"type": "string"},
                "target": {"type": "string"},
                "replacement": {"type": "string"},
            },
            "required": ["filePath", "target", "replacement"],
        },
    },
    {
        "name": "run_tests",
        "description": "Run test command inside the network-isolated Docker sandbox.",
        "parameters": {"type": "object", "properties": {"command": {"type": "string"}}},
    },
    {
        "name": "run_build",
        "description": "Run build command inside the network-isolated Docker sandbox.",
        "parameters": {"type": "object", "properties": {"command": {"type": "string"}}},
    },
    {
        "name": "inspect_errors",
        "description": "Extract structured error lines from build or test logs.",
        "parameters": {"type": "object", "properties": {"logs": {"type": "string"}}},
    },
    {
        "name": "git_status",
        "description": "Inspect short git branch and working tree status.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "name": "create_branch",
        "description": "Create or checkout a feature branch in the scoped workspace.",
        "parameters": {
            "type": "object",
            "properties": {"branchName": {"type": "string"}},
            "required": ["branchName"],
        },
    },
    {
        "name": "create_commit",
        "description": "Stage and commit workspace changes locally.",
        "parameters": {
            "type": "object",
            "properties": {"message": {"type": "string"}},
            "required": ["message"],
        },
    },
    {
        "name": "create_pull_request",
        "description": "Request creation of a GitHub PR (ALWAYS paused for human approval).",
        "parameters": {
            "type": "object",
            "properties": {
                "repoFullName": {"type": "string"},
                "title": {"type": "string"},
                "body": {"type": "string"},
                "headBranch": {"type": "string"},
                "baseBranch": {"type": "string"},
            },
            "required": ["title"],
        },
    },
]


class ProposedEdit(BaseModel):
    filePath: str
    action: str = Field(default="edit")
    description: str
    language: str = Field(default="text")
    content: str = Field(default="")


class CodingPlanOutput(BaseModel):
    summary: str
    plan: list[str]
    proposedEdits: list[ProposedEdit] = Field(default_factory=list)


class CoderState(TypedDict, total=False):
    org_id: str
    repo_full_name: str
    task_prompt: str
    base_branch: str
    llm_provider: str | None
    plan: list[str]
    proposed_edits: list[dict[str, Any]]
    summary: str
    tool_steps: list[dict[str, Any]]
    provider: str | None
    model: str | None


async def plan_node(state: CoderState) -> CoderState:
    repo = state["repo_full_name"]
    task = state["task_prompt"]
    system = (
        "You are OpsPilot's Autonomous Developer Agent. Produce a concise, concrete "
        "engineering implementation plan and up to 6 proposed file edits. For EVERY "
        "proposedEdit, include the complete, working, reviewable file source in `content` "
        "(no placeholders or ellipses) and a short `language` tag (e.g., html, javascript, "
        "python, json, markdown). Never include secrets, API keys, private keys, or .env files. "
        "Never claim you already pushed code or opened a PR; PR creation always requires human approval."
    )
    prompt = (
        f"Repository: {repo} (base branch: {state.get('base_branch', 'main')})\n"
        f"Task: {task}\n\n"
        "Respond with a clear step-by-step plan and proposedEdits containing full file content."
    )

    tool_steps = list(state.get("tool_steps", []))
    try:
        llm = get_llm_provider(state.get("llm_provider"))
        if hasattr(llm, "generate_structured"):
            res = await llm.generate_structured(
                prompt=prompt,
                response_schema=CodingPlanOutput,
                system=system,
            )
            data = res["data"]
            raw_edits = data.get("proposedEdits", [])[:6]
            edits_with_code = sum(1 for e in raw_edits if str(e.get("content", "")).strip())
            tool_steps.append(
                {
                    "tool": "plan_generation",
                    "args": {"repoFullName": repo, "filesCount": len(raw_edits)},
                    "resultSummary": (
                        f"Generated {len(data.get('plan', []))} steps & "
                        f"{edits_with_code}/{len(raw_edits)} file contents via structured output"
                    ),
                    "status": "ok",
                }
            )
            return {
                "summary": data.get("summary", ""),
                "plan": data.get("plan", []),
                "proposed_edits": raw_edits,
                "provider": res.get("provider"),
                "model": res.get("model"),
                "tool_steps": tool_steps,
            }

        res = await llm.generate(prompt=prompt, system=system)
        tool_steps.append(
            {
                "tool": "plan_generation",
                "args": {"repoFullName": repo},
                "resultSummary": "Generated plan text",
                "status": "ok",
            }
        )
        return {
            "summary": res.text[:500],
            "plan": [line.strip("-* ").strip() for line in res.text.splitlines() if line.strip()][:8],
            "proposed_edits": [],
            "provider": res.provider,
            "model": res.model,
            "tool_steps": tool_steps,
        }
    except Exception as exc:
        tool_steps.append(
            {
                "tool": "plan_generation",
                "args": {"repoFullName": repo},
                "resultSummary": f"Fallback plan ({str(exc)[:100]})",
                "status": "error",
            }
        )
        return {
            "summary": f"Fallback plan prepared for {repo} (LLM unavailable).",
            "plan": [
                "list_files — map repository layout",
                "search_code — locate target modules and tests",
                "edit_file / create_file — implement requested changes",
                "run_tests & run_build — verify inside isolated Docker sandbox",
                "create_pull_request — pause for human review & approval",
            ],
            "proposed_edits": [],
            "provider": None,
            "model": None,
            "tool_steps": tool_steps,
        }


def build_coder_graph():
    builder = StateGraph(CoderState)
    builder.add_node("planner", plan_node)
    builder.add_edge(START, "planner")
    builder.add_edge("planner", END)
    return builder.compile()


coder_graph = build_coder_graph()
