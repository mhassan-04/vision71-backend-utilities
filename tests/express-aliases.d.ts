declare module 'express4' {
  import express from 'express';
  export default express;
}

declare module 'express5' {
  import express from 'express';
  export default express;
}

declare module '*examples/sample-app/app.mjs' {
  import type { Express } from 'express';
  export function createSampleApp(options?: { log?: (...args: unknown[]) => void }): Express;
}
