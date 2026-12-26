---
title: "@kysera/dal"
description: "関数型データアクセス層（Functional DAL）API リファレンス"
slug: "/ja/docs/api/dal"
locale: "ja"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Kysera 向けの関数型データアクセス層（Functional Data Access Layer）— クエリ関数、コンテキストの受け渡し、プラグインサポート、合成ユーティリティを提供します。

## インストール {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## 概要 {#overview}

**依存関係:** `@kysera/core`、`@kysera/executor`（peer: kysely >=0.29.0）

`@kysera/dal` は、従来のリポジトリパターンの代替として、データベースアクセスに対する関数型のアプローチを提供します。クラスやメソッドの代わりに、合成可能で型安全、かつテストしやすい**クエリ関数**を記述します。

:::info
論理削除（soft-delete）フィルターや RLS ポリシーなどのクエリインターセプターを共有するには、Kysera エグゼキューターを渡してください。タイムスタンプの注入や監査ログ記録はリポジトリの拡張機能です。DAL による直接の書き込みでは、これらの機能を独自に処理する必要があります。
:::

## 主な機能 {#key-features}

- **クエリ関数** - リポジトリメソッドの代わりに純粋関数を使用
- **型推論** - クエリから戻り値の型を自動的に推論
- **コンテキストの受け渡し** - 明示的なデータベースコンテキスト（DI コンテナ不要）
- **プラグインサポート** - `@kysera/executor` 統合による自動的なプラグインインターセプト
- **トランザクションサポート** - 自動的なプラグイン伝播を備えたファーストクラスのトランザクション処理
- **合成ユーティリティ** - `compose`、`chain`、`parallel`、`conditional`、`mapResult` によるクエリの組み合わせ
- **軽量な依存関係** - ランタイム依存は `@kysera/core` と `@kysera/executor` のみ（peer: Kysely）
- **完全な型付け** - strict モード有効時の完全な TypeScript サポート

## クイックスタート {#quick-start}

### 基本的な使い方（プラグインなし） {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### プラグインあり（KyseraExecutor 経由） {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## コアコンセプト {#core-concepts}

### クエリ関数 {#query-functions}

クエリ関数は Functional DAL の構成要素です。データベースコンテキストと引数を受け取り、結果を含む Promise を返します：

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**戻り値の型推論:** TypeScript はクエリから戻り値の型を自動的に推論します：

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### データベースコンテキスト {#database-context}

`DbContext` は Kysely インスタンス、Transaction、または KyseraExecutor のいずれかをラップし、実行コンテキストに関するメタデータを提供します：

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### トランザクション {#transactions}

`withTransaction()` は、アクティブなエグゼキューターチェーン、プラグインのメタデータ、およびスキーマを保持します。無効化されたインターセプターは無効のまま維持されます。トランザクションに属するすべてのクエリに、コールバックのコンテキストを渡してください。リポジトリと混在させる場合は、[トランザクションのリバインド](/ja/docs/core-concepts/transactions)を使用してください。

トランザクション内で複数のクエリをアトミックに実行します：

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**トランザクションにおけるプラグインの伝播:** `KyseraExecutor` を使用する場合、プラグインはトランザクションコンテキストへ自動的に伝播されます：

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## 合成ユーティリティ {#composition-utilities}

### compose {#compose}

2つのクエリを順次合成します：

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

複数の変換をチェーンします：

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

複数のクエリを並列に実行します：

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

条件付きで実行します：

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

配列の結果を変換します：

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## API リファレンス {#api-reference}

### コンテキスト管理 {#context-management}

#### createContext {#createcontext}

任意のデータベースインスタンスからデータベースコンテキストを作成します。

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**パラメータ:**

- `db` - データベースインスタンス（Kysely、Transaction、KyseraExecutor、または KyseraTransaction）
- `options` - オプションの設定オブジェクトまたは真偽値（`isTransaction` との後方互換性のための boolean）

**戻り値:** 以下のプロパティを持つ `DbContext<DB>`

- `db` - データベースインスタンス（指定された場合はスキーマでラップ済み）
- `isTransaction` - コンテキストがトランザクション内であるかを示す真偽値
- `schema` - PostgreSQL スキーマ（指定された場合）

**補足:**

- 生の Kysely インスタンスとプラグイン対応の KyseraExecutor の両方をサポートします
- KyseraExecutor を使用する場合、プラグインはコンテキスト内に自動的に保持されます
- トランザクション状態はデータベースインスタンス上の `isTransaction` プロパティによって検出されます
- コンテキストはイミュータブル（不変）です — 変更を行うと新しいコンテキストが返されます
- `schema` が指定された場合、db インスタンスは `.withSchema(schema)` でラップされます

**@kysera/executor との統合:**

`createContext()` に `KyseraExecutor` を渡すと、そのエグゼキューターのプラグインインターセプターは、コンテキストを使用するすべてのクエリで自動的に利用可能になります。これにより、追加の設定なしで DAL クエリに自動フィルタリング（論理削除、RLS）を適用できます。

**例:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

スキーマをスコープとしたコンテキストを作成する便利な関数です。

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**パラメータ:**

- `db` - データベースまたはエグゼキューターインスタンス（トランザクションは不可 — トランザクションには `createContext` を使用してください）
- `schema` - すべてのクエリをスコープする PostgreSQL スキーマ名

**戻り値:** スキーマが適用された `DbContext<DB>`

**補足:**

- スキーマのみが必要な場合、`createContext` よりもシンプルな API です
- `Transaction<DB>` や `KyseraTransaction<DB>` は受け付けません（トップレベルのみ）
- 内部的には `createContext(db, { schema })` を呼び出します

**ユースケース:**

1. **マルチテナントアプリケーション（テナントごとのスキーマパターン）:**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **ドメイン分離:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

データベースコンテキストを使用して関数を実行します。

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

トランザクションなしでコンテキストを作成します。Kysely インスタンスと KyseraExecutor インスタンスの両方をサポートします。

**例:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

コンテキストがトランザクション内にあるかどうかを確認します。

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**例:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

受け入れ可能な任意の入力を `DbContext` に正規化します。

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

すでに `DbContext` である場合（`isDbContext()` で検出）は入力をそのまま返し、それ以外の場合は `createContext()` でラップします。これは組み込みの合成ユーティリティ（`compose`、`chain`、`parallel` など）が内部で使用しているものと同じノーマライザーです。独自のコンビネーターを作成する際に、コンテキストと生のデータベースインスタンスのどちらでも受け取れるようにしたい場合に使用してください：

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### クエリ作成 {#query-creation}

#### createQuery {#createquery}

型付きのクエリ関数を作成します。

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

クエリ関数は Functional DAL の中核となる構成要素です。データベースコンテキストと引数を受け取り、Promise を返します。戻り値の型はクエリから自動的に推論されます。生の Kysely インスタンスとプラグイン対応の KyseraExecutor の両方をサポートします。

**例:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

トランザクションを必須とするクエリ関数を作成します。

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

トランザクションコンテキスト外で呼び出された場合はエラーをスローします。

**例:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

トランザクション内で関数を実行します。

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**パラメータ:**

- `db` - データベースインスタンス（Kysely または KyseraExecutor）あるいは既存の `DbContext`（スキーマの保持とセーブポイントのネストを有効にするにはコンテキストを渡します）
- `fn` - トランザクションコンテキスト内で実行する関数
- `options` - オプションのトランザクション設定（分離レベル、ロガー、ロールバックエラーハンドリング — 下記参照）

**戻り値:** `Promise<T>` - 関数の実行結果

**補足:**

- データベースが `KyseraExecutor` の場合、`wrapTransaction()` を使用してプラグインがトランザクションコンテキストに自動的に伝播されます
- プレーンな Kysely インスタンスの場合、プラグインなしの標準の Kysely トランザクションを作成します
- 関数は `isTransaction: true` を持つ `DbContext<DB>` を受け取ります
- Kysely のトランザクションセマンティクス（成功時に自動コミット、エラー時に自動ロールバック）に従います
- 既存の `DbContext`（例: `createSchemaContext` で作成したもの）を渡すと、トランザクションコンテキスト内でもそのスキーマが保持されます

**ネストしたトランザクション（セーブポイント）:**

`withTransaction()` はネストをサポートしています。既存のトランザクション内で呼び出された場合、新しいトップレベルトランザクションを開くのではなく、自動的にセーブポイントを作成します（`SAVEPOINT kysera_sp_N`、MSSQL では `SAVE TRANSACTION`）。成功するとセーブポイントは解放され、ネストした関数がエラーをスローした場合はそのセーブポイントのみがロールバックされ、外側のトランザクションは維持されます：

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

セーブポイントを取得するために、トランザクション内で `ctx.db.transaction().execute()` を呼び出さ**ないでください** — これはネストしたトップレベルトランザクションを試みることになり、Kysely 0.29 では拒否されます。代わりにネストした `withTransaction()` 呼び出しを使用してください。

**トランザクションオプション:**

`options` パラメータでは分離レベルを指定できます：

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**注記:** `isolationLevel` オプションは Kysely に渡されますが、すべてのデータベースドライバーでサポートされているわけではありません。分離レベルのサポート状況については、お使いのデータベースおよびドライバーのドキュメントを確認してください。

**例:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**KyseraExecutor 使用時（プラグイン伝播あり）:**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### 合成ユーティリティ {#composition-utilities-1}

#### compose {#compose-1}

2つのクエリ関数を順次合成します。最初のクエリの結果が2番目のクエリに渡されます。

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**例:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

クエリ結果に対して複数の操作をチェーンします。

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

7つ以上の変換が必要な場合は、チェーンされたクエリをさらにチェーンできます：`chain(chain(getUser, t1, ..., t7), t8, t9)`。

**例:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

複数のクエリを並列に実行します。すべてのクエリが同じ引数を受け取り、同時に実行されます。

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**例:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

クエリを条件付きで実行します。

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**例:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

クエリ結果に対してマップ処理を行います。

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**例:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## TypeScript 型 {#typescript-types}

### DbContext {#dbcontext}

クエリ関数用のデータベースコンテキストです。生の Kysely インスタンスとプラグイン対応の KyseraExecutor の両方をサポートします。

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="コンテキストは必ず API 経由で作成してください"}
`DbContext` には `[DB_CONTEXT_SYMBOL]: true` マーカープロパティが含まれます。`{ db, isTransaction: false }` のような手書きのオブジェクトリテラルにはこのマーカーがないため、`isDbContext()` で失敗し、DAL 関数によって生のデータベースインスタンスとして扱われてしまいます（結果としてスキーマの保持などが失われます）。コンテキストは必ず `createContext()`、`createSchemaContext()`、または `toContext()` で作成してください。
:::

**Schema プロパティ:**

`schema` が設定されている場合、`ctx.db` を通じて実行されるすべてのクエリは、デフォルト（通常は 'public'）ではなく指定された PostgreSQL スキーマを使用します。スキーマは Kysely の `.withSchema()` メソッドによって適用されます。

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

クエリ関数のシグネチャです。クエリ関数はデータベースコンテキストまたは任意のデータベースインスタンスと引数を受け取り、結果を含む Promise を返します。

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

トランザクション実行用のオプションです。

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**注:** `isolationLevel` オプションはトップレベルのトランザクションにのみ適用され、トランザクション開始前に Kysely の `transactionBuilder.setIsolationLevel()` によって設定されます。ネストされた（セーブポイントの）呼び出しでは無視されます。また、ドライバーによってサポート状況が異なるため、分離レベルのサポートについてはお使いのデータベースおよびドライバーのドキュメントをご確認ください。

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

ロガーのサポートとロールバックエラーハンドリングを備えた拡張トランザクションオプションです。

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**例:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

トランザクションコンテキスト外でトランザクション必須のクエリが実行されたときにスローされるエラーです。

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

一貫したエラー階層のため `@kysera/core` の `DatabaseError` を継承しており、`code: 'DB_TRANSACTION_FAILED'` を保持し、`.toJSON()` をサポートしています。

**デフォルトメッセージ:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**スローされるタイミング:** `createTransactionalQuery()` で作成されたクエリがトランザクション外で呼び出されたとき。

**例:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### 型推論ユーティリティ {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

並列クエリ実行の結果型です。

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**注:** この型には `DB`（データベーススキーマ）、`TArgs`（クエリ引数）、`T`（クエリオブジェクト）の 3 つの型パラメーターがあります。

### 高度なシンボルとユーティリティ {#advanced-symbols-and-utilities}

高度なユースケース（テスト、カスタムコンテキスト検出、デバッグ）のために、DAL は内部シンボルをエクスポートしています。

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**エクスポートされるシンボル:**

- **`DB_CONTEXT_SYMBOL`** - `DbContext` オブジェクトを識別するためのシンボル。オブジェクトがコンテキストかどうかを確認します: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - `withTransaction()` の実行中にデータベースインスタンスへ設定されるシンボルマーカー。ネストされたトランザクションの検出に使用されます。
- **`SAVEPOINT_COUNTER_SYMBOL`** - データベースインスタンスに対して発行された最後のセーブポイント ID をミラーリングするシンボル。カウンター自体はプロセス全体でグローバルかつ単調増加であり、セーブポイント名（`kysera_sp_N`）はトランザクションごとに `1..n` で番号付けされるのではなく、プロセス全体で一意になります。これにより、派生インスタンス（`withSchema()` や executor の再ラップ）が関わる場合でも名前の衝突がないことが保証されます。

**型ガード:**

- **`isDbContext<DB>(obj)`** - `obj` が有効な `DbContext` オブジェクトである場合に `true` を返す型ガード

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="内部シンボル"}
これらのシンボルは高度なユースケースのためにエクスポートされていますが、内部 API とみなされます。必要な場合（テスト、デバッグ、カスタムコンテキスト管理など）にのみ使用してください。シンボルの値はバージョン間で変更される可能性があります。
:::

### 再エクスポートされる Executor 型 {#re-exported-executor-types}

利便性のため、`@kysera/dal` は `@kysera/executor` から型を再エクスポートしています。

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**再エクスポートされる型:**

- **`Plugin`** - カスタムプラグインを作成するためのプラグインインターフェース
- **`KyseraExecutor<DB>`** - プラグイン対応の Kysely ラッパー型
- **`KyseraTransaction<DB>`** - プラグイン対応の Transaction ラッパー型
- **`AnyKyseraExecutor<DB>`** - KyseraExecutor または KyseraTransaction のユニオン型
- **`QueryBuilderContext`** - `interceptQuery` フックに渡されるコンテキスト
- **`ExecutorConfig`** - executor 作成用の設定
- **`KyseraExecutorMarker<DB>`** - executor を識別するためのマーカーインターフェース
- **`PluginValidationDetails`** - プラグイン検証エラーの詳細情報
- **`PluginValidationErrorType`** - プラグイン検証エラーの種類

**再エクスポートされるクラス:**

- **`PluginValidationError`** - プラグインの検証に失敗したときにスローされるエラー

:::note{title="再エクスポートされない Executor 関数"}
`createExecutor()`、`destroyExecutor()`、`isKyseraExecutor()`、`getPlugins()`、`getRawDb()`、`wrapTransaction()` などの関数は、`@kysera/dal` からは再エクスポート**されません**。これらは `@kysera/executor` から直接インポートしてください。

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**スキーマ関連関数（DAL 固有）:**

- **`createSchemaContext()`** - スキーマスコープのコンテキストを作成します（上記を参照）
- **`CreateContextOptions`** - `schema` プロパティを持つオプションインターフェース

executor の型と関数の詳細については、[@kysera/executor のドキュメント](/ja/docs/api/executor)を参照してください。

### トランザクションにおけるスキーマの保持 {#schema-preservation-in-transactions}

スキーマが有効なコンテキストで `withTransaction()` を使用する場合、（`ctx.db` ではなく）**コンテキスト自体**を渡すとスキーマが自動的に保持されます。

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**仕組み:**

1. `withTransaction()` は第 1 引数を `isDbContext()` でチェックします。親の `schema` を公開するのは（`DB_CONTEXT_SYMBOL` マーカーを持つ）本物の `DbContext` のみです
2. トランザクションは親のスキーマを使用して `.withSchema()` でラップされます
3. 結果として得られるコンテキストには、`isTransaction: true` と `schema` の両方が設定されます
4. ネストされたセーブポイントでもスキーマが保持されます

:::caution{title="ctx.db ではなくコンテキストを渡してください"}
コンテキストの代わりに `ctx.db`（または生の executor）を渡すと、`isDbContext()` が `false` を返し、`txCtx.schema` は `undefined` になります。`txCtx.schema === 'tenant_123'` の保証は、`DbContext` 自体が `withTransaction()` に渡された場合にのみ成立します。
:::

## プラグイン統合 {#plugin-integration}

:::tip{title="KyseraExecutor との統合"}
**DAL はプラグインサポートのために `@kysera/executor` とシームレスに統合されます！** DAL クエリに `KyseraExecutor` を渡すと、`@kysera/soft-delete` や `@kysera/rls` のようなクエリインターセプタープラグインが自動的に適用されます。
:::

### プラグインサポートの仕組み {#how-plugin-support-works}

DAL は `@kysera/executor` と統合してプラグインサポートを実現しています。この統合はプラグインシステムの 2 つのメカニズムを通じて機能します。

1. **`interceptQuery`** - クエリビルダーを変更します（WHERE 句、フィルター、ポリシーを追加） - **✅ KyseraExecutor を介して DAL で完全サポート**
2. **`extendRepository`** - リポジトリにメソッドを追加します（softDelete、restore など） - **⚠️ リポジトリ専用（DAL には適用不可）**

### DAL でのプラグインの使用 {#using-plugins-with-dal}

DAL でプラグインを使用するには、プラグインを指定して `KyseraExecutor` を作成し、クエリ関数に渡します。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**DAL + KyseraExecutor で得られるメリット:**

- ✅ **クエリインターセプター**（`interceptQuery`） - 自動フィルタリングおよび RLS ポリシー（監査ログは `extendRepository` ベースのため DAL パスには適用されません — 下記のマトリクスを参照）
- ✅ **トランザクションでのプラグイン伝播** - `withTransaction()` 内でもプラグインが自動的に機能します
- ✅ **型安全性** - データベーススキーマを保持した完全な TypeScript サポート
- ⚠️ **リポジトリ拡張なし**（`extendRepository`） - `repo.softDelete()` のような便利メソッドは利用できません

DAL ではリポジトリのボイラープレートなしで自動フィルタリングやポリシーを利用できますが、便利メソッドは利用できません。これは、読み取り負荷の高い操作やプラグインの動作を必要とする複雑なクエリに最適です。

### プラグイン互換性マトリクス {#plugin-compatibility-matrix}

| プラグイン | リポジトリ | KyseraExecutor ありの DAL | KyseraExecutor なしの DAL |
| --------------------- | -------------------------------- | --------------------------- | ----------------------------------- |
| `@kysera/soft-delete` | 自動フィルタリング + メソッド | 自動フィルタリング ✅ | 手動フィルタリングが必要 |
| `@kysera/timestamps` | 自動タイムスタンプ | 該当なし（extendRepository を使用） | 手動タイムスタンプが必要 |
| `@kysera/audit` | 自動ログ記録 + メソッド | 該当なし（extendRepository を使用） | 手動ログ記録が必要 |
| `@kysera/rls` | 自動フィルタリング + 検証 | 自動フィルタリング ✅ | コンテキスト利用可、手動フィルタリング |

### プラグインの使用例 {#plugin-examples}

#### 基本的なプラグインの使用法 {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### プラグイン伝播を伴うトランザクション {#transactions-with-plugin-propagation}

`KyseraExecutor` で `withTransaction()` を使用すると、プラグインはトランザクションコンテキストに自動的に伝播されます。

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**トランザクションコンテキストが保持される仕組み**

トップレベルのトランザクションビルダーは、渡されたデータベースまたはコンテキストから作成されます。Kysera executor は、有効なインターセプターとメタデータをトランザクションへ引き継ぎます。DAL はそれをトランザクション中としてマークし、親のスキーマを保持した上でコールバックに渡します。設定済みのプラグインリスト全体からチェーンを再構築すると、無効化されていたインターセプターまで再び有効になってしまいます。生の Kysely インスタンスには継承すべき Kysera チェーンが存在しません。

### 手動統合パターン（KyseraExecutor を使用しない場合） {#manual-integration-patterns-without-kyseraexecutor}

`KyseraExecutor` を使用しない場合でも、プラグインのような動作を手動で実装できます。

#### DAL での論理削除 {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### DAL でのタイムスタンプ {#timestamps-in-dal}

ダイアレクトに応じた正しいタイムスタンプ文字列を得るには、`@kysera/core` の `formatTimestampForDb` を使用してください（MySQL や MSSQL は ISO 8601 の `T` 区切り文字や `Z` サフィックスを受け付けません）。

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### DAL での RLS コンテキスト {#rls-context-in-dal}

RLS コンテキスト（`rlsContext`）には DAL からアクセスできますが、フィルターは手動で適用する必要があります。

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### 再利用可能なミドルウェアの作成 {#creating-reusable-middleware}

DAL クエリ全体で一貫したプラグインのような動作を実現するには、次のようにします。

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## DAL と Repository の使い分け {#when-to-use-dal-vs-repository}

| シナリオ | Repository | KyseraExecutor ありの DAL | KyseraExecutor なしの DAL |
| --- | --- | --- | --- |
| バリデーションを伴う CRUD 操作 | ✅ より適している | ⚠️ 手動バリデーション | ⚠️ 手動バリデーション |
| 複雑なカスタムクエリ | ⚠️ 限定的 | ✅ 非常に優れている | ✅ 非常に優れている |
| 複数テーブルにまたがるトランザクション | ⚠️ 冗長になりやすい | ✅ より適している | ✅ より適している |
| バーティカルスライスアーキテクチャ | ⚠️ 不向き | ✅ 最適 | ✅ 最適 |
| 最大限の型推論 | ⚠️ 中程度 | ✅ 非常に優れている | ✅ 非常に優れている |
| Tree-shaking | ⚠️ 中程度 | ✅ 非常に優れている | ✅ 非常に優れている |
| クエリインターセプタープラグイン（論理削除、RLS） | ✅ ネイティブ対応 | ✅ ネイティブ対応 | ❌ 手動対応 |
| Repository 拡張プラグイン（監査ログ、タイムスタンプ） | ✅ ネイティブ対応 | ❌ 非対応 | ❌ 非対応 |
| RLS を用いたマルチテナント | ✅ ネイティブ対応 | ✅ ネイティブ対応 | ⚠️ 手動フィルタリング |
| バンドルサイズ | ~12 KB | ~7 KB | ~7 KB |

## DAL と Repository の組み合わせ（CQRS-lite パターン） {#combining-dal-and-repository-cqrs-lite-pattern}

同じアプリケーション内で、目的に応じて両方のパターンを併用できます。これは **CQRS-lite パターン** と呼ばれ、書き込み（Commands）には Repository を、読み取り（Queries）には DAL を使用します。

### アプローチ 1: KyseraExecutor の共有（推奨） {#approach-1-shared-kyseraexecutor-recommended}

DAL クエリと Repository パターンの両方に単一の `KyseraExecutor` を使用します。これにより、プラグインの動作が一貫して適用されます:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### アプローチ 2: createORM のトランザクションコンテキスト（よりシンプル） {#approach-2-createorm-transaction-context-simpler}

Repository と DAL クエリの両方に、リポジトリマネージャーのトランザクションコンテキストを直接使用します。このトランザクションコンテキストは `DbContext` であるため、DAL クエリにもそのまま渡せます:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="共有プラグインコンテキスト"}
どちらのアプローチでも、Repository と DAL の間で一貫したプラグイン動作が保証されます:

- **クエリインターセプター**（`interceptQuery`）は共有されます — どちらのパターンでも自動フィルタリングとポリシーが適用されます
- **Repository 拡張**（`extendRepository`）は Repository 専用です — `softDelete()` や `restore()` のようなメソッドが含まれます
- **トランザクションコンテキスト** — どちらのパターンでも、トランザクション内のクエリにプラグインが自動的に伝播します
  :::

**CQRS-lite パターンのメリット:**

- ✅ **書き込みに Repository を使用** — バリデーションや拡張メソッド（softDelete、restore、audit）を活用可能
- ✅ **複雑な読み取りに DAL を使用** — 複数テーブルの結合、集計、カスタムクエリに最適
- ✅ **論理削除フィルタリングの共有** — 両パターン間で一貫した動作
- ✅ **RLS ポリシーの共有** — 読み取りと書き込みで同一のセキュリティルールを適用
- ✅ **一貫したトランザクション** — 両パターンが同一トランザクション内でシームレスに連携
- ✅ **型安全な合成** — パターンをまたいで TypeScript を完全にサポート

## 完全な例 {#complete-example}

起動時に既存の Kysely インスタンスを一度だけ `createDashboard` に渡します。各リクエストでは、認証レイヤーから取得した数値のユーザー ID とテナント ID を指定します。両方のクエリは同じトランザクションを使用し、削除済みの行を除外します。ユーザーが存在しないかテナント外である場合、2 つ目のクエリは実行されません。データベースプールを破棄する前に `close` を呼び出してください。

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## 関連項目 {#see-also}

- [Executor API](/ja/docs/api/executor) - プラグインシステムと KyseraExecutor のリファレンス
- [Repository と DAL の比較ガイド](/ja/docs/guides/dal-vs-repository) - 詳細な比較と選定ガイド
- [Repository API](/ja/docs/api/repository) - Repository パターンのリファレンス
- [論理削除プラグイン](/ja/docs/plugins/soft-delete) - 論理削除プラグインのドキュメント
- [RLS プラグイン](/ja/docs/plugins/rls) - Row-Level Security プラグインのドキュメント
