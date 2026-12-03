import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createSampleApp } from '../../examples/sample-app/app.mjs';

describe('sample-app integration', () => {
  it('exercises list-query, AppError, asyncHandler, 404, 500, and log redaction together', async () => {
    const logs: unknown[][] = [];
    const app = createSampleApp({ log: (...args: unknown[]) => logs.push(args) });

    const listRes = await request(app)
      .get('/items?page=1&limit=2&search=e&sort=-price')
      .set('authorization', 'Bearer super-secret-jwt');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.meta).toEqual({
      page: 1,
      limit: 2,
      total: 2,
      totalPages: 1,
      hasMore: false,
    });

    const appErrRes = await request(app).get('/items/999');
    expect(appErrRes.status).toBe(404);
    expect(appErrRes.body.error.code).toBe('NOT_FOUND');

    const asyncRes = await request(app).get('/async-ok');
    expect(asyncRes.status).toBe(200);
    expect(asyncRes.body.success).toBe(true);

    const boomRes = await request(app).get('/boom');
    expect(boomRes.status).toBe(500);
    expect(boomRes.body.error.message).toBe('Internal server error');
    expect(JSON.stringify(boomRes.body)).not.toContain('mongodb+srv://');

    const notFoundRes = await request(app).get('/unknown-route');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('NOT_FOUND');

    const serializedLogs = JSON.stringify(logs);
    expect(serializedLogs).not.toContain('super-secret-jwt');
    expect(serializedLogs).not.toContain('user:pass@');
  });
});
