import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as rootSrc from '../../src/index.js';
import * as errorKitSrc from '../../src/error-kit/index.js';
import * as listQuerySrc from '../../src/list-query/index.js';
import * as logRedactorSrc from '../../src/log-redactor/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const requireCjs = createRequire(import.meta.url);

describe('package scaffold & dual ESM/CJS builds', () => {
  it('exposes all three utility modules from the root barrel', () => {
    expect(typeof errorKitSrc.AppError).toBe('function');
    expect(typeof errorKitSrc.errorHandler).toBe('function');
    expect(typeof listQuerySrc.parseListQuery).toBe('function');
    expect(typeof listQuerySrc.buildPageMeta).toBe('function');
    expect(typeof logRedactorSrc.redact).toBe('function');
    expect(typeof logRedactorSrc.createRedactor).toBe('function');
    expect(Object.keys(rootSrc).sort()).toEqual(
      [
        ...Object.keys(errorKitSrc),
        ...Object.keys(listQuerySrc),
        ...Object.keys(logRedactorSrc),
      ].sort(),
    );
  });

  it('resolves both Express 4 and Express 5 dev aliases for compatibility testing', () => {
    const exp4Pkg = JSON.parse(
      readFileSync(path.join(repoRoot, 'node_modules/express4/package.json'), 'utf8'),
    ) as { version: string };
    const exp5Pkg = JSON.parse(
      readFileSync(path.join(repoRoot, 'node_modules/express5/package.json'), 'utf8'),
    ) as { version: string };
    expect(exp4Pkg.version.startsWith('4.')).toBe(true);
    expect(exp5Pkg.version.startsWith('5.')).toBe(true);
  });

  it('loads compiled ESM and CJS outputs with identical export keys across all entrypoints', async () => {
    const entries = ['index', 'error-kit/index', 'list-query/index', 'log-redactor/index'] as const;
    const distIndex = path.join(repoRoot, 'dist/index.js');
    expect(existsSync(distIndex)).toBe(true);

    for (const entry of entries) {
      const esmPath = path.join(repoRoot, 'dist', `${entry}.js`);
      const cjsPath = path.join(repoRoot, 'dist', `${entry}.cjs`);
      const dtsPath = path.join(repoRoot, 'dist', `${entry}.d.ts`);
      const dctsPath = path.join(repoRoot, 'dist', `${entry}.d.cts`);

      expect(existsSync(esmPath)).toBe(true);
      expect(existsSync(cjsPath)).toBe(true);
      expect(existsSync(dtsPath)).toBe(true);
      expect(existsSync(dctsPath)).toBe(true);

      const esmMod = (await import(pathToFileURL(esmPath).href)) as Record<string, unknown>;
      const cjsMod = requireCjs(cjsPath) as Record<string, unknown>;

      const esmKeys = Object.keys(esmMod)
        .filter((k) => k !== 'default' && k !== '__esModule')
        .sort();
      const cjsKeys = Object.keys(cjsMod)
        .filter((k) => k !== 'default' && k !== '__esModule')
        .sort();

      expect(esmKeys.length).toBeGreaterThan(0);
      expect(cjsKeys).toEqual(esmKeys);
    }
  });
});
