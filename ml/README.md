# Lead scoring service

Predicts how likely a lead is to buy, from facts known when the lead arrives. The app calls this number **Fit**.

## Run it

You need [uv](https://docs.astral.sh/uv/). The trained model is included, so there is nothing to train first.

```bash
cd ml
uv venv --python 3.12 && uv pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --port 8000
```

| Route | What it does |
|---|---|
| `GET /health` | Says whether the service is up |
| `GET /model-info` | Model version, features and how it was trained |
| `POST /score` | Scores up to 1,000 leads. Returns `fit_score` (0 to 100) and the SHAP value of each feature |

Set `ML_SERVICE_KEY` to let in only callers that send the same value in an `X-Service-Key` header. `/health` stays open. On Render the service refuses to start without it.

Each score has a `basis`. Leads with all three website numbers use the full model. The rest use a model that knows only the source and the email opt-out.

## Train it again

1. Download the [Lead Scoring dataset](https://www.kaggle.com/datasets/amritachatterjee09/lead-scoring-dataset) from Kaggle and save the CSV as `ml/data/raw/Lead Scoring.csv`. Its licence is not stated, so it is not in this repository. Please don't redistribute it.
2. Run `uv pip install -r requirements-dev.txt`, then `.venv/bin/python train.py`.
3. With the service running, run `npm run record-scores` in `web`, so demo mode uses the new model's scores.

Training writes the model to `artifacts/`, and every metric and chart to `reports/`.

## Test it

```bash
.venv/bin/pytest
```
