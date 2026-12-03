import express4 from 'express4';
import express5 from 'express5';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  AppError,
  asyncHandler,
  errorHandler,
  notFoundHandler,
  type OnErrorContext,
} from '../../src/error-kit/index.js';

const expressVariants = [
  { name: 'Express 4', factory: express4 },
  { name: 'Express 5', factory: express5 },
] as const;

describe.each(expressVariants)('error-kit Express adapter ($name)', ({ factory }) => {
  it('handles AppError, async rejections, sync throws, 404, and non-Error throws', async () => {
    const onError = vi.fn<(err: AppError, ctx: OnErrorContext) => void>();
    const app = factory();
    app.use(factory.json({ limit: '64b' }));

    app.get('/app-error', (_req, _res, next) => {
      next(AppError.badRequest('Missing name', { field: 'name' }));
    });

    app.get(
      '/async-reject',
      asyncHandler(async () => {
        await Promise.resolve();
        throw AppError.forbidden('Denied');
      }),
    );

    app.get(
      '/sync-throw',
      asyncHandler(() => {
        throw new Error('sensitive db password leaked');
      }),
    );

    app.get('/non-error', (_req, _res, next) => {
      next('raw string failure');
    });

    app.post('/json', (req, res) => {
      res.json({ received: req.body });
    });

    app.use(notFoundHandler());
    app.use(errorHandler({ expose: false, onError }));

    const r1 = await request(app).get('/app-error').set('x-request-id', 'req-400');
    expect(r1.status).toBe(400);
    expect(r1.body).toEqual({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: 'Missing name',
        details: { field: 'name' },
        requestId: 'req-400',
      },
    });
    expect(onError.mock.calls[0]?.[1].isServerError).toBe(false);

    const r2 = await request(app).get('/async-reject');
    expect(r2.status).toBe(403);
    expect(r2.body).toEqual({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Denied' },
    });
    expect(r2.body.error.requestId).toBeUndefined();

    const r3 = await request(app).get('/sync-throw');
    expect(r3.status).toBe(500);
    expect(r3.body).toEqual({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(JSON.stringify(r3.body)).not.toContain('sensitive db password');
    expect(onError.mock.calls[2]?.[1].isServerError).toBe(true);

    const r4 = await request(app).get('/non-error');
    expect(r4.status).toBe(500);
    expect(r4.body.error.code).toBe('INTERNAL_ERROR');

    const r5 = await request(app)
      .post('/json')
      .set('content-type', 'application/json')
      .send('{bad-json');
    expect(r5.status).toBe(400);
    expect(r5.body.error.code).toBe('BAD_JSON');

    const r6 = await request(app)
      .post('/json')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(200) }));
    expect(r6.status).toBe(413);
    expect(r6.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const r7 = await request(app).get('/does-not-exist');
    expect(r7.status).toBe(404);
    expect(r7.body.error.code).toBe('NOT_FOUND');
  });

  it('delegates to next(err) and does not write JSON when res.headersSent is true', () => {
    const handler = errorHandler({ expose: false });
    const next = vi.fn();
    const status = vi.fn();
    const json = vi.fn();
    const err = new Error('stream aborted');

    handler(err, {}, { headersSent: true, status, json }, next);

    expect(next).toHaveBeenCalledWith(err);
    expect(status).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it('survives throwing getRequestId and onError callbacks without crashing the response', async () => {
    const app = factory();
    app.get('/boom', (_req, _res, next) => next(AppError.conflict('Duplicate')));
    app.use(
      errorHandler({
        getRequestId: () => {
          throw new Error('id reader failed');
        },
        onError: () => {
          throw new Error('logger down');
        },
      }),
    );

    const res = await request(app).get('/boom');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'CONFLICT', message: 'Duplicate' },
    });
  });
});
