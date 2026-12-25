# OpsPilot — Docker Runtime Validation (Phase 1)

**Date:** 2026-12-26  
**Overall Gate Status:** **PASS** (All 5 OpsPilot containers built, started, healthy, and verified end-to-end; unrelated `railway-*` containers untouched)

---

## 1. Real Runtime Issues Found & Fixed
1. **`apps/ai-service/app/config.py:4` (`IndexError: 3` on startup):**
   - Inside Docker, the file resides at `/app/app/config.py` (only 3 parent levels). `Path(__file__).resolve().parents[3]` crashed immediately on container boot.
   - **Fix:** Bounds-checked `_PARENTS`: `(_PARENTS[3] / ".env") if len(_PARENTS) > 3 else (_PARENTS[-1] / ".env")`.
   - **Result:** `opspilot-ai-service` transitioned to **`healthy`**.
2. **Missing healthchecks & startup dependency order (`infra/docker/docker-compose.yml`):**
   - Added readiness `healthcheck` to `api` (`fetch('http://127.0.0.1:4000/ready')`, `interval: 15s`, `timeout: 5s`, `retries: 5`, `start_period: 45s` to accommodate cold MongoDB Atlas connection).
   - Added `healthcheck` to `web` (`wget -qO- http://127.0.0.1:80/`).
   - Updated `web.depends_on.api` to `condition: service_healthy`.

---

## 2. Container Health Status (`--profile full`)

```text
NAMES                 STATUS                        PORTS
opspilot-web          Up 20 seconds (healthy)       0.0.0.0:5173->80/tcp
opspilot-api          Up About a minute (healthy)   0.0.0.0:4000->4000/tcp
opspilot-ai-service   Up 4 minutes (healthy)        0.0.0.0:8010->8000/tcp
opspilot-prometheus   Up 21 minutes (healthy)       0.0.0.0:9091->9090/tcp
opspilot-redis        Up 8 hours (healthy)          0.0.0.0:6379->6379/tcp
```

---

## 3. Live Service-to-Service Verification
- **API Readiness (`GET http://127.0.0.1:4000/ready`):**
  ```json
  {
    "status": "ready",
    "service": "opspilot-api",
    "checks": {
      "mongodb": "up",
      "redis": "up",
      "githubAppConfigured": true,
      "geminiConfigured": true,
      "openaiConfigured": false,
      "anthropicConfigured": false
    }
  }
  ```
- **AI Service Readiness (`GET http://127.0.0.1:8010/ready`):**
  ```json
  {
    "status": "ready",
    "service": "opspilot-ai-service",
    "defaultLlmProvider": "gemini",
    "defaultEmbeddingProvider": "gemini",
    "geminiSdkAvailable": true,
    "providersConfigured": { "gemini": true, "openai": false, "anthropic": false, "ollama": true },
    "mongodbConfigured": true
  }
  ```
- **Web Frontend (`GET http://127.0.0.1:5173/`):** HTTP **`200`**.
- **Prometheus Target (`GET http://127.0.0.1:9091/api/v1/targets`):**
  - Target `http://api:4000/metrics` (`job: "opspilot-api"`): **`health: "up"`**, `lastError: ""`, `lastScrapeDuration: 0.005s`.

---

## 4. Isolation & Recovery Notes
- **Unrelated containers:** All `railway-*` containers on the host remained untouched.
- **Cold-start behavior observed:** First MongoDB Atlas connection occasionally exceeded 20s; `start_period: 45s` prevents premature unhealthy transitions during container boot/restart.
- **Secrets handling:** `.env` is injected via `env_file` (never baked into images); `opspilot-integration.2026-12-24.private-key.pem` is mounted read-only (`:ro`).
