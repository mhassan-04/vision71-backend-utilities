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

## Install

```bash
npm install vision71-backend-utils
```

## Quick Start

```ts
import express from 'express';
import { AppError, asyncHandler, errorHandler, notFoundHandler } from 'vision71-backend-utils/error-kit';
import { parseListQuery, buildPageMeta } from 'vision71-backend-utils/list-query';
import { redact } from 'vision71-backend-utils/log-redactor';

const app = express();

app.get(
  '/orders',
  asyncHandler(async (req, res) => {
    const q = parseListQuery(req.query, { sortWhitelist: ['createdAt'], defaultSort: '-createdAt' });
    console.log(redact({ query: q, headers: req.headers }));
    res.json({ data: [], meta: buildPageMeta({ page: q.page, limit: q.limit, total: 0 }) });
  }),
);

app.use(notFoundHandler());
app.use(errorHandler());
```

## Exports

| Subpath | Export | Kind | Purpose |
| --- | --- | --- | --- |
| `error-kit` | `AppError` | Class | Operational HTTP error (`400`-`599`) with static helpers |
| `error-kit` | `asyncHandler` | Function | Express 4/5 async route wrapper forwarding rejections to `next(err)` |
| `error-kit` | `errorHandler` | Function | 4-arg Express error middleware with safe JSON envelope |
| `error-kit` | `notFoundHandler` | Function | Express middleware forwarding 404 `AppError` |
| `error-kit` | `formatErrorBody`, `toAppError` | Functions | Framework-agnostic error normalization and formatting |
| `list-query` | `parseListQuery` | Function | Safe pagination, sort, and search parser |
| `list-query` | `escapeRegex` | Function | Escapes regex metacharacters for literal search matching |
| `list-query` | `buildPageMeta` | Function | Builds `{ page, limit, total, totalPages, hasMore }` with configurable keys |
| `log-redactor` | `redact` | Function | Deep-copies and masks sensitive keys & token patterns |
| `log-redactor` | `createRedactor` | Function | Precompiles a reusable `redact(value)` function |
| `log-redactor` | `DEFAULT_SENSITIVE_KEYS` | Constant | Default whole-word/segment sensitive key list |

See [docs/error-kit.md](./docs/error-kit.md), [docs/list-query.md](./docs/list-query.md), and [docs/log-redactor.md](./docs/log-redactor.md) for full API signatures and verified examples, and [examples/sample-app](./examples/sample-app) for a runnable Express demo.
