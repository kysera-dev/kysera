---
title: "Timestamps"
description: "Kysera 的自动时间戳管理插件"
slug: "/zh/docs/plugins/timestamps"
locale: "zh"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Timestamps 插件 {#timestamps-plugin}

自动管理实体的 `created_at` 和 `updated_at` 时间戳。这是一个**仓储层（Repository）级插件**：它通过 `extendRepository()` 包装仓储写入方法来工作，没有查询拦截器——直接在执行器（executor）上或通过 DAL 查询执行的写入操作**不会**自动添加时间戳。

## 安装 {#installation}

```bash
npm install @kysera/timestamps
```

## 基本用法 {#basic-usage}

### 配合仓储模式使用 {#with-repository-pattern}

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

### 执行器和 DAL 的写入操作不会自动添加时间戳 {#executor-and-dal-writes-are-not-timestamped}

该插件没有 `interceptQuery` 钩子——它仅扩展仓储。直接在执行器上（或通过 DAL 查询）发起的插入操作会原样透传：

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

通过仓储路由写入操作即可获得自动时间戳：

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

对于执行器/DAL 的写入操作，请自行设置这些列，或依赖数据库默认值（`DEFAULT CURRENT_TIMESTAMP`）。

## 配置 {#configuration}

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

### 主键列支持 {#primary-key-column-support}

所有使用基于 ID 过滤的方法都会遵循 `primaryKeyColumn` 配置选项：

| 方法 | 是否使用 `primaryKeyColumn`？ | 说明 |
| --- | --- | --- |
| `create()` | 不适用 | 无基于 ID 的过滤 |
| `update()` | 不适用 | 无基于 ID 的过滤 |
| `touch(id)` | ✅ 是 | 使用配置的主键 |
| `updateMany(ids)` | ✅ 是 | 使用配置的主键 |
| `touchMany(ids)` | ✅ 是 | 使用配置的主键 |
| `createMany()` | ✅ 仅限 MySQL/MSSQL | 回退方案会按主键查询已插入的行 |

:::tip{title="UUID 主键"}
对于使用 UUID 或自定义主键的表，请配置 `primaryKeyColumn`：

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### 配置示例 {#configuration-examples}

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

## 新增方法 {#added-methods}

除了以下方法外，该插件还会透明地包装基础仓储的 `create()`、`update()`、`bulkCreate()` 和 `bulkUpdate()` 方法（如果存在），因此单行写入和批量写入都会获得相同的时间戳注入——无需单独调用。

### 日期范围查询 {#date-range-queries}

| 方法 | 描述 |
| --- | --- |
| `findCreatedAfter(date)` | 在指定日期之后创建的记录 |
| `findCreatedBefore(date)` | 在指定日期之前创建的记录 |
| `findCreatedBetween(start, end)` | 在指定时间范围内创建的记录 |
| `findUpdatedAfter(date)` | 在指定日期之后更新的记录 |

### 最近记录 {#recent-records}

| 方法 | 描述 |
| --- | --- |
| `findRecentlyCreated(limit?)` | 最近创建的记录（默认：10） |
| `findRecentlyUpdated(limit?)` | 最近更新的记录（默认：10） |

### 批量操作 {#batch-operations}

| 方法 | 描述 | 返回值 |
| --- | --- | --- |
| `createMany(inputs)` | 带有自动时间戳的批量创建 | `T[]` |
| `updateMany(ids, input)` | 带有自动时间戳的批量更新 | `T[]` |
| `touchMany(ids)` | 仅更新时间戳 | `void` |

### 工具方法 {#utilities}

| 方法 | 描述 | 返回值 |
| --- | --- | --- |
| `touch(id)` | 仅更新 `updated_at` | `void` |
| `createWithoutTimestamps(input)` | 绕过插件创建记录 | `T` |
| `updateWithoutTimestamp(id, input)` | 绕过插件更新记录 | `T` |
| `getTimestampColumns()` | 获取列名 | `{ createdAt: string; updatedAt: string }` |

## 使用示例 {#usage-examples}

### 最近记录 {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### 日期范围查询 {#date-range-queries-1}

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

### Touch（最近活动追踪） {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### 批量操作 {#batch-operations-1}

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

### 绕过时间戳 {#bypassing-timestamps}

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

## 数据库兼容性 {#database-compatibility}

Timestamps 插件会处理不同数据库在 INSERT 操作后返回记录方式的差异：

### RETURNING 子句支持 {#returning-clause-support}

| 数据库 | RETURNING 支持 | 行为 |
| --- | --- | --- |
| PostgreSQL | ✅ 完全支持 | 单条 `INSERT ... RETURNING *` |
| SQLite | ✅ 3.35+ | 单条 `INSERT ... RETURNING *` |
| MySQL | ❌ 不支持 | 逐行执行“先插入再查询”回退方案 |
| MSSQL | ❌ 未使用 | 逐行执行“先插入再查询”回退方案（插件不使用 OUTPUT 子句） |

### 回退方案的工作原理 {#how-the-fallback-works}

在不支持 `RETURNING` 的方言（MySQL、MSSQL）上，`createMany()` 会回退为**逐行**插入数据，并按主键逐条查回已插入的行：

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

**性能影响：**
- MySQL/MSSQL：`createMany()` 每行会发出 2 条查询（插入 + 查询）——对于 N 行数据需要 2N 次网络往返
- PostgreSQL/SQLite：`createMany()` 是单条带有 `RETURNING` 的批量 INSERT
- 在高吞吐量的 MySQL/MSSQL 场景中，建议考虑使用数据库默认值来设置时间戳

## 数据库模式 {#database-schema}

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

## 性能 {#performance}

Timestamps 插件带来的开销极小：

| 操作 | 开销 |
| --- | --- |
| create | +0.1ms |
| update | +0.1ms |
| findRecentlyCreated | +0.2ms |
| createMany (PostgreSQL/SQLite) | 单条带有 RETURNING 的批量 INSERT |
| createMany (MySQL/MSSQL) | 每行 2 条查询（插入 + 按主键查询） |

## Schema 校验（可选） {#schema-validation-optional}

可以通过 `/schema` 子路径使用 Zod 校验插件的配置：

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
主包 `@kysera/timestamps` 无需安装 Zod 即可正常工作。仅在需要运行时校验时才从 `/schema` 导入。
:::

## 最佳实践 {#best-practices}

### 1. 为时间戳列建立索引 {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. 用于活动追踪 {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. 与其他插件组合使用 {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## 另请参阅 {#see-also}

- [@kysera/timestamps API 参考](/zh/docs/api/timestamps)
- [Audit 插件指南](/zh/docs/plugins/audit)
