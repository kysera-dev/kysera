---
title: "マイグレーションガイド v0.6 → v0.7"
description: "Kysera v0.6 から v0.7 へのアップグレードガイド"
slug: "/ja/docs/guides/migration-v07"
locale: "ja"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# マイグレーションガイド: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

このガイドでは、Kysera v0.6 から v0.7 へのマイグレーションについて説明します。v0.7 では**統合実行レイヤー（Unified Execution Layer）**が導入され、Repository パターンと DAL パターンの両方でプラグインをシームレスに動作させる重要なアーキテクチャ改善が行われています。

## 概要 {#overview}

**Version 0.7** は以下の機能を導入するメジャーリリースです:

- **@kysera/executor** - プラグイン対応クエリ実行のための新しい基盤パッケージ
- **統合プラグインシステム** - Repository パターンと DAL パターンの両方でプラグインが動作
- **MSSQL (SQL Server) サポート** - Microsoft SQL Server の完全サポート
- **Dialect 対応ページネーション** - 各データベース方言（Dialect）に最適化されたページネーション
- **改良されたプラグインアーキテクチャ** - パフォーマンスと柔軟性の向上

:::tip{title="ほとんどのユーザーには破壊的変更はありません"}
プラグインなしで Repository または DAL を使用している場合、**コードの変更は不要です**。v0.7 の API は後方互換性を維持しています。このガイドでは、新しいプラグイン機能を活用したいユーザー向けの移行手順を中心に説明します。
:::

## v0.7 の新機能 {#whats-new-in-v07}

### 1. 統合実行レイヤー (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

v0.7 における最大の変更点は、Kysely とデータアクセスレイヤーの間に位置する新しい基盤パッケージ `@kysera/executor` の導入です:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

v0.6 では各パターンが Kysely と直接やり取りしていたため、プラグインの動作は Repository 内に限定されていました。v0.7 では両方のパターンが単一の executor を共有し、どのパターンから発行されたクエリであっても同じプラグインのインターセプトが適用されます。

**主なメリット:**

- **単一のプラグインシステム** - プラグインを一度書けば、Repository と DAL の両方で使用可能
- **ゼロオーバーヘッド** - プラグインが有効でない場合のパフォーマンス低下なし
- **型安全性** - Kysely の型を保持した完全な TypeScript サポート
- **トランザクション伝播** - トランザクション内でもプラグインが自動的に動作

### 2. プラグインシステムの改善 {#2-plugin-system-improvements}

**v0.6 プラグインアーキテクチャ:**
- クエリインターセプターは Repository パターンでのみ動作
- DAL はプラグインをサポートしていなかった
- 各パターンが独自のプラグイン読み込み機構を持っていた

**v0.7 プラグインアーキテクチャ:**
- `createExecutor` が統合されたプラグインインターセプトを提供
- Repository と DAL の両方でクエリインターセプタープラグインを使用可能
- Repository はさらに拡張プラグイン（restore()、softDelete() など）をサポート
- すべてのパターンで一貫したプラグイン動作を実現

### 3. MSSQL (SQL Server) サポート {#3-mssql-sql-server-support}

Microsoft SQL Server の完全サポートが追加されました:

- `OFFSET/FETCH NEXT` を使用した MSSQL 固有のページネーション
- `TOP` 句の最適化を伴うカーソルページネーション
- 適切な Dialect 検出と SQL 生成
- すべてのページネーション関数でオプションの `dialect: 'mssql'` パラメータを受け付け

### 4. Dialect 対応ページネーション {#4-dialect-aware-pagination}

ページネーション関数が各データベース向けに最適化されました:

| データベース | オフセットページネーション | カーソルページネーション |
| ------------ | -------------------------- | ------------------------ |
| PostgreSQL   | `LIMIT/OFFSET`             | 標準的な WHERE 句        |
| MySQL        | `LIMIT/OFFSET`             | 標準的な WHERE 句        |
| SQLite       | `LIMIT/OFFSET`             | 標準的な WHERE 句        |
| MSSQL        | `OFFSET/FETCH NEXT`        | `TOP` 句                 |

## 破壊的変更 {#breaking-changes}

:::warning{title="破壊的変更"}
v0.7 はほぼ後方互換性を備えていますが、いくつか注意すべき破壊的変更があります。
:::

### 1. パッケージ依存関係 {#1-package-dependencies}

`@kysera/executor` がプラグインシステムの基盤となりました:

- `@kysera/repository` と `@kysera/dal` はこれを**通常の依存関係**として含んでおり、一緒に自動的にインストールされます
- プラグインパッケージ（`@kysera/soft-delete`、`@kysera/rls` など）はこれを **peer dependency** として宣言します

**必要な対応:** `@kysera/executor` から直接インポートする場合（例: `createExecutor`）、またはパッケージマネージャーが peer dependencies を自動インストールしない場合にのみ、`@kysera/executor` を明示的に追加してください:

```bash
pnpm add @kysera/executor
```

### 2. プラグインアーキテクチャの変更 {#2-plugin-architecture-changes}

**v0.6:** プラグインは `createORM()` またはリポジトリファクトリーに直接渡されていました。

**v0.7:** 最初に `createExecutor()` を通じてプラグインを読み込み、その executor を `createORM()` に渡します。

**変更前 (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**変更後 (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="簡略化された API"}
実際のところ、v0.7 でも利便性のために `createORM()` は引き続きプラグインを受け付けます！どちらのアプローチも動作します:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Repository と DAL の両方のパターンでプラグインを共有する場合は、**Approach 2** を使用してください。
:::

### 3. DAL プラグインサポート {#3-dal-plugin-support}

**v0.6:** DAL クエリには**プラグインサポートがありませんでした**。フィルタリングはすべて手動で行う必要がありました。

**v0.7:** DAL クエリは `createExecutor()` 経由でプラグインをサポートします。

**変更前 (v0.6) - 手動フィルタリング:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**変更後 (v0.7) - 自動フィルタリング:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. MSSQL ページネーションでの ORDER BY 必須化 {#4-mssql-pagination-requires-order-by}

MSSQL の `OFFSET/FETCH NEXT` 構文では `ORDER BY` 句が**必須**です:

**変更前 (v0.6) - ORDER BY なしで動作する場合がある:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**変更後 (v0.7) - MSSQL では ORDER BY が必須:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Dialect の指定"}
`dialect` パラメータは自動検出**されません**。指定しない限り、`paginate` と `paginateCursor` は標準の `LIMIT/OFFSET` SQL を出力します。PostgreSQL、MySQL、SQLite は指定なしで動作しますが、MSSQL では `dialect: 'mssql'` を渡す必要があります。実行時に Dialect を取得するには、`@kysera/core` の `detectDialect(db)` を使用してください。
:::

## マイグレーション手順 {#migration-steps}

### ステップ 1: 依存関係の更新 {#step-1-update-dependencies}

すべての Kysera パッケージを v0.7.x に更新します:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**v0.7 での新規追加:**
- プラグインを使用する場合は `@kysera/executor` が必要になりました

### ステップ 2: インポートの更新 {#step-2-update-imports}

基本的な使い方ではインポートの変更は不要です。プラグインを使用する場合は、`createExecutor` をインポートするとよいでしょう:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### ステップ 3: Repository パターンの更新（プラグインを使用している場合） {#step-3-update-repository-pattern-if-using-plugins}

プラグイン付きで Repository パターンを使用している場合:

**変更前 (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**変更後 (v0.7) - オプション 1（後方互換）:**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**変更後 (v0.7) - オプション 2（DAL + Repository での推奨）:**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**なぜオプション 2 なのか？** Repository パターンと DAL パターンの両方を使用している場合、オプション 2 を使うことで両方のパターン間で**同じ executor とプラグインを共有**できます。

### ステップ 4: DAL パターンの更新（新規プラグインサポート） {#step-4-update-dal-pattern-new-plugin-support}

DAL パターンでも `createExecutor` を通じてプラグインがサポートされるようになりました:

**変更前 (v0.6) - プラグインなし:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**変更後 (v0.7) - プラグインあり:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**トランザクションも動作します:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### ステップ 5: MSSQL 向けページネーションの更新（該当する場合） {#step-5-update-pagination-for-mssql-if-applicable}

MSSQL を使用している場合は、すべてのオフセットページネーションクエリに `ORDER BY` 句が含まれていることを確認してください:

**変更前 (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**変更後 (v0.7) - MSSQL では ORDER BY が必須:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**カーソルページネーション（MSSQL 最適化）:**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### ステップ 6: テストの更新 {#step-6-update-tests}

プラグインを使用してテストを行っている場合は、テストセットアップを更新してください:

**変更前 (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**変更後 (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="リソースのクリーンアップ"}
テスト内やアプリケーションのシャットダウン時には、プラグインのリソース（接続、タイマーなど）をクリーンアップするために、必ず `destroyExecutor(executor)` を呼び出してください。`executor.destroy()` は基盤となる Kysely インスタンスのみを破棄し、プラグインの `onDestroy` フックは実行**しません**。
:::

## v0.7 で追加された機能 {#new-features-in-v07}

### 1. CQRS-lite パターン (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

同じアプリケーション内で、**共有プラグイン**を使って Repository パターンと DAL パターンの両方を使用できるようになりました:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**メリット:**
- 書き込みには Repository を使用（`softDelete()`、`restore()` などの拡張メソッド付き）
- 複雑な読み取りには DAL を使用（より優れた型推論、低オーバーヘッド）
- 両方のパターン間でプラグインを共有
- 両方のパターンにまたがる単一のトランザクション

### 2. Executor の設定 {#2-executor-configuration}

実行時にプラグインの動作を設定できます:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. プラグインのライフサイクルフック {#3-plugin-lifecycle-hooks}

プラグインは `onInit` および `onDestroy` ライフサイクルフックをサポートするようになりました:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. プラグインの検証 {#4-plugin-validation}

自動プラグイン検証により、競合や不足している依存関係が検出されます:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**検証項目:**
- プラグイン名の重複
- 不足している依存関係
- 競合するプラグイン
- 循環依存

### 5. 生のデータベースアクセス {#5-raw-database-access}

必要に応じてプラグインインターセプターをバイパスできます:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**ユースケース:**
- データベース全体へのアクセスを必要とする管理操作
- プラグインの内部クエリ（二重フィルタリングの回避）
- パフォーマンスが重要なクエリ

### 6. マルチデータベーステスト {#6-multi-database-testing}

現在の Kysera チェックアウトに対してマイグレーションを確認する際は、使い捨てのサービス上でマルチデータベーススイートを実行してください。ルートコマンドは `xec test-docker` に委譲されます。Docker Compose が PostgreSQL と MySQL を提供します。

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

CI がすでに専用のテストサービスをプロビジョニングしている場合は、ホストとポートを設定し、準備完了を待ってからスイートを直接実行してください。

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## 非推奨のお知らせ {#deprecation-notices}

### 1. プラグイン使用時の直接的な Kysely インスタンス（ソフト非推奨） {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**非推奨の内容:**
プラグインを使用する際に、生の Kysely インスタンスを Repository または DAL に渡すこと。

**現在の動作 (v0.7):**
引き続き動作しますが、DAL ではプラグインがクエリをインターセプトしません。

**推奨アプローチ:**
プラグインをサポートするために `createExecutor()` を使用してください:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**スケジュール:**
- v0.7: ソフト非推奨（ドキュメントでの警告）
- v0.8: コンソールでの非推奨警告
- v1.0: プラグインに executor が必須になる可能性あり

### 2. @kysera/dialects のヘルパー関数（ソフト非推奨） {#2-helper-functions-in-kyseradialects-soft-deprecation}

**非推奨の内容:**
`tableExists(db, table, dialect)` のようなヘルパー関数。

**推奨アプローチ:**
アダプターパターンを使用してください:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**スケジュール:**
- v0.7: ソフト非推奨（ドキュメントでの推奨案内）
- 将来のバージョン: アダプターパターンへの移行に伴い削除される可能性あり

## トラブルシューティング {#troubleshooting}

### 問題: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**原因:** peer dependency が不足しています。

**解決策:** `@kysera/executor` をインストールしてください:

```bash
pnpm add @kysera/executor
```

### 問題: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**原因:** MSSQL の `OFFSET/FETCH NEXT` 構文では ORDER BY 句が必要です。

**解決策:** クエリに `.orderBy()` を追加してください:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### 問題: DAL クエリでプラグインが適用されない {#issue-plugins-not-applying-in-dal-queries}

**原因:** executor ではなく生の Kysely インスタンスを渡しています。

**解決策:** executor を作成し、DAL クエリに渡してください:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### 問題: テストでのメモリリーク {#issue-memory-leak-in-tests}

**原因:** テスト後に executor を破棄していません。

**解決策:** クリーンアップ処理で `destroyExecutor(executor)` を呼び出してください:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### 問題: アップグレード後の型エラー {#issue-type-errors-after-upgrade}

**原因:** 型定義が古くなっています。

**解決策:** キャッシュをクリアして再ビルドしてください:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## パフォーマンスに関する考慮事項 {#performance-considerations}

### プラグイン未使用時のゼロオーバーヘッド {#zero-overhead-when-no-plugins}

プラグインが登録されていない場合や、プラグインがインターセプターを使用しない場合、executor のオーバーヘッドは**ゼロ**です。

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### プラグインのインターセプトによるオーバーヘッド {#plugin-interception-overhead}

ベンチマーク結果（素の Kysely との比較）:

| シナリオ                       | オーバーヘッド |
| ------------------------------ | -------------- |
| 素の Kysely                    | 1.0x           |
| プラグインなしの Executor      | ~1.0x          |
| プラグイン 1 個の Executor     | ~1.1x          |
| プラグイン 3 個の Executor     | ~1.2x          |
| プラグイン 5 個の Executor     | ~1.3x          |

**最適化:** 特定のプラグインはグローバルではなく、必要な箇所でのみ使用してください。

### トランザクションのパフォーマンス {#transaction-performance}

トランザクションは最小限のオーバーヘッドでプラグインを継承します。

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## テストのアップデート {#testing-updates}

### マルチデータベーステスト {#multi-database-testing}

現在の Kysera チェックアウト環境で PostgreSQL および MySQL とともに実験的な SQL Server を含めるには、同じ [Docker セットアップ](/ja/docs/guides/multi-database#docker-setup) で `--mssql` を使用します。起動、テスト実行、クリーンアップは Xec が管理します。

```bash
pnpm test:docker --mssql
```

### テストユーティリティ {#test-utilities}

v0.7 の新しいテストユーティリティ:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## 次のステップ {#next-steps}

v0.7 への移行後:

1. **Executor のドキュメントを読む:** [API リファレンス](/ja/docs/api/executor)
2. **プラグイン機能を探る:** [プラグインの概要](/ja/docs/plugins/overview)
3. **ベストプラクティスを確認する:** [ベストプラクティスガイド](/ja/docs/guides/best-practices)
4. **CQRS-lite パターンを試す:** [Repository と DAL の比較ガイド](/ja/docs/guides/dal-vs-repository)
5. **MSSQL サポートを確認する:** [Dialects API](/ja/docs/api/dialects)

## ヘルプの入手 {#getting-help}

移行中に問題が発生した場合:

- **ドキュメント:** [API リファレンス](/ja/docs/api/overview)を確認してください
- **GitHub Issues:** [バグの報告や質問をする](https://github.com/kysera-dev/kysera/issues)

## 関連項目 {#see-also}

- [Executor API](/ja/docs/api/executor) - 完全な executor リファレンス
- [Repository API](/ja/docs/api/repository) - Repository パターンリファレンス
- [DAL API](/ja/docs/api/dal) - 関数型 DAL リファレンス
- [ベストプラクティス](/ja/docs/guides/best-practices) - 本番環境向けパターン
- [Repository と DAL の比較](/ja/docs/guides/dal-vs-repository) - パターン比較
- [ページネーションガイド](/ja/docs/guides/pagination) - MSSQL ページネーションサポート
- [Dialects API](/ja/docs/api/dialects) - マルチデータベースサポート
