"""Fit score service: five facts in, a score and the reasons behind it out."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

import numpy as np
import xgboost as xgb
from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field

from features import APP_SOURCES, COLUMNS, GROUPS, to_matrix

ML = Path(__file__).parent.parent
INFO = json.loads((ML / "artifacts/model-info.json").read_text())
MODEL = xgb.Booster(model_file=ML / "artifacts/model.json")

app = FastAPI(title="GrowthLoop Fit score", version=INFO["model_version"])


class LeadFacts(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Annotated[str, Field(max_length=64)]
    source: Annotated[str, Field(json_schema_extra={"enum": list(APP_SOURCES)}, pattern=f"^({'|'.join(APP_SOURCES)})$")]
    visits: Annotated[int, Field(ge=0)] | None = None
    time_on_site: Annotated[int, Field(ge=0, description="Seconds")] | None = None
    pages_per_visit: Annotated[float, Field(ge=0, allow_inf_nan=False)] | None = None
    do_not_email: bool = False


class ScoreRequest(BaseModel):
    leads: Annotated[list[LeadFacts], Field(min_length=1, max_length=1000)]


class Contribution(BaseModel):
    feature: str
    impact: float = Field(description="SHAP value in log-odds. Above zero raises the score.")


class Score(BaseModel):
    id: str
    fit_score: Annotated[int, Field(ge=0, le=100)]
    contributions: list[Contribution] = Field(description="Largest effect first")


class ScoreResponse(BaseModel):
    model_version: str
    scores: list[Score]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/model-info")
def model_info() -> dict:
    return INFO


@app.post("/score")
def score(request: ScoreRequest) -> ScoreResponse:
    rows = [lead.model_dump() | {"source": APP_SOURCES[lead.source]} for lead in request.leads]
    data = xgb.DMatrix(to_matrix(rows))
    probability = MODEL.predict(data)
    shap_values = MODEL.predict(data, pred_contribs=True)[:, : len(COLUMNS)]  # The last column is the base value.
    scores = []
    for lead, p, values in zip(request.leads, probability, shap_values):
        parts = [Contribution(feature=name, impact=round(float(np.sum(values[cols])), 4)) for name, cols in GROUPS.items()]
        parts.sort(key=lambda c: -abs(c.impact))
        scores.append(Score(id=lead.id, fit_score=round(float(p) * 100), contributions=parts))
    return ScoreResponse(model_version=INFO["model_version"], scores=scores)
