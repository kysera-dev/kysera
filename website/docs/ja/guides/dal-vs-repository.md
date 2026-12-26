---
title: "Repository と DAL の比較"
description: "Repository パターンと関数型 DAL の使い分け"
slug: "/ja/docs/guides/dal-vs-repository"
locale: "ja"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository と関数型 DAL の比較 {#repository-vs-functional-dal}

Kysera はデータアクセスのアプローチとして **Repository パターン**（`@kysera/repository`）と**関数型 DAL**（`@kysera/dal`）の 2 つを提供しています。このガイドでは、プロジェクトに適したアプローチを選択するための判断基準を解説します。

## クイック判断ガイド {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## アーキテクチャの比較 {#architecture-comparison}

### Repository パターン {#repository-pattern}

Repository パターンは、データベーステーブルに対する**オブジェクト指向**のデータアクセス抽象化を提供します：

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### 関数型 DAL {#functional-dal}

関数型 DAL は、自動型推論を備えた**合成可能なクエリ関数**を提供します：

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## 機能比較 {#feature-comparison}

| 機能                           | Repository                              | 関数型 DAL                        |
| ------------------------------ | --------------------------------------- | --------------------------------- |
| **パラダイム**                 | オブジェクト指向                        | 関数型                            |
| **抽象化レベル**               | 高（Repository メソッド）               | 低（クエリ関数）                  |
| **型推論**                     | 明示的なジェネリクス                    | クエリからの自動推論              |
| **クエリインターセプタープラグイン** | ✅ ネイティブ対応                   | ✅ ネイティブ対応（`createExecutor` 経由） |
| **リポジトリ拡張プラグイン**   | ✅ ネイティブ対応                       | ❌ 非対応                         |
| **バリデーション**             | 組み込み（Zod、Valibot など）           | 手動                              |
| **トランザクション API**       | `repo.transaction()`                    | `withTransaction()`               |
| **バンドルサイズ**             | 約 12 KB                                | 約 7 KB                           |
| **学習コスト**                 | 中程度                                  | やや高い                          |
| **ボイラープレート**           | 多め                                    | 少なめ                            |
| **Tree-Shaking**               | 中程度                                  | 非常に高い                        |
| **テスト**                     | リポジトリをモック                      | 関数やコンテキストをモック        |
| **プラグインサポート**         | フルサポート                            | `createExecutor` 経由で対応       |

## アーキテクチャの詳細 {#architecture-deep-dive}

両パターンでプラグインがどのように動作するかを理解するには、内部アーキテクチャを確認する必要があります。

### プラグインシステムのアーキテクチャ {#the-plugin-system-architecture}

Kysera のプラグインシステムには 2 つの異なる仕組みがあります：

1. **クエリインターセプター**（`interceptQuery`） - 実行前にクエリビルダーを変更する
2. **リポジトリ拡張**（`extendRepository`） - リポジトリに新しいメソッドを追加する

どちらのパターンも `@kysera/executor` を通じて**クエリインターセプター**をサポートします。**リポジトリ拡張**をサポートしているのは Repository のみです。

### プラグインのインターセプトモデル {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### KyseraExecutor が DAL プラグインを有効にする仕組み {#how-kyseraexecutor-enables-dal-plugins}

`createQuery` 関数は、生の Kysely インスタンスまたは `KyseraExecutor` のどちらかを受け取ります：

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` は `DB_CONTEXT_SYMBOL` マーカーによって既存の `DbContext` を認識してそのまま通過させ、それ以外（生の Kysely または `KyseraExecutor`）は `createContext` でラップします。

`KyseraExecutor` を DAL クエリに渡すと、次のように処理されます：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

`KyseraExecutor` は `selectFrom`、`insertInto`、`updateTable`、`deleteFrom`、`replaceInto`（MySQL）、および `mergeInto` の呼び出しをインターセプトする **Proxy** であり、クエリビルダーを返す前にすべてのプラグインの `interceptQuery` フックを適用します。

### 技術的な違い {#the-technical-difference}

| 観点                       | Repository                                    | `createExecutor` ありの DAL     | `createExecutor` なしの DAL     |
| -------------------------- | --------------------------------------------- | ------------------------------- | ------------------------------- |
| **クエリ構築**             | リポジトリメソッド経由                        | `ctx.db.xxx()` を直接呼び出し   | `ctx.db.xxx()` を直接呼び出し   |
| **インターセプトポイント** | KyseraExecutor Proxy                          | KyseraExecutor Proxy            | なし                            |
| **クエリインターセプター** | ✅ サポート                                   | ✅ サポート                     | ❌ 利用不可                     |
| **リポジトリ拡張**         | ✅ サポート                                   | ❌ 利用不可                     | ❌ 利用不可                     |
| **メソッド拡張**           | `extendRepository` が CRUD メソッドをラップ   | 該当なし（ラップ対象メソッドなし） | 該当なし（ラップ対象メソッドなし） |

## プラグインシステム {#plugin-system}

### プラグインアーキテクチャ {#plugin-architecture}

Kysera プラグインには 2 つの統合メカニズムがあります：

1. **クエリインターセプター**（`interceptQuery`） - Repository と DAL（`KyseraExecutor` 経由）の両方で動作
2. **リポジトリ拡張**（`extendRepository`） - Repository パターンでのみ動作

### プラグインの動作原理 {#how-plugins-work}

プラグインは次のインターフェースで定義されます：

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### パターン別のプラグイン挙動 {#plugin-behavior-by-pattern}

| プラグイン              | Repository                                              | KyseraExecutor ありの DAL         | KyseraExecutor なしの DAL           |
| ----------------------- | ------------------------------------------------------- | --------------------------------- | ----------------------------------- |
| **@kysera/soft-delete** | `deleted_at IS NULL` を自動フィルタ + 拡張メソッド      | `deleted_at IS NULL` を自動フィルタ | 手動でのフィルタが必須              |
| **@kysera/timestamps**  | `created_at`/`updated_at` を自動設定                    | 該当なし（`extendRepository` を使用） | 手動での設定が必須                |
| **@kysera/audit**       | すべての変更を自動記録 + 拡張メソッド                   | 該当なし（`extendRepository` を使用） | 手動でのログ記録が必須            |
| **@kysera/rls**         | テナントによる自動フィルタ、アクセス検証                | テナントによる自動フィルタ        | コンテキストは利用可能、フィルタは手動 |

**重要なポイント：** soft-delete のフィルタリングや RLS のフィルタリングのように `interceptQuery` のみを使用するプラグインは、`KyseraExecutor` を使用することで DAL でも動作します。一方、audit の `restoreFromAudit()` メソッドや timestamps の自動設定のように `extendRepository` に依存するプラグインは Repository でのみ動作します。

### 例：論理削除（Soft Delete） {#example-soft-delete}

**Repository（自動フィルタリング + 拡張メソッド）：**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**createExecutor ありの DAL（自動フィルタリングのみ）：**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**createExecutor なしの DAL（手動フィルタリング）：**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## RLS（行レベルセキュリティ）の互換性 {#rls-row-level-security-compatibility}

### RLS を使用した Repository {#repository-with-rls}

RLS は Repository とシームレスに連携します（自動フィルタリング + 検証）：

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
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### RLS を使用した DAL（createExecutor 経由） {#dal-with-rls-via-createexecutor}

`createExecutor` を使用すると、RLS フィルタリングが自動的に適用されます：

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### createExecutor なしの DAL（手動フィルタリング） {#dal-without-createexecutor-manual-filtering}

`createExecutor` がない場合、RLS コンテキストは利用可能ですがフィルタリングは手動で行う必要があります：

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### RLS 機能のサポート状況 {#rls-feature-support}

| RLS 機能                        | Repository | createExecutor ありの DAL | createExecutor なしの DAL |
| ------------------------------- | ---------- | ------------------------- | ------------------------- |
| `rlsContext.runAsync()`         | ✅ 対応    | ✅ 対応                   | ✅ 対応                   |
| `rlsContext.getContextOrNull()` | ✅ 対応    | ✅ 対応                   | ✅ 対応                   |
| `rlsContext.asSystemAsync()`    | ✅ 対応    | ✅ 対応                   | ✅ 対応                   |
| SELECT の自動フィルタリング     | ✅ 対応    | ✅ 対応                   | ❌ 非対応                 |
| 変更操作の自動検証              | ✅ 対応    | ❌ 非対応（拡張メソッド） | ❌ 非対応                 |
| `repo.withoutRLS()`             | ✅ 対応    | ❌ 非対応（拡張メソッド） | ❌ 非対応                 |
| `repo.canAccess()`              | ✅ 対応    | ❌ 非対応（拡張メソッド） | ❌ 非対応                 |

## トランザクション処理 {#transaction-handling}

どちらのパターンもトランザクションをサポートしていますが、API が異なります：

### Repository のトランザクション {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### DAL のトランザクション {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## 両パターンの組み合わせ（CQRS-lite） {#combining-both-patterns-cqrs-lite}

`orm.transaction()` を使用した **CQRS-lite** パターンにより、同じアプリケーション内で両方のパターンを併用できます：

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="CQRS-lite パターン"}
`orm.transaction()` メソッドは、Repository と DAL の両パターンで動作する `DbContext` を作成します。どちらも同じプラグインインターセプターを共有するため、一貫した動作が保証されます。Repository ではさらにプラグインの拡張メソッドも利用できます。
:::

:::warning{title="Repository は自動的にトランザクションへ参加しません"}
`orm.createRepository()` で作成された Repository はベースのエグゼキューターにバインドされたままになります。`orm.transaction()` 内で `userRepo.create()` を直接呼び出すと、トランザクションの**外側**で実行され、書き込みがロールバックされなくなります。コールバック内では必ず `repo.withTransaction(trx)` で再バインドしてください。再バインドされた Repository でもすべてのプラグインは保持されます。
:::

## 各パターンを使い分ける基準 {#when-to-use-each-pattern}

### Repository を使うべきケース： {#use-repository-when}

- **リポジトリ拡張メソッド**（`restoreFromAudit()`、リポジトリのタイムスタンプ自動設定）が必要
- すべての操作で**自動バリデーション**（Zod、Valibot など）が必要
- チームが **OOP パターン**を好む
- すべてのテーブルで**一貫した API** を提供したい
- **従来型のレイヤードアーキテクチャ**を構築している
- プラグインのクエリインターセプターと拡張メソッドの両方が必要

### createExecutor ありの DAL を使うべきケース： {#use-dal-with-createexecutor-when}

- **クエリインターセプタープラグイン**（論理削除フィルタリング、RLS フィルタリング）が必要
- CRUD を超えた**複雑でカスタムなクエリ**が必要
- **関数型プログラミング**のパターンを好む
- クエリから**最大限の型推論**を引き出したい
- **バンドルサイズ**が重要（Repository の 12 KB に対して 7 KB）
- **垂直スライスアーキテクチャ（Vertical Slice Architecture）**を採用している
- 機能コードの近くにクエリを**コロケーション（colocate）**したい
- リポジトリ拡張メソッドは不要

### createExecutor なしの DAL を使うべきケース： {#use-dal-without-createexecutor-when}

- プラグインが一切不要
- **最小限のオーバーヘッド**で Kysely に直接アクセスしたい
- シンプルな CRUD 操作を構築している
- プラグイン機能は必要なときに手動で実装すれば十分

### 両方を併用すべきケース： {#use-both-when}

- フルプラグインサポートを活用した**書き込み操作**（create、update、delete）に Repository を使用
- **複雑な読み取り操作**（レポート、分析、集計）に DAL を使用
- `createExecutor` を通じて両パターン間でプラグインを共有したい
- チームごとに異なる設計方針がある
- 一方のパターンからもう一方へ段階的に移行している

## 移行ガイド {#migration-guide}

### Repository から DAL への移行 {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### DAL から Repository への移行 {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## ベストプラクティス {#best-practices}

### Repository の場合 {#for-repository}

1. **リポジトリを薄く保つ** - データアクセスのみを行い、ビジネスロジックは含めない
2. 依存性注入には**ファクトリーパターンを使用する**
3. 作成・更新操作に対して**明確なスキーマを定義する**
4. **プラグインを手動で並べ替えない** - 実行順序は配列の並び順ではなく、プラグインの `priority`（RLS 1000 → ソフトデリート 500 → タイムスタンプ 100 → 監査 50）によって決まる

### DAL の場合 {#for-dal}

1. 一般的な操作向けに**再利用可能なクエリ関数を作成する**
2. **合成ユーティリティを使用する**（`compose`、`parallel`、`chain`）
3. 横断的関心事のために**ミドルウェアヘルパーを作成する**
4. トランザクションが必要な操作には **`createTransactionalQuery` を使用する**

### 両パターン共通 {#for-both}

1. 混乱を避けるため、**いずれか 1 つのパターンを主軸として選択する**
2. プロジェクトの README に**選択した方針を記載する**
3. 各モジュールや機能内で**一貫性を保つ**
4. **徹底的にテストする** - どちらのパターンも異なるテスト手法が必要となる

## 関連項目 {#see-also}

- [Repository API](/ja/docs/api/repository) - Repository パターンのリファレンス
- [DAL API](/ja/docs/api/dal) - 関数型 DAL のリファレンス
- [プラグイン概要](/ja/docs/plugins/overview) - プラグインシステムのアーキテクチャ
- [RLS プラグイン](/ja/docs/plugins/rls) - 行レベルセキュリティ（Row-Level Security）
- [ベストプラクティス](/ja/docs/guides/best-practices) - 本番環境向けパターン
