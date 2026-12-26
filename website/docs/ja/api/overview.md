---
title: "API 概要"
description: "すべての Kysera パッケージの API リファレンス概要"
slug: "/ja/docs/api/overview"
locale: "ja"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# API リファレンス {#api-reference}

すべての Kysera パッケージの完全な API ドキュメントです。

:::info{title="Kysera とは？"}
Kysera は、従来の ORM ではなく Kysely 上に構築された**型安全なデータアクセスツールキット**です。Kysely の軽量な設計思想と SQL の完全な制御を維持しながら、コンポーザブルなパターン（Repository、DAL）と一般的なデータベース機能向けのプラグインを提供します。
:::

:::tip{title="統合実行レイヤー（Unified Execution Layer）"}
Kysera には、`@kysera/executor` を基盤とする**統合実行レイヤー**が導入されました。この基盤パッケージにより、クエリインターセプトを通じて Repository パターンと DAL パターンの両方でプラグインがシームレスに動作します。[アーキテクチャの詳細はこちら](#architecture-overview)。
:::

## アーキテクチャ概要 {#architecture-overview}

Kysera は `@kysera/executor` を基盤としたレイヤードアーキテクチャを採用しています。

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**主なコンセプト:**

- **@kysera/executor** は、プラグインによるインターセプト機能で Kysely インスタンスをラップします
- **クエリインターセプター**（論理削除フィルタ、RLS ポリシーなど）は、Repository と DAL の両方のコードにおいて、Executor を経由するサポート対象のビルダー呼び出しに適用されます。[インターセプトの制限事項](/ja/docs/api/executor#limitations)を参照してください。
- **リポジトリ拡張**は `repo.softDelete()` や `repo.restore()` などのメソッドを提供し、タイムスタンプや監査ログのためにリポジトリの書き込み処理をラップします。

## パッケージ一覧 {#package-index}

### コアパッケージ {#core-packages}

| パッケージ                                 | 説明                                                      | バンドルサイズ |
| ------------------------------------------ | --------------------------------------------------------- | -------------- |
| [@kysera/core](/ja/docs/api/core)             | コアユーティリティ - エラー、ページネーション、ロガー、型 | ~8 KB          |
| [@kysera/executor](/ja/docs/api/executor)     | **基盤**: 統合プラグイン実行レイヤー                      | ~8 KB          |
| [@kysera/repository](/ja/docs/api/repository) | バリデーション機能付きリポジトリパターン                  | ~22 KB         |
| [@kysera/dal](/ja/docs/api/dal)               | 関数型データアクセスレイヤー（DAL）                       | ~4 KB          |

### インフラストラクチャパッケージ {#infrastructure-packages}

| パッケージ                                 | 説明                                                         | バンドルサイズ |
| ------------------------------------------ | ------------------------------------------------------------ | -------------- |
| [@kysera/infra](/ja/docs/api/infra)           | ヘルスチェック、リトライ、サーキットブレーカー、シャットダウン | ~12 KB         |
| [@kysera/dialects](/ja/docs/api/dialects)     | 方言固有のユーティリティ - PostgreSQL、MySQL、SQLite、MSSQL  | ~22 KB         |
| [@kysera/debug](/ja/docs/api/debug)           | クエリロギング、プロファイリング、SQL フォーマット           | ~5 KB          |
| [@kysera/testing](/ja/docs/api/testing)       | テストユーティリティおよびファクトリ                         | ~6 KB          |
| [@kysera/migrations](/ja/docs/api/migrations) | データベースマイグレーションシステム                         | ~12 KB         |

### プラグインパッケージ {#plugin-packages}

| パッケージ                                   | 説明                                              | バンドルサイズ |
| -------------------------------------------- | ------------------------------------------------- | -------------- |
| [@kysera/soft-delete](/ja/docs/api/soft-delete) | 論理削除機能                                      | ~4 KB          |
| [@kysera/timestamps](/ja/docs/api/timestamps)   | 自動タイムスタンプ管理                            | ~4 KB          |
| [@kysera/audit](/ja/docs/api/audit)             | 包括的な監査ロギング                              | ~12 KB         |
| [@kysera/rls](/ja/docs/api/rls)                 | マルチテナンシー向けの行レベルセキュリティ（RLS） | ~53 KB         |

## @kysera/core {#kyseracore}

エラーハンドリング、ページネーション、ロギングなどのコアユーティリティです。

| モジュール                                 | 説明                                       |
| ------------------------------------------ | ------------------------------------------ |
| [Errors](/ja/docs/api/core/errors)         | マルチデータベースエラーの解析             |
| [Pagination](/ja/docs/api/core/pagination) | オフセットおよびカーソルページネーション   |
| [Logger](/ja/docs/api/core/logger)         | 設定可能なロギングインターフェース         |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## パッケージの依存関係 {#package-dependencies}

依存関係の階層を理解すると、適切なパッケージを選びやすくなります。実線の矢印はランタイム依存関係、破線の矢印はピア依存関係または型のみのインポートを表します。

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

4 つのプラグインパッケージはすべてランタイムで `@kysera/core` に依存し、`Plugin` インターフェースのために `@kysera/executor` を必須のピア依存関係として宣言しています。また、`@kysera/audit`、`@kysera/rls`、`@kysera/timestamps` はリポジトリ拡張のために `@kysera/repository` もピア依存関係として宣言しています。インフラストラクチャレイヤーでは、すべてのパッケージが `@kysera/core` に依存しており、`@kysera/testing` はさらに `@kysera/executor` と `better-sqlite3` をピア依存関係として宣言しています。

:::note
`@kysera/core` は npm の `dependencies` に `@kysera/executor` を含めていますが、インポートするのは型のみであり、Executor のランタイムコードがコアバンドルに取り込まれることはありません。
:::

**プラグインの機能:**

| プラグイン機能                             | Repository で利用可能 | DAL で利用可能          |
| ------------------------------------------ | --------------------- | ----------------------- |
| クエリインターセプター（`interceptQuery`） | ✅ はい               | ✅ はい（Executor 経由） |
| リポジトリ拡張（`extendRepository`）       | ✅ はい               | ❌ いいえ               |

**例:**

- `@kysera/soft-delete`: 自動フィルタリングは両方で動作しますが、`repo.softDelete()` メソッドは Repository のみで利用可能です
- `@kysera/rls`: RLS ポリシーは両方で動作しますが、バリデーションメソッドは Repository のみで利用可能です
- `@kysera/timestamps`: Repository のみ（クエリインターセプトは不要）
- `@kysera/audit`: Repository のみ（クエリインターセプトは不要）

## @kysera/executor {#kyseraexecutor}

**基盤パッケージ** - Repository パターンと DAL パターンの両方でプラグインを動作させる統合プラグイン実行レイヤーです。[完全なドキュメント →](/ja/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**基本概念:** Kysely インスタンスをプラグインのインターセプト機能でラップし、完全な型安全性を維持したまま実行前にクエリを自動変更（フィルタリングやポリシー適用など）できるようにします。

**主な機能:**

- インターセプタープラグインが登録されていない場合はオーバーヘッドゼロ
- プラグインの自動検証（競合、依存関係、循環依存）
- トランザクションの伝播 — トランザクション内でもプラグインが自動的に動作
- プラグインの優先度と依存関係の解決
- 必要に応じてインターセプターをバイパスするための `getRawDb()`

**クイック例:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

完全なプラグインサポートを備えた型安全なリポジトリパターンの実装です。[完全なドキュメント →](/ja/docs/api/repository)

| モジュール                                       | 説明                         |
| ------------------------------------------------ | ---------------------------- |
| [Factory](/ja/docs/api/repository/factory)       | リポジトリファクトリ関数     |
| [Validation](/ja/docs/api/repository/validation) | バリデーションユーティリティ |
| [Types](/ja/docs/api/repository/types)           | 型定義                       |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**プラグイン統合:** 内部で `@kysera/executor` を使用しており、クエリインターセプター（`interceptQuery`）とリポジトリ拡張（`extendRepository`）の両方をサポートしています。

## @kysera/dal {#kyseradal}

`KyseraExecutor` を介してクエリインターセプターをサポートする、コンポーザブルなクエリ向けの関数型データアクセスレイヤー（DAL）です。[完全なドキュメント →](/ja/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**プラグイン統合:** `@kysera/executor` と連携し、クエリインターセプタープラグイン（soft-delete、RLS など）をサポートします。リポジトリ拡張プラグインは DAL では利用できません。

## @kysera/dialects {#kyseradialects}

PostgreSQL、MySQL、SQLite、MSSQL 向けの方言（ダイアレクト）固有のユーティリティです。[完全なドキュメント →](/ja/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**基本概念:** 方言固有の操作に対して統一されたアダプターインターフェースを提供し、PostgreSQL、MySQL、SQLite、MSSQL のいずれでも動作するポータブルなコードを実現します。

**主な機能:**

- サポートされているすべての方言に対応した統一アダプターインターフェース
- 接続 URL の解析と構築
- データベースイントロスペクション（tableExists、getTableColumns、getTables）
- エラー検出（一意制約、外部キー制約、NOT NULL 制約）
- 方言固有の SQL ヘルパー（escapeIdentifier、getCurrentTimestamp、formatDate）
- テストユーティリティ（truncateAllTables、getDatabaseSize）

**クイック例:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

本番アプリケーション向けのインフラストラクチャユーティリティです。

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

デバッグおよびプロファイリング用ユーティリティです。

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Kysera アプリケーション向けのテストユーティリティです。

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

データベースマイグレーションシステムです。

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## プラグインパッケージ {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

レコードを物理削除せずに削除済みとしてマークします。

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

タイムスタンプの自動管理を行います。

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

包括的な監査ロギングを提供します。

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

マルチテナントアプリケーション向けの行レベルセキュリティ（RLS）を提供します。

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## クイックリファレンス {#quick-reference}

### リポジトリの作成 {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

生の Zod スキーマは `schemas` が期待する `ValidationSchema` インターフェースを満たさないため、`zodAdapter()`（その他のバリデーターの場合は `valibotAdapter()` や `typeboxAdapter()`）でラップしてください。

### プラグインの使用（統合アプローチ） {#using-plugins-unified-approach}

統合実行レイヤーを使用して、Repository と DAL の両方で動作するプラグイン付きの Executor を作成します。

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**ポイント:**

- **クエリインターセプタープラグイン**（soft-delete、RLS）→ Executor に追加
- **リポジトリ拡張プラグイン**（timestamps、audit）→ `createORM`（プラグインコンテナ）に追加
- 両パターンで同じクエリインターセプターを共有し、一貫した動作を実現
- `createORM` は従来の ORM ではなく、プラグインコンテナ兼リポジトリマネージャーです

### エラーハンドリング {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### ヘルスチェック {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### ページネーション {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### プラグインを使用したトランザクション {#transactions-with-plugins}

すべての書き込みにはトランザクションハンドルを使用し、すべての DAL 読み取りにはコールバックコンテキストを使用してください。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## バージョンの互換性 {#version-compatibility}

| パッケージ | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| 全 13 ライブラリ | `>=0.29.0` ピア | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` ランタイム依存 | `>=22.18.0` | `>=1.0` |

ワークスペースでは Kysely 0.29.10 を使用しています。Zod `^4.3.6` は `@kysera/migrations` で必須であり、`@kysera/repository` ではオプションです。ドライバーおよびランタイムのテストマトリックスについては、[Node.js, Bun, and Deno](/ja/docs/guides/runtimes) を参照してください。
## データベースサポート {#database-support}

以下の表は各データベースの機能をまとめたものです。個別のヘルパーにおける対応状況は異なります。特に、[リポジトリの upsert ヘルパー](/ja/docs/api/repository#upsert-helpers)では明示的な `ON CONFLICT` ターゲットが必要であり、リポジトリは `RETURNING` を SQL Server の `OUTPUT` に変換しません。

| 機能 | PostgreSQL | MySQL | SQLite | MSSQL |
| ------------------ | ------------ | --------- | --------- | ------------ |
| RETURNING 句 | ネイティブ | エミュレート | ネイティブ | OUTPUT |
| JSONB カラム | ネイティブ | JSON 型 | TEXT | NVARCHAR |
| 部分インデックス | 対応 | 限定的 | 対応 | フィルター付き |
| 行レベルセキュリティ | ネイティブ + アプリ | アプリレベル | アプリレベル | アプリレベル |
| Boolean 型 | true/false | 1/0 | 1/0 | BIT (1/0) |
| ページネーション | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH |
