from typing import Any
import numpy as np

MIN_SPRINT_SAMPLES = 4

# Exact two-sided 90% Student's t critical values by degrees of freedom (df = n - 2)
_T_90_TABLE: dict[int, float] = {
    1: 6.314,
    2: 2.920,
    3: 2.353,
    4: 2.132,
    5: 2.015,
    6: 1.943,
    7: 1.895,
    8: 1.860,
    9: 1.833,
    10: 1.812,
    12: 1.782,
    15: 1.753,
    20: 1.725,
    25: 1.708,
    30: 1.697,
}


def _t_multiplier_90(df: int) -> float:
    if df <= 0:
        return 2.920
    if df in _T_90_TABLE:
        return _T_90_TABLE[df]
    if df > 30:
        return 1.645
    keys = sorted(_T_90_TABLE.keys())
    lower = max(k for k in keys if k < df)
    upper = min(k for k in keys if k > df)
    ratio = (df - lower) / (upper - lower)
    return _T_90_TABLE[lower] + ratio * (_T_90_TABLE[upper] - _T_90_TABLE[lower])


def forecast_sprint_completion(sprint_history: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Fits an ordinary least squares (OLS) linear trend over historical sprint points
    and evaluates MAE/RMSE via leave-one-out cross-validation (LOOCV) with a
    Student's t-distribution 90% prediction interval multiplier.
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

    # Guard against None values in completedPoints
    y = np.array([float(s.get("completedPoints") or 0.0) for s in sprint_history], dtype=float)
    n = len(y)
    x = np.arange(n, dtype=float)

    # Leave-one-out cross-validation (LOOCV)
    residuals: list[float] = []
    for i in range(n):
        mask = np.ones(n, dtype=bool)
        mask[i] = False
        slope_i, intercept_i = np.polyfit(x[mask], y[mask], 1)
        y_hat = float(slope_i * x[i] + intercept_i)
        residuals.append(float(y[i] - y_hat))

    res_arr = np.array(residuals, dtype=float)
    mae = float(np.mean(np.abs(res_arr)))
    rmse = float(np.sqrt(np.mean(res_arr ** 2)))

    # Refit on full series for next sprint prediction
    full_slope, full_intercept = np.polyfit(x, y, 1)
    next_pred = max(0.0, float(full_slope * n + full_intercept))
    t_mult = _t_multiplier_90(n - 2)
    margin = max(1.0, rmse * t_mult)

    return {
        "status": "ok",
        "model": "ordinary_least_squares",
        "validationMethod": "loocv",
        "sampleCount": n,
        "predictedNextPoints": round(next_pred, 2),
        "confidenceInterval": {
            "low": round(max(0.0, next_pred - margin), 2),
            "high": round(next_pred + margin, 2),
            "level": "90%",
            "tMultiplier": round(t_mult, 3),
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
    max_load = float(np.max(values))
    min_load = float(np.min(values))
    team_size = len(counts)
    small_team = team_size < 4

    assignees = []
    for aid, load in counts.items():
        z = (load - mean) / std if std > 0 else 0.0
        if small_team:
            # Population z>=1.5 is mathematically unreachable for 2-3 person teams
            ratio_vs_min = (max_load / min_load) if min_load > 0 else float("inf")
            overloaded = bool(
                (mean > 0 and load >= 1.5 * mean)
                or (load == max_load and ratio_vs_min >= 2.0)
            )
        else:
            # Guard against tiny-std false positives (e.g. [5, 5, 6, 5, 4] gives z=1.58)
            overloaded = bool(z >= 1.5 and (mean > 0 and load >= 1.25 * mean))
        assignees.append(
            {
                "assigneeId": aid,
                "assignedLoad": round(load, 1),
                "zScore": round(float(z), 2),
                "overloaded": overloaded,
            }
        )
    assignees.sort(key=lambda a: a["assignedLoad"], reverse=True)

    return {
        "status": "ok",
        "method": "ratio_small_team" if small_team else "z_score",
        "sampleCount": len(active),
        "teamSize": team_size,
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
    open_crit_bugs = int(signals.get("openCriticalBugs") or 0)
    open_incidents = int(signals.get("openIncidents") or 0)
    open_high_sec = int(signals.get("openHighSecurityFindings") or 0)
    open_pull_requests = int(signals.get("openPullRequests") or 0)
    total_observations = int(signals.get("totalRecords") or 0)

    if total_observations == 0:
        return {
            "status": "insufficient_data",
            "reason": "No operational records exist yet to assess release risk.",
            "riskScore": None,
            "riskLevel": "unknown",
        }

    raw = (
        open_crit_bugs * 25
        + open_incidents * 30
        + open_high_sec * 25
        + min(open_pull_requests, 10) * 2
    )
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
            "openPullRequests": open_pull_requests,
        },
    }


def run_all_forecasts(payload: dict[str, Any]) -> dict[str, Any]:
    work_items = payload.get("workItems") or []
    sprint_history = payload.get("sprintHistory") or []
    signals = payload.get("releaseSignals") or {}
    return {
        "modelVersion": "opspilot-ml-v1.2",
        "sprintForecast": forecast_sprint_completion(sprint_history),
        "workloadImbalance": detect_workload_imbalance(work_items),
        "defectPatterns": analyze_defect_patterns(work_items),
        "releaseRisk": predict_release_risk(signals),
    }
