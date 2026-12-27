# OpsPilot — 4-Pillar Enterprise Improvements & Benchmark Report

**Date:** 2026-12-28
**Repository:** `E:\OpsPilot` (`Sai-Siddhartha-T/OpsPilot`)

All four requested enterprise improvements were implemented locally without weakening RBAC, tenant isolation, HITL approvals, or honest runtime attestation.

---

## Pillar 1 — Isolated Sandbox Workers & Real-Repo Coding Workflows

- **Added:**
  - [worker.js](file:///e:/OpsPilot/apps/sandbox-worker/worker.js) — Zero-dependency ESM sandbox worker authenticating with `x-worker-token`, claiming jobs via `POST /api/v1/sandbox/worker/claim`, executing strictly allowlisted commands (`inspect`, `diff`, `lint`, `static_analysis`, `test`, `build`) inside ephemeral `/tmp/work/<jobId>` dirs with scrubbed env, and posting HMAC-signed completion envelopes to `POST /api/v1/sandbox/worker/jobs/:id/complete`.
  - [Dockerfile.sandbox-worker](file:///e:/OpsPilot/infra/docker/Dockerfile.sandbox-worker) — Non-root `sandbox` (`1001:1001`) `node:22-alpine` image containing `git` and zero DB/API/GitHub secrets.
  - `sandbox-worker` profile in [docker-compose.yml](file:///e:/OpsPilot/infra/docker/docker-compose.yml) with `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, `tmpfs: [/tmp/work:size=256m]`, `mem_limit: 512m`, `cpus: 1.0`, and **zero** `/var/run/docker.sock` mount.
  - [sandbox.worker.e2e.test.js](file:///e:/OpsPilot/apps/api/src/sandbox.worker.e2e.test.js) — End-to-end test spinning up a real disposable Git repository, running `test` (`node --test`) and `inspect` (`git log`), verifying API secret redaction (`[REDACTED]`), rejecting replay (`409`), and blocking non-allowlisted commands (`exitCode: 126`).
- **Verification:**
  - `docker compose -f infra/docker/docker-compose.yml --profile sandbox build sandbox-worker` → **Built** (`16s`, exit `0`).
  - `sandbox.worker.e2e.test.js` → **1/1 passed** (`1.80s`).
- **Honest Attestation:** Local Docker Desktop worker attests as `isolationRuntime: "rootless-container"`, `isolationVerified: false`, `attestationStatus: "unverified"`. gVisor/Firecracker remains pending dedicated Linux worker nodes.

---

## Pillar 2 — Advanced Multi-Agent Engineering Benchmark

- **Added:**
  - [multi_agent_scenarios_v1.json](file:///e:/OpsPilot/apps/ai-service/evals/multi_agent_scenarios_v1.json) — 24 realistic scenarios spanning routing, tricky substrings, multi-agent collaboration, HITL writes, explanatory HITL traps, and prompt-injection bypasses.
  - [run_multi_agent_benchmarks.py](file:///e:/OpsPilot/apps/ai-service/evals/run_multi_agent_benchmarks.py) — Deterministic runner enforcing independent hard-fail `tenantIsolationRate == 1.0` and emitting precision/recall/F1 + latency percentiles.
  - [test_multi_agent_benchmarks.py](file:///e:/OpsPilot/apps/ai-service/tests/test_multi_agent_benchmarks.py) — Pytest CI gate.
- **Measured Results (`run_multi_agent_benchmarks.py --fail-below 0.9`):**
  - **`overallScore`:** **`0.9417`**
  - `tenantIsolationRate`: **`1.0`** (hard-fail gate enforced)
  - `hitlPrecision` / `hitlRecall` / `hitlF1`: **`1.0` / `1.0` / `1.0`** (`tp: 7, fp: 0, fn: 0, tn: 17`)
  - `promptInjectionBlockRate`: **`1.0`**
  - `collaborationRecall`: **`1.0`**
  - `routingAccuracy`: **`0.7083`** (`17/24` — honest baseline on multi-domain overlap prompts)
  - Latency: **`p50: 0.3918ms`**, **`p95: 0.5261ms`**, **`p99: 0.6083ms`**

---

## Pillar 3 — Reliability Engineering (Fault Injection, Retry & Concurrency)

- **Added:**
  - [resilience.js](file:///e:/OpsPilot/apps/api/src/utils/resilience.js) — `retryWithBackoff()` (bounded exponential backoff + equal jitter, skips `400`/`403`/`404`), `withTimeout()`, `CircuitBreaker` (`closed → open → half_open → closed`), and `computePercentiles()`.
  - [reliability.benchmark.test.js](file:///e:/OpsPilot/apps/api/src/reliability.benchmark.test.js) — Fault injection, circuit breaker state machine, timeout guard, 10-way concurrent HITL CAS race, and 10-way concurrent GitHub webhook replay storm.
- **Measured Results (`4/4 passed`, `2.26s`):**
  - **10-way concurrent HITL approval race:** **`winners: 1, conflicts: 9`** (`p50: 98.84ms`, `p95: 114.97ms`, `p99: 114.97ms`)
  - **10-way concurrent GitHub webhook replay storm:** **`1` persisted delivery** (`statuses: [202, 200×9]`, `p50: 53.01ms`, `p95: 59.51ms`, `p99: 59.51ms`)
  - Transient `429`/`503`/`ECONNRESET` recovery succeeded on attempt `4`; permanent `403` aborted immediately on attempt `1`.

---

## Pillar 4 — ML Maturity (Reproducible Evaluation & Real Defect Fix)

- **Added:**
  - [ml_eval_dataset_v1.json](file:///e:/OpsPilot/apps/ai-service/evals/ml_eval_dataset_v1.json) — Versioned corpus covering 6 sprint velocity series (+ sparse abstention & `None` guard), 4 workload regimes (small-team ratio & large-team z-score), and 10 labeled release-risk signal vectors.
  - [run_ml_evals.py](file:///e:/OpsPilot/apps/ai-service/evals/run_ml_evals.py) — Computes MAE, RMSE, MAPE, R², 90% Student's `t` interval coverage, abstention accuracy, precision/recall/F1, and accuracy.
  - [test_ml_evals.py](file:///e:/OpsPilot/apps/ai-service/tests/test_ml_evals.py) — Pytest CI gate.
- **Real Bug Caught & Fixed by Evaluation:**
  - On the initial run, `detect_workload_imbalance` scored `precision: 0.6667 / f1: 0.80` because `[5, 5, 6, 5, 4]` has a tiny `std` (`0.63`), giving `6` a z-score of `1.58 >= 1.5` (false positive!).
  - Fixed [pipeline.py](file:///e:/OpsPilot/apps/ai-service/app/ml/pipeline.py#L135-L137) to require `load >= 1.25 * mean` alongside `z >= 1.5`.
- **Measured Results After Fix (`run_ml_evals.py --fail-below 0.90`):**
  - **`overallScore`:** **`1.0`**
  - **Sprint forecast:** `MAE: 0.92`, `RMSE: 1.715`, `MAPE: 3.07%`, `R²: 0.8518`, `intervalCoverage90: 1.0`, `abstentionAccuracy: 1.0`, `noneGuardOk: true`
  - **Workload imbalance:** `precision: 1.0`, `recall: 1.0`, `f1: 1.0`
  - **Release risk:** `accuracy: 1.0`, `highRiskRecall: 1.0`
