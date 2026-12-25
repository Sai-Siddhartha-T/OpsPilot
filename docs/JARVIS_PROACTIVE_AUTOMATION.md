# JARVIS Proactive Event-Driven Automation

- **Endpoint:** `POST /api/v1/sre/alerts/ingest` (observe-and-recommend mode).
- **Pipeline:** Alert ingestion → Fingerprint deduplication (`Alert.occurrences`) → Service dependency context → `AIActionRequest` (`incident.remediation_proposal`, `riskLevel: 'high'`, `status: 'pending_approval'`) → Socket.IO `ai:approval_requested` broadcast.
- **Safety Guarantee:** Never performs automatic production rollbacks or deployments (`productionChangesApplied: false`).
- **Live Sandbox Output:** `apps/api/src/services/sandboxStream.js` strips ANSI codes, bounds output size, and streams `coder:output` strictly to `org:${orgId}`.
