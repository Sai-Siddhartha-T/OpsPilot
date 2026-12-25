from app.ml.pipeline import (
    analyze_defect_patterns,
    detect_workload_imbalance,
    forecast_sprint_completion,
    predict_release_risk,
)


def test_sprint_forecast_insufficient_data():
    res = forecast_sprint_completion([{"completedPoints": 10}, {"completedPoints": 12}])
    assert res["status"] == "insufficient_data"
    assert res["predictedNextPoints"] is None


def test_sprint_forecast_computes_real_metrics():
    history = [
        {"completedPoints": 10},
        {"completedPoints": 14},
        {"completedPoints": 18},
        {"completedPoints": 22},
        {"completedPoints": 26},
    ]
    res = forecast_sprint_completion(history)
    assert res["status"] == "ok"
    assert res["predictedNextPoints"] > 26
    assert "mae" in res["metrics"]
    assert "rmse" in res["metrics"]
    assert res["metrics"]["mae"] >= 0.0


def test_workload_imbalance_zscore():
    items = [
        {"status": "in_progress", "assigneeId": "u1", "storyPoints": 2},
        {"status": "in_progress", "assigneeId": "u2", "storyPoints": 2},
        {"status": "in_progress", "assigneeId": "u3", "storyPoints": 20},
    ]
    res = detect_workload_imbalance(items)
    assert res["status"] == "ok"
    assert res["assignees"][0]["assigneeId"] == "u3"


def test_defect_patterns_and_release_risk():
    empty_risk = predict_release_risk({"totalRecords": 0})
    assert empty_risk["status"] == "insufficient_data"

    risk = predict_release_risk(
        {
            "openCriticalBugs": 1,
            "openIncidents": 1,
            "openHighSecurityFindings": 1,
            "openPullRequests": 3,
            "totalRecords": 10,
        }
    )
    assert risk["status"] == "ok"
    assert risk["riskLevel"] == "high"

    defects = analyze_defect_patterns(
        [
            {"type": "bug", "labels": ["auth"]},
            {"type": "bug", "labels": ["auth", "api"]},
        ]
    )
    assert defects["status"] == "ok"
    assert defects["topLabels"][0]["label"] == "auth"
