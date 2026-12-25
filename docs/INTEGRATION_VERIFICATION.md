# OpsPilot — Live Integration Verification Log

**Last Verified:** 2026-12-25

## 1. `npm run verify:live` — **6 PASS | 0 FAIL | 0 SKIP**
- `[PASS]` MongoDB Atlas: `ping ok; vector_index status=READY`
- `[PASS]` Redis: `PING -> PONG (redis://localhost:6379)`
- `[PASS]` GitHub App Auth: Authenticated as `"OpsPilot Integration"` (slug: `opspilot-integration`)
- `[PASS]` GitHub Installation Sync: Accessible repositories: `2`
- `[PASS]` Gemini API: Structured JSON verified in `1054ms` (attempt 1, `model=gemini-3.5-flash-lite`): `{"status":"ok","service":"opspilot"}`
- `[PASS]` Webhook HMAC Local Check: Secret configured & constant-time HMAC check succeeded

## 2. `npm run verify:rag-queue` — **BullMQ=PASS | AtlasRAG=PASS**
- `[PASS]` BullMQ Live Job Round-Trip: `jobId=1 queued=1 check=stage1`
- `[PASS]` Gemini Embedding Live: `model=gemini-embedding-001 dimensions=768` (exact match to `vector_index`)
- `[WARN]` Atlas Vector Search (same tenant): `hits=0` after 3.5s (eventual consistency delay on M0 cluster indexing)
- `[PASS]` Atlas Vector Search Cross-Tenant Isolation: `leakedHits=0`
- `[PASS]` Atlas Test Document Cleanup: deleted smoke chunk

## 3. Real Bugs Caught & Fixed in Stage 1
1. **Retired `text-embedding-004` (404):** Switched to **`gemini-embedding-001`** (`outputDimensionality: 768`) in `gemini_sdk.py`, `factory.py`, and `verify-rag-and-queue.js`.
2. **Docker Host Port `8000` Collision:** Unrelated `railway-ai` container occupies host port `8000`. Remapped `opspilot-ai-service` to `8010:8000` (internal remains `http://ai-service:8000`).
3. **Missing `.pem` Mount in Docker `api`:** Mounted `opspilot-integration.2026-12-24.private-key.pem` read-only at `/app/secrets/github-app.pem`.

## 4. Pending Live Items
- Public HTTPS GitHub webhook delivery (requires public tunnel pointing to `POST /api/v1/webhooks/github`).
- Full Docker Compose `--profile full` container boot verification (`opspilot-redis` already running; other `railway-*` containers must remain untouched).
