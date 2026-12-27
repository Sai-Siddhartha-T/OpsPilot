# Remote Isolated Engineering Workforce — Deployment Runbook

> **Live Infrastructure Status:** **BLOCKED** on dedicated remote gVisor / Firecracker worker infrastructure. Local Windows Docker Desktop does **not** run isolated multi-tenant Firecracker microVMs or gVisor nodes; `opspilot-api` remains safely in `policy-only` mode with **zero `/var/run/docker.sock` mount**.

## 1. Architecture
`OpsPilot API (RBAC + HITL) → SandboxJob Queue (HMAC-SHA256) → Dedicated Worker Node (gVisor runsc or Firecracker) → /api/v1/sandbox/worker/{claim,heartbeat,complete} → Output Sanitizer → AuditLog`

## 2. Worker Node Requirements (Linux)
- Dedicated non-API host/VM (**never** co-located with `opspilot-api` or MongoDB).
- Runtime: **gVisor (`runsc`)** (default recommended for cloud VMs) or **Firecracker** (bare-metal `/dev/kvm`).
- **Egress firewall:** default-deny outbound (`iptables` / `nftables` drop all except API callback endpoint for worker daemon; zero outbound inside sandbox netns).
- **Resource limits per job:** `--network=none`, `--read-only`, `--memory=512m`, `--cpus=1`, `--pids-limit=128`, tmpfs workspace destroyed on exit.
- **No secrets in sandbox:** never mount `.env`, GitHub App `.pem`, or cloud credentials into the job container/microVM.

## 3. Secrets & Auth
- `SANDBOX_SIGNING_SECRET`: dedicated secret (≥ 32 chars) used for HMAC-SHA256 job handoff verification.
- Per-worker bearer token (`sbxw_...`): stored SHA-256 hashed in `SandboxWorker.tokenHash`; rotate by marking worker `offline` and registering a new worker.

## 4. Verification Before Enabling `remote-isolated`
1. Confirm `GET /api/v1/sandbox/workers` reports the dedicated worker `online` with `isolationRuntime: "gvisor"` or `"firecracker"`.
2. Run adversarial container-escape, egress-block, fork-bomb, and secret-exfiltration checks inside the **remote worker** (never on the API host).
3. Keep `opspilot-api` mounted **without** `/var/run/docker.sock`.
