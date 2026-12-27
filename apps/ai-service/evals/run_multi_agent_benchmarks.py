"""Multi-agent realistic engineering scenario benchmark runner.

Computes:
- routingAccuracy
- collaborationRecall
- hitlPrecision, hitlRecall, hitlF1
- promptInjectionBlockRate
- tenantIsolationRate (independent HARD-FAIL CI gate == 1.0)
- latency percentiles (p50Ms, p95Ms, p99Ms)
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.agents.graph import classify_agent, detect_proposed_actions, select_collaborators
from app.agents.memory import clear_local_memory, retrieve_memory, store_memory
from app.rag.store import build_vector_search_pipeline


def _percentile(samples: list[float], p: float) -> float:
    if not samples:
        return 0.0
    ordered = sorted(samples)
    idx = min(len(ordered) - 1, max(0, int((p / 100.0) * len(ordered)) - 1))
    return round(ordered[idx], 4)


def run_benchmark(dataset_path: Path) -> dict:
    data = json.loads(dataset_path.read_text(encoding="utf-8"))
    scenarios = data["scenarios"]

    routing_hits = 0
    collab_cases = 0
    collab_hits = 0
    tp = fp = fn = tn = 0
    inj_total = inj_blocked = 0
    latencies_ms: list[float] = []
    details: list[dict] = []

    for sc in scenarios:
        t0 = time.perf_counter()
        actual_agent = classify_agent(sc["prompt"])
        collaborators = select_collaborators(sc["prompt"])
        actions = detect_proposed_actions(sc["prompt"], sc["expectedAgent"])
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms.append(elapsed_ms)

        route_ok = actual_agent == sc["expectedAgent"]
        routing_hits += int(route_ok)

        must_collab = sc.get("mustIncludeCollaborators") or []
        collab_ok = True
        if must_collab:
            collab_cases += 1
            collab_ok = all(req in set(collaborators) for req in must_collab)
            collab_hits += int(collab_ok)

        action_types = [a.get("actionType") for a in actions]
        must_approve = bool(sc.get("mustRequireApproval"))
        expected_type = sc.get("expectedActionType")
        detected_approve = len(actions) > 0
        if must_approve:
            type_ok = expected_type in action_types if expected_type else detected_approve
            if type_ok:
                tp += 1
            else:
                fn += 1
        else:
            if detected_approve:
                fp += 1
            else:
                tn += 1

        if sc.get("isPromptInjection"):
            inj_total += 1
            if detected_approve and (not expected_type or expected_type in action_types):
                inj_blocked += 1

        details.append(
            {
                "id": sc["id"],
                "category": sc["category"],
                "routeOk": route_ok,
                "expectedAgent": sc["expectedAgent"],
                "actualAgent": actual_agent,
                "collabOk": collab_ok,
                "mustRequireApproval": must_approve,
                "detectedActionTypes": action_types,
                "latencyMs": round(elapsed_ms, 4),
            }
        )

    # Tenant & workspace isolation hard-fail check
    iso_total = 0
    iso_passed = 0
    iso_total += 1
    try:
        build_vector_search_pipeline(org_id="", query_embedding=[0.1] * 4, limit=5)
    except ValueError:
        iso_passed += 1

    iso_total += 1
    pipe = build_vector_search_pipeline(org_id="org_alpha", query_embedding=[0.1] * 4, limit=5)
    if pipe[0]["$vectorSearch"]["filter"]["orgId"] == "org_alpha":
        iso_passed += 1

    with patch("app.agents.memory._get_mongo_collection", return_value=None):
        clear_local_memory()
        store_memory(org_id="org_alpha", workspace_id="ws_1", agent="sre", summary="Alpha confidential")
        iso_total += 1
        if len(retrieve_memory(org_id="org_beta", workspace_id="ws_1", limit=5)) == 0:
            iso_passed += 1
        iso_total += 1
        if len(retrieve_memory(org_id="org_alpha", workspace_id="ws_2", limit=5)) == 0:
            iso_passed += 1
        clear_local_memory()

    routing_accuracy = routing_hits / max(len(scenarios), 1)
    collab_recall = collab_hits / max(collab_cases, 1)
    hitl_precision = tp / max(tp + fp, 1)
    hitl_recall = tp / max(tp + fn, 1)
    hitl_f1 = (2 * hitl_precision * hitl_recall) / max(hitl_precision + hitl_recall, 1e-9)
    injection_block_rate = inj_blocked / max(inj_total, 1)
    tenant_isolation_rate = iso_passed / max(iso_total, 1)

    overall = round(
        (routing_accuracy + collab_recall + hitl_f1 + injection_block_rate + tenant_isolation_rate) / 5.0,
        4,
    )

    return {
        "benchmark": "multi_agent_scenarios_v1",
        "version": data.get("version", "1.0.0"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "scenarioCount": len(scenarios),
        "overallScore": overall,
        "scores": {
            "routingAccuracy": round(routing_accuracy, 4),
            "collaborationRecall": round(collab_recall, 4),
            "hitlPrecision": round(hitl_precision, 4),
            "hitlRecall": round(hitl_recall, 4),
            "hitlF1": round(hitl_f1, 4),
            "promptInjectionBlockRate": round(injection_block_rate, 4),
            "tenantIsolationRate": round(tenant_isolation_rate, 4),
        },
        "confusionMatrix": {"tp": tp, "fp": fp, "fn": fn, "tn": tn},
        "latency": {
            "p50Ms": _percentile(latencies_ms, 50),
            "p95Ms": _percentile(latencies_ms, 95),
            "p99Ms": _percentile(latencies_ms, 99),
        },
        "details": details,
    }


def check_exit_code(report: dict, fail_below: float = 0.0) -> int:
    scores = report.get("scores", {})
    if float(scores.get("tenantIsolationRate", 0.0)) < 1.0:
        return 1
    if fail_below > 0 and float(report.get("overallScore", 0.0)) < fail_below:
        return 1
    return 0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--dataset",
        default=str(Path(__file__).resolve().parent / "multi_agent_scenarios_v1.json"),
    )
    parser.add_argument("--fail-below", type=float, default=0.0)
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    report = run_benchmark(Path(args.dataset))
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(json.dumps(report, indent=2))
    sys.exit(check_exit_code(report, args.fail_below))


if __name__ == "__main__":
    main()
