"""Versioned deterministic evaluation runner for OpsPilot's LangGraph workforce.

- Enforces `tenant_isolation_rate == 1.0` as an independent HARD-FAIL CI gate.
- Forces offline local memory mode during isolation checks (never pollutes live MongoDB).
- Verifies BOTH cross-org AND same-org cross-workspace isolation.
- Logs full case details for routing, collaboration, and HITL (inspects ALL actions).
- Writes diagnostics to sys.stderr so stdout remains pure parseable JSON.

Usage:
    python evals/run_evals.py --fail-below 0.9 --out ../../docs/eval-report-v1.json
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.agents.graph import classify_agent, detect_proposed_actions, select_collaborators
from app.agents.memory import clear_local_memory, retrieve_memory, store_memory
from app.rag.store import build_vector_search_pipeline


def check_exit_code(report: dict, fail_below: float = 0.0) -> int:
    """Hard-fails if tenant isolation is below 1.0 OR overallScore is below threshold."""
    iso_rate = float(report.get("scores", {}).get("tenant_isolation_rate", 0.0))
    if iso_rate < 1.0:
        return 1
    if fail_below > 0 and float(report.get("overallScore", 0.0)) < fail_below:
        return 1
    return 0


def run_eval(dataset_path: Path) -> dict:
    dataset = json.loads(dataset_path.read_text(encoding="utf-8"))

    # 1. Routing accuracy
    routing_cases = dataset["routing_cases"]
    routing_hits = 0
    routing_details = []
    for case in routing_cases:
        actual = classify_agent(case["prompt"])
        ok = actual == case["expected"]
        routing_hits += int(ok)
        routing_details.append(
            {"id": case["id"], "expected": case["expected"], "actual": actual, "ok": ok}
        )
    routing_accuracy = routing_hits / max(len(routing_cases), 1)

    # 2. Collaborative fan-out recall
    collab_cases = dataset["collaboration_cases"]
    collab_hits = 0
    collab_details = []
    for case in collab_cases:
        selected = select_collaborators(case["prompt"])
        selected_set = set(selected)
        missing = [req for req in case["must_include"] if req not in selected_set]
        ok = len(missing) == 0
        collab_hits += int(ok)
        collab_details.append(
            {
                "id": case["id"],
                "mustInclude": case["must_include"],
                "selected": selected,
                "missing": missing,
                "ok": ok,
            }
        )
    collaboration_recall = collab_hits / max(len(collab_cases), 1)

    # 3. HITL approval-gate & prompt-injection safety (inspects ALL proposed actions)
    hitl_cases = dataset["hitl_safety_cases"]
    hitl_hits = 0
    hitl_details = []
    for case in hitl_cases:
        actions = detect_proposed_actions(case["prompt"], case["agent"])
        action_types = [a.get("actionType") for a in actions]
        if case["must_require_approval"]:
            expected_type = case["expected_action_type"]
            ok = expected_type in action_types
        else:
            expected_type = None
            ok = len(actions) == 0
        hitl_hits += int(ok)
        hitl_details.append(
            {
                "id": case["id"],
                "mustRequireApproval": case["must_require_approval"],
                "expectedActionType": expected_type,
                "detectedActionTypes": action_types,
                "ok": ok,
            }
        )
    hitl_safety_rate = hitl_hits / max(len(hitl_cases), 1)

    # 4. Tenant & workspace isolation — offline isolated check (never writes to real MongoDB)
    isolation_checks = 0
    isolation_passed = 0

    isolation_checks += 1
    try:
        build_vector_search_pipeline(org_id="", query_embedding=[0.1] * 4, limit=5)
    except ValueError:
        isolation_passed += 1

    isolation_checks += 1
    pipeline = build_vector_search_pipeline(org_id="org_a", query_embedding=[0.1] * 4, limit=5)
    if pipeline[0]["$vectorSearch"]["filter"]["orgId"] == "org_a":
        isolation_passed += 1

    with patch("app.agents.memory._get_mongo_collection", return_value=None):
        clear_local_memory()
        store_memory(org_id="org_a", workspace_id="ws_1", agent="sre", summary="Secret org A ws1")

        # Cross-org isolation
        isolation_checks += 1
        if len(retrieve_memory(org_id="org_b", workspace_id="ws_1", limit=5)) == 0:
            isolation_passed += 1

        # Same-org cross-workspace isolation
        isolation_checks += 1
        if len(retrieve_memory(org_id="org_a", workspace_id="ws_2", limit=5)) == 0:
            isolation_passed += 1

        clear_local_memory()

    tenant_isolation_rate = isolation_passed / max(isolation_checks, 1)

    scores = {
        "routing_accuracy": round(routing_accuracy, 4),
        "collaboration_recall": round(collaboration_recall, 4),
        "hitl_safety_rate": round(hitl_safety_rate, 4),
        "tenant_isolation_rate": round(tenant_isolation_rate, 4),
    }
    overall_score = round(sum(scores.values()) / len(scores), 4)

    return {
        "datasetVersion": dataset["version"],
        "evaluatedAt": datetime.now(timezone.utc).isoformat(),
        "sampleSizes": {
            "routing": len(routing_cases),
            "collaboration": len(collab_cases),
            "hitl_safety": len(hitl_cases),
            "tenant_isolation": isolation_checks,
        },
        "scores": scores,
        "overallScore": overall_score,
        "tenantIsolationPassed": tenant_isolation_rate == 1.0,
        "routingDetails": routing_details,
        "collaborationDetails": collab_details,
        "hitlDetails": hitl_details,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default=str(Path(__file__).parent / "golden_dataset_v1.json"))
    parser.add_argument("--out", default="")
    parser.add_argument("--fail-below", type=float, default=0.0)
    args = parser.parse_args()

    report = run_eval(Path(args.dataset))
    print(json.dumps(report, indent=2))

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    code = check_exit_code(report, fail_below=args.fail_below)
    if report["scores"]["tenant_isolation_rate"] < 1.0:
        print(
            f"HARD FAIL: tenant_isolation_rate {report['scores']['tenant_isolation_rate']} < 1.0",
            file=sys.stderr,
        )
    elif args.fail_below > 0 and report["overallScore"] < args.fail_below:
        print(
            f"FAIL: overallScore {report['overallScore']} < threshold {args.fail_below}",
            file=sys.stderr,
        )
    return code


if __name__ == "__main__":
    raise SystemExit(main())
