---
title: "Timestamps"
description: "Kysera 向けの自動タイムスタンプ管理プラグイン"
slug: "/ja/docs/plugins/timestamps"
locale: "ja"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Timestamps プラグイン {#timestamps-plugin}

エンティティの `created_at` および `updated_at` タイムスタンプを自動的に管理します。これは**リポジトリレベルのプラグイン**であり、`extendRepository()` を介してリポジトリの書き込みメソッドをラップすることで動作し、クエリインターセプターは持ちません。そのため、Executor 上で直接行われた書き込みや DAL クエリ経由の書き込みにはタイムスタンプが**付与されません**。

## インストール {#installation}

```bash
npm install @kysera/timestamps
```

## 基本的な使い方 {#basic-usage}

### リポジトリパターンとの併用 {#with-repository-pattern}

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

### Executor および DAL への書き込みにはタイムスタンプが付与されない {#executor-and-dal-writes-are-not-timestamped}

このプラグインには `interceptQuery` フックがなく、リポジトリのみを拡張します。Executor 上で直接発行された INSERT（または DAL クエリからの INSERT）は変更されずにそのまま実行されます。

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

自動タイムスタンプを適用するには、リポジトリ経由で書き込みを行ってください。

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Executor や DAL での書き込みでは、自分でカラムを設定するか、データベースのデフォルト値（`DEFAULT CURRENT_TIMESTAMP`）に任せてください。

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

### 主キーカラムのサポート {#primary-key-column-support}

ID ベースのフィルタリングを使用するすべてのメソッドは、`primaryKeyColumn` 設定オプションを尊重します。

| メソッド            | `primaryKeyColumn` を使用するか | 備考                       |
| ----------------- | ------------------------ | --------------------------- |
| `create()`        | 対象外                      | ID ベースのフィルタリングなし       |
| `update()`        | 対象外                      | ID ベースのフィルタリングなし       |
| `touch(id)`       | ✅ はい                   | 設定された主キーを使用 |
| `updateMany(ids)` | ✅ はい                   | 設定された主キーを使用 |
| `touchMany(ids)`  | ✅ はい                   | 設定された主キーを使用 |
| `createMany()`    | ✅ MySQL/MSSQL の場合        | フォールバックで挿入された行を主キーで取得 |

:::tip{title="UUID 主キー"}
UUID やカスタムの主キーを持つテーブルでは、`primaryKeyColumn` を設定してください。

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### 設定例 {#configuration-examples}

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

## 追加されるメソッド {#added-methods}

以下のメソッドに加えて、このプラグインはベースリポジトリの `create()`、`update()`、`bulkCreate()`、および `bulkUpdate()` メソッド（存在する場合）を透過的にラップするため、単一行の書き込みと一括書き込みのすべてに同じタイムスタンプ注入が適用され、個別の呼び出しは不要です。

### 日付範囲クエリ {#date-range-queries}

| メソッド                           | 説明                 |
| -------------------------------- | --------------------------- |
| `findCreatedAfter(date)`         | 指定日時より後に作成されたレコード  |
| `findCreatedBefore(date)`        | 指定日時より前に作成されたレコード |
| `findCreatedBetween(start, end)` | 指定範囲内に作成されたレコード    |
| `findUpdatedAfter(date)`         | 指定日時より後に更新されたレコード  |

### 最近のレコード {#recent-records}

| メソッド                        | 説明                         |
| ----------------------------- | ----------------------------------- |
| `findRecentlyCreated(limit?)` | 最も最近作成されたレコード（デフォルト: 10） |
| `findRecentlyUpdated(limit?)` | 最も最近更新されたレコード（デフォルト: 10） |

### バッチ操作 {#batch-operations}

| メソッド                   | 説明                      | 戻り値 |
| ------------------------ | -------------------------------- | ------- |
| `createMany(inputs)`     | 自動タイムスタンプ付きで作成 | `T[]`   |
| `updateMany(ids, input)` | 自動タイムスタンプ付きで更新 | `T[]`   |
| `touchMany(ids)`         | タイムスタンプのみを更新           | `void`  |

### ユーティリティ {#utilities}

| メソッド                              | 説明             | 戻り値                             |
| ----------------------------------- | ----------------------- | ----------------------------------- |
| `touch(id)`                         | `updated_at` のみを更新  | `void`                              |
| `createWithoutTimestamps(input)`    | プラグインをバイパスして作成 | `T`                                 |
| `updateWithoutTimestamp(id, input)` | プラグインをバイパスして更新 | `T`                                 |
| `getTimestampColumns()`             | カラム名を取得        | `{ createdAt: string; updatedAt: string }` |

## 使用例 {#usage-examples}

### 最近のレコード {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### 日付範囲クエリ {#date-range-queries-1}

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

### Touch（最終アクティビティの追跡） {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### バッチ操作 {#batch-operations-1}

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

### タイムスタンプのバイパス {#bypassing-timestamps}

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

## データベースの互換性 {#database-compatibility}

Timestamps プラグインは、INSERT 操作後にレコードを返す方法におけるデータベース固有の違いを処理します。

### RETURNING 句のサポート {#returning-clause-support}

| データベース   | RETURNING サポート | 動作                                       |
| ---------- | ----------------- | ---------------------------------------------- |
| PostgreSQL | ✅ 完全サポート   | 単一の `INSERT ... RETURNING *`                |
| SQLite     | ✅ 3.35+          | 単一の `INSERT ... RETURNING *`                |
| MySQL      | ❌ 非サポート  | 行ごとの挿入後取得フォールバック             |
| MSSQL      | ❌ 未使用       | 行ごとの挿入後取得フォールバック（プラグインは OUTPUT 句を使用しません） |

### フォールバックの仕組み {#how-the-fallback-works}

`RETURNING` をサポートしていない方言（MySQL、MSSQL）では、`createMany()` は**1 行ずつ**挿入し、挿入された各行を主キーで再取得する処理にフォールバックします。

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

**パフォーマンスへの影響:**
- MySQL/MSSQL: `createMany()` は 1 行あたり 2 つのクエリ（挿入 + 取得）を発行するため、N 行に対して 2N 回のラウンドトリップが発生します
- PostgreSQL/SQLite: `createMany()` は `RETURNING` を伴う単一の一括 INSERT になります
- 高スループットが求められる MySQL/MSSQL シナリオでは、タイムスタンプにデータベースのデフォルト値を使用することを検討してください

## データベーススキーマ {#database-schema}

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

## パフォーマンス {#performance}

Timestamps プラグインによるオーバーヘッドは最小限です。

| 操作                        | オーバーヘッド                                       |
| -------------------------------- | ---------------------------------------------- |
| create                           | +0.1ms                                         |
| update                           | +0.1ms                                         |
| findRecentlyCreated              | +0.2ms                                         |
| createMany (PostgreSQL/SQLite)   | RETURNING 付き単一の一括 INSERT              |
| createMany (MySQL/MSSQL)         | 1 行あたり 2 クエリ（挿入 + 主キーによる取得） |

## スキーマ検証（オプション） {#schema-validation-optional}

プラグインの設定は、`/schema` サブパス経由で Zod を使って検証できます。

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
メインの `@kysera/timestamps` パッケージは Zod をインストールしなくても動作します。ランタイム検証が必要な場合のみ `/schema` からインポートしてください。
:::

## ベストプラクティス {#best-practices}

### 1. タイムスタンプカラムにインデックスを作成する {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. アクティビティ追跡に活用する {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. 他のプラグインと組み合わせる {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## 関連項目 {#see-also}

- [@kysera/timestamps API リファレンス](/ja/docs/api/timestamps)
- [Audit プラグインガイド](/ja/docs/plugins/audit)
