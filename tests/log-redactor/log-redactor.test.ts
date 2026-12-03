import { describe, expect, it } from 'vitest';
import { createRedactor, redact } from '../../src/log-redactor/index.js';

describe('log-redactor', () => {
  it('passes through null, undefined, primitives, symbols, and functions unchanged', () => {
    const fn = (): number => 1;
    const sym = Symbol('s');
    expect(redact(null)).toBeNull();
    expect(redact(undefined)).toBeUndefined();
    expect(redact(42)).toBe(42);
    expect(redact(true)).toBe(true);
    expect(redact('hello')).toBe('hello');
    expect(redact(sym)).toBe(sym);
    expect(redact(fn)).toBe(fn);
  });

  it('redacts sensitive keys across nested objects and arrays without mutating the original', () => {
    const original = {
      user: { name: 'Hassan', password: 'secret-password', profile: { otp: '123456' } },
      items: [{ token: 'abc', title: 'Espresso' }],
    };
    const snapshot = structuredClone(original);
    const masked = redact(original);

    expect(masked).toEqual({
      user: { name: 'Hassan', password: '[REDACTED]', profile: { otp: '[REDACTED]' } },
      items: [{ token: '[REDACTED]', title: 'Espresso' }],
    });
    expect(original).toEqual(snapshot);
  });

  it('matches whole words/segments and avoids over-redaction', () => {
    const input = {
      postcode: '75400',
      discount: 10,
      tokenizer: 'tiktoken',
      codeName: 'Atlas',
      userToken: 't1',
      user_token: 't2',
      'x-api-key': 'k1',
      accessToken: 'a1',
      refreshToken: 'r1',
      clientSecret: 's1',
    };
    const masked = redact(input);
    expect(masked.postcode).toBe('75400');
    expect(masked.discount).toBe(10);
    expect(masked.tokenizer).toBe('tiktoken');
    expect(masked.codeName).toBe('Atlas');
    expect(masked.userToken).toBe('[REDACTED]');
    expect(masked.user_token).toBe('[REDACTED]');
    expect(masked['x-api-key']).toBe('[REDACTED]');
    expect(masked.accessToken).toBe('[REDACTED]');
    expect(masked.refreshToken).toBe('[REDACTED]');
    expect(masked.clientSecret).toBe('[REDACTED]');
  });

  it('redacts Bearer tokens, JWTs, and basic-auth URLs inside strings', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signaturePart123';
    const input = {
      header: 'Bearer my-secret-token-123',
      jwt,
      dbUrl: 'mongodb+srv://admin:superpass@cluster0.example.net/db',
    };
    const masked = redact(input);
    expect(masked.header).toBe('Bearer [REDACTED]');
    expect(masked.jwt).toBe('[REDACTED]');
    expect(masked.dbUrl).toBe('mongodb+srv://[REDACTED]:[REDACTED]@cluster0.example.net/db');

    const disabled = redact(input, { redactValuePatterns: false });
    expect(disabled.header).toBe('Bearer my-secret-token-123');
    expect(disabled.jwt).toBe(jwt);
  });

  it('handles circular references and maxDepth truncation safely', () => {
    const circular: Record<string, unknown> = { ok: 1 };
    circular.self = circular;
    const maskedCircular = redact(circular) as Record<string, unknown>;
    expect(maskedCircular.ok).toBe(1);
    expect(maskedCircular.self).toBe('[Circular]');

    const deep = { a: { b: { c: { d: 'too-deep' } } } };
    const maskedDeep = redact(deep, { maxDepth: 2 }) as { a: { b: unknown } };
    expect(maskedDeep.a.b).toBe('[Truncated]');
  });

  it('redacts Error messages, stacks, and custom properties while preserving Error shape', () => {
    const err = new Error('Auth failed for Bearer secret123') as Error & { apiKey?: string };
    err.apiKey = 'k-secret';
    const masked = redact(err);
    expect(masked).toBeInstanceOf(Error);
    expect(masked.name).toBe('Error');
    expect(masked.message).toBe('Auth failed for Bearer [REDACTED]');
    expect(masked.stack).toContain('Bearer [REDACTED]');
    expect(masked.apiKey).toBe('[REDACTED]');
  });

  it('preserves Buffer, Date, Map, and Set while redacting sensitive Map keys', () => {
    const buf = Buffer.from('hello');
    const date = new Date('2026-01-01T00:00:00.000Z');
    const map = new Map<string, unknown>([
      ['password', '1234'],
      ['name', 'Tab Cafe'],
    ]);
    const set = new Set(['Bearer secret999', 'ok']);

    const masked = redact({ buf, date, map, set });
    expect(Buffer.isBuffer(masked.buf)).toBe(true);
    expect(masked.date).toBeInstanceOf(Date);
    expect(masked.date.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(masked.map.get('password')).toBe('[REDACTED]');
    expect(masked.map.get('name')).toBe('Tab Cafe');
    expect([...masked.set]).toEqual(['Bearer [REDACTED]', 'ok']);
  });

  it('supports createRedactor with custom replacement, extraKeys, and keys override', () => {
    const custom = createRedactor({
      keys: ['pin'],
      extraKeys: ['nationalId'],
      replacement: '***',
    });
    expect(custom({ pin: '1234', nationalId: '42101', password: 'keep' })).toEqual({
      pin: '***',
      nationalId: '***',
      password: 'keep',
    });
  });

  it('processes large objects quickly', () => {
    const big: Record<string, unknown> = {};
    for (let i = 0; i < 2000; i++) {
      big[`item_${i}`] = { id: i, token: `tok_${i}`, label: 'public' };
    }
    const start = performance.now();
    const masked = redact(big) as Record<string, { token: string }>;
    const elapsed = performance.now() - start;
    expect(masked.item_0.token).toBe('[REDACTED]');
    expect(elapsed).toBeLessThan(500);
  });
});
