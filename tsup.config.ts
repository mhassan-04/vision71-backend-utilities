import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'error-kit/index': 'src/error-kit/index.ts',
    'list-query/index': 'src/list-query/index.ts',
    'log-redactor/index': 'src/log-redactor/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  splitting: false,
  clean: true,
  sourcemap: true,
  target: 'node18',
  treeshake: true,
});
