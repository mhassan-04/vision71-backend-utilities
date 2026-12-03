import { createSampleApp } from './app.mjs';

const port = Number(process.env.PORT ?? 3099);
const app = createSampleApp();

app.listen(port, '127.0.0.1', () => {
  console.log(`Sample app listening on http://127.0.0.1:${port}`);
});
