from typing import Any
import numpy as np

MIN_SPRINT_SAMPLES = 4


def forecast_sprint_completion(sprint_history: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Fits a real linear trend (polyfit / OLS) over historical sprint completed points
    and evaluates MAE/RMSE via leave-one-out or trailing holdout validation.
    Returns explicit `insufficient_data` when fewer than MIN_SPRINT_SAMPLES exist.
    """
    if len(sprint_history) < MIN_SPRINT_SAMPLES:
        return {
            "status": "insufficient_data",
            "reason": f"Need at least {MIN_SPRINT_SAMPLES} historical sprints (found {len(sprint_history)}).",
            "sampleCount": len(sprint_history),
            "predictedNextPoints": None,
            "confidenceInterval": None,
            "metrics": None,
        }

    y = np.array([float(s.get("completedPoints", 0)) for s in sprint_history], dtype=float)
    x = np.arange(len(y), dtype=float)

    # Train/holdout split on trailing observation(s) for honest MAE/RMSE
    split = max(2, len(y) - max(1, len(y) // 4))
    x_train, y_train = x[:split], y[:split]
    x_test, y_test = x[split:], y[split:]

    slope, intercept = np.polyfit(x_train, y_train, 1)
    y_pred_test = slope * x_test + intercept
    residuals = y_test - y_pred_test
    mae = float(np.mean(np.abs(residuals)))
    rmse = float(np.sqrt(np.mean(residuals ** 2)))

    # Refit on full series for next sprint prediction
    full_slope, full_intercept = np.polyfit(x, y, 1)
    next_pred = max(0.0, float(full_slope * len(y) + full_intercept))
    margin = max(1.0, rmse * 1.645)

    return {
        "status": "ok",
        "model": "ordinary_least_squares",
        "sampleCount": len(y),
        "predictedNextPoints": round(next_pred, 2),
        "confidenceInterval": {
            "low": round(max(0.0, next_pred - margin), 2),
            "high": round(next_pred + margin, 2),
            "level": "90%",
        },
        "trendPerSprint": round(float(full_slope), 2),
        "metrics": {
            "mae": round(mae, 3),
            "rmse": round(rmse, 3),
        },
    }


def detect_workload_imbalance(work_items: list[dict[str, Any]]) -> dict[str, Any]:
    active = [w for w in work_items if w.get("status") not in ("done", "cancelled") and w.get("assigneeId")]
    if len(active) < 3:
        return {
            "status": "insufficient_data",
            "reason": "Need at least 3 assigned active work items to compute workload variance.",
            "sampleCount": len(active),
            "assignees": [],
        }

    counts: dict[str, float] = {}
    for w in active:
        aid = str(w["assigneeId"])
        pts = float(w.get("storyPoints") or 1.0)
        counts[aid] = counts.get(aid, 0.0) + pts

    values = np.array(list(counts.values()), dtype=float)
    mean = float(np.mean(values))
    std = float(np.std(values))

    assignees = []
    for aid, load in counts.items():
        z = (load - mean) / std if std > 0 else 0.0
        assignees.append(
            {
                "assigneeId": aid,
                "assignedLoad": round(load, 1),
                "zScore": round(float(z), 2),
                "overloaded": bool(z >= 1.5),
            }
        )
    assignees.sort(key=lambda a: a["assignedLoad"], reverse=True)

    return {
        "status": "ok",
        "sampleCount": len(active),
        "meanLoad": round(mean, 2),
        "stdDev": round(std, 2),
        "imbalanceDetected": any(a["overloaded"] for a in assignees),
        "assignees": assignees,
    }


def analyze_defect_patterns(work_items: list[dict[str, Any]]) -> dict[str, Any]:
    bugs = [w for w in work_items if w.get("type") == "bug"]
    if len(bugs) < 2:
        return {
            "status": "insufficient_data",
            "reason": "Need at least 2 bug work items to analyze repeated defect patterns.",
            "sampleCount": len(bugs),
            "topLabels": [],
        }

    label_counts: dict[str, int] = {}
    for b in bugs:
        for lbl in b.get("labels") or ["unlabeled"]:
            label_counts[lbl] = label_counts.get(lbl, 0) + 1

    ranked = sorted(label_counts.items(), key=lambda x: x[1], reverse=True)[:5]
    return {
        "status": "ok",
        "sampleCount": len(bugs),
        "topLabels": [{"label": k, "count": v} for k, v in ranked],
    }


def predict_release_risk(signals: dict[str, Any]) -> dict[str, Any]:
    """Deterministic statistical scoring strictly from observed counts (no LLM fabrication)."""
    open_crit_bugs = int(signals.get("openCriticalBugs", 0))
    open_incidents = int(signals.get("openIncidents", 0))
    open_high_sec = int(signals.get("openHighSecurityFindings", 0))
    stale_prs = int(signals.get("openPullRequests", 0))
    total_observations = int(signals.get("totalRecords", 0))

    if total_observations == 0:
        return {
            "status": "insufficient_data",
            "reason": "No operational records exist yet to assess release risk.",
            "riskScore": None,
            "riskLevel": "unknown",
        }

    raw = open_crit_bugs * 25 + open_incidents * 30 + open_high_sec * 25 + min(stale_prs, 10) * 2
    score = min(100, max(0, raw))
    level = "high" if score >= 60 else "medium" if score >= 25 else "low"

    return {
        "status": "ok",
        "model": "weighted_operational_risk_v1",
        "riskScore": score,
        "riskLevel": level,
        "drivers": {
            "openCriticalBugs": open_crit_bugs,
            "openIncidents": open_incidents,
            "openHighSecurityFindings": open_high_sec,
            "openPullRequests": stale_prs,
        },
    }


def run_all_forecasts(payload: dict[str, Any]) -> dict[str, Any]:
    work_items = payload.get("workItems") or []
    sprint_history = payload.get("sprintHistory") or []
    signals = payload.get("releaseSignals") or {}
    return {
        "modelVersion": "opspilot-ml-v1.1",
        "sprintForecast": forecast_sprint_completion(sprint_history),
        "workloadImbalance": detect_workload_imbalance(work_items),
        "defectPatterns": analyze_defect_patterns(work_items),
        "releaseRisk": predict_release_risk(signals),
    }
