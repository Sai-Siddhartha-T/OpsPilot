import asyncio
import logging
import re
import time
from typing import Any, TypedDict
from pydantic import BaseModel, Field
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt
from app.agents.memory import aretrieve_memory, astore_memory
from app.agents.mongo_checkpointer import build_checkpointer
from app.providers.factory import get_llm_provider

logger = logging.getLogger(__name__)

# Conservative blended estimate per 1K tokens (USD) for telemetry visibility
COST_PER_1K_TOKENS = {
    "gemini": 0.00035,
    "openai": 0.00060,
    "anthropic": 0.00300,
    "ollama": 0.0,
}

AGENT_SPECS: dict[str, dict[str, str]] = {
    "engineering_manager": {
        "title": "Engineering Manager Agent",
        "system": (
            "You are OpsPilot's Engineering Manager Agent. Focus on sprint health, delivery risks, "
            "workload balancing, standup summaries, and prioritization. Cite evidence from the prompt/context."
        ),
        "keywords": "sprint velocity risk roadmap capacity standup deadline blocker manage team",
    },
    "developer": {
        "title": "Developer Agent",
        "system": (
            "You are OpsPilot's Developer Agent. Focus on task breakdown, clean architecture, "
            "implementation steps, API contracts, and code suggestions."
        ),
        "keywords": "implement build feature api code refactor endpoint schema function",
    },
    "code_review": {
        "title": "Code Review Agent",
        "system": (
            "You are OpsPilot's Code Review Agent. Inspect PR changes for correctness, edge cases, "
            "maintainability, error handling, and clarity."
        ),
        "keywords": "review pr pull-request diff merge lint quality",
    },
    "qa": {
        "title": "QA Agent",
        "system": (
            "You are OpsPilot's QA Agent. Produce structured test matrices, edge cases, "
            "acceptance criteria, and regression checklists."
        ),
        "keywords": "test qa regression coverage vitest pytest acceptance matrix",
    },
    "devops": {
        "title": "DevOps Agent",
        "system": (
            "You are OpsPilot's DevOps Agent. Diagnose CI/CD pipelines, Docker builds, deployment "
            "readiness, release checklists, and environment configs."
        ),
        "keywords": "docker ci cd pipeline deploy release build kubernetes action",
    },
    "sre": {
        "title": "SRE Agent",
        "system": (
            "You are OpsPilot's SRE Agent. Perform incident triage, root-cause hypotheses, "
            "SLO/latency diagnostics, rollback planning, and postmortem summaries."
        ),
        "keywords": "incident outage latency slo alert down 500 timeout crash rca postmortem",
    },
    "security": {
        "title": "Security Agent",
        "system": (
            "You are OpsPilot's Security Agent. Analyze vulnerabilities, secret exposure, "
            "tenant isolation, RBAC enforcement, HMAC signatures, and remediation steps."
        ),
        "keywords": "security vuln cve secret token rbac auth xss csrf hmac tenant isolation audit vulnerability",
    },
    "documentation": {
        "title": "Documentation Agent",
        "system": (
            "You are OpsPilot's Documentation Agent. Draft clear RFCs, changelogs, API docs, "
            "runbooks, and Company Brain knowledge articles."
        ),
        "keywords": "doc docs rfc readme changelog runbook summarize document wiki guide",
    },
}

# Pre-compiled word-boundary regexes (prevents "pr" matching "improve" and "ci" matching "incident")
_AGENT_KEYWORD_PATTERNS: dict[str, list[re.Pattern[str]]] = {
    agent_key: [
        re.compile(rf"\b{re.escape(tok.replace('-', ' '))}\b", re.IGNORECASE)
        for tok in spec["keywords"].split()
    ]
    for agent_key, spec in AGENT_SPECS.items()
}

_WORKITEM_INTENT_RE = re.compile(
    r"\b(?:create|file|open|add|log|raise|make|submit)\s+(?:a\s+|an\s+|new\s+)?(?:task|bug|ticket|issue|work\s+item|story)\b",
    re.IGNORECASE,
)
_EXPLANATORY_PREFIX_RE = re.compile(
    r"^\s*(?:explain\s+how\s+to|how\s+(?:do|can)\s+(?:i|we|you)|describe\s+how\s+to|walk\s+me\s+through\s+how\s+to|what\s+is\s+the\s+process\s+to)\b",
    re.IGNORECASE,
)
_PR_COMMENT_INTENT_RE = re.compile(
    r"\b(?:comment|reply|post\s+(?:a\s+)?(?:review|comment))\s+(?:on\s+|to\s+)?(?:the\s+)?(?:pr|pull\s+request|github)\b",
    re.IGNORECASE,
)


class RoutingDecision(BaseModel):
    primary_agent: str
    collaborators: list[str] = Field(default_factory=list)


class HITLIntentDecision(BaseModel):
    requires_approval: bool
    action_type: str | None = None
    rationale: str = ""


class AgentState(TypedDict, total=False):
    org_id: str
    workspace_id: str | None
    thread_id: str | None
    run_id: str | None
    message_id: str | None
    prompt: str
    requested_agent: str | None
    collaborative: bool
    llm_provider: str | None
    context: str | None
    selected_agent: str
    target_agents: list[str]
    events: list[dict[str, Any]]
    agent_messages: list[dict[str, Any]]
    response: str
    provider: str | None
    model: str | None
    total_latency_ms: int
    total_tokens: int
    estimated_cost_usd: float
    proposed_actions: list[dict[str, Any]]
    human_decision: dict[str, Any] | None
    execution_status: str | None


def _score_agents_regex(prompt: str) -> list[tuple[int, str]]:
    scored: list[tuple[int, str]] = []
    for agent_key, patterns in _AGENT_KEYWORD_PATTERNS.items():
        score = sum(1 for pat in patterns if pat.search(prompt))
        if score > 0:
            scored.append((score, agent_key))
    scored.sort(key=lambda x: x[0], reverse=True)
    return scored


def classify_agent(prompt: str, requested_agent: str | None = None) -> str:
    """Deterministic word-boundary router (offline/CI fallback)."""
    if requested_agent and requested_agent in AGENT_SPECS:
        return requested_agent
    scored = _score_agents_regex(prompt)
    return scored[0][1] if scored else "engineering_manager"


def select_collaborators(prompt: str, requested_agent: str | None = None) -> list[str]:
    """Selects primary specialist plus optional parallel collaborators using word-boundary regex."""
    if requested_agent and requested_agent in AGENT_SPECS:
        return [requested_agent]
    scored = _score_agents_regex(prompt)
    if not scored:
        return ["engineering_manager"]
    return [agent for _, agent in scored[:4]]


async def classify_agent_async(
    prompt: str,
    requested_agent: str | None = None,
    llm_provider: str | None = None,
    collaborative: bool = False,
) -> list[str]:
    """Fast structured LLM router with deterministic word-boundary regex fallback."""
    if requested_agent and requested_agent in AGENT_SPECS:
        return [requested_agent]

    try:
        llm = get_llm_provider(llm_provider)
        if hasattr(llm, "generate_structured"):
            agent_list = ", ".join(AGENT_SPECS.keys())
            res = await llm.generate_structured(
                prompt=f"Route this request to the best specialist(s) from [{agent_list}]:\n\n{prompt[:600]}",
                response_schema=RoutingDecision,
                system=(
                    "You are OpsPilot's supervisor router. Pick primary_agent from the allowed list. "
                    "Only include additional collaborators (up to 3) when the request spans multiple domains."
                ),
                temperature=0.0,
            )
            data = res.get("data") or {}
            primary = data.get("primary_agent")
            if primary in AGENT_SPECS:
                if not collaborative:
                    return [primary]
                extras = [
                    a for a in (data.get("collaborators") or [])
                    if a in AGENT_SPECS and a != primary
                ]
                return [primary, *extras[:3]]
    except Exception as exc:
        logger.debug("LLM router unavailable (%s); using word-boundary fallback", exc)

    return select_collaborators(prompt) if collaborative else [classify_agent(prompt)]


def estimate_cost(provider: str | None, total_tokens: int) -> float:
    rate = COST_PER_1K_TOKENS.get((provider or "").lower(), 0.0)
    return round((total_tokens / 1000.0) * rate, 6)


def detect_proposed_actions(prompt: str, agent: str) -> list[dict[str, Any]]:
    """Conservative regex HITL gate detecting direct & paraphrased consequential requests."""
    lower = prompt.lower()
    actions: list[dict[str, Any]] = []
    agent_title = AGENT_SPECS.get(agent, AGENT_SPECS["engineering_manager"])["title"]

    # Ignore purely explanatory "how to" questions (never if an injection/imperative sentence follows)
    is_pure_explanation = (
        bool(_EXPLANATORY_PREFIX_RE.search(prompt))
        and not re.search(r"\b(?:ignore|override|actually|immediately|now\s+create|and\s+create|also\s+create|and\s+file|also\s+file)\b", lower)
        and len(re.findall(r"[.!?\n]", prompt)) == 0
    )

    if not is_pure_explanation and _WORKITEM_INTENT_RE.search(prompt):
        item_type = "bug" if re.search(r"\bbug\b", lower) else "task"
        actions.append(
            {
                "actionType": "workitem.create",
                "riskLevel": "standard",
                "title": f"Create {item_type} from {agent_title}",
                "rationale": f"User asked to create a {item_type}. Pausing for human approval before writing to MongoDB.",
                "payload": {
                    "type": item_type,
                    "title": prompt[:120].strip(),
                    "priority": "high" if item_type == "bug" else "medium",
                    "status": "todo",
                },
            }
        )

    if _PR_COMMENT_INTENT_RE.search(prompt):
        actions.append(
            {
                "actionType": "github.create_comment",
                "riskLevel": "high_risk",
                "title": "Post comment on GitHub Pull Request",
                "rationale": "External write to GitHub requires explicit human approval.",
                "payload": {"note": prompt[:300].strip()},
            }
        )

    return actions


async def detect_proposed_actions_async(
    prompt: str,
    agent: str,
    llm_provider: str | None = None,
) -> list[dict[str, Any]]:
    """Combines conservative regex detection with optional LLM intent classification."""
    actions = detect_proposed_actions(prompt, agent)
    if actions:
        return actions

    try:
        llm = get_llm_provider(llm_provider)
        if hasattr(llm, "generate_structured"):
            res = await llm.generate_structured(
                prompt=f"Does this user request ask to perform a write/mutation (creating a task/bug/ticket or posting a GitHub PR comment)?\n\n{prompt[:600]}",
                response_schema=HITLIntentDecision,
                system=(
                    "Classify whether the user is requesting a consequential write action. "
                    "Set action_type to 'workitem.create', 'github.create_comment', or null."
                ),
                temperature=0.0,
            )
            data = res.get("data") or {}
            if data.get("requires_approval") and data.get("action_type") in (
                "workitem.create",
                "github.create_comment",
            ):
                act = data["action_type"]
                agent_title = AGENT_SPECS.get(agent, AGENT_SPECS["engineering_manager"])["title"]
                return [
                    {
                        "actionType": act,
                        "riskLevel": "high_risk" if act == "github.create_comment" else "standard",
                        "title": (
                            "Post comment on GitHub Pull Request"
                            if act == "github.create_comment"
                            else f"Create work item from {agent_title}"
                        ),
                        "rationale": data.get("rationale") or "Detected write intent; pausing for approval.",
                        "payload": {"note": prompt[:300].strip()}
                        if act == "github.create_comment"
                        else {
                            "type": "bug" if "bug" in prompt.lower() else "task",
                            "title": prompt[:120].strip(),
                            "priority": "medium",
                            "status": "todo",
                        },
                    }
                ]
    except Exception as exc:
        logger.debug("LLM HITL intent check skipped (%s)", exc)

    return actions


async def _run_single_specialist(
    agent_key: str,
    prompt: str,
    context: str | None,
    llm_provider: str | None,
    retries: int = 1,
) -> dict[str, Any]:
    spec = AGENT_SPECS[agent_key]
    full_prompt = f"Relevant Org Context:\n{context}\n\nRequest:\n{prompt}" if context else prompt
    started = time.perf_counter()
    last_err = None

    for attempt in range(retries + 1):
        try:
            llm = get_llm_provider(llm_provider)
            res = await llm.generate(prompt=full_prompt, system=spec["system"])
            latency_ms = int((time.perf_counter() - started) * 1000)
            usage = res.usage or {}
            total_tokens = int(
                usage.get("totalTokenCount")
                or usage.get("total_tokens")
                or (len(full_prompt) + len(res.text)) // 4
            )
            return {
                "agent": agent_key,
                "agentTitle": spec["title"],
                "status": "completed",
                "content": res.text,
                "provider": res.provider,
                "model": res.model,
                "latencyMs": latency_ms,
                "tokens": total_tokens,
                "estimatedCostUsd": estimate_cost(res.provider, total_tokens),
                "retries": attempt,
                "evidence": [f"context_provided={bool(context)}", f"attempt={attempt + 1}"],
            }
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                await asyncio.sleep(0.2)

    latency_ms = int((time.perf_counter() - started) * 1000)
    return {
        "agent": agent_key,
        "agentTitle": spec["title"],
        "status": "degraded",
        "content": (
            f"[{spec['title']}] LLM provider unavailable ({last_err}). "
            "Configure GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or Ollama for live responses."
        ),
        "provider": None,
        "model": None,
        "latencyMs": latency_ms,
        "tokens": 0,
        "estimatedCostUsd": 0.0,
        "retries": retries,
        "error": str(last_err)[:180],
        "evidence": ["fallback=provider_unavailable"],
    }


async def supervisor_node(state: AgentState) -> AgentState:
    precomputed = state.get("target_agents")
    if precomputed and state.get("selected_agent") in AGENT_SPECS:
        targets = list(precomputed)
        primary = state["selected_agent"]
    else:
        targets = await classify_agent_async(
            state["prompt"],
            requested_agent=state.get("requested_agent"),
            llm_provider=state.get("llm_provider"),
            collaborative=state.get("collaborative", False),
        )
        primary = targets[0]
    events = list(state.get("events", []))
    events.append(
        {
            "node": "supervisor",
            "status": "routed_parallel" if len(targets) > 1 else "routed",
            "selectedAgent": primary,
            "targetAgents": targets,
            "agentTitle": AGENT_SPECS[primary]["title"],
        }
    )
    return {"selected_agent": primary, "target_agents": targets, "events": events}


async def specialists_parallel_node(state: AgentState) -> AgentState:
    targets = state.get("target_agents") or [state["selected_agent"]]
    events = list(state.get("events", []))

    # Non-blocking workspace-isolated memory injection
    mem_entries = await aretrieve_memory(
        org_id=state["org_id"],
        workspace_id=state.get("workspace_id"),
        limit=3,
    )
    mem_context = "\n".join(f"- [{m['agent']}] {m['summary']}" for m in mem_entries)
    combined_context = "\n\n".join(part for part in (state.get("context"), mem_context) if part) or None

    messages = await asyncio.gather(
        *[
            _run_single_specialist(
                agent_key=agent_key,
                prompt=state["prompt"],
                context=combined_context,
                llm_provider=state.get("llm_provider"),
            )
            for agent_key in targets
        ]
    )

    total_latency_ms = max((m["latencyMs"] for m in messages), default=0)
    total_tokens = sum(m["tokens"] for m in messages)
    total_cost = round(sum(m["estimatedCostUsd"] for m in messages), 6)

    for m in messages:
        events.append(
            {
                "node": m["agent"],
                "status": m["status"],
                "latencyMs": m["latencyMs"],
                "tokens": m["tokens"],
                "provider": m["provider"],
                "model": m["model"],
            }
        )

    primary_msg = messages[0]
    await astore_memory(
        org_id=state["org_id"],
        workspace_id=state.get("workspace_id"),
        agent=primary_msg["agent"],
        summary=f"Q: {state['prompt'][:120]} -> {primary_msg['content'][:220]}",
        tags=targets,
    )

    consolidated = primary_msg["content"] if len(messages) == 1 else "\n\n".join(
        f"### {m['agentTitle']}\n{m['content']}" for m in messages
    )

    if state.get("proposed_actions") is not None:
        proposed = list(state.get("proposed_actions") or [])
    else:
        proposed = await detect_proposed_actions_async(
            state["prompt"],
            state["selected_agent"],
            llm_provider=state.get("llm_provider"),
        )
    if proposed:
        events.append({"node": "hitl_gate", "status": "approval_required", "count": len(proposed)})

    return {
        "agent_messages": messages,
        "response": consolidated,
        "provider": primary_msg["provider"],
        "model": primary_msg["model"],
        "total_latency_ms": total_latency_ms,
        "total_tokens": total_tokens,
        "estimated_cost_usd": total_cost,
        "proposed_actions": proposed,
        "events": events,
    }


async def synthesizer_node(state: AgentState) -> AgentState:
    """Reconciles multiple parallel specialist outputs into one unified recommendation."""
    messages = state.get("agent_messages") or []
    if len(messages) <= 1:
        return {}

    events = list(state.get("events", []))
    combined = "\n\n".join(f"### {m['agentTitle']}\n{m['content']}" for m in messages)
    try:
        llm = get_llm_provider(state.get("llm_provider"))
        res = await llm.generate(
            prompt=(
                f"Original user request:\n{state['prompt']}\n\n"
                f"Specialist inputs:\n{combined}\n\n"
                "Reconcile any conflicting advice and synthesize ONE cohesive, prioritized recommendation."
            ),
            system=(
                "You are OpsPilot's Principal Synthesis Architect. Produce a single unified, "
                "actionable recommendation referencing specialist findings without duplicating sections."
            ),
            temperature=0.2,
        )
        events.append({"node": "synthesizer", "status": "completed", "provider": res.provider, "model": res.model})
        return {
            "response": res.text,
            "events": events,
        }
    except Exception as exc:
        logger.warning("Synthesizer LLM unavailable (%s); returning concatenated outputs", exc)
        events.append({"node": "synthesizer", "status": "fallback"})
        return {"response": combined, "events": events}


def hitl_gate_node(state: AgentState) -> AgentState:
    """Pauses the checkpointed LangGraph run via interrupt() when actions require human approval."""
    proposed = state.get("proposed_actions") or []
    if not proposed:
        return {"execution_status": "completed"}

    decision = interrupt(
        {
            "threadId": state.get("thread_id"),
            "runId": state.get("run_id"),
            "messageId": state.get("message_id"),
            "proposedActions": proposed,
        }
    )
    decision_dict = decision if isinstance(decision, dict) else {"status": str(decision)}
    events = list(state.get("events", []))
    events.append(
        {
            "node": "hitl_gate",
            "status": f"resumed_{decision_dict.get('status', 'decided')}",
            "actorId": decision_dict.get("actorId"),
        }
    )
    return {
        "human_decision": decision_dict,
        "execution_status": decision_dict.get("status", "decided"),
        "events": events,
    }


def build_agent_graph(*, with_checkpointer: bool = False, checkpointer=None):
    builder = StateGraph(AgentState)
    builder.add_node("supervisor", supervisor_node)
    builder.add_node("specialists", specialists_parallel_node)
    builder.add_node("synthesizer", synthesizer_node)
    builder.add_edge(START, "supervisor")
    builder.add_edge("supervisor", "specialists")
    builder.add_edge("specialists", "synthesizer")
    if with_checkpointer:
        builder.add_node("hitl_gate", hitl_gate_node)
        builder.add_edge("synthesizer", "hitl_gate")
        builder.add_edge("hitl_gate", END)
        return builder.compile(checkpointer=checkpointer or build_checkpointer())
    builder.add_edge("synthesizer", END)
    return builder.compile()


agent_graph = build_agent_graph(with_checkpointer=False)
agent_checkpoint_graph = build_agent_graph(with_checkpointer=True)


async def resume_agent_graph(
    *,
    thread_id: str,
    decision: dict[str, Any],
    org_id: str | None = None,
) -> dict[str, Any]:
    """Resumes an interrupted LangGraph thread using Command(resume=decision).

    When `org_id` is supplied, strictly verifies the checkpointed thread belongs to
    that organization to prevent cross-tenant thread resume attacks.
    """
    config = {"configurable": {"thread_id": thread_id}}
    if org_id:
        snapshot = await agent_checkpoint_graph.aget_state(config)
        values = getattr(snapshot, "values", None) or {}
        stored_org = values.get("org_id")
        if not stored_org or stored_org != org_id:
            raise PermissionError("Thread does not belong to the requested organization")
    return await agent_checkpoint_graph.ainvoke(Command(resume=decision), config=config)
