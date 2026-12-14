"""Trains the Fit model and writes every number and chart the documentation quotes.

    python train.py

Needs "Lead Scoring.csv" in data/raw (see README.md). Models, settings and the
threshold are chosen on the training split only. The test split is used once.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import shap
import xgboost as xgb
from sklearn.calibration import calibration_curve
from sklearn.compose import make_column_transformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score, brier_score_loss, confusion_matrix, f1_score, precision_recall_curve,
    precision_score, recall_score, roc_auc_score, roc_curve,
)
from sklearn.model_selection import GridSearchCV, RepeatedStratifiedKFold, StratifiedKFold, cross_val_predict, cross_val_score, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from features import CAPS, COLUMNS, DATASET_SOURCES, GROUPS, NUMERIC, SOURCE_ONLY, source_only, to_matrix

HERE = Path(__file__).parent
CSV = HERE / "data/raw/Lead Scoring.csv"
REPORTS, ARTIFACTS = HERE / "reports", HERE / "artifacts"
SEED = 42
VIOLET, CYAN, MAGENTA, INK, MUTED, GRID = "#5b4bc4", "#0087ad", "#cc1a63", "#1b1d3a", "#5a5f7d", "#dbe0ea"

# More time on site may never lower a score, and opting out of email may never raise it.
MONOTONE = tuple({"time_on_site": 1, "do_not_email": -1}.get(c, 0) for c in COLUMNS)


def load() -> tuple[pd.DataFrame, np.ndarray, np.ndarray]:
    raw = pd.read_csv(CSV)
    shared = pd.DataFrame({
        "source": raw["Lead Source"].fillna("").str.lower().map(DATASET_SOURCES).fillna("other"),
        "visits": raw["TotalVisits"],
        "time_on_site": raw["Total Time Spent on Website"],
        "pages_per_visit": raw["Page Views Per Visit"],
        "do_not_email": raw["Do Not Email"].eq("Yes"),
    })
    return raw, to_matrix(shared.to_dict("records")), raw["Converted"].to_numpy()


def boosted(**settings) -> xgb.XGBClassifier:
    return xgb.XGBClassifier(
        learning_rate=0.05, subsample=0.8, random_state=SEED, n_jobs=1, monotone_constraints=MONOTONE, **settings)


def what_if(raw: pd.DataFrame, x: np.ndarray, y: np.ndarray, train: np.ndarray, settings: dict) -> dict:
    """Cross-validated AUC when columns we refuse to use are added back in."""
    cv = StratifiedKFold(5, shuffle=True, random_state=SEED)
    sets = {
        "live_model": [],
        "plus_lead_origin": ["Lead Origin"],
        "plus_last_activity": ["Last Activity"],
        "plus_staff_columns": ["Tags", "Lead Quality"],
    }
    result = {}
    for name, columns in sets.items():
        table = pd.DataFrame(x, columns=COLUMNS)
        constraints = MONOTONE
        if columns:
            extra = pd.get_dummies(raw[columns].fillna("missing")).astype(float)
            extra.columns = [f"x{i}" for i in range(extra.shape[1])]
            table = pd.concat([table, extra], axis=1)
            constraints += (0,) * extra.shape[1]
        model = boosted(**settings).set_params(monotone_constraints=constraints)
        result[name] = round(float(cross_val_score(model, table.iloc[train], y[train], cv=cv, scoring="roc_auc").mean()), 4)
    return result


def style(ax, title: str, xlabel: str, ylabel: str) -> None:
    ax.set_title(title, loc="left", fontsize=13, fontweight="bold", color=INK, pad=12)
    ax.set_xlabel(xlabel, color=MUTED)
    ax.set_ylabel(ylabel, color=MUTED)
    ax.tick_params(colors=MUTED, length=0)
    ax.grid(color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    for side in ax.spines.values():
        side.set_visible(False)


def save(fig, name: str) -> None:
    fig.savefig(REPORTS / name, dpi=160, bbox_inches="tight", facecolor="white")
    plt.close(fig)


def charts(y, scores: dict[str, np.ndarray], threshold: float, matrix, model, x_test) -> None:
    best = scores["XGBoost"]
    colors = {"XGBoost": VIOLET, "Logistic regression": CYAN}

    fig, ax = plt.subplots(figsize=(6, 5.2))
    for name, p in scores.items():
        fpr, tpr, _ = roc_curve(y, p)
        ax.plot(fpr, tpr, color=colors[name], lw=2, label=f"{name}, AUC {roc_auc_score(y, p):.3f}")
    ax.plot([0, 1], [0, 1], color=MUTED, lw=1, ls=(0, (4, 4)), label="Guessing, AUC 0.500")
    style(ax, "ROC curve on held-out leads", "False positive rate", "True positive rate")
    ax.legend(frameon=False, loc="lower right", labelcolor=INK)
    save(fig, "roc.png")

    fig, ax = plt.subplots(figsize=(6, 5.2))
    for name, p in scores.items():
        precision, recall, _ = precision_recall_curve(y, p)
        ax.plot(recall, precision, color=colors[name], lw=2, label=f"{name}, AP {average_precision_score(y, p):.3f}")
    ax.axhline(y.mean(), color=MUTED, lw=1, ls=(0, (4, 4)), label=f"Guessing, {y.mean():.3f}")
    picked = best >= threshold
    ax.plot(recall_score(y, picked), precision_score(y, picked), "o", ms=9, color=MAGENTA, mec="white", mew=2, label=f"Chosen threshold, {threshold:.2f}")
    style(ax, "Precision and recall on held-out leads", "Recall", "Precision")
    ax.set_ylim(0.1, 1.02)
    ax.legend(frameon=False, loc="lower left", labelcolor=INK)
    save(fig, "pr.png")

    fig, (ax, bars) = plt.subplots(2, 1, figsize=(6, 6.4), height_ratios=[4, 1], sharex=True)
    truth, predicted = calibration_curve(y, best, n_bins=10, strategy="quantile")
    ax.plot([0, 1], [0, 1], color=MUTED, lw=1, ls=(0, (4, 4)), label="Perfect calibration")
    ax.plot(predicted, truth, "o-", color=VIOLET, lw=2, ms=8, mec="white", mew=2, label=f"XGBoost, Brier {brier_score_loss(y, best):.3f}")
    style(ax, "Calibration on held-out leads", "", "Share that converted")
    ax.legend(frameon=False, loc="upper left", labelcolor=INK)
    bars.hist(best, bins=np.linspace(0, 1, 21), color=VIOLET, rwidth=0.9)
    style(bars, "", "Predicted probability", "Leads")
    save(fig, "calibration.png")

    fig, ax = plt.subplots(figsize=(5.2, 4.6))
    ax.imshow(matrix, cmap=matplotlib.colors.LinearSegmentedColormap.from_list("v", ["#f1effa", VIOLET]), vmin=0)
    for (i, j), n in np.ndenumerate(matrix):
        ax.text(j, i, f"{n:,}", ha="center", va="center", fontsize=18, color="white" if n > matrix.max() * 0.5 else INK)
    ax.set_xticks([0, 1], ["Not converted", "Converted"])
    ax.set_yticks([0, 1], ["Not converted", "Converted"], rotation=90, va="center")
    style(ax, f"Confusion matrix at threshold {threshold:.2f}", "Predicted", "Actual")
    ax.grid(False)
    save(fig, "confusion.png")

    # Source is one idea spread over six columns, so its contributions are added together.
    values = shap.TreeExplainer(model).shap_values(x_test)
    size = {name: np.abs(values[:, cols].sum(axis=1)).mean() for name, cols in GROUPS.items()}
    names = {"source": "Lead source", "time_on_site": "Time on site", "visits": "Visits", "pages_per_visit": "Pages per visit", "do_not_email": "Opted out of email"}
    order = sorted(size, key=size.get)
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    drawn = ax.barh([names[n] for n in order], [size[n] for n in order], color=VIOLET, height=0.6)
    ax.bar_label(drawn, fmt="%.2f", padding=5, color=INK)
    style(ax, "What moves the Fit score most", "Average effect on the prediction (SHAP, log-odds)", "")
    ax.grid(axis="y", visible=False)
    ax.margins(x=0.12)
    save(fig, "shap_summary.png")


def summary_of(search: GridSearchCV, p: np.ndarray, truth: np.ndarray) -> dict:
    return {
        "settings": search.best_params_,
        "cv_auc_mean": round(float(search.best_score_), 4),
        "cv_auc_std": round(float(search.cv_results_["std_test_score"][search.best_index_]), 4),
        "test_auc": round(float(roc_auc_score(truth, p)), 4),
        "test_average_precision": round(float(average_precision_score(truth, p)), 4),
        "test_brier": round(float(brier_score_loss(truth, p)), 4),
    }


def main() -> None:
    REPORTS.mkdir(exist_ok=True)
    ARTIFACTS.mkdir(exist_ok=True)
    raw, x, y = load()
    train, test = train_test_split(np.arange(len(y)), test_size=0.2, stratify=y, random_state=SEED)
    cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=2, random_state=SEED)

    numbers = list(range(len(NUMERIC)))
    logistic = make_pipeline(
        make_column_transformer((make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), numbers), remainder="passthrough"),
        LogisticRegression(max_iter=2000))
    searches = {
        "Logistic regression": GridSearchCV(logistic, {"logisticregression__alpha": [0.1, 1, 10, 100]}, cv=cv, scoring="roc_auc", n_jobs=-1),
        "XGBoost": GridSearchCV(boosted(), {"max_depth": [2, 3, 4], "n_estimators": [100, 200, 400], "min_child_weight": [1, 10]}, cv=cv, scoring="roc_auc", n_jobs=-1),
    }
    for search in searches.values():
        search.fit(x[train], y[train])
    best = searches["XGBoost"]
    if best.best_score_ <= searches["Logistic regression"].best_score_:
        raise SystemExit("XGBoost no longer wins. Serve the logistic regression instead.")

    # The threshold that gives the best F1 on out-of-fold training predictions.
    folds = StratifiedKFold(5, shuffle=True, random_state=SEED)
    unseen = cross_val_predict(best.best_estimator_, x[train], y[train], cv=folds, method="predict_proba")[:, 1]
    grid = np.arange(0.2, 0.71, 0.01)
    threshold = round(float(grid[np.argmax([f1_score(y[train], unseen >= t) for t in grid])]), 2)

    scores = {name: s.predict_proba(x[test])[:, 1] for name, s in searches.items()}
    matrix = confusion_matrix(y[test], scores["XGBoost"] >= threshold)
    seen = {row.tobytes() for row in np.nan_to_num(x[train], nan=-1)}
    fresh = np.array([row.tobytes() not in seen for row in np.nan_to_num(x[test], nan=-1)])
    top = np.argsort(-scores["XGBoost"])[: len(test) // 5]

    def summary(name: str) -> dict:
        return summary_of(searches[name], scores[name], y[test])

    # The same split and search, without any website numbers. Used for leads that have none.
    simple = GridSearchCV(
        boosted().set_params(monotone_constraints=tuple(MONOTONE[COLUMNS.index(c)] for c in SOURCE_ONLY)),
        {"max_depth": [2, 3], "n_estimators": [50, 100, 200], "min_child_weight": [1, 10]}, cv=cv, scoring="roc_auc", n_jobs=-1)
    simple.fit(source_only(x[train]), y[train])
    simple_p = simple.predict_proba(source_only(x[test]))[:, 1]

    model = best.best_estimator_
    files = {"model.json": model, "source-model.json": simple.best_estimator_}
    for name, fitted in files.items():
        fitted.get_booster().save_model(ARTIFACTS / name)
    version = "fit-" + hashlib.sha256(b"".join((ARTIFACTS / name).read_bytes() for name in files)).hexdigest()[:8]
    metrics = {
        "model_version": version,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "dataset": {
            "name": "Lead Scoring Dataset (X Education), kaggle.com/datasets/amritachatterjee09/lead-scoring-dataset",
            "licence": "Listed as unknown on Kaggle, so the file is not redistributed",
            "sha256": hashlib.sha256(CSV.read_bytes()).hexdigest(),
            "rows": len(y), "columns": raw.shape[1], "conversion_rate": round(float(y.mean()), 4),
            "train_rows": len(train), "test_rows": len(test),
            "rows_per_source": {s: int(n) for s, n in zip(*np.unique(raw["Lead Source"].fillna("").str.lower().map(DATASET_SOURCES).fillna("other"), return_counts=True))},
        },
        "features": NUMERIC + ["do_not_email", "source"], "caps": CAPS,
        "models": {name: summary(name) for name in searches},
        "chosen": "XGBoost",
        "source_only": {
            "why": "Scores leads with no website data, from source and email opt-out alone",
            "features": ["do_not_email", "source"],
            **summary_of(simple, simple_p, y[test]),
        },
        "at_threshold": {
            "threshold": threshold,
            "precision": round(float(precision_score(y[test], scores["XGBoost"] >= threshold)), 4),
            "recall": round(float(recall_score(y[test], scores["XGBoost"] >= threshold)), 4),
            "f1": round(float(f1_score(y[test], scores["XGBoost"] >= threshold)), 4),
            "confusion_matrix": {"true_negative": int(matrix[0, 0]), "false_positive": int(matrix[0, 1]), "false_negative": int(matrix[1, 0]), "true_positive": int(matrix[1, 1])},
        },
        "top_fifth": {"conversion_rate": round(float(y[test][top].mean()), 4), "lift": round(float(y[test][top].mean() / y[test].mean()), 2)},
        "test_auc_on_feature_combinations_not_in_training": {"rows": int(fresh.sum()), "auc": round(float(roc_auc_score(y[test][fresh], scores["XGBoost"][fresh])), 4)},
        "cv_auc_if_we_had_used": what_if(raw, x, y, train, best.best_params_),
    }
    (REPORTS / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")
    (ARTIFACTS / "model-info.json").write_text(json.dumps({"model_version": version, "trained_at": metrics["trained_at"], "test_auc": metrics["models"]["XGBoost"]["test_auc"], "source_only_test_auc": metrics["source_only"]["test_auc"]}, indent=2) + "\n")
    charts(y[test], scores, threshold, matrix, model, x[test])
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
