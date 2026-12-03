# Error Kit (`vision71-backend-utils/error-kit`)

## Purpose

Provide one consistent, framework-agnostic way to throw, map, and format HTTP errors without leaking internal details, stack traces, or database metadata, paired with thin Express 4 & 5 adapters.

## API Signatures

```ts
class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;
  readonly isOperational: boolean;
  constructor(statusCode: number, code: string, message: string, details?: unknown, isOperational?: boolean);

  static badRequest(message?: string, details?: unknown, code?: string): AppError;
  static unauthorized(message?: string, details?: unknown, code?: string): AppError;
  static forbidden(message?: string, details?: unknown, code?: string): AppError;
  static notFound(message?: string, details?: unknown, code?: string): AppError;
  static conflict(message?: string, details?: unknown, code?: string): AppError;
  static unprocessable(message?: string, details?: unknown, code?: string): AppError;
  static internal(message?: string, details?: unknown, code?: string): AppError;
}

function toAppError(err: unknown, mappers?: readonly ErrorMapper[]): AppError;
function formatErrorBody(err: unknown, options?: FormatErrorOptions): {
  statusCode: number;
  body: unknown;
  appError: AppError;
};

function asyncHandler(fn: AsyncRequestHandler): Middleware;
function notFoundHandler(message?: string): Middleware;
function errorHandler(options?: ErrorHandlerOptions): ErrorMiddleware;
```

## Inputs & Outputs

- **Default envelope:** `{ success: false, error: { code, message, details?, requestId? } }`.
- **Built-in duck-typed mappers:**
  - `entity.parse.failed` → `400 BAD_JSON`
  - `entity.too.large` → `413 PAYLOAD_TOO_LARGE`
  - Mongoose `CastError` → `400 INVALID_ID`
  - Mongo duplicate key (`code === 11000`) → `409 CONFLICT` (never exposes index or collection names)
  - Errors carrying numeric `status` or `statusCode` in `400..599`
- **Request IDs:** `errorHandler` reads an existing `x-request-id` header (or custom `getRequestId`) and **never** generates one.

## Failure Cases & Safety Guarantees

- Non-`Error` throws (`string`, `null`, `undefined`, plain objects) normalize to a safe `500 INTERNAL_ERROR`.
- Status codes outside `400..599` fall back to `500`.
- When `expose: false` (default in `NODE_ENV === 'production'`), unexpected errors return `'Internal server error'` with no `details` or `stack`.
- If `res.headersSent` is `true`, `errorHandler` delegates to `next(err)` without writing JSON.
- Throwing custom `mappers`, `getRequestId`, or `onError` callbacks never crash the response.

## Verified Examples

### Example 1: Framework-agnostic formatting with `node:http`

```js
import { AppError, formatErrorBody } from 'vision71-backend-utils/error-kit';

const { statusCode, body } = formatErrorBody(
  AppError.badRequest('Invalid order ID', { field: 'orderId' }),
  { expose: false, requestId: 'req-42' },
);
// statusCode === 400
// body === { success: false, error: { code: 'BAD_REQUEST', message: 'Invalid order ID', details: { field: 'orderId' }, requestId: 'req-42' } }
```

### Example 2: Express 4 or 5 route + error middleware

```js
import express from 'express';
import { AppError, asyncHandler, errorHandler, notFoundHandler } from 'vision71-backend-utils/error-kit';

const app = express();
app.get('/items/:id', asyncHandler(async (req, res) => {
  if (req.params.id === 'missing') throw AppError.notFound('Item not found');
  res.json({ id: req.params.id });
}));
app.use(notFoundHandler());
app.use(errorHandler({ expose: false }));
```
