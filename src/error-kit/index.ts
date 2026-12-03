/**
 * Error Kit: consistent error classes, framework-agnostic mappers/formatters,
 * and thin Express 4 & 5 adapters.
 */
export {
  AppError,
  formatErrorBody,
  toAppError,
  type DefaultErrorEnvelope,
  type ErrorFormatContext,
  type ErrorMapper,
  type FormatErrorOptions,
} from './core.js';

export {
  asyncHandler,
  errorHandler,
  notFoundHandler,
  type AsyncRequestHandler,
  type ErrorHandlerOptions,
  type ErrorMiddleware,
  type Middleware,
  type NextFn,
  type OnErrorContext,
  type RequestLike,
  type ResponseLike,
} from './express.js';
