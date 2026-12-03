# vision71-backend-utils

Small, well-tested, framework-agnostic backend utilities for Vision71 Node.js services, with optional thin adapters for Express 4 and Express 5.

## Default Decisions

These defaults are intentionally kept at the top of the README so they are easy to review and adjust:

- **Language & Build:** TypeScript (`strict: true`), bundled with `tsup` to dual ESM (`.js` + `.d.ts`) and CommonJS (`.cjs` + `.d.cts`) outputs.
- **Runtime:** Node.js `>= 18.0.0`.
- **Framework Support:** Core utilities are pure, framework-agnostic functions; Express is an optional peer dependency (`^4.18.0 || ^5.0.0`).
- **Dependencies:** Zero runtime dependencies. Dev dependencies only (`typescript`, `tsup`, `vitest`, `@vitest/coverage-v8`, `supertest`, `express` v4 & v5 aliases, `@types/*`).
- **Packaging:** Single package with subpath exports (`vision71-backend-utils/error-kit`, `vision71-backend-utils/list-query`, `vision71-backend-utils/log-redactor`) plus a root `vision71-backend-utils` barrel export.
- **Scope Boundaries:** Deliberately excludes request validation / Zod middleware, request-ID generation middleware, access logging, log levels, log filtering, and environment gating.

## Status

Scaffold initialized (Phase 1). Full install, quick start, and API export tables will be completed in Phase 5.
