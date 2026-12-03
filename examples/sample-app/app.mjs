import express from 'express';
import {
  AppError,
  asyncHandler,
  errorHandler,
  notFoundHandler,
} from '../../dist/error-kit/index.js';
import {
  buildPageMeta,
  escapeRegex,
  parseListQuery,
} from '../../dist/list-query/index.js';
import { redact } from '../../dist/log-redactor/index.js';

const ITEMS = [
  { id: '1', name: 'Espresso', price: 220, createdAt: '2026-01-01T00:00:00Z' },
  { id: '2', name: 'Americano', price: 260, createdAt: '2026-01-02T00:00:00Z' },
  { id: '3', name: 'Cappuccino', price: 380, createdAt: '2026-01-03T00:00:00Z' },
  { id: '4', name: 'Cortado', price: 360, createdAt: '2026-01-04T00:00:00Z' },
  { id: '5', name: 'Almond Croissant', price: 440, createdAt: '2026-01-05T00:00:00Z' },
];

export function createSampleApp({ log = console.log } = {}) {
  const app = express();
  app.use(express.json());

  app.use((req, _res, next) => {
    log(
      'incoming_request',
      redact({
        method: req.method,
        path: req.path,
        headers: req.headers,
        query: req.query,
      }),
    );
    next();
  });

  app.get('/items', (req, res) => {
    const q = parseListQuery(req.query, {
      sortWhitelist: ['price', 'name', 'createdAt'],
      defaultSort: '-createdAt',
      defaultLimit: 10,
      maxLimit: 50,
    });

    let rows = [...ITEMS];
    if (q.search) {
      const re = new RegExp(escapeRegex(q.search), 'i');
      rows = rows.filter((item) => re.test(item.name));
    }

    if (q.sort.length > 0) {
      rows.sort((a, b) => {
        for (const { field, direction } of q.sort) {
          const av = a[field];
          const bv = b[field];
          if (av < bv) return -1 * direction;
          if (av > bv) return 1 * direction;
        }
        return 0;
      });
    }

    const total = rows.length;
    const data = rows.slice(q.skip, q.skip + q.limit);
    res.json({
      success: true,
      data,
      meta: buildPageMeta({ page: q.page, limit: q.limit, total }),
    });
  });

  app.get('/items/:id', (req, res) => {
    const found = ITEMS.find((item) => item.id === req.params.id);
    if (!found) throw AppError.notFound(`Item ${req.params.id} not found`);
    res.json({ success: true, data: found });
  });

  app.get(
    '/async-ok',
    asyncHandler(async (_req, res) => {
      await Promise.resolve();
      res.json({ success: true, message: 'Async route completed' });
    }),
  );

  app.get('/boom', () => {
    throw new Error('Unexpected database connection string: mongodb+srv://user:pass@host/db');
  });

  app.use(notFoundHandler());
  app.use(
    errorHandler({
      expose: false,
      onError: (err, info) => {
        log('handled_error', redact({ statusCode: info.statusCode, code: info.error.code, err }));
      },
    }),
  );

  return app;
}
