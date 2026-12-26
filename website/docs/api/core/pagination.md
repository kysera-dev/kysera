---
title: Pagination
description: Pagination utilities API reference
---

# Pagination {#pagination}

Offset-based and cursor-based pagination utilities.

## paginate {#paginate}

Offset-based pagination for queries.

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### Count strategies {#count-strategies}

On large tables the `COUNT(*)` behind `total` can cost more than the page
fetch itself. The `count` option picks the strategy:

| Mode | Behavior |
| --- | --- |
| `'exact'` (default) | Runs `COUNT(*)`. Unchanged legacy behavior. |
| `'none'` | Skips counting entirely. `total`/`totalPages` are omitted; `hasNext` is derived by fetching `limit + 1` rows. |
| `'estimated'` | PostgreSQL only: reads the planner statistics (`pg_class.reltuples`) for the query's base table instead of counting. Falls back to `'exact'` on other dialects, for non-single-table FROMs, for never-analyzed tables (`reltuples = -1`), or if the estimate query fails. `hasNext` still comes from a `limit + 1` probe. |

When `count` is passed, the strategy that actually produced the result is
reported as `pagination.countMode` (an `'estimated'` request that fell back
reports `'exact'`).

:::caution{title="Estimated counts are whole-table statistics"}
`'estimated'` reflects the base table's row count as last seen by
ANALYZE/autovacuum — it ignores your `WHERE`/`JOIN` clauses and can be stale.
Use it for UI hints ("~12,400 results"), never for correctness-sensitive
logic. Note the statistics are table-wide, so under row-level security the
estimate is not scoped to the caller's visible rows.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### Example {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

Cursor-based pagination for efficient large dataset handling.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="Cursor Security"}
The `security` option enables HMAC signing and/or AES-256-GCM encryption for cursors to prevent tampering. See the [Cursor Security section in @kysera/core](/docs/api/core#cursor-security) for details.
:::

### Example {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Result {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## Cursor Format {#cursor-format}

Cursors are base64-encoded:

- **Single column:** `base64(column):base64(value)`
- **Multi-column:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Performance Comparison {#performance-comparison}

| Method | Time Complexity     | Use Case                            |
| ------ | ------------------- | ----------------------------------- |
| Offset | O(n) at high pages  | Small datasets, page numbers needed |
| Cursor | O(log n) with index | Large datasets, infinite scroll     |

### When to Use Offset {#when-to-use-offset}

- Need page numbers (e.g., "Page 3 of 10")
- Small to medium datasets (< 10,000 rows)
- Random page access needed

### When to Use Cursor {#when-to-use-cursor}

- Large datasets (> 10,000 rows)
- Infinite scroll UI
- Real-time data (inserts/deletes during pagination)
- Sequential access only

## Database Optimizations {#database-optimizations}

### Multi-Column Cursor Conditions {#multi-column-cursor-conditions}

Multi-column cursors generate compound comparison conditions — the same shape on every dialect:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Each ORDER BY column adds one OR branch: strict comparison on the current column, equality on all preceding columns. A matching composite index (below) keeps these lookups fast.

### Indexing {#indexing}

Create composite indexes for cursor pagination:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Simplified cursor pagination that uses `id` column in ascending order. A convenience wrapper around `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Internally calls `paginateCursor` with `orderBy: [{ column: 'id', direction: 'asc' }]`. The table must have an `id` column.

## Best Practices {#best-practices}

### 1. Always Include Tie-Breaker {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Create Appropriate Indexes {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Limit Maximum Page Size {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Database-Specific Behavior {#database-specific-behavior}

### Supported Databases {#supported-databases}

Kysera pagination supports PostgreSQL, MySQL, SQLite, and MSSQL. The dialect is usually auto-detected but can be explicitly specified.

### MSSQL-Specific Requirements {#mssql-specific-requirements}

MSSQL has specific requirements for offset pagination:

#### Offset Pagination {#offset-pagination}

MSSQL requires an `ORDER BY` clause when using offset pagination. Kysera uses the `OFFSET/FETCH NEXT` syntax:

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**Important:** If you attempt offset pagination on MSSQL without an `ORDER BY` clause, the query will fail.

#### Cursor Pagination {#cursor-pagination}

MSSQL cursor pagination uses the `TOP` clause for efficient queries:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL uses standard `LIMIT` syntax; multi-column cursors produce the same compound conditions as on other dialects:

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(The extra row — `LIMIT 21` for `limit: 20` — is fetched to compute `hasNext`, then dropped.)

### MySQL and SQLite {#mysql-and-sqlite}

MySQL and SQLite use standard `LIMIT/OFFSET` syntax:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Auto-Detection vs Explicit Dialect {#auto-detection-vs-explicit-dialect}

The dialect parameter is optional. Kysera typically auto-detects the database type from the Kysely instance, but you can override it:

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
