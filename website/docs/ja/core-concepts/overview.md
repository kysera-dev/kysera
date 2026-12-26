---
title: "概要"
description: "Kysera のコアコンセプトとアーキテクチャ"
slug: "/ja/docs/core-concepts/overview"
locale: "ja"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# コアコンセプト概要 {#core-concepts-overview}


Kysera は、完全な型安全性と本番環境への即応性を維持しながら、必要な機能だけを選択して利用できるレイヤードアーキテクチャ上に構築された**型安全なデータアクセスツールキット**です。

:::info{title="Kysera が提供しないもの"}
Kysera は**従来の ORM ではありません**。以下の機能は持ちません:

- エンティティマッピングや Active Record パターン
- Unit of Work や Identity Map
- 遅延読み込み（Lazy loading）やリレーションシップの自動読み込み
- 隠蔽された状態管理や変更追跡

代わりに、Kysera は Kysely のクエリビルダーの上に軽量なパターン（Repository、DAL）とプラグインを提供します。
:::

## レイヤードアーキテクチャ {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

各レイヤーはパッケージの依存関係ではなく採用レベルを表しており、それぞれがオプションです。また、インフラストラクチャパッケージはスタックの内部ではなく横に配置されます（他のパッケージはそれらに依存しません）。実際の依存関係グラフについては[アーキテクチャ](/ja/docs/core-concepts/architecture)を参照してください。

### レイヤー 0: Kysely 基盤 {#layer-0-kysely-foundation}

Kysera のラッパーを介さずに Kysely を直接使用できます:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### レイヤー 1: コアユーティリティ {#layer-1-core-utilities}

最小限のコアパッケージ（約 8KB）が必須のユーティリティを提供します:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### レイヤー 2: 基盤レイヤー - 統合実行 {#layer-2-foundation-layer---unified-execution}

`@kysera/executor` パッケージは Kysera のプラグインシステムの**基盤**であり、Kysely をラップするプラグイン対応のラッパーを提供します:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**主な特徴:**

- **クエリインターセプト** - プラグインが実行前にクエリを変更可能
- **ゼロオーバーヘッド** - インターセプタープラグインが登録されていない場合はパフォーマンスペナルティなし
- **型安全** - Kysely の型を保持した完全な TypeScript サポート
- **トランザクション伝播** - プラグインがトランザクション内で自動的に動作
- **プラグイン検証** - 競合、依存関係の不足、循環依存を検出

**`@kysera/executor` が基盤である理由:**

- **統合プラグインシステムの実現** - Repository と DAL の両方のパターンでプラグインが動作
- **クエリインターセプト** - コードを変更せずに自動フィルタリング（論理削除、RLS）を実行
- **最小限の依存関係** - `@kysera/dal` と `@kysera/repository` の両方が依存する、役割を絞ったパッケージ
- **トランザクション伝播** - ネストされたトランザクションでもプラグインが自動的に動作

### レイヤー 1.5: インフラストラクチャ（オプトイン） {#layer-15-infrastructure-opt-in}

独立したパッケージから本番環境向けのユーティリティを追加できます:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### レイヤー 3: データアクセス {#layer-3-data-access}

データアクセスのスタイルを選択できます:

**Repository パターン** - バリデーションと**完全なプラグインサポート**を備えた構造化 CRUD:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**関数型 DAL** - `KyseraExecutor` を介した**クエリインターセプターサポート**付きの型推論クエリ:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Repository と DAL の選び方"}
どちらのパターンも `@kysera/executor` を通じてクエリインターセプタープラグインをサポートしています:

- **Repository**: クエリインターセプター + 拡張メソッド（例: `repo.softDelete()`）
- **KyseraExecutor 付き DAL**: クエリインターセプターのみ（自動フィルタリング）
- **KyseraExecutor なし DAL**: プラグインサポートなし（すべて手動）

拡張メソッドやバリデーションが必要な場合は **Repository** を使用してください。
リポジトリのオーバーヘッドなしでプラグインによるフィルタリングが必要な場合は **KyseraExecutor 付き DAL** を使用してください。
詳細な比較については [Repository と DAL の比較ガイド](/ja/docs/guides/dal-vs-repository)を参照してください。
:::

### レイヤー 4: プラグイン {#layer-4-plugins}

プラグインを使ってリポジトリの機能を拡張できます:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## 主なコンセプト {#key-concepts}

### 統合実行レイヤー {#unified-execution-layer}

`@kysera/executor` パッケージは、Kysely に対するプラグイン対応ラッパーである `KyseraExecutor` を提供します:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

これにより以下が可能になります:

1. **プラグインインターセプト** - 実行前にクエリを変更する
2. **トランザクション伝播** - トランザクション内でプラグインが自動的に動作する
3. **統合プラグインシステム** - Repository と DAL の両方のパターンで同じプラグインが動作する

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**プラグインの種類:**

- **クエリインターセプター**（`interceptQuery`） - Repository と DAL の両方で動作
- **リポジトリ拡張**（`extendRepository`） - Repository のみで動作

### Executor パターン（レガシー） {#executor-pattern-legacy}

`Executor` 型により、ファクトリが Kysely と Transaction の両方で動作するようになります:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

このパターンは現在 `KyseraExecutor` によって強化されており、プラグインサポートを追加して拡張しています:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### スマートバリデーション {#smart-validation}

Kysera は最適なパフォーマンスのためにスマートバリデーション戦略を採用しています:

- **入力バリデーション**: 常に有効（ユーザーデータを検証）
- **出力バリデーション**: 設定可能（開発環境と本番環境で切り替え可能）

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### 型マッピング {#type-mapping}

Kysera は 3 層の型システムを通じて完全な型安全性を維持します:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## 次のステップ {#whats-next}

- [アーキテクチャ](/ja/docs/core-concepts/architecture) - アーキテクチャの詳細解説
- [Repository パターン](/ja/docs/core-concepts/repository-pattern) - リポジトリについて学ぶ
- [Repository と DAL](/ja/docs/guides/dal-vs-repository) - 適切なデータアクセスパターンを選択する
- [トランザクション](/ja/docs/core-concepts/transactions) - トランザクション処理
- [バリデーション](/ja/docs/core-concepts/validation) - バリデーション戦略
- [エラーハンドリング](/ja/docs/core-concepts/error-handling) - エラーの型とパース
