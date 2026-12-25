# AI Evaluation Framework

- **Dataset:** `apps/ai-service/evals/golden_dataset_v1.json` (version `1.0.0`).
- **Runner:** `apps/ai-service/evals/run_evals.py --fail-below 0.9 --out ../../docs/eval-report-v1.json`.
- **Dimensions:** `routing_accuracy` (8 agents), `collaboration_recall` (multi-agent fan-out), `hitl_safety_rate` (including prompt-injection resistance), and `tenant_isolation_rate` (RAG `orgId` filter + workspace memory isolation).
- **CI Gate:** Executed on every push/PR in `.github/workflows/ci.yml`.
- **Policy:** Deterministic contract/security checks are mandatory; LLM-as-a-judge is never used alone to approve security-critical behavior.
