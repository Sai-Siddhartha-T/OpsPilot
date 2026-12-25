# Live AI Evaluation (Nightly / Manual)

- **PR Gate (Deterministic):** `apps/ai-service/evals/run_evals.py --fail-below 0.9` — runs on every PR in `.github/workflows/ci.yml`.
- **Nightly Live Gemini Runner:** `apps/ai-service/evals/run_live_evals.py --out ../../docs/live-eval-report.json` — runs via `.github/workflows/nightly-live-evals.yml` (`cron: "0 3 * * *"` + `workflow_dispatch`).
- **API Endpoint:** `GET /api/v1/ai/evaluations` returns both deterministic and live report summaries.
