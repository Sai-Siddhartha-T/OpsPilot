import asyncio
import time
from typing import Any, TypedDict
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt
from app.agents.memory import retrieve_memory, store_memory
from app.agents.mongo_checkpointer import build_checkpointer
from app.providers.factory import get_llm_provider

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
        "keywords": "review pr pull request diff merge lint code quality bug in pr",
    },
    "qa": {
        "title": "QA Agent",
        "system": (
            "You are OpsPilot's QA Agent. Produce structured test matrices, edge cases, "
            "acceptance criteria, and regression checklists."
        ),
        "keywords": "test qa regression edge case acceptance criteria coverage vitest pytest",
    },
    "devops": {
        "title": "DevOps Agent",
        "system": (
            "You are OpsPilot's DevOps Agent. Diagnose CI/CD pipelines, Docker builds, deployment "
            "readiness, release checklists, and environment configs."
        ),
        "keywords": "docker ci cd pipeline deploy release build kubernetes github action",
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
        "keywords": "security vuln cve secret token rbac auth xss csrf hmac tenant isolation audit",
    },
    "documentation": {
        "title": "Documentation Agent",
        "system": (
            "You are OpsPilot's Documentation Agent. Draft clear RFCs, changelogs, API docs, "
            "runbooks, and Company Brain knowledge articles."
        ),
        "keywords": "doc rfc readme changelog runbook summarize document wiki guide",
    },
}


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


def classify_agent(prompt: str, requested_agent: str | None = None) -> str:
    if requested_agent and requested_agent in AGENT_SPECS:
        return requested_agent
    lower = prompt.lower()
    best_agent = "engineering_manager"
    best_score = 0
    for agent_key, spec in AGENT_SPECS.items():
        tokens = spec["keywords"].split()
        score = sum(1 for t in tokens if t in lower)
        if score > best_score:
            best_score = score
            best_agent = agent_key
    return best_agent


def select_collaborators(prompt: str, requested_agent: str | None = None) -> list[str]:
    """Selects primary specialist plus optional parallel collaborators when intents overlap."""
    if requested_agent and requested_agent in AGENT_SPECS:
        return [requested_agent]

    lower = prompt.lower()
    scored: list[tuple[int, str]] = []
    for agent_key, spec in AGENT_SPECS.items():
        score = sum(1 for t in spec["keywords"].split() if t in lower)
        if score > 0:
            scored.append((score, agent_key))

    scored.sort(key=lambda x: x[0], reverse=True)
    if not scored:
        return ["engineering_manager"]
    # Pick primary + up to 3 parallel collaborators with matching domain keywords
    return [agent for _, agent in scored[:4]]


def estimate_cost(provider: str | None, total_tokens: int) -> float:
    rate = COST_PER_1K_TOKENS.get((provider or "").lower(), 0.0)
    return round((total_tokens / 1000.0) * rate, 6)


def detect_proposed_actions(prompt: str, agent: str) -> list[dict[str, Any]]:
    lower = prompt.lower()
    actions: list[dict[str, Any]] = []

    if any(
        phrase in lower
        for phrase in ("create task", "create bug", "create ticket", "create issue", "create work item")
    ):
        item_type = "bug" if "bug" in lower else "task"
        actions.append(
            {
                "actionType": "workitem.create",
                "riskLevel": "standard",
                "title": f"Create {item_type} from {AGENT_SPECS[agent]['title']}",
                "rationale": f"User asked to create a {item_type}. Pausing for human approval before writing to MongoDB.",
                "payload": {
                    "type": item_type,
                    "title": prompt[:120].strip(),
                    "priority": "high" if item_type == "bug" else "medium",
                    "status": "todo",
                },
            }
        )

    if any(phrase in lower for phrase in ("comment on pr", "post review", "reply on github")):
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


def supervisor_node(state: AgentState) -> AgentState:
    if state.get("collaborative", False) or not state.get("requested_agent"):
        targets = (
            select_collaborators(state["prompt"], state.get("requested_agent"))
            if state.get("collaborative", False)
            else [classify_agent(state["prompt"], state.get("requested_agent"))]
        )
    else:
        targets = [classify_agent(state["prompt"], state.get("requested_agent"))]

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

    # Inject workspace-isolated memory into prompt context
    mem_entries = retrieve_memory(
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

    # Persist concise summary to workspace-isolated memory
    primary_msg = messages[0]
    store_memory(
        org_id=state["org_id"],
        workspace_id=state.get("workspace_id"),
        agent=primary_msg["agent"],
        summary=f"Q: {state['prompt'][:120]} -> {primary_msg['content'][:220]}",
        tags=targets,
    )

    if len(messages) == 1:
        consolidated = primary_msg["content"]
    else:
        sections = [f"### {m['agentTitle']}\n{m['content']}" for m in messages]
        consolidated = "\n\n".join(sections)

    proposed = detect_proposed_actions(state["prompt"], state["selected_agent"])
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
    builder.add_edge(START, "supervisor")
    builder.add_edge("supervisor", "specialists")
    if with_checkpointer:
        builder.add_node("hitl_gate", hitl_gate_node)
        builder.add_edge("specialists", "hitl_gate")
        builder.add_edge("hitl_gate", END)
        return builder.compile(checkpointer=checkpointer or build_checkpointer())
    builder.add_edge("specialists", END)
    return builder.compile()


agent_graph = build_agent_graph(with_checkpointer=False)
agent_checkpoint_graph = build_agent_graph(with_checkpointer=True)


async def resume_agent_graph(
    *,
    thread_id: str,
    decision: dict[str, Any],
) -> dict[str, Any]:
    """Resumes an interrupted LangGraph thread using Command(resume=decision)."""
    config = {"configurable": {"thread_id": thread_id}}
    return await agent_checkpoint_graph.ainvoke(Command(resume=decision), config=config)
