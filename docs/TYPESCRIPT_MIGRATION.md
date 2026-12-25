# Gradual TypeScript Migration

- Stage 1 (`IMPLEMENTED`): Added `packages/shared/types/index.d.ts` and `packages/shared/jsconfig.json`, preserving pure JavaScript runtime exports (`packages/shared/src/*.js`).
- Stages 2–4 (`NOT_STARTED`): Migrate `apps/api` and `apps/web` modules incrementally only after dedicated contract tests.
- Runtime validation rule: Zod schemas remain mandatory for untrusted inputs; `.d.ts` files are compile-time only.
