"""Fit score service: facts about a lead in, a score and the reasons behind it out.

Leads with website data use the full model. Leads without it use a model that only
knows the source, so nobody is marked down for a website they never visited.
"""

from __future__ import annotations

import hmac
import json
import os
from pathlib import Path
from typing import Annotated, Literal

import numpy as np
import xgboost as xgb
from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, ConfigDict, Field

from features import APP_SOURCES, GROUPS, SOURCE_ONLY_GROUPS, has_website_data, source_only, to_matrix

ML = Path(__file__).parent.parent
INFO = json.loads((ML / "artifacts/model-info.json").read_text())
MODEL = xgb.Booster(model_file=ML / "artifacts/model.json")
SOURCE_MODEL = xgb.Booster(model_file=ML / "artifacts/source-model.json")

Basis = Literal["website_and_source", "source_only"]

app = FastAPI(title="Catalyst Fit score", version=INFO["model_version"])


if os.environ.get("RENDER") and not os.environ.get("ML_SERVICE_KEY"):
    raise RuntimeError("Set ML_SERVICE_KEY, so only our web app can use this service.")


def check_key(sent: Annotated[str | None, Depends(APIKeyHeader(name="X-Service-Key", auto_error=False))]) -> None:
    """Lets only the web app in. Without ML_SERVICE_KEY, as on your own computer, anyone who can reach the service may use it."""
    expected = os.environ.get("ML_SERVICE_KEY")
    if expected and not hmac.compare_digest((sent or "").encode(), expected.encode()):
        raise HTTPException(401, "The X-Service-Key header is missing or wrong.")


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
    basis: Basis = Field(description="Which facts the score could use")
    contributions: list[Contribution] = Field(description="Largest effect first")


class ScoreResponse(BaseModel):
    model_version: str
    scores: list[Score]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/model-info", dependencies=[Depends(check_key)])
def model_info() -> dict:
    return INFO


def predict(model: xgb.Booster, x: np.ndarray, groups: dict[str, list[int]]) -> list[tuple[int, list[Contribution]]]:
    data = xgb.DMatrix(x)
    results = []
    # The last SHAP column is the base value, which no group points at.
    for p, values in zip(model.predict(data), model.predict(data, pred_contribs=True)):
        parts = [Contribution(feature=name, impact=round(float(np.sum(values[cols])), 4)) for name, cols in groups.items()]
        results.append((round(float(p) * 100), sorted(parts, key=lambda c: -abs(c.impact))))
    return results


@app.post("/score", dependencies=[Depends(check_key)])
def score(request: ScoreRequest) -> ScoreResponse:
    rows = [lead.model_dump() | {"source": APP_SOURCES[lead.source]} for lead in request.leads]
    full = np.array([has_website_data(row) for row in rows])
    x = to_matrix(rows)
    scored: dict[int, tuple[Basis, int, list[Contribution]]] = {}
    for basis, picked, model, groups in (
        ("website_and_source", full, MODEL, GROUPS),
        ("source_only", ~full, SOURCE_MODEL, SOURCE_ONLY_GROUPS),
    ):
        if picked.any():
            part = x[picked] if basis == "website_and_source" else source_only(x[picked])
            for i, (fit, reasons) in zip(np.flatnonzero(picked), predict(model, part, groups)):
                scored[int(i)] = (basis, fit, reasons)
    scores = [Score(id=lead.id, basis=scored[i][0], fit_score=scored[i][1], contributions=scored[i][2]) for i, lead in enumerate(request.leads)]
    return ScoreResponse(model_version=INFO["model_version"], scores=scores)
