import { describe, expect, it } from 'vitest';
import {
  ListQueryError,
  buildPageMeta,
  escapeRegex,
  parseListQuery,
} from '../../src/list-query/index.js';

describe('parseListQuery', () => {
  it('returns defaults when query is missing, undefined, or null', () => {
    for (const input of [undefined, null, {}]) {
      expect(parseListQuery(input)).toEqual({
        page: 1,
        limit: 20,
        skip: 0,
        sort: [],
        sortObject: {},
        search: undefined,
      });
    }
  });

  it('clamps invalid page and limit values in non-strict mode', () => {
    expect(parseListQuery({ page: '-2', limit: '0' })).toMatchObject({ page: 1, limit: 20, skip: 0 });
    expect(parseListQuery({ page: '0', limit: '999999' })).toMatchObject({ page: 1, limit: 100, skip: 0 });
    expect(parseListQuery({ page: 'abc', limit: '1.5' })).toMatchObject({ page: 1, limit: 1, skip: 0 });
    expect(parseListQuery({ page: '1e9', limit: '10' })).toMatchObject({
      page: 1_000_000_000,
      limit: 10,
      skip: 9_999_999_990,
    });
    expect(parseListQuery({ page: NaN, limit: Infinity })).toMatchObject({ page: 1, limit: 20, skip: 0 });
  });

  it('takes the first value for array query parameters in non-strict mode', () => {
    expect(parseListQuery({ page: ['2', '5'], limit: ['15', '50'], search: ['coffee', 'tea'] })).toEqual({
      page: 2,
      limit: 15,
      skip: 15,
      sort: [],
      sortObject: {},
      search: 'coffee',
    });
  });

  it('throws ListQueryError with field and reason in strict mode', () => {
    expect(() => parseListQuery({ page: '-2' }, { strict: true })).toThrowError(ListQueryError);
    try {
      parseListQuery({ page: ['1', '2'] }, { strict: true });
    } catch (err) {
      expect(err).toBeInstanceOf(ListQueryError);
      expect((err as ListQueryError).field).toBe('page');
      expect((err as ListQueryError).reason).toBe('array_not_allowed');
    }
    expect(() => parseListQuery({ limit: '999999' }, { strict: true })).toThrowError(ListQueryError);
    expect(() => parseListQuery({ limit: '1.5' }, { strict: true })).toThrowError(ListQueryError);
    expect(() => parseListQuery({ limit: Infinity }, { strict: true })).toThrowError(ListQueryError);
    expect(() => parseListQuery({ search: { bad: true } }, { strict: true })).toThrowError(ListQueryError);
    expect(() =>
      parseListQuery({ search: 'abcdef' }, { strict: true, maxSearchLength: 3 }),
    ).toThrowError(ListQueryError);
  });

  it('supports -field, +field, and field:desc/asc sort formats with whitelist enforcement', () => {
    const opts = { sortWhitelist: ['createdAt', 'name', 'price'], defaultSort: '-createdAt' };

    expect(parseListQuery({}, opts)).toMatchObject({
      sort: [{ field: 'createdAt', direction: -1 }],
      sortObject: { createdAt: -1 },
    });

    expect(parseListQuery({ sort: 'name:asc,price:desc,+createdAt' }, opts)).toMatchObject({
      sort: [
        { field: 'name', direction: 1 },
        { field: 'price', direction: -1 },
        { field: 'createdAt', direction: 1 },
      ],
      sortObject: { name: 1, price: -1, createdAt: 1 },
    });

    // Non-whitelisted sort fields are ignored in non-strict mode
    expect(parseListQuery({ sort: '-secretField,name:desc' }, opts)).toMatchObject({
      sort: [{ field: 'name', direction: -1 }],
      sortObject: { name: -1 },
    });

    // Rejected in strict mode
    expect(() => parseListQuery({ sort: '-secretField' }, { ...opts, strict: true })).toThrowError(
      ListQueryError,
    );
    expect(() => parseListQuery({ sort: 'name:sideways' }, { ...opts, strict: true })).toThrowError(
      ListQueryError,
    );
    expect(() => parseListQuery({ sort: 'name:asc:extra' }, { ...opts, strict: true })).toThrowError(
      ListQueryError,
    );
  });

  it('trims, length-limits, and preserves unicode/emoji in search, treating empty as undefined', () => {
    expect(parseListQuery({ search: '   ' })).toMatchObject({ search: undefined });
    expect(parseListQuery({ search: '  café ☕  ' })).toMatchObject({ search: 'café ☕' });
    expect(parseListQuery({ search: 'abcdefghij' }, { maxSearchLength: 5 })).toMatchObject({
      search: 'abcde',
    });
  });

  it('supports configurable parameter names', () => {
    const parsed = parseListQuery(
      { p: '3', perPage: '10', q: 'latte', orderBy: '-price' },
      {
        pageParam: 'p',
        limitParam: 'perPage',
        searchParam: 'q',
        sortParam: 'orderBy',
        sortWhitelist: ['price'],
      },
    );
    expect(parsed).toEqual({
      page: 3,
      limit: 10,
      skip: 20,
      sort: [{ field: 'price', direction: -1 }],
      sortObject: { price: -1 },
      search: 'latte',
    });
  });

  it('prevents prototype pollution from __proto__ or constructor keys', () => {
    const malicious = JSON.parse('{"__proto__":{"polluted":true},"constructor":"bad","page":"2"}') as Record<
      string,
      unknown
    >;
    const parsed = parseListQuery(malicious, {
      pageParam: '__proto__',
      sortWhitelist: ['__proto__', 'constructor'],
      sortParam: 'constructor',
    });
    expect(parsed.page).toBe(1);
    expect(parsed.sort).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('escapeRegex', () => {
  it('escapes regex metacharacters including [ and (a+)+$', () => {
    const bracket = escapeRegex('[');
    const redos = escapeRegex('(a+)+$');
    expect(() => new RegExp(bracket)).not.toThrow();
    expect(() => new RegExp(redos)).not.toThrow();
    expect(new RegExp(bracket).test('a[b')).toBe(true);
    expect(new RegExp(redos).test('(a+)+$')).toBe(true);
    expect(new RegExp(redos).test('aaaa')).toBe(false);
  });
});

describe('buildPageMeta', () => {
  it('handles total=0 and page beyond totalPages', () => {
    expect(buildPageMeta({ page: 1, limit: 20, total: 0 })).toEqual({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      hasMore: false,
    });
    expect(buildPageMeta({ page: 5, limit: 10, total: 25 })).toEqual({
      page: 5,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasMore: false,
    });
    expect(buildPageMeta({ page: 2, limit: 10, total: 25 })).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasMore: true,
    });
  });

  it('supports configurable metadata key names', () => {
    expect(
      buildPageMeta(
        { page: 1, limit: 10, total: 25 },
        { keys: { page: 'currentPage', limit: 'perPage', total: 'totalItems', totalPages: 'pages', hasMore: 'next' } },
      ),
    ).toEqual({
      currentPage: 1,
      perPage: 10,
      totalItems: 25,
      pages: 3,
      next: true,
    });
  });
});
