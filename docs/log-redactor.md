# log-redactor

Deep-copy log redaction utility. Masks sensitive keys and token patterns before logging without mutating inputs, throwing, or reading the environment.

## API Signatures

```ts
redact<T>(value: T, options?: RedactOptions): T
createRedactor(options?: RedactOptions): <T>(value: T) => T
const DEFAULT_SENSITIVE_KEYS: readonly string[]
```

## Inputs & Options

- `extraKeys?: string[]`: additional key names to mask alongside `DEFAULT_SENSITIVE_KEYS`.
- `keys?: string[]`: replace `DEFAULT_SENSITIVE_KEYS` completely.
- `replacement?: string`: mask string (default `'[REDACTED]'`).
- `maxDepth?: number`: maximum object/array depth before replacing with `'[Truncated]'` (default `8`).
- `redactValuePatterns?: boolean`: mask `Bearer <token>`, JWTs, and basic-auth URLs inside strings (default `true`).

## Outputs & Behaviour

- Returns a deep copy with sensitive values replaced; the original object is never mutated.
- Circular references become `'[Circular]'`.
- `Error` instances keep `name`, `message`, and `stack` with sensitive patterns redacted.
- `Date`, `Buffer`, `Map`, `Set`, primitives, `null`, `undefined`, symbols, and functions are handled safely.
- Key matching splits `camelCase`, `snake_case`, and `kebab-case` into whole segments so `userToken` and `x-api-key` are masked while `postcode`, `discount`, `tokenizer`, and `codeName` are untouched.

## Verified Examples

### Example 1: One-off redaction before `console.log`

```ts
import { redact } from 'vision71-backend-utils/log-redactor';

console.log(
  redact({
    user: 'hassan',
    authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
    postcode: '75400',
  }),
);
// => { user: 'hassan', authorization: '[REDACTED]', postcode: '75400' }
```

### Example 2: Reusable redactor with custom keys and mask

```ts
import { createRedactor } from 'vision71-backend-utils/log-redactor';

const safeLog = createRedactor({ extraKeys: ['cnic'], replacement: '***' });
console.log(safeLog({ cnic: '42101-1234567-1', name: 'Ali' }));
// => { cnic: '***', name: 'Ali' }
```
