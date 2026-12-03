# Final Report: `vision71-backend-utils`

## 1. What Was Built

1. **Error Kit (`src/error-kit/`)**
   - `src/error-kit/core.ts`: `AppError` (status clamping to `400-599` with `500` fallback, `code`, `details`, `isOperational = true`, static helpers `badRequest`, `unauthorized`, `forbidden`, `notFound`, `conflict`, `unprocessable`, `internal`), `toAppError(err, mappers?)`, `formatErrorBody(err, options)` with built-in duck-typed mappers (`entity.parse.failed` → `400 BAD_JSON`, `entity.too.large` → `413 PAYLOAD_TOO_LARGE`, Mongoose `CastError` → `400 INVALID_ID`, Mongo `11000` → `409 CONFLICT` without leaking index/collection names, numeric `status`/`statusCode` `400-599`).
   - `src/error-kit/express.ts`: `asyncHandler(fn)`, `errorHandler(options?)` (`expose`, `formatter`, `getRequestId`, `onError`, `mappers`, `res.headersSent` delegation), and `notFoundHandler()`.
   - `src/error-kit/index.ts`: Subpath barrel export.
   - `docs/error-kit.md`: API documentation and verified examples.

2. **List-Query Helper (`src/list-query/`)**
   - `src/list-query/index.ts`: `parseListQuery(query, options)` returning `{ page, limit, skip, sort, sortObject, search }` with configurable parameter names, `sortWhitelist`, `defaultSort`, `-field` / `+field` / `field:desc|asc` parsing, `strict` mode throwing `ListQueryError(field, reason)`, prototype-pollution guards (`__proto__`, `constructor`, `prototype`), `escapeRegex(text)`, and `buildPageMeta({ page, limit, total }, options?)` with configurable key names.
   - `docs/list-query.md`: API documentation and verified examples.

3. **Log Redactor (`src/log-redactor/`)**
   - `src/log-redactor/index.ts`: `redact(value, options?)`, `createRedactor(options)`, and `DEFAULT_SENSITIVE_KEYS`. Deep-copies without mutating inputs, never throws, never reads environment variables, matches sensitive keys by whole word/segment after splitting `camelCase`/`snake_case`/`kebab-case`, masks `Bearer <token>`, JWTs, and basic-auth URLs, handles circular references (`[Circular]`), `maxDepth` (`[Truncated]`), `Error`, `Buffer`, `Date`, `Map`, `Set`, symbols, and functions.
   - `docs/log-redactor.md`: API documentation and verified examples.

4. **Packaging, Sample App & Docs**
   - `src/index.ts`: Root barrel re-exporting all three utilities.
   - `examples/sample-app/{app.mjs,server.mjs,demo.mjs}`: In-memory Express app demonstrating `list-query`, `AppError`, `asyncHandler`, `notFoundHandler`, `errorHandler`, and `redact()` before `console.log`.
   - `README.md`, `CHANGELOG.md`, `LICENSE`, `package.json`, `tsconfig.json`, `tsup.config.ts`, `vitest.config.ts`.

---

## 2. Test Results

- **Command:** `npm run ci` (`tsc --noEmit && tsup && vitest run --coverage`)
- **Tests:** **44 passed, 0 failed** across **6 test files**:
  - `tests/error-kit/error-kit.test.ts` (14 tests)
  - `tests/error-kit/express-adapter.test.ts` (6 tests)
  - `tests/list-query/list-query.test.ts` (11 tests)
  - `tests/log-redactor/log-redactor.test.ts` (9 tests)
  - `tests/integration/packaging.test.ts` (3 tests — ESM & CJS dual-build parity + Express 4/5 alias resolution)
  - `tests/integration/sample-app.test.ts` (1 test)
- **Coverage (V8 on `src/**/*.ts`):**
  - **All files:** `97.53%` statements/lines, `94.42%` branches, `100%` functions (exceeds `90%` line and branch thresholds).
- **Express 4 & 5 Verification:** `package.json` aliases `express4` (`npm:express@^4.21.2`) and `express5` (`npm:express@^5.0.1`). `tests/error-kit/express-adapter.test.ts` runs all Express adapter tests against both `express4` and `express5` via `describe.each` + `supertest`.
- **Sample App Verification:** `node examples/sample-app/demo.mjs` booted on `127.0.0.1` and exercised all 5 routes (`200`, `404 AppError`, `200 asyncHandler`, `500` safe error, `404 notFoundHandler`) with `authorization` header redacted in logs.

---

## 3. Requirement Checklist

| Requirement | Status | Notes |
| --- | --- | --- |
| Separate repo `vision71-backend-utils` with git initialized | **Met** | Standalone repo with phase commits on `main` |
| Exactly 3 utilities (error-kit, list-query, log-redactor); no validation/Zod/request-ID/access-log/env-gating | **Met** | Strictly scoped |
| TypeScript strict, dual ESM + CJS + `.d.ts`/`.d.cts` via `tsup`, Node >= 18, zero runtime deps | **Met** | Verified by `npm run ci` and `packaging.test.ts` |
| Express optional peer dep (`^4.18.0 \|\| ^5.0.0`) tested on Express 4 & 5 | **Met** | Tested with `express4` and `express5` aliases |
| Subpath exports + root barrel | **Met** | `.`, `./error-kit`, `./list-query`, `./log-redactor` |
| All edge cases for Error Kit, List-Query, Log Redactor | **Met** | Covered in unit + Supertest suites |
| >= 90% lines & branches coverage | **Met** | `97.53%` lines, `94.42%` branches |
| Sample app + docs + `REPORT.md` | **Met** | `examples/sample-app/`, `docs/*.md`, `README.md`, `REPORT.md` |

---

## 4. Deviations from Prompt

- Added `@vitest/coverage-v8` as a `devDependency` (required by Vitest v3 to run `--coverage` with V8).
- Added `tests/express-aliases.d.ts` ambient type declarations so `tsc --noEmit` resolves `express4`, `express5`, and `examples/sample-app/app.mjs` under `strict: true`.

---

## 5. Open Questions for the Supervisor

1. Should `errorHandler` default `expose` remain `process.env.NODE_ENV !== 'production'` or require explicit opt-in (`expose: false` by default)?
2. Should `list-query` default `strict` remain `false` (clamp/fallback) or `true` (throw `ListQueryError`)?
3. Are the subpath names (`./error-kit`, `./list-query`, `./log-redactor`) and default error envelope `{ success: false, error: { code, message, details?, requestId? } }` approved for all Vision71 services?

---

## 6. Suggestions (Not Built)

1. **ESLint / Prettier config:** Add linting and formatting scripts if Vision71 wants standardized style enforcement in CI.
2. **Additional DB error mappers:** Optional opt-in mappers for Prisma (`P2002`, `P2025`) or PostgreSQL (`23505`) if any services use SQL/Prisma alongside MongoDB.
3. **GitHub Actions workflow:** A `.github/workflows/ci.yml` running `npm run ci` on pull requests.
