"""Autonomous Developer Agent LangGraph workflow with bounded tool-calling loop.

Replaces the one-shot planner with `START -> planner <-> tool_node -> END` (max_iterations
guarded). Executes safe read/search tools inside an explicitly scoped `workspace_dir`
(blocking path traversal), reports honest `policy_only` status for sandboxed test/build
commands when no host runner is mounted, and parses fenced/raw JSON in non-Gemini fallback.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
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

_READ_TOOLS = {"list_files", "read_file", "search_code", "run_tests", "run_build"}
_EXPLORATION_DECLARATIONS = [t for t in CODER_TOOL_DECLARATIONS if t["name"] in _READ_TOOLS]
_MAX_TOOL_ITERATIONS = 4
_JSON_BLOCK_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL)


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
    llm_model: str | None
    workspace_dir: str | None
    iteration: int
    pending_tool_calls: list[dict[str, Any]]
    tool_observations: list[str]
    plan: list[str]
    proposed_edits: list[dict[str, Any]]
    summary: str
    tool_steps: list[dict[str, Any]]
    provider: str | None
    model: str | None


def _safe_resolve(workspace_dir: str, rel_path: str) -> Path | None:
    """Resolves a relative path strictly inside workspace_dir (blocks traversal)."""
    root = Path(workspace_dir).resolve()
    target = (root / rel_path).resolve()
    if target == root or root in target.parents:
        return target
    return None


def _execute_coder_tool(name: str, args: dict[str, Any], workspace_dir: str | None) -> tuple[str, str]:
    """Executes safe read/search tools locally when workspace_dir is mounted."""
    if name in ("run_tests", "run_build"):
        return ("policy_only", f"{name} skipped: sandbox runner not attached in policy-only mode.")

    if not workspace_dir:
        return ("ok", f"{name}: no local workspace_dir attached; proceeding with repo metadata.")

    if name == "list_files":
        sub = str(args.get("subDir") or "")
        target = _safe_resolve(workspace_dir, sub)
        if target is None or not target.exists():
            return ("error", f"Path outside workspace or missing: {sub}")
        files = [
            str(p.relative_to(Path(workspace_dir).resolve())).replace("\\", "/")
            for p in sorted(target.rglob("*"))
            if p.is_file() and ".git" not in p.parts
        ][:60]
        return ("ok", "\n".join(files) or "(empty directory)")

    if name == "read_file":
        rel = str(args.get("filePath") or "")
        target = _safe_resolve(workspace_dir, rel)
        if target is None or not target.is_file():
            return ("error", f"File not found or outside workspace: {rel}")
        return ("ok", target.read_text(encoding="utf-8", errors="replace")[:4000])

    if name == "search_code":
        query = str(args.get("query") or "").strip().lower()
        if not query:
            return ("error", "Empty search query")
        root = Path(workspace_dir).resolve()
        hits: list[str] = []
        for p in sorted(root.rglob("*")):
            if not p.is_file() or ".git" in p.parts or p.stat().st_size > 200_000:
                continue
            try:
                for lineno, line in enumerate(p.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
                    if query in line.lower():
                        rel = str(p.relative_to(root)).replace("\\", "/")
                        hits.append(f"{rel}:{lineno}: {line.strip()[:140]}")
                        if len(hits) >= 20:
                            return ("ok", "\n".join(hits))
            except OSError:
                continue
        return ("ok", "\n".join(hits) or f"No matches for '{query}'")

    return ("error", f"Unsupported tool in planner loop: {name}")


def parse_plan_json(raw_text: str) -> dict[str, Any] | None:
    """Attempts to extract and validate CodingPlanOutput JSON from raw or fenced LLM text."""
    if not raw_text:
        return None
    candidates: list[str] = []
    match = _JSON_BLOCK_RE.search(raw_text)
    if match:
        candidates.append(match.group(1))
    stripped = raw_text.strip()
    if stripped.startswith("{") and stripped.endswith("}"):
        candidates.append(stripped)
    for cand in candidates:
        try:
            parsed = CodingPlanOutput.model_validate(json.loads(cand))
            return parsed.model_dump()
        except Exception:
            continue
    return None


async def planner_node(state: CoderState) -> CoderState:
    repo = state["repo_full_name"]
    task = state["task_prompt"]
    iteration = int(state.get("iteration", 0))
    observations = list(state.get("tool_observations", []))
    tool_steps = list(state.get("tool_steps", []))
    workspace_dir = state.get("workspace_dir")

    system = (
        "You are OpsPilot's Autonomous Developer Agent. Produce a concise, concrete "
        "engineering implementation plan and up to 6 proposed file edits. For EVERY "
        "proposedEdit, include the complete, working, reviewable file source in `content` "
        "(no placeholders or ellipses) and a short `language` tag (e.g., html, javascript, "
        "python, json, markdown). Never include secrets, API keys, private keys, or .env files. "
        "Never claim you already pushed code or opened a PR; PR creation always requires human approval."
    )
    obs_block = "\n\n".join(observations[-4:])
    prompt = (
        f"Repository: {repo} (base branch: {state.get('base_branch', 'main')})\n"
        f"Task: {task}\n"
        + (f"\nWorkspace Tool Observations:\n{obs_block}\n" if obs_block else "")
        + "\nRespond with a clear step-by-step plan and proposedEdits containing full file content."
    )

    try:
        llm = get_llm_provider(state.get("llm_provider"))
        requested_model = state.get("llm_model") or None
        sdk = getattr(llm, "_sdk", None)

        # Tool exploration turn when workspace_dir is attached & iterations remain
        if workspace_dir and iteration < _MAX_TOOL_ITERATIONS and sdk is not None and hasattr(sdk, "generate_with_tools"):
            explore = await sdk.generate_with_tools(
                prompt=prompt,
                function_declarations=_EXPLORATION_DECLARATIONS,
                system=(
                    "Inspect the scoped repository workspace using list_files, read_file, or search_code "
                    "before proposing edits. If you already have enough context, respond without tool calls."
                ),
                model=requested_model,
            )
            calls = explore.get("toolCalls") or []
            if calls:
                return {
                    "pending_tool_calls": calls[:4],
                    "iteration": iteration + 1,
                    "provider": explore.get("provider"),
                    "model": explore.get("model"),
                    "tool_steps": tool_steps,
                }

        # Structured plan & full source generation
        if hasattr(llm, "generate_structured"):
            res = await llm.generate_structured(
                prompt=prompt,
                response_schema=CodingPlanOutput,
                system=system,
                model=requested_model,
            )
            data = res["data"]
            raw_edits = data.get("proposedEdits", [])[:6]
            edits_with_code = sum(1 for e in raw_edits if str(e.get("content", "")).strip())
            tool_steps.append(
                {
                    "tool": "plan_generation",
                    "args": {"repoFullName": repo, "filesCount": len(raw_edits), "iterations": iteration},
                    "resultSummary": (
                        f"Generated {len(data.get('plan', []))} steps & "
                        f"{edits_with_code}/{len(raw_edits)} file contents via structured output"
                    ),
                    "status": "ok",
                }
            )
            return {
                "pending_tool_calls": [],
                "summary": data.get("summary", ""),
                "plan": data.get("plan", []),
                "proposed_edits": raw_edits,
                "provider": res.get("provider"),
                "model": res.get("model"),
                "tool_steps": tool_steps,
            }

        # Non-Gemini / text fallback: request JSON and validate via CodingPlanOutput
        json_prompt = (
            prompt
            + '\n\nReturn strict JSON matching {"summary": string, "plan": [string], '
            '"proposedEdits": [{"filePath": string, "action": "create"|"edit", '
            '"description": string, "language": string, "content": string}]}.'
        )
        res = await llm.generate(prompt=json_prompt, system=system, model=requested_model)
        parsed = parse_plan_json(res.text)
        if parsed is not None:
            raw_edits = parsed.get("proposedEdits", [])[:6]
            tool_steps.append(
                {
                    "tool": "plan_generation",
                    "args": {"repoFullName": repo, "filesCount": len(raw_edits)},
                    "resultSummary": f"Parsed JSON plan with {len(raw_edits)} proposed edit(s)",
                    "status": "ok",
                }
            )
            return {
                "pending_tool_calls": [],
                "summary": parsed.get("summary", ""),
                "plan": parsed.get("plan", []),
                "proposed_edits": raw_edits,
                "provider": res.provider,
                "model": res.model,
                "tool_steps": tool_steps,
            }

        tool_steps.append(
            {
                "tool": "plan_generation",
                "args": {"repoFullName": repo},
                "resultSummary": "Generated plan text (no JSON block detected)",
                "status": "ok",
            }
        )
        return {
            "pending_tool_calls": [],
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
            "pending_tool_calls": [],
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


def tool_node(state: CoderState) -> CoderState:
    """Executes pending exploration tool calls requested by planner_node."""
    calls = state.get("pending_tool_calls") or []
    workspace_dir = state.get("workspace_dir")
    observations = list(state.get("tool_observations", []))
    tool_steps = list(state.get("tool_steps", []))

    for call in calls:
        name = str(call.get("name") or "")
        args = call.get("args") or {}
        status, output = _execute_coder_tool(name, args, workspace_dir)
        observations.append(f"[{name}({args})] -> ({status})\n{output[:1200]}")
        tool_steps.append(
            {
                "tool": name,
                "args": args,
                "resultSummary": output[:160],
                "status": status,
            }
        )

    return {
        "pending_tool_calls": [],
        "tool_observations": observations,
        "tool_steps": tool_steps,
    }


def _route_after_planner(state: CoderState) -> str:
    if state.get("pending_tool_calls") and int(state.get("iteration", 0)) <= _MAX_TOOL_ITERATIONS:
        return "tools"
    return END


def build_coder_graph():
    builder = StateGraph(CoderState)
    builder.add_node("planner", planner_node)
    builder.add_node("tools", tool_node)
    builder.add_edge(START, "planner")
    builder.add_conditional_edges("planner", _route_after_planner, {"tools": "tools", END: END})
    builder.add_edge("tools", "planner")
    return builder.compile()


coder_graph = build_coder_graph()
