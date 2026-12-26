---
title: "時間戳記"
description: "Kysera 的自動時間戳記管理外掛"
slug: "/zh-tw/docs/plugins/timestamps"
locale: "zh-tw"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# 時間戳記外掛 {#timestamps-plugin}

自動管理實體上的 `created_at` 與 `updated_at` 時間戳記。這是一個**儲存庫（repository）層級的外掛**：它透過 `extendRepository()` 包裝儲存庫的寫入方法來運作，沒有查詢攔截器——直接對執行器（executor）或透過 DAL 查詢執行的寫入**不會**自動加上時間戳記。

## 安裝 {#installation}

```bash
npm install @kysera/timestamps
```

## 基本用法 {#basic-usage}

### 搭配 Repository 模式 {#with-repository-pattern}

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

### 執行器與 DAL 的寫入不會自動加上時間戳記 {#executor-and-dal-writes-are-not-timestamped}

此外掛沒有 `interceptQuery` 掛鉤——它僅擴充儲存庫。直接對執行器（或透過 DAL 查詢）發出的插入操作會原封不動地通過：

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

請將寫入操作路由至儲存庫以取得自動時間戳記：

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

對於執行器/DAL 的寫入操作，請自行設定欄位，或依賴資料庫預設值（`DEFAULT CURRENT_TIMESTAMP`）。

## 設定 {#configuration}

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

### 主鍵欄位支援 {#primary-key-column-support}

所有使用基於 ID 篩選的方法都會遵循 `primaryKeyColumn` 設定選項：

| 方法              | 是否使用 `primaryKeyColumn`？ | 備註                                         |
| ----------------- | ----------------------------- | -------------------------------------------- |
| `create()`        | 不適用                        | 無基於 ID 的篩選                             |
| `update()`        | 不適用                        | 無基於 ID 的篩選                             |
| `touch(id)`       | ✅ 是                         | 使用設定的主鍵                               |
| `updateMany(ids)` | ✅ 是                         | 使用設定的主鍵                               |
| `touchMany(ids)`  | ✅ 是                         | 使用設定的主鍵                               |
| `createMany()`    | ✅ 於 MySQL/MSSQL             | 備援機制會依據主鍵擷取已插入的資料列         |

:::tip{title="UUID 主鍵"}
對於使用 UUID 或自訂主鍵的資料表，請設定 `primaryKeyColumn`：

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### 設定範例 {#configuration-examples}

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

## 新增的方法 {#added-methods}

除了以下方法外，外掛還會透明地包裝基礎儲存庫的 `create()`、`update()`、`bulkCreate()` 與 `bulkUpdate()` 方法（若存在），因此單筆與批次寫入都會套用相同的時間戳記注入——無需額外呼叫。

### 日期範圍查詢 {#date-range-queries}

| 方法                             | 說明                       |
| -------------------------------- | -------------------------- |
| `findCreatedAfter(date)`         | 在指定日期之後建立的記錄   |
| `findCreatedBefore(date)`        | 在指定日期之前建立的記錄   |
| `findCreatedBetween(start, end)` | 在指定範圍內建立的記錄     |
| `findUpdatedAfter(date)`         | 在指定日期之後更新的記錄   |

### 最新記錄 {#recent-records}

| 方法                          | 說明                             |
| ----------------------------- | -------------------------------- |
| `findRecentlyCreated(limit?)` | 最近建立的記錄（預設：10）       |
| `findRecentlyUpdated(limit?)` | 最近更新的記錄（預設：10）       |

### 批次操作 {#batch-operations}

| 方法                     | 說明                       | 回傳值 |
| ------------------------ | -------------------------- | ------ |
| `createMany(inputs)`     | 建立並自動加上時間戳記     | `T[]`  |
| `updateMany(ids, input)` | 更新並自動加上時間戳記     | `T[]`  |
| `touchMany(ids)`         | 僅更新時間戳記             | `void` |

### 公用程式 {#utilities}

| 方法                                | 說明                   | 回傳值                                     |
| ----------------------------------- | ---------------------- | ------------------------------------------ |
| `touch(id)`                         | 僅更新 `updated_at`    | `void`                                     |
| `createWithoutTimestamps(input)`    | 略過外掛直接建立       | `T`                                        |
| `updateWithoutTimestamp(id, input)` | 略過外掛直接更新       | `T`                                        |
| `getTimestampColumns()`             | 取得欄位名稱           | `{ createdAt: string; updatedAt: string }` |

## 使用範例 {#usage-examples}

### 最新記錄 {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### 日期範圍查詢 {#date-range-queries-1}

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

### Touch（最近活動追蹤） {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### 批次操作 {#batch-operations-1}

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

### 略過時間戳記 {#bypassing-timestamps}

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

## 資料庫相容性 {#database-compatibility}

時間戳記外掛會處理不同資料庫在 INSERT 操作後回傳記錄方式的差異：

### RETURNING 子句支援 {#returning-clause-support}

| 資料庫     | RETURNING 支援    | 行為                                                     |
| ---------- | ----------------- | -------------------------------------------------------- |
| PostgreSQL | ✅ 完整支援       | 單一 `INSERT ... RETURNING *`                            |
| SQLite     | ✅ 3.35+          | 單一 `INSERT ... RETURNING *`                            |
| MySQL      | ❌ 不支援         | 逐列插入後再擷取的備援機制                               |
| MSSQL      | ❌ 未使用         | 逐列插入後再擷取的備援機制（此外掛不使用 OUTPUT 子句）   |

### 備援機制運作方式 {#how-the-fallback-works}

在不支援 `RETURNING` 的方言（MySQL、MSSQL）上，`createMany()` 會退回為**逐一**插入資料列，並依主鍵擷取每一筆已插入的資料列：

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

**效能影響：**
- MySQL/MSSQL：`createMany()` 會對每一列發出 2 個查詢（插入 + 擷取）——N 列共需 2N 次往返
- PostgreSQL/SQLite：`createMany()` 是搭配 `RETURNING` 的單一大量 INSERT
- 在高吞吐量的 MySQL/MSSQL 情境下，建議考慮使用資料庫預設值來處理時間戳記

## 資料庫結構描述 {#database-schema}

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

## 效能 {#performance}

時間戳記外掛只會增加極少的額外負荷：

| 操作                           | 額外負荷                                   |
| ------------------------------ | ------------------------------------------ |
| create                         | +0.1ms                                     |
| update                         | +0.1ms                                     |
| findRecentlyCreated            | +0.2ms                                     |
| createMany (PostgreSQL/SQLite) | 搭配 RETURNING 的單一大量 INSERT           |
| createMany (MySQL/MSSQL)       | 每一列 2 個查詢（插入 + 依主鍵擷取）       |

## 結構描述驗證（選用） {#schema-validation-optional}

外掛的設定可透過 `/schema` 子路徑使用 Zod 進行驗證：

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
即使未安裝 Zod，主要的 `@kysera/timestamps` 套件仍可正常運作。僅在需要執行期驗證時才從 `/schema` 匯入。
:::

## 最佳實務 {#best-practices}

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

### 3. 與其他外掛結合使用 {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## 另請參閱 {#see-also}

- [@kysera/timestamps API 參考](/zh-tw/docs/api/timestamps)
- [Audit 外掛指南](/zh-tw/docs/plugins/audit)
