from pathlib import Path
from evals.run_ml_evals import run_ml_eval

DATASET = Path(__file__).resolve().parent.parent / "evals" / "ml_eval_dataset_v1.json"


def test_ml_eval_dataset_reproducible_and_calibrated():
    report = run_ml_eval(DATASET)
    sf = report["sprintForecast"]
    wl = report["workloadImbalance"]
    rr = report["releaseRisk"]

    assert sf["noneGuardOk"] is True
    assert sf["abstentionAccuracy"] == 1.0
    assert sf["intervalCoverage90"] >= 0.80
    assert sf["r2"] >= 0.85
    assert sf["mae"] <= 2.5
    assert wl["f1"] == 1.0
    assert rr["accuracy"] == 1.0
    assert rr["highRiskRecall"] == 1.0
    assert report["overallScore"] >= 0.90
