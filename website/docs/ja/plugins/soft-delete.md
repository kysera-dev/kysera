---
title: "論理削除"
description: "Kysera 用論理削除プラグイン"
slug: "/ja/docs/plugins/soft-delete"
locale: "ja"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# 論理削除プラグイン {#soft-delete-plugin}

データベースからレコードを完全に削除せずに、削除済みとしてマークします。統一された `@kysera/executor` レイヤーを通じて、**Repository** パターンと **DAL** パターンの両方で論理削除のフィルタリングが自動的に機能します。

## インストール {#installation}

```bash
npm install @kysera/soft-delete
```

## クイックスタート {#quick-start}

### Repository パターン {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### DAL パターン {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## 設定 {#configuration}

すべてのオプションは省略可能で、適切なデフォルト値が設定されています：

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### 設定例 {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Repository の拡張機能 {#repository-extensions}

このプラグインは、`@kysera/repository` で作成されたリポジトリに次のメソッドを追加します：

### 単一レコード操作 {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| メソッド | 説明 | 戻り値 | 例外 |
| --------------------- | ---------------------------------------- | ------------------- | --------------------------------------- |
| `softDelete(id)` | deleted_at に現在時刻を設定します（クライアント生成・方言フォーマット済みのタイムスタンプであり、SQL の `CURRENT_TIMESTAMP` ではありません） | 論理削除されたレコード | レコードが存在しない場合は `NotFoundError` |
| `restore(id)` | deleted_at に NULL を設定します | 復元されたレコード | 見つからない場合は `NotFoundError`、削除されていない場合は `RecordNotDeletedError` |
| `hardDelete(id)` | レコードを完全に削除します（実際の DELETE） | void | なし |
| `findWithDeleted(id)` | 論理削除済みレコードも含めて ID で検索します | レコードまたは null | なし |

### バッチ操作 {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| メソッド | 説明 | 戻り値 | 例外 |
| --------------------- | ------------------------------------ | ----------------------------- | ------------------------------------------- |
| `softDeleteMany(ids)` | 複数のレコードを論理削除します | 論理削除されたレコードの配列 | いずれかのレコードが見つからない場合は警告を出します（部分的な結果を返します） |
| `restoreMany(ids)` | 複数のレコードを復元します | 復元されたレコードの配列 | なし |
| `hardDeleteMany(ids)` | 複数のレコードを完全に削除します | void | なし |

### クエリメソッド {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| メソッド | 説明 | 戻り値 |
| ---------------------- | ------------------------------------------------- | ---------------------------- |
| `findAll()` | アクティブなレコードのみを返します（自動フィルタリング） | 未削除レコードの配列 |
| `findById(id)` | 削除されていない場合のみ返します（自動フィルタリング） | レコードまたは null |
| `findAllWithDeleted()` | 論理削除済みを含むすべてのレコードを返します | 全レコードの配列 |
| `findDeleted()` | 論理削除済みのレコードのみを返します | 削除済みレコードの配列 |

## 自動クエリフィルタリング {#automatic-query-filtering}

Repository パターンと DAL パターンの両方で、SELECT クエリは論理削除されたレコードを自動的に除外します：

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### 仕組み {#how-it-works}

このプラグインは `@kysera/executor` のクエリインターセプション機能を使用します：

1. `createORM` または `createExecutor` が、プラグイン対応のエグゼキューターで Kysely をラップします
2. エグゼキューターが Proxy を使用して `.selectFrom()`、`.updateTable()`、`.deleteFrom()` の呼び出しをインターセプトします
3. クエリが構築される際、各プラグインに対して `interceptQuery()` が呼び出されます
4. 論理削除プラグインがクエリビルダーに `WHERE deleted_at IS NULL` を追加します — SELECT の結果をフィルタリングし、UPDATE/DELETE の対象行の範囲を絞り込みます
5. フィルタリングされたクエリが実行されます

**これは Repository パターンと DAL パターンの両方で自動的に機能します。**

エイリアス付きの参照も適切に処理されます。`selectFrom('users as u')` の場合、プラグインには元のテーブル名 `users` が渡されるため（`tables`/`excludeTables` の許可リストが引き続き一致します）、フィルタ条件にはエイリアス修飾子が付与されます（`WHERE u.deleted_at IS NULL`）。配列によるクロス結合形式（`selectFrom(['users as u', 'posts'])`）では、一致するテーブルエントリごとにフィルタが1回ずつ適用されます。

共通テーブル式（CTE）も同様に処理されます。エグゼキューターは `with()` / `withRecursive()` に渡された文字列名を登録するため、CTE 名が論理削除対象テーブルと誤認されることはありません — CTE に対する `selectFrom('active_users')` にはフィルタが付与されません。一方、CTE の*本体*は引き続きエグゼキューターを通じて構築されるため、通常どおりフィルタリングされます。

### フィルタリングの挙動 {#filtering-behavior}

| クエリ種別 | フィルタリング対象 | 備考 |
| ---------- | ------------------ | ------------------------------------ |
| SELECT | ✅ はい | 自動的に `WHERE deleted_at IS NULL` を付与 |
| INSERT | ❌ いいえ | 挿入処理には影響しません |
| UPDATE | ✅ はい | `deleted_at IS NULL` で対象を絞り込みます — 論理削除済みの行は変更不可 |
| DELETE | ✅ はい | `deleted_at IS NULL` で対象を絞り込みます。論理削除には変換されません — `softDelete()` を使用してください |

**重要**：DELETE 文はアクティブな行に対象が絞り込まれますが、自動的に論理削除へ変換されるわけではありません。これはシンプルさと明示性を保つための意図的な設計です。論理削除を実行するには `softDelete()` メソッドを使用してください。

## 使用例 {#usage-examples}

### Repository パターンの例 {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### DAL パターンの例 {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### 併用パターン（CQRS-lite） {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## データベーススキーマ {#database-schema}

テーブルに deleted_at カラムがあることを確認してください：

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## トランザクションのサポート {#transaction-support}

変更を加える前に `withTransaction(trx)` でリポジトリをトランザクションにバインドしてください。`orm.createRepository` を単独で呼び出した場合は、外側のエグゼキューターにバインドされたままになります。

### Repository パターン {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### DAL パターン {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### カスケード論理削除 {#cascade-soft-delete}

関連エンティティについては、カスケード論理削除を手動で実装します：

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**プラグインはトランザクションへ自動的に伝播される**ため、どちらのパターンでも論理削除のフィルタリングが正しく機能します。

## クエリ単位のオーバーライド {#per-query-override}

メタデータスコープのエグゼキューターを派生させることで、他のプラグインを無効化せずに特定のクエリだけ論理削除フィルタをオプトアウトできます。

### withPluginMetadata の使用（推奨） {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

メタデータチャネルはスコープ化されており、特定のキーを明示的に読み取るプラグインのみがそれに反応します。論理削除プラグインは `metadata.includeDeleted === true` の場合にフィルタをスキップします。一方、RLS などのセキュリティプラグインはこのチャネルを意図的に無視するため、オプトアウトによってテナントの可視範囲が広がることはありません。

### なぜ getRawDb を使わないのか {#why-not-getrawdb}

`getRawDb()` は生の Kysely インスタンスを返すため、論理削除だけでなく**すべて**のプラグインインターセプターをバイパスしてしまいます。RLS プラグインが導入されている環境では、無害な「削除済み行を含める」クエリがテナント間データ漏洩につながる恐れがあります。`getRawDb()` は本当にプラグイン不要の内部処理のみに留め、スコープ付きのオプトアウトには `withPluginMetadata` を使用してください。

## ベストプラクティス {#best-practices}

### 1. スキーマ設計 {#1-schema-design}

常に NULL 許容の `deleted_at` カラムを使用してください：

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. データベースインデックス {#2-database-indexes}

アクティブなレコードに対する部分インデックスを作成します（PostgreSQL）：

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

MySQL および SQLite では通常のインデックスを使用します：

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. 定期的なクリーンアップ {#3-periodic-cleanup}

テーブルの肥大化を防ぐため、古い論理削除済みレコードを物理削除（hard delete）します：

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. カスケード操作 {#4-cascade-operations}

関連エンティティに対してカスケード論理削除を実装します：

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. 一意制約 {#5-unique-constraints}

メールアドレスごとに1つのアクティブな行のみを許可するには、レビュー済みのマイグレーションの一環として `email` に対する無条件の一意制約を削除してください。`deleted_at` は NULL 許容であるため、`UNIQUE (email, deleted_at)` では複数のアクティブな行が許容されてしまいます。また、削除済みレコードを復元する前には、後から作成されたアクティブな行との競合を処理してください。

PostgreSQL と SQLite は部分一意インデックスをサポートしています。

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

MySQL では、削除済みの行に対してのみ `NULL` となる生成列にインデックスを作成します。元の email カラムの長さと照合順序（collation）を合わせてください。次の例では、アクティブな行の email が非 NULL であることを前提としています。

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## スキーマバリデーション（オプション） {#schema-validation-optional}

論理削除プラグインは、設定に対する Zod スキーマバリデーションをオプションでサポートしています：

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
メインの `@kysera/soft-delete` パッケージは Zod をインストールしなくても動作します。実行時バリデーションが必要な場合のみ `/schema` からインポートしてください。
:::

## アーキテクチャ {#architecture}

論理削除プラグインは統一された `@kysera/executor` レイヤーを使用します：

### プラグインインターフェース {#plugin-interface}

このプラグインは `@kysera/executor` の標準 `Plugin` インターフェースを実装しています：

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### 仕組み {#how-it-works-1}

1. **クエリインターセプション**: `interceptQuery()` フックが SELECT クエリに `WHERE deleted_at IS NULL` を追加し、UPDATE/DELETE 文の行範囲を絞り込みます
2. **Repository の拡張**: `extendRepository()` フックが論理削除メソッド（softDelete、restore など）を追加します
3. **スコープ付きオプトアウト**: 論理削除された行へアクセスする必要がある拡張メソッド（`restore()`、`findDeleted()` など）は、すべてのプラグインをバイパスする代わりに内部で `withPluginMetadata` チャネルを使用します
4. **パターン横断サポート**: Repository パターンと DAL パターンの両方で動作します

さらに `restore()` の存在確認プローブは、`@kysera/core` の操作単位行キャッシュ（v0.10+）を経由して読み取ります。監査プラグインが同じ呼び出しをラップしている場合、その旧値取得と可視性が同一であるため、プローブは2回目の SELECT を発行する代わりにその SELECT を再利用します。プラグインを単独で実行する場合の挙動は変わりません。

PostgreSQL と SQLite では、`softDelete()` は更新後の再読み込みを単一の `UPDATE ... RETURNING` 文に統合します（v0.10+）。MySQL と MSSQL では引き続き UPDATE + SELECT の2文パスを使用します。結果およびエラーはすべての方言で同一です。

### メソッドオーバーライドパターン {#method-override-pattern}

**重要**：論理削除自体は **メソッドオーバーライド（Method Override）** パターンを採用しており、`DELETE` が暗黙的に変換されることはありません：

| 操作 | 挙動 |
| --------------------- | --------------------------------------------------- |
| ✅ SELECT クエリ | 自動的にフィルタリング（`WHERE deleted_at IS NULL`） |
| ✅ UPDATE 文 | `deleted_at IS NULL` で絞り込み — 論理削除済みの行は変更不可 |
| ✅ DELETE 文 | `deleted_at IS NULL` で絞り込み。論理削除へは変換されません |
| ✅ Repository メソッド | `softDelete()`、`restore()` などで拡張 |
| ✅ 物理削除 | 実際の DELETE には `hardDelete()` メソッドを使用 |

**この設計はシンプルさと明示性を重視して意図的に行われています。** 論理削除を行うには、`delete()` ではなく明示的に `softDelete()` を呼び出す必要があります。

### パフォーマンス特性 {#performance-characteristics}

- **SELECT のオーバーヘッド**: 最小限（WHERE 句を1つ追加するのみ）
- **バッチ操作**: 複数レコードを単一クエリで処理
- **インデックスのサポート**: 部分インデックスを推奨（PostgreSQL）
- **トランザクションのサポート**: 完全な ACID 準拠
## 関連項目 {#see-also}

- [プラグイン概要](/ja/docs/plugins/overview)
- [プラグイン作成ガイド](/ja/docs/plugins/authoring-guide)
- [@kysera/soft-delete API リファレンス](/ja/docs/api/soft-delete)
- [@kysera/executor API リファレンス](/ja/docs/api/executor)
- [@kysera/dal API リファレンス](/ja/docs/api/dal)
