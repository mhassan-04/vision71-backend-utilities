import { describe, expect, it } from 'vitest';
import {
  AppError,
  formatErrorBody,
  toAppError,
  type DefaultErrorEnvelope,
  type ErrorMapper,
} from '../../src/error-kit/index.js';

describe('AppError', () => {
  it('sets statusCode, code, message, details, and isOperational = true', () => {
    const err = new AppError(400, 'INVALID_INPUT', 'Email is required', { field: 'email' });
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.name).toBe('AppError');
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe('INVALID_INPUT');
    expect(err.message).toBe('Email is required');
    expect(err.details).toEqual({ field: 'email' });
    expect(err.isOperational).toBe(true);
  });

  it('falls back to 500 when constructed with status codes outside 400-599', () => {
    expect(new AppError(200, 'OK', 'weird').statusCode).toBe(500);
    expect(new AppError(600, 'HIGH', 'weird').statusCode).toBe(500);
    expect(new AppError(Number.NaN, 'NAN', 'weird').statusCode).toBe(500);
  });

  it('provides static helpers with default status codes and codes', () => {
    expect(AppError.badRequest()).toMatchObject({ statusCode: 400, code: 'BAD_REQUEST', isOperational: true });
    expect(AppError.unauthorized()).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED', isOperational: true });
    expect(AppError.forbidden()).toMatchObject({ statusCode: 403, code: 'FORBIDDEN', isOperational: true });
    expect(AppError.notFound()).toMatchObject({ statusCode: 404, code: 'NOT_FOUND', isOperational: true });
    expect(AppError.conflict()).toMatchObject({ statusCode: 409, code: 'CONFLICT', isOperational: true });
    expect(AppError.unprocessable()).toMatchObject({
      statusCode: 422,
      code: 'UNPROCESSABLE_ENTITY',
      isOperational: true,
    });
    expect(AppError.internal()).toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      isOperational: false,
    });
  });
});

describe('toAppError & built-in mappers', () => {
  it('returns existing AppError instances unchanged', () => {
    const original = AppError.conflict('Already exists');
    expect(toAppError(original)).toBe(original);
  });

  it('maps body-parser entity.parse.failed to 400 BAD_JSON', () => {
    const mapped = toAppError({ type: 'entity.parse.failed', message: 'Unexpected token' });
    expect(mapped).toMatchObject({ statusCode: 400, code: 'BAD_JSON', isOperational: true });
  });

  it('maps body-parser entity.too.large to 413 PAYLOAD_TOO_LARGE', () => {
    const mapped = toAppError({ type: 'entity.too.large', message: 'request entity too large' });
    expect(mapped).toMatchObject({ statusCode: 413, code: 'PAYLOAD_TOO_LARGE', isOperational: true });
  });

  it('maps duck-typed Mongoose CastError to 400 INVALID_ID', () => {
    const err = new Error('Cast to ObjectId failed for value "abc"');
    err.name = 'CastError';
    const mapped = toAppError(err);
    expect(mapped).toMatchObject({ statusCode: 400, code: 'INVALID_ID', isOperational: true });
  });

  it('maps Mongo duplicate key (code === 11000) to 409 CONFLICT without leaking index or collection names', () => {
    const mapped = toAppError({
      code: 11000,
      message: 'E11000 duplicate key error collection: prod.users index: email_1 dup key: { email: "a@b.com" }',
    });
    expect(mapped).toMatchObject({ statusCode: 409, code: 'CONFLICT', isOperational: true });
    expect(mapped.message).not.toContain('prod.users');
    expect(mapped.message).not.toContain('email_1');
  });

  it('maps generic errors carrying numeric status or statusCode between 400 and 599', () => {
    expect(toAppError({ status: 429, message: 'Slow down' })).toMatchObject({
      statusCode: 429,
      code: 'HTTP_ERROR',
      message: 'Slow down',
      isOperational: true,
    });
    expect(toAppError({ statusCode: 503, code: 'UPSTREAM_DOWN', message: 'Try later' })).toMatchObject({
      statusCode: 503,
      code: 'UPSTREAM_DOWN',
      message: 'Try later',
      isOperational: false,
    });
    expect(toAppError({ status: 400 })).toMatchObject({
      statusCode: 400,
      code: 'HTTP_ERROR',
      message: 'Request failed',
    });
    expect(toAppError({ status: 502 })).toMatchObject({
      statusCode: 502,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
  });

  it('falls back to 500 for status codes outside 400-599 and non-Error throws', () => {
    for (const thrown of ['boom', { status: 200 }, { statusCode: 999 }, null, undefined, 42]) {
      const mapped = toAppError(thrown);
      expect(mapped.statusCode).toBe(500);
      expect(mapped.code).toBe('INTERNAL_ERROR');
      expect(mapped.isOperational).toBe(false);
    }
  });

  it('honours custom mappers and never crashes when a mapper throws', () => {
    const brokenMapper: ErrorMapper = () => {
      throw new Error('mapper bug');
    };
    const domainMapper: ErrorMapper = (err) => {
      if (err instanceof Error && err.message === 'INSUFFICIENT_FUNDS') {
        return new AppError(402, 'PAYMENT_REQUIRED', 'Insufficient funds');
      }
      return null;
    };

    const mapped = toAppError(new Error('INSUFFICIENT_FUNDS'), [brokenMapper, domainMapper]);
    expect(mapped).toMatchObject({ statusCode: 402, code: 'PAYMENT_REQUIRED' });
  });
});

describe('formatErrorBody', () => {
  it('hides unexpected error messages, details, and stack when expose is false', () => {
    const secretErr = new Error('postgres://admin:secret@db/prod failed');
    const result = formatErrorBody(secretErr, { expose: false, requestId: 'req-123' });
    const body = result.body as DefaultErrorEnvelope;

    expect(result.statusCode).toBe(500);
    expect(body).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
        requestId: 'req-123',
      },
    });
    expect(JSON.stringify(body)).not.toContain('postgres://');
    expect(JSON.stringify(body)).not.toContain('stack');
  });

  it('exposes operational error details even when expose is false', () => {
    const err = AppError.badRequest('Invalid email', { field: 'email' });
    const result = formatErrorBody(err, { expose: false });
    expect(result.statusCode).toBe(400);
    expect(result.body).toEqual({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: 'Invalid email',
        details: { field: 'email' },
      },
    });
  });

  it('supports custom formatters', () => {
    const result = formatErrorBody(AppError.notFound('User missing'), {
      expose: false,
      requestId: 'abc',
      formatter: (err, ctx) => ({ ok: false, id: ctx.requestId, reason: err.code }),
    });
    expect(result.statusCode).toBe(404);
    expect(result.body).toEqual({ ok: false, id: 'abc', reason: 'NOT_FOUND' });
  });
});
