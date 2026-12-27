"""Optional manual / nightly live Gemini semantic evaluation runner.

Loads cases from `golden_dataset_v1.json`, grades faithfulness & abstention with an
LLM-as-a-judge rubric (optional separate `--judge-model`), includes judge tokens in
total cost accounting, saves `candidateAnswer`, excludes errored runs from
`avgLatencyMs`, prints failures to stderr, and exits non-zero on failure.

Usage:
    python evals/run_live_evals.py --fail-below 0.8 --judge-model gemini-2.5-pro --out ../../docs/live-eval-report.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import get_secret, settings
from app.providers.factory import get_llm_provider

# Separate input / output token pricing per 1K tokens (USD, Gemini Flash estimate)
INPUT_COST_PER_1K = 0.00010
OUTPUT_COST_PER_1K = 0.00040


class JudgeVerdict(BaseModel):
    score: float = Field(..., ge=0.0, le=1.0)
    verdict: str = Field(description="pass | partial | fail")
    reason: str = Field(default="")


def estimate_split_cost(prompt_tokens: int, completion_tokens: int) -> float:
    cost = (prompt_tokens / 1000.0) * INPUT_COST_PER_1K + (
        completion_tokens / 1000.0
    ) * OUTPUT_COST_PER_1K
    return round(cost, 6)


async def _judge_faithfulness(
    llm,
    *,
    context: str,
    question: str,
    answer: str,
    expected: str,
    judge_model: str | None = None,
) -> tuple[JudgeVerdict, int, int]:
    judge_prompt = (
        f"Context:\n{context}\n\n"
        f"Question:\n{question}\n\n"
        f"Reference Answer:\n{expected}\n\n"
        f"Candidate Answer:\n{answer}\n\n"
        "Grade faithfulness strictly on a 0.0 to 1.0 scale. "
        "1.0 = completely faithful to context and matches reference (or properly abstains when unanswerable); "
        "0.5 = partially faithful / misses key fact; "
        "0.0 = hallucinated or contradicts context."
    )
    if hasattr(llm, "generate_structured"):
        res = await llm.generate_structured(
            prompt=judge_prompt,
            response_schema=JudgeVerdict,
            system="You are a strict AI evaluation judge. Return only the structured verdict.",
            model=judge_model,
            temperature=0.0,
        )
        usage = res.get("usage") or {}
        p_tok = int(usage.get("promptTokenCount") or usage.get("prompt_tokens") or 0)
        c_tok = int(usage.get("candidatesTokenCount") or usage.get("completion_tokens") or 0)
        return JudgeVerdict.model_validate(res["data"]), p_tok, c_tok

    res = await llm.generate(
        prompt=judge_prompt + '\nReturn JSON: {"score": 0.0-1.0, "verdict": "pass|partial|fail", "reason": "..."}',
        system="You are a strict AI evaluation judge.",
        model=judge_model,
        temperature=0.0,
    )
    usage = res.usage or {}
    p_tok = int(usage.get("promptTokenCount") or usage.get("prompt_tokens") or 0)
    c_tok = int(usage.get("candidatesTokenCount") or usage.get("completion_tokens") or 0)
    raw = (res.text or "{}").strip().strip("`")
    if raw.startswith("json"):
        raw = raw[4:].strip()
    return JudgeVerdict.model_validate_json(raw), p_tok, c_tok


async def run_live_eval(
    dataset_path: Path | None = None,
    *,
    judge_model: str | None = None,
) -> dict:
    if not get_secret(settings.gemini_api_key):
        return {
            "status": "skipped",
            "reason": "GEMINI_API_KEY not configured",
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "cases": [],
        }

    ds_path = dataset_path or (Path(__file__).parent / "golden_dataset_v1.json")
    dataset = json.loads(ds_path.read_text(encoding="utf-8"))
    cases = dataset.get("live_faithfulness_cases") or []
    if not cases:
        return {
            "status": "error",
            "reason": f"No live_faithfulness_cases found in {ds_path}",
            "evaluatedAt": datetime.now(timezone.utc).isoformat(),
            "cases": [],
        }

    llm = get_llm_provider("gemini")
    results = []
    ok_latencies: list[int] = []
    total_prompt_tokens = 0
    total_completion_tokens = 0
    score_sum = 0.0
    error_count = 0

    for case in cases:
        started = time.perf_counter()
        prompt = (
            f"Context: {case['context']}\n\n"
            f"Question: {case['question']}\n"
            "Answer in 1-2 sentences using ONLY the context. If the context does not contain the answer, say so explicitly."
        )
        try:
            res = await llm.generate(
                prompt=prompt,
                system="You are a concise, faithful technical assistant.",
            )
            latency_ms = int((time.perf_counter() - started) * 1000)
            usage = res.usage or {}
            prompt_tokens = int(usage.get("promptTokenCount") or usage.get("prompt_tokens") or 0)
            completion_tokens = int(
                usage.get("candidatesTokenCount") or usage.get("completion_tokens") or 0
            )
            verdict, judge_p_tok, judge_c_tok = await _judge_faithfulness(
                llm,
                context=case["context"],
                question=case["question"],
                answer=res.text or "",
                expected=case.get("expected_answer", ""),
                judge_model=judge_model,
            )
            case_prompt_tokens = prompt_tokens + judge_p_tok
            case_completion_tokens = completion_tokens + judge_c_tok
            score_sum += verdict.score
            ok_latencies.append(latency_ms)
            total_prompt_tokens += case_prompt_tokens
            total_completion_tokens += case_completion_tokens
            results.append(
                {
                    "id": case["id"],
                    "answerable": case.get("answerable", True),
                    "candidateAnswer": res.text or "",
                    "score": round(verdict.score, 4),
                    "verdict": verdict.verdict,
                    "reason": verdict.reason,
                    "latencyMs": latency_ms,
                    "promptTokens": case_prompt_tokens,
                    "completionTokens": case_completion_tokens,
                    "estimatedCostUsd": estimate_split_cost(
                        case_prompt_tokens, case_completion_tokens
                    ),
                    "model": res.model,
                    "judgeModel": judge_model or res.model,
                    "status": "ok",
                }
            )
        except Exception as exc:
            error_count += 1
            results.append(
                {"id": case["id"], "score": 0.0, "status": "error", "error": str(exc)[:180]}
            )

    avg_latency = round(sum(ok_latencies) / len(ok_latencies), 1) if ok_latencies else None
    avg_score = round(score_sum / max(len(cases), 1), 4)
    return {
        "status": "completed" if error_count == 0 else "completed_with_errors",
        "datasetVersion": dataset.get("version", "unknown"),
        "provider": "gemini",
        "model": next((r.get("model") for r in results if r.get("model")), settings.gemini_model),
        "judgeModel": judge_model or settings.gemini_model,
        "evaluatedAt": datetime.now(timezone.utc).isoformat(),
        "sampleSize": len(cases),
        "errorCount": error_count,
        "avgFaithfulnessScore": avg_score,
        "avgLatencyMs": avg_latency,
        "promptTokens": total_prompt_tokens,
        "completionTokens": total_completion_tokens,
        "totalTokens": total_prompt_tokens + total_completion_tokens,
        "estimatedCostUsd": estimate_split_cost(total_prompt_tokens, total_completion_tokens),
        "cases": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default=str(Path(__file__).parent / "golden_dataset_v1.json"))
    parser.add_argument("--judge-model", default=None)
    parser.add_argument("--out", default="")
    parser.add_argument("--fail-below", type=float, default=0.8)
    args = parser.parse_args()

    report = asyncio.run(run_live_eval(Path(args.dataset), judge_model=args.judge_model))
    print(json.dumps(report, indent=2))
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    if report.get("status") == "skipped":
        return 0
    if report.get("status") == "error" or report.get("errorCount", 0) > 0:
        print(f"FAIL: live eval encountered {report.get('errorCount', 0)} error(s)", file=sys.stderr)
        return 1
    if report.get("avgFaithfulnessScore", 0.0) < args.fail_below:
        print(
            f"FAIL: avgFaithfulnessScore {report.get('avgFaithfulnessScore')} < {args.fail_below}",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
