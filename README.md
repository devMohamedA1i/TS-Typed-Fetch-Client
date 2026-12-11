# ts-typed-fetch-client

Zero-dependency fetch client with timeouts, retries, interceptors, and runtime Zod response validation.

Built in TypeScript for React and local-first web applications—lightweight, strictly typed, and verified with Vitest.

## Problem

Raw `fetch` gives no timeout, retry policy, shared headers, or runtime confidence in response shape. This client adds those behaviours without an HTTP library dependency.

## Quickstart

1. Install:

```bash
npm install
```

2. Create a client:

```ts
import { TypedFetchClient } from 'ts-typed-fetch-client';
import { z } from 'zod';

const client = new TypedFetchClient({ baseUrl: 'https://api.example.com', timeoutMs: 5000, retries: 2 });
const user = await client.get('/users/1', z.object({ id: z.number(), name: z.string() }));
```

3. Run checks:

```bash
npm run lint && npm test && npm run build
```

## Architecture

Requests pass through interceptors, then an `AbortController` timeout. Retryable failures back off exponentially. When a Zod schema is supplied, the JSON body is parsed and `FetchValidationError` reports issue paths. `FetchTimeoutError` distinguishes aborted requests.

## Usage

```ts
const created = await client.post('/items', { name: 'Ada' }, z.object({ id: z.number() }));
```

Exports are `TypedFetchClient`, `FetchTimeoutError`, `FetchValidationError`, and the option/interceptor types.

## License

Apache-2.0. See [LICENSE](LICENSE).
