/**
 * Default list of sensitive key names (matched by whole word/segment, not plain substring).
 */
export const DEFAULT_SENSITIVE_KEYS: readonly string[] = [
  'password',
  'passwd',
  'secret',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'cookie',
  'setCookie',
  'otp',
  'apiKey',
  'api-key',
  'privateKey',
  'clientSecret',
  'sessionId',
  'creditCard',
  'cvv',
  'ssn',
];

/** Options for {@link redact} and {@link createRedactor}. */
export interface RedactOptions {
  /** Additional sensitive key names to merge with the default list. */
  extraKeys?: readonly string[];
  /** Replace the default sensitive key list entirely. */
  keys?: readonly string[];
  /** Replacement string for masked values. Defaults to `'[REDACTED]'`. */
  replacement?: string;
  /** Maximum recursion depth before replacing deeper objects with `'[Truncated]'`. Defaults to `8`. */
  maxDepth?: number;
  /** Detect and mask Bearer tokens, JWTs, and basic-auth URLs inside strings. Defaults to `true`. */
  redactValuePatterns?: boolean;
}

function splitSegments(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .map((s) => s.toLowerCase())
    .filter(Boolean);
}

interface CompiledMatcher {
  exactNormalized: Set<string>;
  singleSegments: Set<string>;
  phraseSegments: string[][];
}

function compileMatcher(keys: readonly string[]): CompiledMatcher {
  const exactNormalized = new Set<string>();
  const singleSegments = new Set<string>();
  const phraseSegments: string[][] = [];

  for (const rawKey of keys) {
    const segs = splitSegments(rawKey);
    if (segs.length === 0) continue;
    exactNormalized.add(segs.join(''));
    if (segs.length === 1) {
      singleSegments.add(segs[0]);
    } else {
      phraseSegments.push(segs);
    }
  }
  return { exactNormalized, singleSegments, phraseSegments };
}

function isSensitiveKey(key: string, matcher: CompiledMatcher): boolean {
  const segs = splitSegments(key);
  if (segs.length === 0) return false;
  if (matcher.exactNormalized.has(segs.join(''))) return true;
  for (const seg of segs) {
    if (matcher.singleSegments.has(seg)) return true;
  }
  for (const phrase of matcher.phraseSegments) {
    if (phrase.length <= segs.length) {
      for (let i = 0; i <= segs.length - phrase.length; i++) {
        let match = true;
        for (let j = 0; j < phrase.length; j++) {
          if (segs[i + j] !== phrase[j]) {
            match = false;
            break;
          }
        }
        if (match) return true;
      }
    }
  }
  return false;
}

const BEARER_RE = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g;
const BASIC_AUTH_URL_RE = /\b([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/g;

function redactString(value: string, replacement: string, redactPatterns: boolean): string {
  if (!redactPatterns) return value;
  return value
    .replace(BEARER_RE, `Bearer ${replacement}`)
    .replace(JWT_RE, replacement)
    .replace(BASIC_AUTH_URL_RE, `$1${replacement}:${replacement}@`);
}

function cloneAndRedact(
  value: unknown,
  matcher: CompiledMatcher,
  replacement: string,
  maxDepth: number,
  redactPatterns: boolean,
  depth: number,
  seen: WeakMap<object, unknown>,
): unknown {
  if (value === null || value === undefined) return value;
  const type = typeof value;
  if (type === 'string') return redactString(value as string, replacement, redactPatterns);
  if (type === 'number' || type === 'boolean' || type === 'bigint' || type === 'symbol' || type === 'function') {
    return value;
  }

  const obj = value as object;
  if (obj instanceof Date) return new Date(obj.getTime());
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(obj)) return Buffer.from(obj);

  if (seen.has(obj)) return '[Circular]';
  if (depth >= maxDepth) return '[Truncated]';

  if (obj instanceof Error) {
    const copy = new Error(redactString(obj.message, replacement, redactPatterns));
    copy.name = obj.name;
    if (obj.stack) copy.stack = redactString(obj.stack, replacement, redactPatterns);
    seen.set(obj, copy);
    for (const key of Object.keys(obj)) {
      const val = (obj as unknown as Record<string, unknown>)[key];
      (copy as unknown as Record<string, unknown>)[key] = isSensitiveKey(key, matcher)
        ? replacement
        : cloneAndRedact(val, matcher, replacement, maxDepth, redactPatterns, depth + 1, seen);
    }
    return copy;
  }

  if (Array.isArray(obj)) {
    const out: unknown[] = [];
    seen.set(obj, out);
    for (let i = 0; i < obj.length; i++) {
      out.push(cloneAndRedact(obj[i], matcher, replacement, maxDepth, redactPatterns, depth + 1, seen));
    }
    return out;
  }

  if (obj instanceof Map) {
    const out = new Map<unknown, unknown>();
    seen.set(obj, out);
    for (const [k, v] of obj.entries()) {
      const keyStr = typeof k === 'string' ? k : '';
      const maskedVal =
        keyStr && isSensitiveKey(keyStr, matcher)
          ? replacement
          : cloneAndRedact(v, matcher, replacement, maxDepth, redactPatterns, depth + 1, seen);
      out.set(k, maskedVal);
    }
    return out;
  }

  if (obj instanceof Set) {
    const out = new Set<unknown>();
    seen.set(obj, out);
    for (const v of obj.values()) {
      out.add(cloneAndRedact(v, matcher, replacement, maxDepth, redactPatterns, depth + 1, seen));
    }
    return out;
  }

  const out: Record<string, unknown> = {};
  seen.set(obj, out);
  for (const key of Object.keys(obj)) {
    const val = (obj as Record<string, unknown>)[key];
    out[key] = isSensitiveKey(key, matcher)
      ? replacement
      : cloneAndRedact(val, matcher, replacement, maxDepth, redactPatterns, depth + 1, seen);
  }
  return out;
}

/**
 * Creates a reusable `redact(value)` function with precompiled key matchers.
 * Never mutates inputs, never reads the environment, and never throws.
 */
export function createRedactor(options: RedactOptions = {}): <T>(value: T) => T {
  const baseKeys = options.keys ?? DEFAULT_SENSITIVE_KEYS;
  const allKeys = options.extraKeys ? [...baseKeys, ...options.extraKeys] : baseKeys;
  const matcher = compileMatcher(allKeys);
  const replacement = options.replacement ?? '[REDACTED]';
  const maxDepth = Math.max(1, Math.floor(options.maxDepth ?? 8));
  const redactPatterns = options.redactValuePatterns ?? true;

  return <T>(value: T): T => {
    try {
      return cloneAndRedact(
        value,
        matcher,
        replacement,
        maxDepth,
        redactPatterns,
        0,
        new WeakMap(),
      ) as T;
    } catch {
      return replacement as unknown as T;
    }
  };
}

const defaultRedact = createRedactor();

/**
 * Returns a deep-copied, redacted version of `value` safe for logging.
 * The original value is never mutated and the function never throws.
 */
export function redact<T>(value: T, options?: RedactOptions): T {
  if (!options) return defaultRedact(value);
  return createRedactor(options)(value);
}
