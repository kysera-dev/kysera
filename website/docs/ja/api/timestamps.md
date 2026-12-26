---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "自動タイムスタンププラグイン API リファレンス"
slug: "/ja/docs/api/timestamps"
locale: "ja"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Kysera 向けの自動タイムスタンプ管理プラグインです。エンティティの `created_at` および `updated_at` タイムスタンプを自動的に管理します。

## インストール {#installation}

```bash
npm install @kysera/timestamps
```

## 概要 {#overview}

| 項目                  | 値                                                                               |
| --------------------- | -------------------------------------------------------------------------------- |
| **バンドルサイズ**    | 約 4 KB（minify 後）                                                             |
| **依存関係**          | @kysera/core                                                                     |
| **ピア依存関係**      | @kysera/executor, kysely >=0.29.0, @kysera/repository (オプション), zod (オプション) |

## エクスポート {#exports}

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

timestamps プラグインのインスタンスを作成します。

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

### 設定例 {#configuration-examples}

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

## リポジトリメソッド {#repository-methods}

timestamps プラグインでリポジトリを拡張すると、以下のメソッドが追加されます。

### TimestampMethods インターフェース {#timestampmethods-interface}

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

### 日付範囲クエリ {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

指定した日時より後に作成されたレコードを検索します。

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**パラメータ:**

- `date` - `Date` オブジェクトまたは ISO 文字列

**例:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

指定した日時より前に作成されたレコードを検索します。

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**例:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

指定した期間内に作成されたレコードを検索します。

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**例:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

指定した日時より後に更新されたレコードを検索します。

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**例:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### 最近のレコード {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

直近で作成されたレコードを取得します。

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**パラメータ:**

- `limit` - 最大取得件数（デフォルト: 10）

**例:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

直近で更新されたレコードを取得します。

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**例:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### バッチ操作 {#batch-operations}

:::info{title="bulkCreate / bulkUpdate もラップされます"}
ベースリポジトリが `bulkCreate()` および `bulkUpdate()` を提供している場合、プラグインはそれらもオーバーライドします。そのため、追加の呼び出しなしで、一括書き込みにも単一行操作と同じタイムスタンプが設定されます。
:::

#### createMany {#createmany}

自動タイムスタンプ付きで複数のレコードを作成します。

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**例:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

自動更新された `updated_at` とともに複数のレコードを更新します。WHERE 句には設定された `primaryKeyColumn` が使用されます。

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**戻り値:** 更新されたレコードの配列。

**例:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

複数のレコードのタイムスタンプのみを更新します。WHERE 句には設定された `primaryKeyColumn` が使用されます。

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**例:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### ユーティリティ {#utilities}

#### touch {#touch}

指定したレコードの `updated_at` タイムスタンプのみを更新します。WHERE 句には設定された `primaryKeyColumn` が使用されます。

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**パラメータ:**

- `id` - レコードの主キー（数値）

**戻り値:** void（レコードをその場で更新します）

**例:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

自動タイムスタンプ設定をバイパスしてレコードを作成します。

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**例:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

`updated_at` を変更せずにレコードを更新します。

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**例:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

設定されているカラム名を取得します。

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**例:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## 自動タイムスタンプ設定 {#automatic-timestamp-setting}

### 作成時 {#on-create}

プラグインはレコード挿入時に `created_at` を自動的に設定します。

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### 更新時 {#on-update}

プラグインはレコード更新時に `updated_at` を自動的に設定します。

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## 動作の仕組み {#how-it-works}

このプラグインには**クエリインターセプターがなく**、すべて `extendRepository()` フックを通じて動作します。リポジトリが作成されると、プラグインはその書き込みメソッドをオーバーライドし、元のメソッドが実行される前に入力データへタイムスタンプを注入します。

- `create()`、`createMany()`、`bulkCreate()` は `created_at`（および `setUpdatedAtOnInsert` が `true` の場合は `updated_at`）を設定します
- `update()`、`updateMany()`、`bulkUpdate()` は `updated_at` を設定します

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

プラグインはクエリをインターセプトするのではなくリポジトリメソッドをラップするため、executor や DAL を直接経由した書き込み（`executor.insertInto(...)` や生の Kysely クエリ）にはタイムスタンプが**設定されません**。リポジトリメソッドのみが対象となります。

## プラグインコンテナでの使用 {#usage-with-plugin-container}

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

## TypeScript の型 {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### データベーススキーマ型 {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## パフォーマンス {#performance}

timestamps プラグインによるオーバーヘッドは最小限です。

| 操作                | オーバーヘッド                                                            |
| ------------------- | ------------------------------------------------------------------------- |
| create              | +0.1ms                                                                    |
| update              | +0.1ms                                                                    |
| findRecentlyCreated | +0.2ms                                                                    |
| createMany          | PostgreSQL/SQLite では単一の一括 INSERT、MySQL/MSSQL では行ごとのフォールバック |

`createMany()` は PostgreSQL と SQLite では 1 回の `INSERT ... RETURNING` で一括処理を行います。MySQL と MSSQL は `RETURNING` をサポートしていないため、1 行ずつ挿入して主キーで各レコードを再取得するフォールバック動作となり、レコードあたり 2 つのクエリが実行されるためコストは件数に比例して増加します。

## 主キーカラムのサポート {#primary-key-column-support}

`primaryKeyColumn` オプションは、ID ベースのすべてのメソッドで使用されます。

| メソッド          | `primaryKeyColumn` を参照するか |
| ----------------- | ------------------------------- |
| `create()`        | 対象外                          |
| `update()`        | 対象外                          |
| `touch(id)`       | ✅ はい                         |
| `updateMany(ids)` | ✅ はい                         |
| `touchMany(ids)`  | ✅ はい                         |
| `createMany()`    | ✅ はい（MySQL フォールバック用） |

## ベストプラクティス {#best-practices}

### 1. タイムスタンプカラムにインデックスを作成する {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. アクティビティ追跡に使用する {#2-use-for-activity-tracking}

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

### 4. システムテーブルを除外する {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## スキーマバリデーション（オプション） {#schema-validation-optional}

timestamps プラグインは、設定のバリデーション用にオプションの Zod スキーマを提供しています。これは CLI ツール、設定ファイルのパース、実行時バリデーションに便利です。

:::info{title="別エクスポートについて"}
Zod をオプションの依存関係として維持するため、スキーマは `@kysera/timestamps/schema` からエクスポートされています。メインの `@kysera/timestamps` エクスポートは Zod がインストールされていなくても動作します。
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

`TimestampsOptions` 設定をバリデーションするための Zod スキーマです。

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

### スキーマフィールド {#schema-fields}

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

### 型推論 {#type-inference}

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

## 関連項目 {#see-also}

- [Timestamps プラグインガイド](/ja/docs/plugins/timestamps)
- [@kysera/repository](/ja/docs/api/repository)
- [@kysera/soft-delete](/ja/docs/api/soft-delete)
