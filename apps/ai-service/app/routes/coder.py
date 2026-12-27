"""Autonomous developer workforce routes (strict workspace containment & auth)."""

from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.agents.coder_graph import CODER_TOOL_DECLARATIONS, coder_graph
from app.config import GEMINI_ALLOWED_MODELS, settings
from app.deps import verify_internal_token

router = APIRouter(prefix="/v1/coder", tags=["coder"])


class CoderPlanRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    repo_full_name: str = Field(..., pattern=r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
    task_prompt: str = Field(..., min_length=1, max_length=6000)
    base_branch: str = Field(default="main", min_length=1, max_length=120)
    llm_provider: str | None = None
    llm_model: str | None = None
    workspace_dir: str | None = None


def _validate_workspace_dir(requested: str | None) -> str | None:
    """Strictly locks workspace_dir inside settings.coder_workspace_root to block host reads."""
    if not requested:
        return None
    root_cfg = (settings.coder_workspace_root or "").strip()
    if not root_cfg:
        raise HTTPException(
            status_code=403,
            detail="Local workspace_dir access is disabled (CODER_WORKSPACE_ROOT not configured)",
        )
    root = Path(root_cfg).resolve()
    candidate = Path(requested).resolve()
    if candidate != root and root not in candidate.parents:
        raise HTTPException(
            status_code=403,
            detail="workspace_dir must reside strictly inside CODER_WORKSPACE_ROOT",
        )
    return str(candidate)


@router.get("/tools", dependencies=[Depends(verify_internal_token)])
async def list_coder_tools() -> dict:
    return {"tools": CODER_TOOL_DECLARATIONS}


@router.post("/plan", dependencies=[Depends(verify_internal_token)])
async def plan_coding_session(req: CoderPlanRequest) -> dict:
    safe_workspace = _validate_workspace_dir(req.workspace_dir)
    requested_model = (req.llm_model or "").strip() or None
    provider = (req.llm_provider or settings.default_llm_provider or "gemini").lower()
    if requested_model and provider == "gemini" and requested_model not in GEMINI_ALLOWED_MODELS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported Gemini model '{requested_model}'. Allowed: {', '.join(GEMINI_ALLOWED_MODELS)}",
        )
    final_state = await coder_graph.ainvoke(
        {
            "org_id": req.org_id,
            "repo_full_name": req.repo_full_name,
            "task_prompt": req.task_prompt,
            "base_branch": req.base_branch,
            "llm_provider": req.llm_provider,
            "llm_model": requested_model,
            "workspace_dir": safe_workspace,
            "tool_steps": [],
            "tool_observations": [],
            "iteration": 0,
        }
    )
    return {
        "summary": final_state.get("summary", ""),
        "plan": final_state.get("plan", []),
        "proposedEdits": final_state.get("proposed_edits", []),
        "toolSteps": final_state.get("tool_steps", []),
        "provider": final_state.get("provider"),
        "model": final_state.get("model"),
    }
