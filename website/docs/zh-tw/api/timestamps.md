---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "自動時間戳記外掛程式 API 參考文件"
slug: "/zh-tw/docs/api/timestamps"
locale: "zh-tw"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Kysera 的自動時間戳記管理外掛程式 —— 自動管理實體上的 `created_at` 與 `updated_at` 時間戳記。

## 安裝 {#installation}

```bash
npm install @kysera/timestamps
```

## 概覽 {#overview}

| 指標                  | 值                                                                                |
| --------------------- | --------------------------------------------------------------------------------- |
| **Bundle 大小**       | ~4 KB（已壓縮）                                                                   |
| **相依套件**          | @kysera/core                                                                      |
| **同級相依套件**      | @kysera/executor, kysely >=0.29.0, @kysera/repository (選用), zod (選用)          |

## 匯出 {#exports}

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

建立時間戳記外掛程式執行個體。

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

### 設定範例 {#configuration-examples}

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

當 Repository 被時間戳記外掛程式擴充時，會新增以下方法：

### TimestampMethods 介面 {#timestampmethods-interface}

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

### 日期範圍查詢 {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

查詢在指定日期之後建立的記錄。

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**參數：**

- `date` - Date 物件或 ISO 字串

**範例：**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

查詢在指定日期之前建立的記錄。

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**範例：**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

查詢在指定日期範圍內建立的記錄。

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**範例：**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

查詢在指定日期之後更新的記錄。

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**範例：**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### 最近記錄 {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

取得最近建立的記錄。

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**參數：**

- `limit` - 最大記錄筆數（預設：10）

**範例：**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

取得最近更新的記錄。

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**範例：**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### 批次操作 {#batch-operations}

:::info{title="bulkCreate 與 bulkUpdate 也會被包裝"}
當基礎 Repository 提供 `bulkCreate()` 與 `bulkUpdate()` 時，外掛程式也會覆寫它們 —— 批次寫入會獲得與單筆資料列操作相同的時間戳記，無需額外呼叫。
:::

#### createMany {#createmany}

建立多筆記錄並自動加上時間戳記。

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**範例：**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

更新多筆記錄並自動設定 `updated_at`。WHERE 子句會使用設定的 `primaryKeyColumn`。

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**回傳值：** 已更新記錄的陣列。

**範例：**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

僅更新多筆記錄的時間戳記。WHERE 子句會使用設定的 `primaryKeyColumn`。

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**範例：**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### 公用方法 {#utilities}

#### touch {#touch}

僅更新單筆記錄的 `updated_at` 時間戳記。WHERE 子句會使用設定的 `primaryKeyColumn`。

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**參數：**

- `id` - 記錄的主鍵（數值）

**回傳值：** void（直接更新該筆記錄）

**範例：**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

略過自動時間戳記設定來建立記錄。

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**範例：**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

在不變更 `updated_at` 的情況下更新記錄。

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**範例：**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

取得設定的欄位名稱。

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**範例：**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## 自動設定時間戳記 {#automatic-timestamp-setting}

### 建立時 {#on-create}

外掛程式會在插入記錄時自動設定 `created_at`：

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### 更新時 {#on-update}

外掛程式會在更新記錄時自動設定 `updated_at`：

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## 運作原理 {#how-it-works}

此外掛程式**沒有查詢攔截器（query interceptor）** —— 它完全透過 `extendRepository()` 勾點運作。建立 Repository 時，外掛程式會覆寫其寫入方法，以便在執行原始方法之前將時間戳記注入輸入資料中：

- `create()`、`createMany()` 與 `bulkCreate()` 會設定 `created_at`（且當 `setUpdatedAtOnInsert` 為 true 時會一併設定 `updated_at`）
- `update()`、`updateMany()` 與 `bulkUpdate()` 會設定 `updated_at`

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

由於外掛程式包裝的是 Repository 方法而非攔截查詢，因此直接透過執行器或 DAL（`executor.insertInto(...)`、原始 Kysely 查詢）進行的寫入**不會**加上時間戳記 —— 只有透過 Repository 方法執行的寫入才會生效。

## 搭配外掛程式容器使用 {#usage-with-plugin-container}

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

## 資料庫結構 {#database-schema}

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

## TypeScript 型別 {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### 資料庫結構型別 {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## 效能 {#performance}

時間戳記外掛程式僅會增加極小的額外開銷：

| 操作                | 額外開銷                                                                |
| ------------------- | ----------------------------------------------------------------------- |
| create              | +0.1ms                                                                  |
| update              | +0.1ms                                                                  |
| findRecentlyCreated | +0.2ms                                                                  |
| createMany          | PostgreSQL/SQLite 上為單次批次 INSERT；MySQL/MSSQL 上則回退為逐列處理   |

`createMany()` 在 PostgreSQL 與 SQLite 上會發出單次批次 `INSERT ... RETURNING`。由於 MySQL 與 MSSQL 不支援 `RETURNING`，因此會回退為逐列插入並依主鍵取回每筆記錄 —— 每筆記錄需要兩次查詢，因此成本會隨數量呈線性成長。

## 主鍵欄位支援 {#primary-key-column-support}

所有以 ID 為基礎的方法都會使用 `primaryKeyColumn` 選項：

| 方法              | 是否遵循 `primaryKeyColumn`？ |
| ----------------- | ----------------------------- |
| `create()`        | 不適用                        |
| `update()`        | 不適用                        |
| `touch(id)`       | ✅ 是                         |
| `updateMany(ids)` | ✅ 是                         |
| `touchMany(ids)`  | ✅ 是                         |
| `createMany()`    | ✅ 是（用於 MySQL 回退處理）  |

## 最佳實踐 {#best-practices}

### 1. 為時間戳記欄位建立索引 {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. 用於活動追蹤 {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. 與其他外掛程式搭配使用 {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. 排除系統資料表 {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## 結構驗證（選用） {#schema-validation-optional}

時間戳記外掛程式提供選用的 Zod schema 進行設定驗證。這對於 CLI 工具、設定檔解析與執行期驗證非常實用。

:::info{title="獨立匯出"}
Schema 是從 `@kysera/timestamps/schema` 匯出，以將 Zod 保持為選用相依套件。即使未安裝 Zod，主要的 `@kysera/timestamps` 匯出仍可正常運作。
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

用於驗證 `TimestampsOptions` 設定的 Zod schema。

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

### Schema 欄位 {#schema-fields}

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

### 型別推斷 {#type-inference}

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

## 延伸閱讀 {#see-also}

- [時間戳記外掛程式指南](/zh-tw/docs/plugins/timestamps)
- [@kysera/repository](/zh-tw/docs/api/repository)
- [@kysera/soft-delete](/zh-tw/docs/api/soft-delete)
