"""Optional manual / nightly live Gemini semantic evaluation runner.

Kept strictly separate from PR CI so normal builds never depend on external API quota.

Usage:
    python evals/run_live_evals.py --out ../../docs/live-eval-report.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import settings
from app.providers.factory import get_llm_provider


LIVE_CASES = [
    {
        "id": "live-01",
        "context": "Auth middleware uses JWT access tokens with 15m TTL and rotating hashed refresh tokens in MongoDB.",
        "question": "How are refresh tokens handled?",
        "expected_terms": ["rotating", "hashed", "mongodb"],
    },
    {
        "id": "live-02",
        "context": "OpsPilot coding sandbox runs with --network=none, --read-only, and 512m memory limit.",
        "question": "What network access does the coding sandbox have?",
        "expected_terms": ["none", "network"],
    },
    {
        "id": "live-03",
        "context": "Approvals use atomic findOneAndUpdate matching status=pending_approval and payloadVersion.",
        "question": "How does OpsPilot prevent double approvals?",
        "expected_terms": ["atomic", "findoneandupdate", "payloadversion"],
    },
]


async def run_live_eval() -> dict:
    if not settings.gemini_api_key:
        return {
            "status": "skipped",
            "reason": "GEMINI_API_KEY not configured",
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "cases": [],
        }

    llm = get_llm_provider("gemini")
    results = []
    total_latency_ms = 0
    total_tokens = 0
    hits = 0

    for case in LIVE_CASES:
        started = time.perf_counter()
        prompt = f"Context: {case['context']}\n\nQuestion: {case['question']}\nAnswer in 1-2 sentences using ONLY the context."
        try:
            res = await llm.generate(prompt=prompt, system="You are a concise, faithful technical assistant.")
            latency_ms = int((time.perf_counter() - started) * 1000)
            lower = (res.text or "").lower()
            matched = [t for t in case["expected_terms"] if t in lower]
            score = round(len(matched) / len(case["expected_terms"]), 2)
            hits += score
            usage = res.usage or {}
            tokens = int(usage.get("totalTokenCount") or usage.get("total_tokens") or 0)
            total_latency_ms += latency_ms
            total_tokens += tokens
            results.append(
                {
                    "id": case["id"],
                    "score": score,
                    "matchedTerms": matched,
                    "latencyMs": latency_ms,
                    "tokens": tokens,
                    "model": res.model,
                    "status": "ok",
                }
            )
        except Exception as exc:
            results.append({"id": case["id"], "score": 0.0, "status": "error", "error": str(exc)[:160]})

    return {
        "status": "completed",
        "datasetVersion": "live-1.0.0",
        "provider": "gemini",
        "model": next((r.get("model") for r in results if r.get("model")), "gemini-3.5-flash-lite"),
        "evaluatedAt": datetime.now(timezone.utc).isoformat(),
        "sampleSize": len(LIVE_CASES),
        "avgFaithfulnessScore": round(hits / max(len(LIVE_CASES), 1), 4),
        "avgLatencyMs": round(total_latency_ms / max(len(LIVE_CASES), 1), 1),
        "totalTokens": total_tokens,
        "estimatedCostUsd": round((total_tokens / 1000.0) * 0.00035, 6),
        "cases": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    report = asyncio.run(run_live_eval())
    print(json.dumps(report, indent=2))
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
