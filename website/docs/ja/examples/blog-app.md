---
title: "ブログアプリケーション"
description: "Kysera を使った基本的な CRUD の例"
slug: "/ja/docs/examples/blog-app"
locale: "ja"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# ブログアプリケーション {#blog-application}

ブログプラットフォーム向けに Kysera のコアパターンを示す基本的なサンプルです。

## 機能 {#features}

- Zod バリデーションを備えたリポジトリパターン
- 復元機能付きの論理削除（ソフトデリート）
- ページネーション（オフセットベースおよびカーソルベース）
- ヘルスチェックの統合
- トランザクション管理
- エラーハンドリング

## データベーススキーマ {#database-schema}

この blog-app では、スキーマ定義に（SQL の CREATE TABLE 文ではなく）TypeScript の型を使用しています。

```typescript
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## データベース接続 {#database-connection}

このサンプルでは、本番環境向けのデータベースセットアップとして `@kysera/infra` と `@kysera/debug` を使用しています。

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### 代替パターン: プラグインを使用する場合 {#alternative-with-plugins}

自動的な論理削除フィルタリングなどのプラグイン機能を利用する場合は、以下のように設定します。

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## リポジトリの実装 {#repository-implementation}

このサンプルでは、明示的な Kysely クエリを用いた**手書きのリポジトリ**を示しています。手動での論理削除フィルタリングを例示していますが、プラグインを使用して自動的にフィルタリングすることも可能です（下記の代替パターンを参照してください）。

### ユーザーリポジトリ {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### 代替パターン: プラグインを使用する場合 {#alternative-pattern-with-plugins}

`@kysera/executor` を使用して自動的な論理削除フィルタリングを行う場合:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**主なメリット:**

- すべての SELECT クエリに対する自動的な `deleted_at IS NULL` フィルタリング
- 新しいクエリでフィルターを付け忘れるリスクを解消
- すべてのクエリで一貫した動作を実現
- 内部クエリ用に `getRawDb(executor)` を通じて生の db へ引き続きアクセス可能

## CLI の使用方法 {#cli-usage}

この blog-app は **CLI デモンストレーション**です。このスタンドアロン版では、論理削除プラグインを備えたリポジトリを使用しています。CLI 専用のデータベースインスタンスを `main` に渡してください。終了時にそのインスタンスをクローズします。

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## 紹介されている主なパターン {#key-patterns-demonstrated}

1. **手書きのリポジトリ** - ラッパー抽象化を介さない直接的な Kysely クエリ
2. **ファクトリパターン** - 依存性注入を容易にする `createUserRepository(executor)`
3. **手動の論理削除** - クエリ内での明示的な `deleted_at` フィルタリング
4. **Zod バリデーション** - `.parse()` を用いた型安全な入出力バリデーション
5. **マッパー関数** - データベース行からドメイン型へのデータマッピングの分離
6. **環境に応じたバリデーション** - 開発環境限定でのデータベース結果のバリデーション
7. **ページネーション** - `@kysera/core` の `paginate()` を用いた組み込みオフセットページネーション
8. **ヘルスチェック** - `@kysera/infra` の `checkDatabaseHealth()` による本番環境向けの監視
9. **デバッグ計装** - `@kysera/debug` によるクエリロギングとパフォーマンス追跡
10. **グレースフルシャットダウン** - `@kysera/infra` を用いた適切な接続クリーンアップ

## サンプルの実行 {#running-the-example}

実行可能なアプリケーション全体は、リポジトリの [examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app) にあります。

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

このサンプルでは以下を実行します。

1. データベースのヘルスチェック
2. ユーザーの作成
3. メールアドレスによるユーザー検索
4. ユーザーの更新
5. ページネーション付きでのユーザー一覧表示
6. ユーザーの論理削除と復元

## プロジェクト構成 {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## 従来の ORM との違い {#whats-different-from-traditional-orms}

Kysera は従来の ORM ではありません。エンティティマッピング、Unit of Work、Identity Map を備えた ORM とは異なり、Kysera は以下を提供します。

- **マジックなし** - 自動生成されたメソッドではなく、明示的な Kysely クエリ
- **型安全** - デコレーター不要の完全な TypeScript 型推論
- **手動での制御** - クエリは開発者が記述し、Kysera はユーティリティを提供
- **軽量** - ランタイムオーバーヘッドなし、型安全なヘルパーのみ
- **柔軟** - 必要な分だけ自由に組み合わせて使用可能
