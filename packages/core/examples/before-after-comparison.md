# Collecting query and connection metrics

A plain Kysely instance has no query history. The debug wrapper records completed queries in memory. The infrastructure package summarizes that buffer and can include a snapshot of the same connection pool.

The [PostgreSQL example](./metrics-usage.ts) runs a single read-only query. It needs no application tables. Use an independent TypeScript project configured for the [Omnitron registry](../../../README.md#registry-and-installation).

```sh
pnpm add @kysera/debug @kysera/infra kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/node @types/pg@^8.23.1 tsx
# Copy metrics-usage.ts into this project and set DATABASE_URL in the environment.
pnpm exec tsx metrics-usage.ts
```

## Before collecting queries

`getMetrics(db)` throws when the instance lacks a metrics buffer. If you accept either a plain or an instrumented instance, check `hasDatabaseMetrics(db)` first. With a newly wrapped instance, the snapshot is valid and `queries` is absent until the first sample arrives.

## After collecting queries

```typescript
import { withDebug } from '@kysera/debug'
import { createMetricsPool, getMetrics } from '@kysera/infra'

// db uses this PostgreSQL pool.
const monitored = withDebug(db, { logQuery: false, maxMetrics: 100 })
await monitored.selectNoFrom(eb => eb.val(1).as('ping')).execute()

const snapshot = getMetrics(monitored, { pool: createMetricsPool(pool) })
console.log(snapshot.queries?.total, snapshot.connections?.active)
monitored.clearMetrics()
```

- `monitored.getMetrics()` returns the individual samples. They can contain SQL and parameters even when logging is disabled. Prefer aggregate values for reporting.
- `getMetrics(monitored, options)` is synchronous. Reading the snapshot does not issue another query or clear the buffer. The optional `period` string labels the report. It does not filter by time.
- `queries` includes total, average, minimum, maximum, p95, p99 and slow count. Durations are in milliseconds. A small sample cannot establish representative latency percentiles.
- `connections` is present only when a metrics pool is supplied. For the configured pool capacity, consult your driver options. The current aggregator assigns the observed total to `connections.max`.
- `clearMetrics()` clears the wrapper's sample buffer. Close the underlying Kysely instance at shutdown.

See [debug options](../../debug/README.md) and [infrastructure metrics](../../infra/README.md).
