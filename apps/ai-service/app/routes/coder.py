"""Autonomous developer workforce routes."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from app.agents.coder_graph import CODER_TOOL_DECLARATIONS, coder_graph
from app.deps import verify_internal_token

router = APIRouter(prefix="/v1/coder", tags=["coder"])


class CoderPlanRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    repo_full_name: str = Field(..., min_length=1)
    task_prompt: str = Field(..., min_length=1, max_length=6000)
    base_branch: str = Field(default="main")
    llm_provider: str | None = None
    workspace_dir: str | None = None


@router.get("/tools")
async def list_coder_tools() -> dict:
    return {"tools": CODER_TOOL_DECLARATIONS}


@router.post("/plan", dependencies=[Depends(verify_internal_token)])
async def plan_coding_session(req: CoderPlanRequest) -> dict:
    final_state = await coder_graph.ainvoke(
        {
            "org_id": req.org_id,
            "repo_full_name": req.repo_full_name,
            "task_prompt": req.task_prompt,
            "base_branch": req.base_branch,
            "llm_provider": req.llm_provider,
            "workspace_dir": req.workspace_dir,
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
