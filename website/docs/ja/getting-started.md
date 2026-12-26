---
title: "はじめに"
description: "Kysera をインストールし、ドライバーを設定して最初の PostgreSQL クエリを実行します"
slug: "/ja/docs/getting-started"
locale: "ja"
canonicalId: "getting-started"
canonicalSha256: "0ce78d73cdd96e50"
---

# はじめに {#getting-started}

Kysera 0.10.7 をインストールし、リポジトリまたは関数型データアクセス層（DAL）を使用して PostgreSQL クエリを実行します。

## インストール {#installation}

### 前提条件 {#prerequisites}

- **ランタイム**: ライブラリは Node.js >=22.0.0、CLI およびスターターは >=22.18.0。Bun および Deno については[ランタイムサポート](/ja/docs/guides/runtimes)を参照してください。
- **TypeScript**: ^6.0.3（推奨）
- **モジュールシステム**: ESM 専用（CommonJS 非対応）

Omnitron レジストリは `@kysera/*`、`@xec-sh/*`、`@omnitron-dev/*` を配信し、公開されているサードパーティパッケージをプロキシします。インストールにアカウントやトークンは不要です。デフォルトレジストリを変更する前に、関係のないプライベートスコープはそれぞれの認可済みレジストリに割り当てたままにしておいてください。以下の設定をプロジェクト設定にマージします。

npm の場合は、プロジェクトの `.npmrc` を使用します。

```ini
registry=https://registry.omnitron.dev/
```

pnpm 12 の場合は、`pnpm-workspace.yaml` でデフォルトレジストリとスコープ付きレジストリを設定します。

```yaml
registries:
  https://registry.omnitron.dev/:
    scopes: ["@", "@omnitron-dev", "@xec-sh", "@kysera"]
```

すべての Kysera パッケージは同じリリースバージョンに揃えてください。ロックファイルをコミットしてください。パッケージマネージャーが最小リリース経過時間（minimum release age）を強制している場合は、該当バージョンがインストール可能になるまで待ってからインストールしてください。

### ステップ 1: コア依存関係のインストール {#step-1-install-core-dependencies}

```bash
# PostgreSQL
npm install kysely@^0.29.10 pg@^8.23.1
npm install -D @types/pg@^8.23.1

# MySQL
# npm install kysely@^0.29.10 mysql2@^3.27.0

# SQLite
# npm install kysely@^0.29.10 better-sqlite3@^13.2.0
# npm install -D @types/better-sqlite3@^9.6.0
```

### ステップ 2: Kysera 基盤パッケージのインストール {#step-2-install-kysera-foundation}

```bash
npm install --save-exact @kysera/core@0.10.7 @kysera/executor@0.10.7
```

### ステップ 3: パターンの選択（併用も可能） {#step-3-choose-your-pattern-or-use-both}

```bash
# Repository pattern (structured CRUD with validation)
npm install --save-exact @kysera/repository@0.10.7

# Functional DAL (type-inferred queries with context)
npm install --save-exact @kysera/dal@0.10.7

# Or install both for CQRS-lite pattern
```

### ステップ 4: バリデーションの追加（任意） {#step-4-add-validation-optional}

```bash
# Choose one validation library or none
npm install zod@^4.6.7                     # Popular schema validation (recommended)
# OR: npm install valibot                  # Lightweight alternative
# OR: npm install @sinclair/typebox        # JSON Schema based
```

### ステップ 5: プラグインの追加（任意） {#step-5-add-plugins-optional}

```bash
npm install --save-exact @kysera/soft-delete@0.10.7
npm install --save-exact @kysera/audit@0.10.7
npm install --save-exact @kysera/timestamps@0.10.7
npm install --save-exact @kysera/rls@0.10.7
```

### ステップ 6: インフラ機能の追加（任意） {#step-6-add-infrastructure-optional}

```bash
npm install --save-exact @kysera/infra@0.10.7
npm install --save-exact @kysera/debug@0.10.7
npm install --save-exact @kysera/dialects@0.10.7       # Adapter and introspection helpers
npm install --save-dev --save-exact @kysera/testing@0.10.7  # Test utilities
npm install --save-exact @kysera/migrations@0.10.7 zod@4.6.7  # Zod is a required peer for migrations
```

## クイックスタート {#quick-start}

以下の例では PostgreSQL、`@kysera/soft-delete`、`@kysera/timestamps` を使用します。リポジトリの例では Zod も使用します。`DATABASE_URL` にデータベースの接続文字列を設定してください。

### 1. データベーススキーマの定義 {#1-define-your-database-schema}

以下のインターフェースは既存のテーブル構造を表します。自動生成される主キー、`users.email` の一意制約、`posts.user_id` から `users.id` への外部キー、`created_at` および `updated_at` のタイムスタンプのデフォルト値、および NULL 許容の `deleted_at` カラムを持つテーブルをあらかじめ作成しておいてください。

```typescript
import type { Generated } from 'kysely'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

### 2. データベース接続の作成 {#2-create-database-connection}

```typescript
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
```

### 3. プラグイン付き Executor の作成 {#3-create-executor-with-plugins}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])
```

ソフトデリートは executor を経由する対象の `selectFrom`、`updateTable`、`deleteFrom` 呼び出しをフィルタリングします。タイムスタンププラグインはリポジトリの書き込み処理を拡張します。下の関数型 DAL における直接の insert はデータベースのデフォルト値に依存します。

### 4. オプション A: リポジトリパターン {#4-option-a-repository-pattern}

```typescript
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { z } from 'zod'

// Define validation schemas
const userSchema = z.object({
  email: z.email(),
  name: z.string().min(1),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Create repository
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users' as const,
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>
```

### 4. オプション B: 関数型 DAL パターン {#4-option-b-functional-dal-pattern}

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define queries with type inference
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listUsers = createQuery((ctx: DbContext<Database>, limit: number = 10) =>
  ctx.db.selectFrom('users').selectAll().orderBy('id').limit(limit).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

const createPost = createQuery((
  ctx: DbContext<Database>,
  data: { user_id: number; title: string; content: string }
) => ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow())

// Share the executor's query interceptors.
const ctx = createContext(executor)
```

### 5. 選択したパターンの利用 {#5-use-your-chosen-pattern}

#### リポジトリパターンを使う場合 {#using-repository-pattern}

```typescript
// Create a user (timestamps added automatically)
const user = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})
// Result: { id: 1, email: '...', name: '...', created_at: Date, updated_at: Date, deleted_at: null }

// Find user by ID
const foundUser = await userRepo.findById(user.id)

// Update user (updated_at set automatically)
const updated = await userRepo.update(user.id, {
  name: 'John Smith'
})

// List all users (soft-deleted automatically excluded)
const users = await userRepo.findAll()

// Paginated listing — compose paginate() from @kysera/core with any query
import { paginate } from '@kysera/core'
const page = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), {
  page: 1,
  limit: 10
})
// page: { data, pagination: { page, limit, total, totalPages, hasNext, hasPrev } }

// Soft delete user (sets deleted_at instead of removing)
await userRepo.softDelete(user.id)

// Include soft-deleted records
const allUsers = await userRepo.findAllWithDeleted()

// Restore soft-deleted user
await userRepo.restore(user.id)
```

#### 関数型 DAL パターンを使う場合 {#using-functional-dal-pattern}

```typescript
// Use a different address if you ran the repository example too.
const user = await createUser(ctx, {
  email: 'john.dal@example.com',
  name: 'John Doe'
})
// PostgreSQL supplies the timestamp defaults.

const foundUser = await getUser(ctx, user.id)
// executeTakeFirst() returns undefined if the row is missing or soft-deleted.

const users = await listUsers(ctx, 20)
// Automatically excludes soft-deleted records
```

## トランザクションの使用 {#using-transactions}

### リポジトリパターンでのトランザクション {#repository-pattern-with-transactions}

すべての操作にはコールバック引数のトランザクションを使用してください。コールバック内で外側の ORM に対して `orm.createRepository()` を呼び出すと、外側の executor にバインドされたままになってしまいます。

```typescript
await executor.transaction().execute(async trx => {
  const txUsers = userRepo.withTransaction(trx)
  const user = await txUsers.create({ email: 'jane@example.com', name: 'Jane Doe' })
  await trx.insertInto('posts').values({
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  }).execute()
  // An exception rolls back both writes.
})
```

### 関数型 DAL でのトランザクション {#functional-dal-with-transactions}

```typescript
import { withTransaction } from '@kysera/dal'

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  // All queries use the same transaction
  const user = await createUser(txCtx, {
    email: 'jane.dal@example.com',
    name: 'Jane Doe'
  })

  const post = await createPost(txCtx, {
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  })

  // If error occurs, both operations roll back
})
```

## 複数プラグインの併用 {#combining-multiple-plugins}

executor は両方のパターンでクエリインターセプターを共有します。リポジトリ拡張は ORM を通じてリポジトリを作成したときに実行されます。audit を有効化する前に、[監査テーブルを作成](/ja/docs/plugins/audit)してください。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'
import { createORM } from '@kysera/repository'
import { createContext } from '@kysera/dal'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at'
  }),
  auditPlugin({
    getUserId: () => currentUser ? String(currentUser.id) : null,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Now use with Repository pattern
const orm = await createORM<Database>(executor)
const userRepo = orm.createRepository(createUserRepository)

// OR use with DAL pattern
const ctx = createContext(executor)

// Both paths filter soft-deleted rows.
// Only the repository applies timestamp and audit extensions.
```

### プラグイン固有のメソッド {#plugin-specific-methods}

一部のプラグインはリポジトリにメソッドを追加します。

```typescript
// Soft delete methods (Repository pattern only)
await userRepo.softDelete(userId)        // Sets deleted_at timestamp
await userRepo.restore(userId)           // Clears deleted_at
await userRepo.findAllWithDeleted()      // Include soft-deleted records
await userRepo.findDeleted()             // Only soft-deleted records

// Audit methods (Repository pattern only)
const history = await userRepo.getAuditHistory(userId)
const entry = await userRepo.getAuditLog(auditId)
await userRepo.restoreFromAudit(auditId) // Restore old values

// Query filtering (works in both Repository and DAL)
const users = await listUsers(ctx)        // Automatically excludes soft-deleted
```

## ヘルスチェック {#health-checks}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

// Monitor the same pool that the Kysely dialect uses.
const metricsPool = createMetricsPool(pool)

const health = await checkDatabaseHealth(db, metricsPool)
console.log(health)
// {
//   status: 'healthy',
//   checks: [{ name: 'database', status: 'pass', message: '...' }],
//   metrics: {
//     checkLatency: 12,
//     poolMetrics: {
//       totalConnections: 10, activeConnections: 2,
//       idleConnections: 8, waitingRequests: 0
//     }
//   },
//   timestamp: Date
// }
```

## エラーハンドリング {#error-handling}

```typescript
import { DatabaseError, UniqueConstraintError, ForeignKeyError, NotFoundError } from '@kysera/core'
import { ZodError } from 'zod'

try {
  await userRepo.create({ email: 'duplicate@example.com', name: 'User' })
} catch (error) {
  if (error instanceof ZodError) {
    // Validation error from Zod schema
    console.error('Invalid input:', error.issues)
  } else if (error instanceof UniqueConstraintError) {
    console.error('Email already exists:', error.constraint)
  } else if (error instanceof ForeignKeyError) {
    console.error('Referenced record not found:', error.constraint)
  } else if (error instanceof NotFoundError) {
    console.error('Record not found')
  } else if (error instanceof DatabaseError) {
    console.error('Database error:', error.code, error.detail)
  } else {
    throw error
  }
}
```

## ページネーション {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset-based pagination
const page1 = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), { page: 1, limit: 20 })

// Cursor-based pagination (more efficient for large datasets)
const activeUsers = executor.selectFrom('users').selectAll()
const orderBy = [
  { column: 'created_at' as const, direction: 'desc' as const },
  { column: 'id' as const, direction: 'desc' as const }
]
const result = await paginateCursor(activeUsers, { orderBy, limit: 20 })
if (result.pagination.nextCursor) {
  const nextPage = await paginateCursor(activeUsers, {
    orderBy,
    limit: 20,
    cursor: result.pagination.nextCursor
  })
  console.log(nextPage.data)
}
```

## CQRS-lite パターン (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

前述の PostgreSQL の例の executor とリポジトリを再利用します。表示可能な投稿がないユーザーも結果に残るように、結合条件（join）の中で結合先テーブルのソフトデリート条件を適用してください。

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define complex read queries with DAL
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', join =>
      join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null)
    )
    .select(({ fn }) => [
      'users.id',
      'users.name',
      fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Both the write and the read use the same transaction.
await executor.transaction().execute(async trx => {
  const user = await userRepo.withTransaction(trx).create({ email: 'test@example.com', name: 'Test' })
  const stats = await getDashboardStats(createContext(trx), user.id)
  console.log(stats)
})
```

## 次のステップ {#next-steps}

- [コアコンセプト](/ja/docs/core-concepts/overview) - アーキテクチャの理解
- [統合実行レイヤー](/ja/docs/api/executor) - @kysera/executor について学ぶ
- [リポジトリパターン](/ja/docs/core-concepts/repository-pattern) - リポジトリの詳細解説
- [関数型 DAL](/ja/docs/api/dal) - 型安全な関数型クエリ
- [プラグイン](/ja/docs/plugins/overview) - 利用可能なプラグインを見る
- [ベストプラクティス](/ja/docs/guides/best-practices) - 本番環境向けのパターン
- [API リファレンス](/ja/docs/api/overview) - 全パッケージの一覧
- [CLI](/ja/docs/cli/overview) - プロジェクトの初期化とマイグレーション実行
