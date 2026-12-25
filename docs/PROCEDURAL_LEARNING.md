# Closed-Loop Procedural Learning

- Model: `apps/api/src/models/proceduralPolicy.js` (`candidate` → `active` → `archived`).
- Safety rule: Rejections with policy-like notes (`never`, `always`, `avoid`, `must`, etc.) create a **`candidate`** policy only — **never** an active organizational rule without explicit `ai:approve_high_risk` confirmation via `POST /api/v1/ai/policies/:policyId/confirm`.
- Isolation: Scoped by `orgId` and optional `workspaceId`; cross-tenant reads blocked.
- Verified in: `apps/api/src/procedural.test.js`.
