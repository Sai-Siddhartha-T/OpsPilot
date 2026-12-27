# ADR-005: Isolated Remote Rootless Engineering Sandbox

- **Status:** Accepted (Architecture & Signed Handoff Contract Implemented; Hosting Pending)
- **Context:** `opspilot-api` deliberately runs **without** `/var/run/docker.sock` mounted (`sandboxMode: "policy-only"`). Running untrusted repository code or LLM-generated tests directly on the API host violates multi-tenant isolation.

## 1. Threat Model
1. **Malicious repository code** (postinstall hooks, malicious test suites)
2. **Prompt injection** steering agent tool calls
3. **Credential exfiltration** (`.env`, cloud keys, GitHub tokens)
4. **Cross-tenant access** between concurrent customer jobs
5. **Privilege escalation & filesystem/container escape**
6. **Network abuse / SSRF** from inside build containers
7. **Resource exhaustion** (fork bombs, disk fill, infinite loops)
8. **Persistent malicious processes** surviving job completion

## 2. Isolation Technology Comparison

| Criterion | Rootless Container (Podman/Docker) | **gVisor (`runsc`)** | **Firecracker microVM** |
| :--- | :--- | :--- | :--- |
| Isolation boundary | Linux namespaces + cgroups | Userspace app kernel | Hardware-virtualized KVM microVM |
| Host kernel exposure | High (shared host kernel) | Low (intercepted syscalls) | Very low (minimal VMM) |
| Multi-tenant suitability | Weak for untrusted code | **Strong** | **Strongest** |
| Startup latency | ~100–300 ms | ~150–400 ms | ~125–250 ms |
| Resource overhead | Minimal | Low–Medium | Low (~5 MB RAM/VM) |
| Networking egress control | Netns / iptables | Netns / iptables | Dedicated TAP + strict egress firewall |
| Operational complexity | Low | Medium | High (requires `/dev/kvm` bare metal) |
| Cost | Lowest | Low | Medium–High (metal/nested virt nodes) |

## 3. Decision & Recommendation
- **Recommended default:** **gVisor (`runsc`)** on dedicated non-API worker nodes when deploying on standard cloud VMs/Kubernetes (no `/dev/kvm` required), with **Firecracker microVMs** as the high-assurance option when bare-metal KVM hosts are available.
- **Rejected:** Mounting `/var/run/docker.sock` inside `opspilot-api`, or running untrusted code in plain rootless containers shared with the API host.

## 4. Authoritative Execution Flow
`OpsPilot API → SOC 2 Policy & HITL Approval → SandboxJob Queue (MongoDB + HMAC-SHA256) → Isolated Remote Runner → Signed Result Callback → Output Sanitizer (sandboxStream.js) → Immutable AuditLog`

- The **API** remains the sole authorization boundary; runners cannot self-authorize.
- Jobs carry `orgId`, `correlationId`, `idempotencyKey`, `egressPolicy: "none"`, hard CPU/RAM/timeout limits, and short-lived HMAC-signed payloads (`apps/api/src/services/sandboxQueue.js`).
- No host deployment is claimed until dedicated gVisor/Firecracker worker infrastructure is provisioned and independently penetration-tested.
