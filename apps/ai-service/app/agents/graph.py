from typing import Any, TypedDict
from langgraph.graph import END, START, StateGraph
from app.providers.factory import get_llm_provider

AGENT_SPECS: dict[str, dict[str, str]] = {
    "engineering_manager": {
        "title": "Engineering Manager Agent",
        "system": (
            "You are OpsPilot's Engineering Manager Agent. Focus on sprint health, delivery risks, "
            "workload balancing, standup summaries, and prioritization. Be concise and actionable."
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
    prompt: str
    requested_agent: str | None
    llm_provider: str | None
    context: str | None
    selected_agent: str
    events: list[dict[str, Any]]
    response: str
    provider: str | None
    model: str | None
    proposed_actions: list[dict[str, Any]]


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


def detect_proposed_actions(prompt: str, agent: str) -> list[dict[str, Any]]:
    """Detect consequential actions that MUST require human approval in apps/api."""
    lower = prompt.lower()
    actions: list[dict[str, Any]] = []

    if any(phrase in lower for phrase in ("create task", "create bug", "create ticket", "create issue", "create work item")):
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


def supervisor_node(state: AgentState) -> AgentState:
    selected = classify_agent(state["prompt"], state.get("requested_agent"))
    events = list(state.get("events", []))
    events.append(
        {
            "node": "supervisor",
            "status": "routed",
            "selectedAgent": selected,
            "agentTitle": AGENT_SPECS[selected]["title"],
        }
    )
    return {"selected_agent": selected, "events": events}


async def specialist_node(state: AgentState) -> AgentState:
    agent_key = state["selected_agent"]
    spec = AGENT_SPECS[agent_key]
    events = list(state.get("events", []))

    full_prompt = state["prompt"]
    if state.get("context"):
        full_prompt = f"Relevant Org Context:\n{state['context']}\n\nRequest:\n{state['prompt']}"

    provider_used = None
    model_used = None
    response_text = ""

    try:
        llm = get_llm_provider(state.get("llm_provider"))
        res = await llm.generate(prompt=full_prompt, system=spec["system"])
        response_text = res.text
        provider_used = res.provider
        model_used = res.model
        events.append({"node": agent_key, "status": "completed", "provider": provider_used, "model": model_used})
    except Exception as exc:
        response_text = (
            f"[{spec['title']}] LLM provider unavailable ({exc}). "
            "Configure GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or Ollama to generate live responses."
        )
        events.append({"node": agent_key, "status": "degraded", "error": str(exc)[:160]})

    proposed = detect_proposed_actions(state["prompt"], agent_key)
    if proposed:
        events.append({"node": "hitl_gate", "status": "approval_required", "count": len(proposed)})

    return {
        "response": response_text,
        "provider": provider_used,
        "model": model_used,
        "proposed_actions": proposed,
        "events": events,
    }


def build_agent_graph():
    builder = StateGraph(AgentState)
    builder.add_node("supervisor", supervisor_node)
    builder.add_node("specialist", specialist_node)
    builder.add_edge(START, "supervisor")
    builder.add_edge("supervisor", "specialist")
    builder.add_edge("specialist", END)
    return builder.compile()


agent_graph = build_agent_graph()
