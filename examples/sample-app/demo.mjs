import { createSampleApp } from './app.mjs';

const app = createSampleApp();
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));

const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  for (const [label, path, headers] of [
    ['GET /items (paginated + search + sort)', '/items?page=1&limit=2&search=e&sort=-price', { authorization: 'Bearer secret-demo-token' }],
    ['GET /items/missing (AppError 404)', '/items/missing', {}],
    ['GET /async-ok (asyncHandler)', '/async-ok', {}],
    ['GET /boom (unexpected 500)', '/boom', {}],
    ['GET /does-not-exist (notFoundHandler 404)', '/does-not-exist', {}],
  ]) {
    const res = await fetch(`${base}${path}`, { headers });
    const body = await res.json();
    console.log(`\n--- ${label} -> ${res.status} ---`);
    console.log(JSON.stringify(body));
  }
} finally {
  await new Promise((resolve) => server.close(resolve));
}
