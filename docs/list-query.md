# list-query

Safe, framework-agnostic parsing of pagination, sort, and search query parameters. Does not import any ORM or database library.

## API Signatures

```ts
parseListQuery(query: Record<string, unknown> | null | undefined, options?: ListQueryOptions): ParsedListQuery
escapeRegex(text: string): string
buildPageMeta(input: { page: number; limit: number; total: number }, options?: PageMetaOptions): Record<string, number | boolean>
class ListQueryError extends Error { readonly field: string; readonly reason: string; }
```

## Inputs & Options

- `parseListQuery(query, options)`:
  - `defaultLimit` (`20`), `maxLimit` (`100`)
  - `pageParam` (`'page'`), `limitParam` (`'limit'`), `searchParam` (`'search'`), `sortParam` (`'sort'`)
  - `sortWhitelist`: `string[]` of allowed sort fields
  - `defaultSort`: fallback sort expression (e.g. `'-createdAt'`)
  - `maxSearchLength` (`100`)
  - `strict` (`false`): when `true`, throws `ListQueryError` instead of clamping or ignoring invalid inputs.

## Outputs

- `parseListQuery` returns `{ page, limit, skip, sort, sortObject, search }`, where `sort` is `Array<{ field: string; direction: 1 | -1 }>` and `sortObject` is `{ [field]: 1 | -1 }`.
- `buildPageMeta` returns `{ page, limit, total, totalPages, hasMore }` (or custom keys via `options.keys`).

## Failure Cases

- In `strict: false` (default): invalid/negative/non-numeric `page` or `limit` clamps or falls back to defaults; array values take the first item; non-whitelisted sort fields are ignored; empty `search` becomes `undefined`.
- In `strict: true`: invalid numbers, arrays, over-length search, or non-whitelisted sort fields throw `ListQueryError` with `.field` and `.reason`.
- `__proto__`, `constructor`, and `prototype` keys are ignored to prevent prototype pollution.

## Verified Examples

### Example 1: Non-strict Express/HTTP list query with regex-safe search

```ts
import { parseListQuery, escapeRegex, buildPageMeta } from 'vision71-backend-utils/list-query';

const parsed = parseListQuery(
  { page: '2', limit: '10', sort: '-createdAt,name:asc', search: 'latte [iced]' },
  { sortWhitelist: ['createdAt', 'name'] },
);
// parsed => { page: 2, limit: 10, skip: 10, sort: [{ field: 'createdAt', direction: -1 }, { field: 'name', direction: 1 }], sortObject: { createdAt: -1, name: 1 }, search: 'latte [iced]' }

const regex = new RegExp(escapeRegex(parsed.search!), 'i');
const meta = buildPageMeta({ page: parsed.page, limit: parsed.limit, total: 25 });
// meta => { page: 2, limit: 10, total: 25, totalPages: 3, hasMore: true }
```

### Example 2: Strict mode validation

```ts
import { parseListQuery, ListQueryError } from 'vision71-backend-utils/list-query';

try {
  parseListQuery({ sort: '-passwordHash' }, { sortWhitelist: ['createdAt'], strict: true });
} catch (err) {
  if (err instanceof ListQueryError) {
    console.log(err.field, err.reason); // 'sort', 'sort_not_allowed'
  }
}
```
