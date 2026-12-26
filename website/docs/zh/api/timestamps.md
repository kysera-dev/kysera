---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "自动时间戳插件 API 参考"
slug: "/zh/docs/api/timestamps"
locale: "zh"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Kysera 的自动时间戳管理插件——自动管理实体上的 `created_at` 和 `updated_at` 时间戳。

## 安装 {#installation}

```bash
npm install @kysera/timestamps
```

## 概览 {#overview}

| 指标 | 值 |
| --- | --- |
| **包体积** | ~4 KB（压缩后） |
| **依赖** | @kysera/core |
| **对等依赖（Peer Dependencies）** | @kysera/executor, kysely >=0.29.0, @kysera/repository（可选）, zod（可选） |

## 导出 {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

创建一个时间戳插件实例。

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### 配置示例 {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Repository 方法 {#repository-methods}

当 Repository 通过 timestamps 插件扩展后，会新增以下方法：

### TimestampMethods 接口 {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### 日期范围查询 {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

查找在指定日期之后创建的记录。

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**参数：**

- `date` - Date 对象或 ISO 字符串

**示例：**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

查找在指定日期之前创建的记录。

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**示例：**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

查找在指定日期范围内创建的记录。

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**示例：**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

查找在指定日期之后更新的记录。

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**示例：**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### 最近记录 {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

获取最近创建的记录。

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**参数：**

- `limit` - 最大记录数（默认：10）

**示例：**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

获取最近更新的记录。

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**示例：**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### 批量操作 {#batch-operations}

:::info{title="bulkCreate / bulkUpdate 同样会被包装"}
当基础 Repository 提供 `bulkCreate()` 和 `bulkUpdate()` 时，插件也会重写它们——批量写入会获得与单行操作相同的时间戳，无需额外调用。
:::

#### createMany {#createmany}

创建多条记录并自动设置时间戳。

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**示例：**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

更新多条记录并自动设置 updated_at。使用配置的 `primaryKeyColumn` 构建 WHERE 子句。

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**返回值：** 更新后的记录数组。

**示例：**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

仅更新多条记录的时间戳。使用配置的 `primaryKeyColumn` 构建 WHERE 子句。

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**示例：**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### 工具方法 {#utilities}

#### touch {#touch}

仅更新某条记录的 `updated_at` 时间戳。使用配置的 `primaryKeyColumn` 构建 WHERE 子句。

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**参数：**

- `id` - 记录的主键（数值）

**返回值：** void（原地更新记录）

**示例：**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

创建记录并跳过自动时间戳设置。

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**示例：**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

更新记录而不修改 `updated_at`。

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**示例：**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

获取已配置的列名。

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**示例：**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## 自动设置时间戳 {#automatic-timestamp-setting}

### 创建时 {#on-create}

插件在插入记录时会自动设置 `created_at`：

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### 更新时 {#on-update}

插件在更新记录时会自动设置 `updated_at`：

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## 工作原理 {#how-it-works}

该插件**没有查询拦截器**——它完全通过 `extendRepository()` 钩子工作。创建 Repository 时，插件会重写其写入方法，从而在原方法执行前将时间戳注入输入数据：

- `create()`、`createMany()` 和 `bulkCreate()` 会设置 `created_at`（当 `setUpdatedAtOnInsert` 为 true 时也会设置 `updated_at`）
- `update()`、`updateMany()` 和 `bulkUpdate()` 会设置 `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

由于插件包装的是 Repository 方法而非拦截查询，直接通过执行器或 DAL（`executor.insertInto(...)`、原生 Kysely 查询）执行的写入**不会**自动添加时间戳——仅 Repository 方法支持。

## 配合插件容器使用 {#usage-with-plugin-container}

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

## 数据库 Schema {#database-schema}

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

## TypeScript 类型 {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### 数据库 Schema 类型 {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## 性能 {#performance}

timestamps 插件引入的开销极低：

| 操作 | 开销 |
| --- | --- |
| create | +0.1ms |
| update | +0.1ms |
| findRecentlyCreated | +0.2ms |
| createMany | PostgreSQL/SQLite 上为单次批量 INSERT；MySQL/MSSQL 上回退为逐行处理 |

`createMany()` 在 PostgreSQL 和 SQLite 上只执行一次批量 `INSERT ... RETURNING`。由于 MySQL 和 MSSQL 不支持 `RETURNING`，它会回退为逐行插入并按主键回查每条记录——即每条记录两次查询，因此开销随数量呈线性增长。

## 主键列支持 {#primary-key-column-support}

所有基于 ID 的方法都会使用 `primaryKeyColumn` 选项：

| 方法 | 是否遵循 `primaryKeyColumn`？ |
| --- | --- |
| `create()` | 不适用 |
| `update()` | 不适用 |
| `touch(id)` | ✅ 是 |
| `updateMany(ids)` | ✅ 是 |
| `touchMany(ids)` | ✅ 是 |
| `createMany()` | ✅ 是（用于 MySQL 回退） |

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

### 4. 排除系统表 {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Schema 校验（可选） {#schema-validation-optional}

timestamps 插件提供可选的 Zod Schema 用于配置校验。这对于 CLI 工具、配置文件解析和运行时校验非常有用。

:::info{title="独立导出"}
Schema 从 `@kysera/timestamps/schema` 导出，以保持 Zod 作为可选依赖。主导出 `@kysera/timestamps` 无需安装 Zod 即可使用。
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

用于校验 `TimestampsOptions` 配置的 Zod Schema。

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Schema 字段 {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### 类型推断 {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## 另请参阅 {#see-also}

- [Timestamps 插件指南](/zh/docs/plugins/timestamps)
- [@kysera/repository](/zh/docs/api/repository)
- [@kysera/soft-delete](/zh/docs/api/soft-delete)
