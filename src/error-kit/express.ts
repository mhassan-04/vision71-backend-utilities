import {
  AppError,
  formatErrorBody,
  type ErrorFormatContext,
  type ErrorMapper,
} from './core.js';

/** Minimal Express-compatible request shape (works on Express 4 and Express 5). */
export interface RequestLike {
  headers?: Record<string, string | string[] | undefined>;
  method?: string;
  originalUrl?: string;
  url?: string;
}

/** Minimal Express-compatible response shape (works on Express 4 and Express 5). */
export interface ResponseLike {
  headersSent: boolean;
  status(code: number): ResponseLike;
  json(body: unknown): unknown;
}

/** Minimal Express-compatible `next` callback. */
export type NextFn = (err?: unknown) => void;

/** Express-compatible route handler. */
export type AsyncRequestHandler<
  TReq extends RequestLike = RequestLike,
  TRes extends ResponseLike = ResponseLike,
> = (req: TReq, res: TRes, next: NextFn) => unknown | Promise<unknown>;

/** Express-compatible standard middleware. */
export type Middleware<
  TReq extends RequestLike = RequestLike,
  TRes extends ResponseLike = ResponseLike,
> = (req: TReq, res: TRes, next: NextFn) => void;

/** Express-compatible 4-argument error-handling middleware. */
export type ErrorMiddleware<
  TReq extends RequestLike = RequestLike,
  TRes extends ResponseLike = ResponseLike,
> = (err: unknown, req: TReq, res: TRes, next: NextFn) => void;

/** Context supplied to the `onError` callback. */
export interface OnErrorContext<TReq extends RequestLike = RequestLike> {
  req: TReq;
  statusCode: number;
  requestId?: string;
  /** True for 5xx server faults; false for 4xx operational errors. */
  isServerError: boolean;
  originalError: unknown;
}

/** Options for `errorHandler()`. */
export interface ErrorHandlerOptions<TReq extends RequestLike = RequestLike> {
  /** Default true outside production, false when NODE_ENV === 'production'. */
  expose?: boolean;
  /** Custom response envelope formatter. */
  formatter?: (err: AppError, ctx: ErrorFormatContext) => unknown;
  /** Read an existing request ID (defaults to `x-request-id` header; never generates one). */
  getRequestId?: (req: TReq) => string | undefined;
  /** Hook called for every error so the caller can log it. */
  onError?: (err: AppError, ctx: OnErrorContext<TReq>) => void;
  /** Extra error mappers evaluated before built-in mappers. */
  mappers?: readonly ErrorMapper[];
}

function defaultGetRequestId(req: RequestLike): string | undefined {
  const header = req.headers?.['x-request-id'];
  if (typeof header === 'string' && header.trim().length > 0) {
    return header.trim();
  }
  if (Array.isArray(header) && typeof header[0] === 'string' && header[0].trim().length > 0) {
    return header[0].trim();
  }
  return undefined;
}

/**
 * Wrap an async (or sync) Express route handler so both rejected promises
 * and synchronous throws are forwarded to `next(err)`. Works on Express 4 and 5.
 */
export function asyncHandler<
  TReq extends RequestLike = RequestLike,
  TRes extends ResponseLike = ResponseLike,
>(fn: AsyncRequestHandler<TReq, TRes>): Middleware<TReq, TRes> {
  return (req: TReq, res: TRes, next: NextFn): void => {
    try {
      const result = fn(req, res, next);
      if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
        Promise.resolve(result).catch(next);
      }
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Express middleware that forwards a 404 `AppError` (`NOT_FOUND`) to `next`.
 */
export function notFoundHandler<
  TReq extends RequestLike = RequestLike,
  TRes extends ResponseLike = ResponseLike,
>(message = 'Route not found'): Middleware<TReq, TRes> {
  return (_req: TReq, _res: TRes, next: NextFn): void => {
    next(AppError.notFound(message));
  };
}

/**
 * Create a 4-argument Express error-handling middleware.
 */
export function errorHandler<
  TReq extends RequestLike = RequestLike,
  TRes extends ResponseLike = ResponseLike,
>(options: ErrorHandlerOptions<TReq> = {}): ErrorMiddleware<TReq, TRes> {
  const getRequestId = options.getRequestId ?? defaultGetRequestId;

  return (err: unknown, req: TReq, res: TRes, next: NextFn): void => {
    if (res.headersSent) {
      next(err);
      return;
    }

    let requestId: string | undefined;
    try {
      requestId = getRequestId(req);
    } catch {
      requestId = undefined;
    }

    const { statusCode, body, appError } = formatErrorBody(err, {
      expose: options.expose,
      requestId,
      mappers: options.mappers,
      formatter: options.formatter,
    });

    if (options.onError) {
      try {
        options.onError(appError, {
          req,
          statusCode,
          requestId,
          isServerError: statusCode >= 500,
          originalError: err,
        });
      } catch {
        // Logging hook failures must not prevent sending the HTTP error response.
      }
    }

    res.status(statusCode).json(body);
  };
}
