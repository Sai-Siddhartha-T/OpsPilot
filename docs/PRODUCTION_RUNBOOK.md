# OpsPilot — Production Runbook

## 1. Service Topology & Ports
| Service | Container | Internal Port | Host Port (Compose) | Health / Readiness |
| --- | --- | --- | --- | --- |
| Redis | `opspilot-redis` | `6379` | `6379` | `redis-cli ping` |
| AI Service | `opspilot-ai-service` | `8000` | `8010` | `GET /health`, `GET /ready` |
| API | `opspilot-api` | `4000` | `4000` | `GET /health`, `GET /ready`, `GET /metrics` |
| Web (Nginx) | `opspilot-web` | `80` | `5173` | `GET /` |
| Prometheus | `opspilot-prometheus` | `9090` | `9091` | `GET /-/ready` |

## 2. Standard Operations
- **Start full stack:**
  ```powershell
  docker compose -f infra/docker/docker-compose.yml --profile full up --build -d
  ```
- **Check container health:**
  ```powershell
  docker ps --filter "name=opspilot-" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
  ```
- **Inspect logs (never print `.env`):**
  ```powershell
  docker logs opspilot-api --tail 100
  docker logs opspilot-ai-service --tail 100
  ```
- **Restart a single service safely:**
  ```powershell
  docker restart opspilot-api
  ```
- **Stop stack (preserves named volumes `redis_data`):**
  ```powershell
  docker compose -f infra/docker/docker-compose.yml --profile full down
  ```

## 3. Dependency Recovery
- **MongoDB Atlas unreachable:** `GET /ready` returns HTTP `503` with `checks.mongodb: "down"`. Verify Atlas status, network allowlist, and credentials; API automatically reconnects when Atlas recovers.
- **Redis unavailable:** API degrades gracefully to inline webhook processing (`checks.redis: "offline-inline-fallback"`). Restore `opspilot-redis` and inspect any failed `WebhookEvent` rows (`status: "failed"`).
- **AI service degraded:** Check `opspilot-ai-service` logs and `http://localhost:8010/ready`. Ensure `AI_SERVICE_TOKEN` matches between `api` and `ai-service`.

## 4. Backup, Restore & Rotation
- **MongoDB Atlas:** Rely on Atlas automated snapshots / PITR; perform quarterly restore drills into an isolated staging cluster.
- **Redis:** AOF enabled (`--appendonly yes`) on volume `redis_data`. Never run `FLUSHALL` in production.
- **Secret rotation:** Rotate `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `AI_SERVICE_TOKEN`, `GITHUB_WEBHOOK_SECRET`, and `GEMINI_API_KEY` via your secret manager, update GitHub App settings in lockstep for webhook secrets, and perform rolling restarts of `api` and `ai-service`.

## 5. Rollback Procedure
1. Pin previous known-good image tag / Git SHA.
2. Redeploy containers (`docker compose ... up -d --no-deps api web ai-service`).
3. Verify `GET /ready` returns `200`, Prometheus target `opspilot-api` is `UP`, and error rates return to baseline.
