"""Reproducible evaluation runner for OpsPilot's predictive ML pipeline.

Computes measurable out-of-sample metrics:
- Sprint forecast: MAE, RMSE, MAPE, R², 90% Student's t interval coverage, abstention accuracy
- Workload imbalance: Precision, Recall, F1 across small-team ratio & large-team z-score regimes
- Release risk: Accuracy, high-risk recall, abstention accuracy
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.ml.pipeline import (
    detect_workload_imbalance,
    forecast_sprint_completion,
    predict_release_risk,
)


def run_ml_eval(dataset_path: Path) -> dict:
    data = json.loads(dataset_path.read_text(encoding="utf-8"))

    # 1. Sprint velocity forecast evaluation
    actuals: list[float] = []
    preds: list[float] = []
    covered = 0
    total_with_gt = 0
    none_guard_ok = True

    for case in data["sprint_series"]:
        res = forecast_sprint_completion(case["history"])
        if case["id"] == "sprint-with-none-guard":
            none_guard_ok = res.get("status") == case.get("expectStatus", "ok")
        gt = case.get("actualNextPoints")
        if gt is None:
            continue
        total_with_gt += 1
        pred = float(res["predictedNextPoints"])
        ci = res["confidenceInterval"]
        actuals.append(float(gt))
        preds.append(pred)
        if ci["low"] <= float(gt) <= ci["high"]:
            covered += 1

    y_true = np.array(actuals, dtype=float)
    y_pred = np.array(preds, dtype=float)
    errors = y_true - y_pred
    mae = float(np.mean(np.abs(errors)))
    rmse = float(np.sqrt(np.mean(errors ** 2)))
    mape = float(np.mean(np.abs(errors) / np.maximum(np.abs(y_true), 1e-6)) * 100.0)
    ss_res = float(np.sum(errors ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    r2 = 1.0 - (ss_res / ss_tot) if ss_tot > 0 else 1.0
    interval_coverage = covered / max(total_with_gt, 1)

    sparse_ok = sum(
        1
        for c in data["insufficient_sprint_series"]
        if forecast_sprint_completion(c["history"]).get("status") == "insufficient_data"
    )
    abstention_acc = sparse_ok / max(len(data["insufficient_sprint_series"]), 1)

    # 2. Workload imbalance classification metrics
    w_tp = w_fp = w_fn = w_tn = 0
    for c in data["workload_cases"]:
        res = detect_workload_imbalance(c["items"])
        pred = bool(res.get("imbalanceDetected"))
        exp = bool(c["expectedImbalance"])
        if exp and pred:
            w_tp += 1
        elif not exp and pred:
            w_fp += 1
        elif exp and not pred:
            w_fn += 1
        else:
            w_tn += 1

    w_prec = w_tp / max(w_tp + w_fp, 1)
    w_rec = w_tp / max(w_tp + w_fn, 1)
    w_f1 = (2 * w_prec * w_rec) / max(w_prec + w_rec, 1e-9)

    # 3. Release risk scoring metrics
    rr_hits = 0
    rr_high_total = rr_high_hits = 0
    for c in data["release_risk_cases"]:
        res = predict_release_risk(c["signals"])
        pred_lvl = res.get("riskLevel")
        exp_lvl = c["expectedLevel"]
        if pred_lvl == exp_lvl:
            rr_hits += 1
        if exp_lvl == "high":
            rr_high_total += 1
            if pred_lvl == "high":
                rr_high_hits += 1

    rr_acc = rr_hits / max(len(data["release_risk_cases"]), 1)
    rr_high_rec = rr_high_hits / max(rr_high_total, 1)

    overall = round((interval_coverage + abstention_acc + w_f1 + rr_acc) / 4.0, 4)

    return {
        "benchmark": "ml_eval_dataset_v1",
        "version": data.get("version", "1.0.0"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "overallScore": overall,
        "sprintForecast": {
            "sampleSeries": total_with_gt,
            "mae": round(mae, 3),
            "rmse": round(rmse, 3),
            "mapePct": round(mape, 2),
            "r2": round(r2, 4),
            "intervalCoverage90": round(interval_coverage, 4),
            "abstentionAccuracy": round(abstention_acc, 4),
            "noneGuardOk": none_guard_ok,
        },
        "workloadImbalance": {
            "cases": len(data["workload_cases"]),
            "precision": round(w_prec, 4),
            "recall": round(w_rec, 4),
            "f1": round(w_f1, 4),
        },
        "releaseRisk": {
            "cases": len(data["release_risk_cases"]),
            "accuracy": round(rr_acc, 4),
            "highRiskRecall": round(rr_high_rec, 4),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--dataset",
        default=str(Path(__file__).resolve().parent / "ml_eval_dataset_v1.json"),
    )
    parser.add_argument("--fail-below", type=float, default=0.0)
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    report = run_ml_eval(Path(args.dataset))
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(json.dumps(report, indent=2))
    if args.fail_below > 0 and float(report["overallScore"]) < args.fail_below:
        sys.exit(1)


if __name__ == "__main__":
    main()
