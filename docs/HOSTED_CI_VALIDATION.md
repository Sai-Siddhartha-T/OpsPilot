# OpsPilot — Hosted CI Validation (Phase 4)

**Date:** 2026-12-26  
**Overall Gate Status:** **PARTIAL** (Local workflow audit & hardening **PASS**; hosted GitHub Actions run on latest uncommitted fixes **NOT VERIFIED**)

---

## 1. Workflow Audit Summary

| Workflow | Trigger | Jobs | Hardening Applied |
| --- | --- | --- | --- |
| `.github/workflows/ci.yml` | `push` / `pull_request` on `main` | `node-build-and-test`, `ai-service-tests`, `docker-compose-validate`, `playwright-e2e` | Added least-privilege `permissions: contents: read`; already includes `cp .env.example .env`, `MONGOMS_VERSION: "7.0.24"`, `pip check`, and Playwright failure artifact upload |
| `.github/workflows/nightly-live-evals.yml` | Cron `0 3 * * *` & `workflow_dispatch` | `live-gemini-eval` | Added least-privilege `permissions: contents: read` and `pip check` after `pip install -r requirements.txt` |

---

## 2. CI Checks Audited
- **No local `.env` dependence:** `docker-compose-validate` generates a temporary `.env` from committed `.env.example` (`cp .env.example .env`).
- **No embedded secrets:** All secrets use `${{ secrets.* }}` (`GEMINI_API_KEY` only in nightly live eval).
- **MongoDB isolation:** `node-build-and-test` sets `NODE_ENV: test` and `MONGOMS_VERSION: "7.0.24"`. Shared `apps/api/vitest.globalSetup.js` + `apps/api/src/test/mongoHelper.js` isolate per-suite databases.
- **Python dependency lock:** `apps/ai-service/requirements.txt` pins `langgraph==0.2.60`, `langgraph-checkpoint==2.1.2`, `langgraph-sdk==0.1.74`, `langchain-core==0.3.86`, `langsmith==0.18.3` (no legacy `langchain`), verified by `pip check` in CI.
- **Least-privilege `GITHUB_TOKEN`:** Both workflows now explicitly declare `permissions: contents: read`.
- **No suppressed failures:** Zero `continue-on-error` flags, zero skipped tests, unchanged Vite `chunkSizeWarningLimit`.

---

## 3. Hosted Execution Status
- **Status:** **NOT VERIFIED** (changes are currently local in `E:\OpsPilot` — not pushed to `main` per safety rules).
- **Next step to move to `PASS`:**
  1. Review `git diff` and commit changes on a dedicated feature branch (e.g., `chore/prod-readiness-validation`).
  2. Push the feature branch and open a draft PR (without merging to `main`).
  3. Confirm all 4 jobs in `ci.yml` pass against the exact pushed commit SHA and record the run URLs here.
