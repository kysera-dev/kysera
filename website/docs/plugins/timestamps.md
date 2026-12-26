---
title: Timestamps
description: Automatic timestamp management plugin for Kysera
---

# Timestamps Plugin {#timestamps-plugin}

Automatically manage `created_at` and `updated_at` timestamps on your entities. This is a **repository-level plugin**: it works by wrapping repository write methods via `extendRepository()` and has no query interceptor — writes made directly on the executor or through DAL queries are **not** timestamped.

## Installation {#installation}

```bash
npm install @kysera/timestamps
```

## Basic Usage {#basic-usage}

### With Repository Pattern {#with-repository-pattern}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

### Executor and DAL Writes Are NOT Timestamped {#executor-and-dal-writes-are-not-timestamped}

The plugin has no `interceptQuery` hook — it only extends repositories. An insert issued directly on the executor (or from a DAL query) passes through unchanged:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Route writes through a repository to get automatic timestamps:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

For executor/DAL writes, set the columns yourself or rely on database defaults (`DEFAULT CURRENT_TIMESTAMP`).

## Configuration {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Primary Key Column Support {#primary-key-column-support}

All methods that use ID-based filtering respect the `primaryKeyColumn` configuration option:

| Method            | Uses `primaryKeyColumn`? | Notes                       |
| ----------------- | ------------------------ | --------------------------- |
| `create()`        | N/A                      | No ID-based filtering       |
| `update()`        | N/A                      | No ID-based filtering       |
| `touch(id)`       | ✅ Yes                   | Uses configured primary key |
| `updateMany(ids)` | ✅ Yes                   | Uses configured primary key |
| `touchMany(ids)`  | ✅ Yes                   | Uses configured primary key |
| `createMany()`    | ✅ On MySQL/MSSQL        | Fallback fetches inserted rows by primary key |

:::tip{title="UUID Primary Keys"}
For tables with UUID or custom primary keys, configure `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Configuration Examples {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Added Methods {#added-methods}

Besides the methods below, the plugin transparently wraps the base repository's `create()`, `update()`, `bulkCreate()`, and `bulkUpdate()` methods (when present), so single-row and bulk writes all receive the same timestamp injection — no separate call needed.

### Date Range Queries {#date-range-queries}

| Method                           | Description                 |
| -------------------------------- | --------------------------- |
| `findCreatedAfter(date)`         | Records created after date  |
| `findCreatedBefore(date)`        | Records created before date |
| `findCreatedBetween(start, end)` | Records created in range    |
| `findUpdatedAfter(date)`         | Records updated after date  |

### Recent Records {#recent-records}

| Method                        | Description                         |
| ----------------------------- | ----------------------------------- |
| `findRecentlyCreated(limit?)` | Most recently created (default: 10) |
| `findRecentlyUpdated(limit?)` | Most recently updated (default: 10) |

### Batch Operations {#batch-operations}

| Method                   | Description                      | Returns |
| ------------------------ | -------------------------------- | ------- |
| `createMany(inputs)`     | Create with automatic timestamps | `T[]`   |
| `updateMany(ids, input)` | Update with automatic timestamps | `T[]`   |
| `touchMany(ids)`         | Update only timestamps           | `void`  |

### Utilities {#utilities}

| Method                              | Description             | Returns                             |
| ----------------------------------- | ----------------------- | ----------------------------------- |
| `touch(id)`                         | Update only updated_at  | `void`                              |
| `createWithoutTimestamps(input)`    | Create bypassing plugin | `T`                                 |
| `updateWithoutTimestamp(id, input)` | Update bypassing plugin | `T`                                 |
| `getTimestampColumns()`             | Get column names        | `{ createdAt: string; updatedAt: string }` |

## Usage Examples {#usage-examples}

### Recent Records {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Date Range Queries {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (Last Activity Tracking) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Batch Operations {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Bypassing Timestamps {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Database Compatibility {#database-compatibility}

The timestamps plugin handles database-specific differences in how records are returned after INSERT operations:

### RETURNING Clause Support {#returning-clause-support}

| Database   | RETURNING Support | Behavior                                       |
| ---------- | ----------------- | ---------------------------------------------- |
| PostgreSQL | ✅ Full support   | Single `INSERT ... RETURNING *`                |
| SQLite     | ✅ 3.35+          | Single `INSERT ... RETURNING *`                |
| MySQL      | ❌ Not supported  | Per-row insert-then-fetch fallback             |
| MSSQL      | ❌ Not used       | Per-row insert-then-fetch fallback (the plugin does not use the OUTPUT clause) |

### How the Fallback Works {#how-the-fallback-works}

On dialects without `RETURNING` support (MySQL, MSSQL), `createMany()` falls back to inserting rows **one at a time** and fetching each inserted row back by primary key:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Performance implications:**
- MySQL/MSSQL: `createMany()` issues 2 queries per row (insert + fetch) — 2N round trips for N rows
- PostgreSQL/SQLite: `createMany()` is a single bulk INSERT with `RETURNING`
- Consider using database defaults for timestamps in high-throughput MySQL/MSSQL scenarios

## Database Schema {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Performance {#performance}

The timestamps plugin adds minimal overhead:

| Operation                        | Overhead                                       |
| -------------------------------- | ---------------------------------------------- |
| create                           | +0.1ms                                         |
| update                           | +0.1ms                                         |
| findRecentlyCreated              | +0.2ms                                         |
| createMany (PostgreSQL/SQLite)   | Single bulk INSERT with RETURNING              |
| createMany (MySQL/MSSQL)         | 2 queries per row (insert + fetch by primary key) |

## Schema Validation (Optional) {#schema-validation-optional}

The plugin's configuration can be validated with Zod via the `/schema` subpath:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
The main `@kysera/timestamps` package works without Zod installed. Only import from `/schema` if you need runtime validation.
:::

## Best Practices {#best-practices}

### 1. Index Timestamp Columns {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Use for Activity Tracking {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Combine with Other Plugins {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## See Also {#see-also}

- [@kysera/timestamps API Reference](/docs/api/timestamps)
- [Audit Plugin Guide](/docs/plugins/audit)
