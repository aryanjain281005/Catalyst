import math

import pytest
import xgboost as xgb
from fastapi.testclient import TestClient

from app.main import INFO, MODEL, app
from features import APP_SOURCES, COLUMNS, to_matrix

client = TestClient(app)


def lead(**changes):
    return {"id": "1", "source": "website", "visits": 3, "time_on_site": 400, "pages_per_visit": 2.5, "do_not_email": False} | changes


def score(**changes):
    response = client.post("/score", json={"leads": [lead(**changes)]})
    assert response.status_code == 200, response.text
    return response.json()["scores"][0]


def test_health_and_version():
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/model-info").json()["model_version"] == INFO["model_version"]


@pytest.mark.parametrize("source", list(APP_SOURCES))
def test_every_app_source_gets_a_valid_score(source):
    assert 0 <= score(source=source)["fit_score"] <= 100


def test_batches_keep_their_order():
    leads = [lead(id=str(i), visits=i % 9) for i in range(300)]
    body = client.post("/score", json={"leads": leads}).json()
    assert [s["id"] for s in body["scores"]] == [l["id"] for l in leads]


def test_contributions_add_up_to_the_prediction():
    row = {"source": "referral", "visits": 3, "time_on_site": 400, "pages_per_visit": 2.5, "do_not_email": False}
    base = MODEL.predict(xgb.DMatrix(to_matrix([row])), pred_contribs=True)[0, len(COLUMNS)]
    result = score(source="referral")
    log_odds = base + sum(c["impact"] for c in result["contributions"])
    assert 100 / (1 + math.exp(-log_odds)) == pytest.approx(result["fit_score"], abs=0.6)


def test_more_time_on_site_never_lowers_the_score():
    scores = [score(time_on_site=t)["fit_score"] for t in range(0, 2400, 100)]
    assert scores == sorted(scores)


def test_opting_out_never_raises_the_score():
    assert score(do_not_email=True)["fit_score"] <= score()["fit_score"]


NO_SITE = {"visits": None, "time_on_site": None, "pages_per_visit": None}


@pytest.mark.parametrize("source", list(APP_SOURCES))
def test_leads_without_website_data_use_the_source_only_model(source):
    result = score(source=source, **NO_SITE)
    assert result["basis"] == "source_only"
    assert {c["feature"] for c in result["contributions"]} == {"source", "do_not_email"}
    assert score(source=source, do_not_email=True, **NO_SITE)["fit_score"] <= result["fit_score"]


def test_partly_known_website_data_is_not_guessed_at():
    assert score()["basis"] == "website_and_source"
    for missing in NO_SITE:
        assert score(**{missing: None})["basis"] == "source_only"


def test_mixed_batches_keep_their_order_and_match_single_scores():
    leads = [lead(id=str(i), source="whatsapp" if i % 3 else "google", **(NO_SITE if i % 2 else {})) for i in range(40)]
    batch = client.post("/score", json={"leads": leads}).json()["scores"]
    assert [s["id"] for s in batch] == [l["id"] for l in leads]
    for sent, got in zip(leads, batch):
        assert got == client.post("/score", json={"leads": [sent]}).json()["scores"][0]


@pytest.mark.parametrize("bad", [{"visits": -1}, {"source": "carrier pigeon"}, {"surprise": 1}])
def test_bad_input_is_rejected(bad):
    assert client.post("/score", json={"leads": [lead(**bad)]}).status_code == 422


def test_empty_batch_is_rejected():
    assert client.post("/score", json={"leads": []}).status_code == 422


def test_only_callers_with_the_service_key_get_in(monkeypatch):
    monkeypatch.setenv("ML_SERVICE_KEY", "a-test-key")
    body = {"leads": [lead()]}
    assert client.get("/health").status_code == 200
    for headers in ({}, {"X-Service-Key": "wrong"}, {"X-Service-Key": ""}):
        assert client.post("/score", json=body, headers=headers).status_code == 401
        assert client.get("/model-info", headers=headers).status_code == 401
    assert client.post("/score", json=body, headers={"X-Service-Key": "a-test-key"}).status_code == 200
