/**
 * Error thrown by {@link parseListQuery} when `strict: true` and a query parameter is invalid.
 */
export class ListQueryError extends Error {
  /** The query parameter or field name that failed validation. */
  readonly field: string;
  /** Short machine-readable reason, e.g. `'invalid_number'`, `'array_not_allowed'`, `'sort_not_allowed'`. */
  readonly reason: string;

  /**
   * @param field Query field name.
   * @param reason Machine-readable failure reason.
   * @param message Human-readable description.
   */
  constructor(field: string, reason: string, message?: string) {
    super(message ?? `Invalid query parameter "${field}": ${reason}`);
    this.name = 'ListQueryError';
    this.field = field;
    this.reason = reason;
  }
}

/** A single sort directive. */
export interface SortField {
  /** Whitelisted field name. */
  field: string;
  /** `1` for ascending, `-1` for descending. */
  direction: 1 | -1;
}

/** Options for {@link parseListQuery}. */
export interface ListQueryOptions {
  /** Default page size when omitted or invalid (non-strict). Defaults to `20`. */
  defaultLimit?: number;
  /** Maximum allowed page size. Defaults to `100`. */
  maxLimit?: number;
  /** Query parameter name for page number. Defaults to `'page'`. */
  pageParam?: string;
  /** Query parameter name for page size. Defaults to `'limit'`. */
  limitParam?: string;
  /** Query parameter name for search text. Defaults to `'search'`. */
  searchParam?: string;
  /** Query parameter name for sort expression. Defaults to `'sort'`. */
  sortParam?: string;
  /** Allowed sort field names. If omitted or empty, all sort fields are ignored/rejected. */
  sortWhitelist?: readonly string[];
  /** Default sort expression (e.g. `'-createdAt'`) used when no sort param is given. */
  defaultSort?: string;
  /** Maximum character length for `search`. Defaults to `100`. */
  maxSearchLength?: number;
  /** When `true`, invalid values throw {@link ListQueryError} instead of clamping/falling back. */
  strict?: boolean;
}

/** Parsed list query result returned by {@link parseListQuery}. */
export interface ParsedListQuery {
  /** 1-based page number (`>= 1`). */
  page: number;
  /** Page size (`1 <= limit <= maxLimit`). */
  limit: number;
  /** Zero-based offset `(page - 1) * limit`. */
  skip: number;
  /** Ordered list of whitelisted sort directives. */
  sort: SortField[];
  /** Convenience map `{ [field]: 1 | -1 }` for Mongoose / MongoDB / SQL builders. */
  sortObject: Record<string, 1 | -1>;
  /** Trimmed, length-limited search string, or `undefined` if missing/empty. */
  search: string | undefined;
}

/** Input for {@link buildPageMeta}. */
export interface PageMetaInput {
  /** Current 1-based page number. */
  page: number;
  /** Page size (`>= 1`). */
  limit: number;
  /** Total matching record count (`>= 0`). */
  total: number;
}

/** Configurable key names for {@link buildPageMeta}. */
export interface PageMetaKeyMap {
  page?: string;
  limit?: string;
  total?: string;
  totalPages?: string;
  hasMore?: string;
}

/** Options for {@link buildPageMeta}. */
export interface PageMetaOptions {
  /** Override any of the output property names. */
  keys?: PageMetaKeyMap;
}

/** Default pagination metadata shape returned by {@link buildPageMeta}. */
export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function readOwn(query: Record<string, unknown>, key: string): unknown {
  if (UNSAFE_KEYS.has(key)) return undefined;
  return Object.prototype.hasOwnProperty.call(query, key) ? query[key] : undefined;
}

function extractFirst(raw: unknown, field: string, strict: boolean): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (Array.isArray(raw)) {
    if (strict) throw new ListQueryError(field, 'array_not_allowed');
    return extractFirst(raw[0], field, false);
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      if (strict) throw new ListQueryError(field, 'invalid_number');
      return undefined;
    }
    return String(raw);
  }
  if (typeof raw !== 'string') {
    if (strict) throw new ListQueryError(field, 'invalid_type');
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parsePositiveInt(
  raw: unknown,
  field: string,
  fallback: number,
  max: number,
  strict: boolean,
): number {
  const str = extractFirst(raw, field, strict);
  if (str === undefined) return fallback;

  const num = Number(str);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
    if (strict) throw new ListQueryError(field, 'invalid_integer');
    if (Number.isFinite(num) && num >= 1) {
      return Math.min(Math.floor(num), max);
    }
    return fallback;
  }
  if (num > max) {
    if (strict) throw new ListQueryError(field, 'exceeds_max');
    return max;
  }
  return num;
}

function parseSortToken(
  token: string,
  whitelist: ReadonlySet<string>,
  paramName: string,
  strict: boolean,
): SortField | undefined {
  const trimmed = token.trim();
  if (!trimmed) return undefined;

  let field = trimmed;
  let direction: 1 | -1 = 1;

  if (trimmed.startsWith('-')) {
    field = trimmed.slice(1).trim();
    direction = -1;
  } else if (trimmed.startsWith('+')) {
    field = trimmed.slice(1).trim();
    direction = 1;
  } else if (trimmed.includes(':')) {
    const [rawField, rawDir, ...rest] = trimmed.split(':');
    if (rest.length > 0) {
      if (strict) throw new ListQueryError(paramName, 'invalid_sort_format');
      return undefined;
    }
    field = rawField.trim();
    const dir = rawDir.trim().toLowerCase();
    if (dir === 'desc' || dir === '-1') direction = -1;
    else if (dir === 'asc' || dir === '1') direction = 1;
    else {
      if (strict) throw new ListQueryError(paramName, 'invalid_sort_direction');
      return undefined;
    }
  }

  if (!field || UNSAFE_KEYS.has(field) || !whitelist.has(field)) {
    if (strict) throw new ListQueryError(paramName, 'sort_not_allowed');
    return undefined;
  }
  return { field, direction };
}

/**
 * Parses pagination, sort, and search parameters from a query object safely.
 *
 * @param query Raw query object (e.g. `req.query`), or `null`/`undefined`.
 * @param options Configuration for parameter names, limits, sort whitelist, and strictness.
 * @returns Normalized `{ page, limit, skip, sort, sortObject, search }`.
 */
export function parseListQuery(
  query: Record<string, unknown> | null | undefined,
  options: ListQueryOptions = {},
): ParsedListQuery {
  const strict = options.strict ?? false;
  const maxLimit = Math.max(1, Math.floor(options.maxLimit ?? 100));
  const defaultLimit = Math.min(Math.max(1, Math.floor(options.defaultLimit ?? 20)), maxLimit);
  const pageParam = options.pageParam ?? 'page';
  const limitParam = options.limitParam ?? 'limit';
  const searchParam = options.searchParam ?? 'search';
  const sortParam = options.sortParam ?? 'sort';
  const maxSearchLength = Math.max(0, Math.floor(options.maxSearchLength ?? 100));
  const whitelist = new Set(options.sortWhitelist ?? []);

  const safeQuery: Record<string, unknown> =
    query !== null && typeof query === 'object' && !Array.isArray(query) ? query : {};

  const page = parsePositiveInt(
    readOwn(safeQuery, pageParam),
    pageParam,
    1,
    Number.MAX_SAFE_INTEGER,
    strict,
  );
  const limit = parsePositiveInt(
    readOwn(safeQuery, limitParam),
    limitParam,
    defaultLimit,
    maxLimit,
    strict,
  );
  const skip = (page - 1) * limit;

  let search = extractFirst(readOwn(safeQuery, searchParam), searchParam, strict);
  if (search !== undefined && search.length > maxSearchLength) {
    if (strict) throw new ListQueryError(searchParam, 'search_too_long');
    search = search.slice(0, maxSearchLength);
  }

  const rawSort = readOwn(safeQuery, sortParam);
  const sortStr = extractFirst(rawSort, sortParam, strict) ?? options.defaultSort;
  const sort: SortField[] = [];
  const sortObject: Record<string, 1 | -1> = {};
  const seen = new Set<string>();

  if (sortStr) {
    for (const token of sortStr.split(',')) {
      const parsed = parseSortToken(token, whitelist, sortParam, strict);
      if (parsed && !seen.has(parsed.field)) {
        seen.add(parsed.field);
        sort.push(parsed);
        sortObject[parsed.field] = parsed.direction;
      }
    }
  }

  return { page, limit, skip, sort, sortObject, search };
}

/**
 * Escapes all regular expression metacharacters in `text` so it matches literally.
 *
 * @param text User-supplied search string.
 * @returns Escaped string safe for `new RegExp(escapeRegex(text), 'i')`.
 */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds pagination metadata `{ page, limit, total, totalPages, hasMore }` with
 * optional custom key names via `options.keys`.
 */
export function buildPageMeta(
  input: PageMetaInput,
  options?: PageMetaOptions,
): Record<string, number | boolean> {
  const limit = Math.max(1, Math.floor(input.limit));
  const total = Math.max(0, Math.floor(input.total));
  const page = Math.max(1, Math.floor(input.page));
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const hasMore = totalPages > 0 && page < totalPages;

  const keys = options?.keys;
  return {
    [keys?.page ?? 'page']: page,
    [keys?.limit ?? 'limit']: limit,
    [keys?.total ?? 'total']: total,
    [keys?.totalPages ?? 'totalPages']: totalPages,
    [keys?.hasMore ?? 'hasMore']: hasMore,
  };
}
