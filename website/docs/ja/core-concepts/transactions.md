---
title: "トランザクション"
description: "Kysera における包括的なトランザクション管理"
slug: "/ja/docs/core-concepts/transactions"
locale: "ja"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# トランザクション {#transactions}

Kysera は、基盤レイヤーである **@kysera/executor** の上に構築された、ユースケースに応じた **3つのトランザクションパターン** を提供します。これにより、一貫したプラグイン伝播を通じて、トランザクション内でもプラグインが自動的に機能するようになります。

## トランザクションパターンの概要 {#transaction-patterns-overview}

| パターン | パッケージ | 最適な用途 | セーブポイント | プラグイン |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | 関数型クエリ、ネストされたトランザクション | ✅ 対応 | ✅ 対応 |
| **Repository ORM `transaction()`** | `@kysera/repository` | 複数のリポジトリ、複雑なフロー | ✅ 対応（DAL 経由） | ✅ 対応 |
| **Base Repository `transaction()`** | `@kysera/repository` | 単一リポジトリの操作 | ✅ 対応（DAL 経由） | ✅ 対応（DAL 経由） |

:::tip{title="推奨"}
ほとんどのユースケースでは、**パターン1**（DAL `withTransaction`）または **パターン2**（ORM `transaction()`）を使用してください。これらはセーブポイントのサポート、プラグインの伝播、そしてより優れた合成可能性を提供します。
:::

## パターン1: DAL `withTransaction`（推奨） {#pattern-1-dal-withtransaction-recommended}

**セーブポイントのサポートとプラグイン伝播を備えた主要なトランザクション API です。**

### 使用する場面 {#use-when}

- 関数型の DAL クエリを扱う場合
- ネストされたトランザクション（自動セーブポイント）が必要な場合
- トランザクション内でプラグインフィルターが必要な場合
- 最大限の柔軟性と制御が求められる場合

### 特徴 {#features}

✅ ネストされた呼び出しに対する自動セーブポイント処理
✅ プラグインによるインターセプトを維持
✅ `KyseraExecutor` との連携
✅ 分離レベルの制御
✅ オプションでエラーの伝播を伴うロールバック

### 基本的な例 {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### セーブポイントを使ったネストされたトランザクション {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### 分離レベルの指定 {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**利用可能な分離レベル:**
- `read uncommitted`
- `read committed`（ほとんどのデータベースのデフォルト）
- `repeatable read`
- `serializable`

## パターン2: Repository ORM `transaction()`（Repository パターン向け推奨） {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**複数のリポジトリを扱うための高レベルなトランザクション API です。**

### 使用する場面 {#use-when-1}

- Repository パターン（`createORM`）を使用している場合
- 複数のリポジトリを連携させる必要がある場合
- クリーンなリポジトリ API（executor の受け渡し不要）を望む場合
- リポジトリでプラグインを使用する必要がある場合

### 特徴 {#features-1}

✅ 内部的に `withTransaction` を使用（セーブポイント + プラグイン）
✅ クリーンな API - executor の受け渡しが不要
✅ プラグインで拡張されたリポジトリで動作
✅ 型安全なコンテキスト伝播

### 例 {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="リポジトリはトランザクションに自動参加しません"}
`orm.createRepository()` で作成されたリポジトリは、元のベース executor にバインドされたままになります。`orm.transaction()` 内で `userRepo.create()` を直接呼び出すと、トランザクションの**外側**で実行され、書き込みはトランザクションと一緒にロールバックされません。コールバック内では必ず `repo.withTransaction(trx)` で再バインドしてください。再バインドされたリポジトリはすべてのプラグインを保持します。
:::

### CQRS-lite パターン {#cqrs-lite-pattern}

同じトランザクション内で Repository（書き込み）と DAL（複雑な読み取り）を組み合わせます:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## パターン3: Base Repository `transaction()`（単一リポジトリのシンプルなケース） {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**単一リポジトリの操作向けの便利なトランザクション API です。内部的には DAL の `withTransaction` に委譲します。**

### 使用する場面 {#use-when-2}

- 単一リポジトリでの操作
- シンプルでクリーンな API が必要な場合
- 自動的なセーブポイントとプラグインのサポートが必要な場合

### 特徴 {#features-2}

✅ セーブポイントのサポート（DAL への委譲による）
✅ プラグインの伝播（DAL への委譲による）
✅ シンプルなコールバックインターフェース

:::info{title="実装の詳細"}
v0.7.3 以降、`BaseRepository.transaction()` は内部的に `@kysera/dal` の `withTransaction()` に委譲しており、完全なセーブポイントとプラグインのサポートを提供します。後方互換性のため、コールバックは生の `Transaction<DB>` を受け取ります。
:::

### 例 {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### 代わりにパターン1またはパターン2を使うべき場合 {#when-to-use-pattern-12-instead}

以下の要件がある場合は、パターン1（DAL）またはパターン2（ORM）を使用してください:

- 1つのトランザクション内で複数のリポジトリを連携させる
- メタデータを含む完全な `DbContext` へのアクセス
- 分離レベルの明示的な制御

## Executor パターン {#the-executor-pattern}

Kysera のトランザクションサポートの鍵となるのが `Executor` 型です:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

これにより、リポジトリファクトリは通常のデータベースインスタンスとトランザクションの両方で動作できるようになります:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## リポジトリのトランザクションメソッド {#repository-transaction-methods}

### 方法1: リポジトリバンドル {#method-1-repository-bundles}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### 方法2: ContextAwareRepository パターン {#method-2-contextawarerepository-pattern}

`ContextAwareRepository` 抽象クラスを使用した最もクリーンなアプローチです:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**メリット:**
- すべてのメソッドに `executor` パラメータを渡す必要がない
- 型安全: `withExecutor()` が同じ型を返す
- カスタムプロパティが保持される

## ネストされたトランザクションとセーブポイント {#nested-transactions-and-savepoints}

### 自動セーブポイント（パターン1およびパターン2） {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### パターン3でもセーブポイントをサポート {#pattern-3-also-supports-savepoints}

`transaction` は DAL の `withTransaction` に委譲します。ネストする前にリポジトリを外側のトランザクションにバインドしてください。元のリポジトリで再度 `transaction` を呼び出すと、独立したトランザクションが開かれます。ネストされた呼び出しが失敗した場合、例外は伝播します。回復可能なエラーは、セーブポイントのロールバックが成功した後にのみ外側のコールバック内でキャッチしてください。

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### セーブポイントの検証 {#savepoint-validation}

- セーブポイント名は `kysera_sp_<N>` として生成されます。ここで `N` は `@kysera/dal` 内のプロセス全体で単調増加するカウンターから取得され、構造上ネストレベル全体で一意になります
- `@kysera/dal` はセーブポイント名を構築する前にカウンターが正の整数であることを検証し、そうでない場合は詳細なエラーをスローします
- ロールバックエラーはデバッグのために完全なコンテキストとともにログに記録されます

### ダイアレクト固有のセーブポイント構文 {#dialect-specific-savepoint-syntax}

MSSQL のみが異なる構文を使用します。PostgreSQL、MySQL、SQLite はすべて同一のステートメントを使用します:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera はダイアレクトに基づいてこれらの違いを自動的に処理します。

## トランザクション内でのプラグインの挙動 {#plugin-behavior-in-transactions}

### `withTransaction` または ORM `transaction()` の場合 {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Base Repository `transaction()` の場合 {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## トランザクションのエスケープハッチ {#transaction-escape-hatch}

トランザクション内でプラグインによるインターセプトをバイパスする必要がある場合があります:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**`getRawDb()` を使用する場面:**
- すべてのデータ（論理削除されたデータを含む）を参照する必要がある管理操作
- デバッグおよびデータマイグレーションスクリプト
- データの完全な可視性が必要な監査クエリ

## トランザクションのベストプラクティス {#transaction-best-practices}

### 1. トランザクションは短く保つ {#1-keep-transactions-short}

ロック競合を避けるため、トランザクションの継続時間を最小限に抑えます:

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Executor を混在させない {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. ロールバックを明示的に処理する {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. 分離レベルを適切に使用する {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. ネストされたエラーを明示的に処理する {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. パターンを混在させない {#6-avoid-mixing-patterns}

トランザクションスコープごとに1つのパターンを選択してください:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## トランザクションコンテキストの管理 {#transaction-context-management}

DAL または ORM パターンを使用する場合、トランザクションコンテキスト（`DbContext`）はデータベースの executor とトランザクション状態を保持します:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

これにより、以下のことが可能になります:
- 関数型の DAL クエリを通じてトランザクション状態を受け渡す
- ネストされた呼び出し全体でプラグインのインターセプトを維持する

形状は固定かつ読み取り専用であり、`DbContext` はカスタムメタデータを保持しません。クエリ単位のプラグインオプションには `@kysera/executor` の `withPluginMetadata()` を、ユーザー/テナントコンテキストには RLS コンテキスト（`@kysera/rls` の `rlsContext`）を使用してください。

## エラーハンドリングとロールバック {#error-handling-and-rollbacks}

### 自動ロールバック {#automatic-rollback}

すべてのトランザクションパターンは、エラー発生時に自動的にロールバックされます:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### セーブポイントによる部分ロールバック {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## ダイアレクト固有の考慮事項 {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- すべての分離レベルを完全にサポート
- 優れたセーブポイントサポート
- `SERIALIZABLE` 分離レベルでは SSI（Serializable Snapshot Isolation）を使用
- 高い同時実行性を良好に処理可能

### MySQL {#mysql}

- トランザクションには InnoDB エンジンが必要
- `READ UNCOMMITTED` と `SERIALIZABLE` の挙動が PostgreSQL とは異なる
- InnoDB でセーブポイントをサポート
- MyISAM エンジンはトランザクションを**サポートしていません**

### SQLite {#sqlite}

- 分離レベルのサポートが限定的（`SERIALIZABLE` と `READ UNCOMMITTED` のみ）
- セーブポイントを完全にサポート
- シングルライターモデル（同時読み取り、排他書き込み）
- 同時実行性を高めるため WAL モードの使用を検討してください

### MSSQL (SQL Server) {#mssql-sql-server}

- すべての分離レベルでの完全なトランザクションサポート
- `SAVEPOINT` の代わりに `SAVE TRANSACTION` を使用
- スナップショット分離をサポート（PostgreSQL の MVCC に類似）
- 複雑なネストされたトランザクションを優れた形でサポート

## トランザクションを使ったテスト {#testing-with-transactions}

高速で分離されたテストのためにトランザクションのロールバックを活用します:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## 各パターンの使い分け {#when-to-use-each-pattern}

### DAL `withTransaction` を使うべき場合: {#use-dal-withtransaction-if}

✅ 主に関数型クエリを使用している
✅ ネストされたトランザクションの制御が必要
✅ 最大限の柔軟性が求められる
✅ カスタムトランザクションワークフローを構築している

### ORM `transaction()` を使うべき場合: {#use-orm-transaction-if}

✅ Repository パターンを広く使用している
✅ 複数のリポジトリを連携させている
✅ クリーンで高レベルな API が欲しい
✅ リポジトリでプラグインを使用する必要がある

### Base Repository `transaction()` を使うべき場合: {#use-base-repository-transaction-if}

✅ 単一リポジトリでのシンプルな操作
✅ 自動的なプラグイン伝播が必要（内部的に DAL に委譲）
✅ セーブポイントのサポートが必要（DAL への委譲による）
✅ 分離された自己完結型の処理

## マイグレーションガイド {#migration-guide}

### Base Repository パターンから DAL パターンへの移行 {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

この変更により以下が追加されます:
- ✅ ネストされた呼び出しのセーブポイントサポート
- ✅ プラグインの伝播
- ✅ DAL/ORM パターンとの一貫性

### 破壊的変更に関する注意点 {#breaking-change-considerations}

`Transaction<DB>` から `DbContext<DB>` へのシグネチャ変更は最小限です:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

トランザクション参照に `ctx.db.` プレフィックスを追加するだけです。

## 追加リソース {#additional-resources}

詳細な実装例については、以下を参照してください:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Nested: `packages/testing/test/transaction.test.ts`

問題報告やディスカッションについては、[Kysera GitHub リポジトリ](https://github.com/kysera-dev/kysera)をご覧ください。
