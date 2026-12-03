# Changelog

All notable changes to `vision71-backend-utils` will be documented in this file.

## [0.1.0] - 2026-12-03

### Added
- Initial repository scaffold, strict TypeScript configuration, dual ESM/CJS `tsup` build, and `vitest` test/coverage setup.
- `error-kit`: `AppError`, `toAppError`, `formatErrorBody`, `asyncHandler`, `errorHandler`, and `notFoundHandler` with Express 4 & 5 compatibility.
- `list-query`: `parseListQuery`, `escapeRegex`, `buildPageMeta`, and `ListQueryError`.
- `log-redactor`: `redact`, `createRedactor`, and `DEFAULT_SENSITIVE_KEYS`.
- Runnable Express sample app (`examples/sample-app`) and utility documentation (`docs/`).
