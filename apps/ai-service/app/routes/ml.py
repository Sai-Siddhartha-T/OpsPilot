"""Predictive ML forecasting routes."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from app.deps import verify_internal_token
from app.ml.pipeline import run_all_forecasts

router = APIRouter(prefix="/v1/ml", tags=["ml"])


class ForecastRequest(BaseModel):
    org_id: str = Field(..., min_length=1)
    workItems: list[dict] = Field(default_factory=list)
    sprintHistory: list[dict] = Field(default_factory=list)
    releaseSignals: dict = Field(default_factory=dict)


@router.post("/forecast", dependencies=[Depends(verify_internal_token)])
async def ml_forecast(req: ForecastRequest) -> dict:
    return run_all_forecasts(
        {
            "workItems": req.workItems,
            "sprintHistory": req.sprintHistory,
            "releaseSignals": req.releaseSignals,
        }
    )
