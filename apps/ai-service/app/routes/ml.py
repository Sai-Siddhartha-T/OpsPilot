"""Predictive ML forecasting routes (plain `def` so sync numpy never blocks event loop)."""

import logging
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from app.deps import verify_internal_token
from app.ml.pipeline import run_all_forecasts

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/v1/ml", tags=["ml"])


class WorkItemInput(BaseModel):
    status: str | None = None
    assigneeId: str | None = None
    storyPoints: float | None = Field(default=None, ge=0)
    type: str | None = None
    labels: list[str] = Field(default_factory=list, max_length=20)


class SprintHistoryInput(BaseModel):
    completedPoints: float | None = Field(default=None, ge=0)
    name: str | None = None


class ReleaseSignalsInput(BaseModel):
    openCriticalBugs: int | None = Field(default=0, ge=0)
    openIncidents: int | None = Field(default=0, ge=0)
    openHighSecurityFindings: int | None = Field(default=0, ge=0)
    openPullRequests: int | None = Field(default=0, ge=0)
    totalRecords: int | None = Field(default=0, ge=0)


class ForecastRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    workItems: list[WorkItemInput] = Field(default_factory=list, max_length=5000)
    sprintHistory: list[SprintHistoryInput] = Field(default_factory=list, max_length=200)
    releaseSignals: ReleaseSignalsInput = Field(default_factory=ReleaseSignalsInput)


@router.post("/forecast", dependencies=[Depends(verify_internal_token)])
def ml_forecast(req: ForecastRequest) -> dict:
    logger.info(
        "Running ML forecast for org_id=%s (workItems=%d, sprints=%d)",
        req.org_id,
        len(req.workItems),
        len(req.sprintHistory),
    )
    return run_all_forecasts(
        {
            "orgId": req.org_id,
            "workItems": [w.model_dump() for w in req.workItems],
            "sprintHistory": [s.model_dump() for s in req.sprintHistory],
            "releaseSignals": req.releaseSignals.model_dump(),
        }
    )
