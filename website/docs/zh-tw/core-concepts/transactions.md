---
title: "交易"
description: "Kysera 中完整的交易管理"
slug: "/zh-tw/docs/core-concepts/transactions"
locale: "zh-tw"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# 交易 {#transactions}

Kysera 建置於 **@kysera/executor** 基礎層之上，針對不同使用情境提供**三種交易模式**。透過一致的外掛程式傳遞機制，這能確保外掛程式在交易中自動運作。

## 交易模式總覽 {#transaction-patterns-overview}

| 模式 | 套件 | 適用情境 | 儲存點（Savepoints） | 外掛程式 |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | 函式式查詢、巢狀交易 | ✅ 支援 | ✅ 支援 |
| **Repository ORM `transaction()`** | `@kysera/repository` | 多個 Repository、複雜流程 | ✅ 支援（透過 DAL） | ✅ 支援 |
| **Base Repository `transaction()`** | `@kysera/repository` | 單一 Repository 操作 | ✅ 支援（透過 DAL） | ✅ 支援（透過 DAL） |

:::tip{title="建議"}
大多數使用情境建議採用**模式 1**（DAL `withTransaction`）或**模式 2**（ORM `transaction()`）。這兩種模式提供儲存點支援、外掛程式傳遞與更佳的可組合性。
:::

## 模式 1：DAL `withTransaction`（建議使用） {#pattern-1-dal-withtransaction-recommended}

**具備儲存點支援與外掛程式傳遞的主要交易 API。**

### 適用時機 {#use-when}

- 使用函式式 DAL 查詢
- 需要巢狀交易（自動儲存點）
- 需要在交易中使用外掛程式篩選器
- 需要最高的彈性與控制力

### 特色 {#features}

✅ 針對巢狀呼叫自動處理儲存點
✅ 保留外掛程式攔截機制
✅ 可搭配 `KyseraExecutor` 運作
✅ 支援隔離層級控制
✅ 錯誤復原並可選擇是否向外傳遞錯誤

### 基本範例 {#basic-example}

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

### 使用儲存點的巢狀交易 {#nested-transactions-with-savepoints}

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

### 指定隔離層級 {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**可用的隔離層級：**
- `read uncommitted`
- `read committed`（多數資料庫的預設值）
- `repeatable read`
- `serializable`

## 模式 2：Repository ORM `transaction()`（Repository 模式建議使用） {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**用於協作多個 Repository 的高階交易 API。**

### 適用時機 {#use-when-1}

- 使用 Repository 模式（`createORM`）
- 需要協調多個 Repository
- 希望使用簡潔的 Repository API（無需手動傳遞 executor）
- 需要在 Repository 中搭配外掛程式

### 特色 {#features-1}

✅ 內部使用 `withTransaction`（包含儲存點與外掛程式）
✅ 簡潔的 API — 無需傳遞 executor
✅ 可搭配經外掛程式擴充的 Repository 運作
✅ 型別安全的上下文傳遞

### 範例 {#example}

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

:::warning{title="Repository 不會自動加入交易"}
透過 `orm.createRepository()` 建立的 Repository 會維持繫結至基礎 executor。若在 `orm.transaction()` 內直接呼叫 `userRepo.create()`，該操作會在交易**外部**執行，寫入結果也不會隨交易復原。請務必在回呼函式內使用 `repo.withTransaction(trx)` 重新繫結；重新繫結後的 Repository 會保留所有外掛程式。
:::

### 輕量級 CQRS 模式 {#cqrs-lite-pattern}

在同一個交易中結合 Repository（寫入）與 DAL（複雜讀取）：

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

## 模式 3：Base Repository `transaction()`（單一 Repository 的簡易情境） {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**專為單一 Repository 操作設計的便利交易 API，內部會委派給 DAL 的 `withTransaction`。**

### 適用時機 {#use-when-2}

- 單一 Repository 操作
- 需要簡單、直覺的 API
- 希望獲得自動儲存點與外掛程式支援

### 特色 {#features-2}

✅ 支援儲存點（透過 DAL 委派）
✅ 支援外掛程式傳遞（透過 DAL 委派）
✅ 簡潔的回呼介面

:::info{title="實作細節"}
自 v0.7.3 起，`BaseRepository.transaction()` 內部會委派給 `@kysera/dal` 的 `withTransaction()`，提供完整的儲存點與外掛程式支援。為了維持向下相容性，回呼函式會接收原生的 `Transaction<DB>`。
:::

### 範例 {#example-1}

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

### 何時應改用模式 1 或模式 2 {#when-to-use-pattern-12-instead}

當您需要以下功能時，請使用模式 1（DAL）或模式 2（ORM）：

- 在單一交易中協調多個 Repository
- 存取包含中繼資料的完整 `DbContext`
- 明確控制隔離層級

## Executor 模式 {#the-executor-pattern}

Kysera 交易支援的核心在於 `Executor` 型別：

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

這讓 Repository 工廠能夠同時搭配一般資料庫執行個體與交易使用：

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

## Repository 交易方法 {#repository-transaction-methods}

### 方法 1：Repository 組合包 {#method-1-repository-bundles}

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

### 方法 2：ContextAwareRepository 模式 {#method-2-contextawarerepository-pattern}

使用 `ContextAwareRepository` 抽象類別是最簡潔的做法：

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

**優點：**
- 無需在每個方法中傳入 `executor` 參數
- 型別安全：`withExecutor()` 會回傳相同型別
- 保留自訂屬性

## 巢狀交易與儲存點 {#nested-transactions-and-savepoints}

### 自動儲存點（模式 1 與模式 2） {#automatic-savepoints-pattern-1--2}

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

### 模式 3 同樣支援儲存點 {#pattern-3-also-supports-savepoints}

`transaction` 會委派給 DAL 的 `withTransaction`。在巢狀呼叫前，請先將 Repository 繫結至外層交易；若在原本的 Repository 上再次呼叫 `transaction`，則會開啟一個獨立交易。如果巢狀呼叫失敗，例外狀況會向外傳遞。僅在儲存點復原成功後，才於外層回呼函式內捕捉可恢復的錯誤。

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

### 儲存點驗證 {#savepoint-validation}

- 儲存點名稱的格式為 `kysera_sp_<N>`，其中 `N` 來自 `@kysera/dal` 中的行程全域單調遞增計數器，從結構上確保各巢狀層級之間名稱唯一
- `@kysera/dal` 在建構儲存點名稱前會驗證計數器是否為正整數，否則會拋出清楚描述原因的錯誤
- 復原錯誤會連同完整上下文記錄於日誌中以供除錯

### 各資料庫方言的儲存點語法 {#dialect-specific-savepoint-syntax}

僅 MSSQL 使用不同語法——PostgreSQL、MySQL 與 SQLite 皆使用相同的陳述式：

**PostgreSQL / MySQL / SQLite：**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server)：**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera 會根據資料庫方言自動處理這些差異。

## 交易中的外掛程式行為 {#plugin-behavior-in-transactions}

### 搭配 `withTransaction` 或 ORM `transaction()` {#with-withtransaction-or-orm-transaction}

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

### 搭配 Base Repository `transaction()` {#with-base-repository-transaction}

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

## 交易逃生口 {#transaction-escape-hatch}

有時您需要在交易中繞過外掛程式攔截：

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

**何時使用 `getRawDb()`：**
- 需要檢視所有資料（包含軟刪除資料）的管理員操作
- 除錯與資料遷移指令碼
- 需要完整資料可見度的稽核查詢

## 交易最佳實務 {#transaction-best-practices}

### 1. 保持交易簡短 {#1-keep-transactions-short}

盡量縮短交易持續時間，以避免鎖定競爭（lock contention）：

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

### 2. 不要混用 Executor {#2-dont-mix-executors}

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

### 3. 明確處理復原 {#3-handle-rollbacks-explicitly}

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

### 4. 適當使用隔離層級 {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. 明確處理巢狀錯誤 {#5-handle-nested-errors-explicitly}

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

### 6. 避免混用交易模式 {#6-avoid-mixing-patterns}

每個交易範圍只選用一種模式：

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

## 交易上下文管理 {#transaction-context-management}

使用 DAL 或 ORM 模式時，交易上下文（`DbContext`）會攜帶資料庫 executor 與交易狀態：

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

這讓您可以：
- 透過函式式 DAL 查詢傳遞交易狀態
- 在巢狀呼叫之間維持外掛程式攔截

其結構為固定且唯讀的——`DbContext` 不會攜帶自訂中繼資料。若需針對單一查詢設定外掛程式選項，請使用 `@kysera/executor` 的 `withPluginMetadata()`；若需使用者或租戶上下文，請使用 RLS 上下文（`@kysera/rls` 的 `rlsContext`）。

## 錯誤處理與復原 {#error-handling-and-rollbacks}

### 自動復原 {#automatic-rollback}

所有交易模式在發生錯誤時都會自動復原：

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

### 使用儲存點進行部分復原 {#partial-rollback-with-savepoints}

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

## 各資料庫方言注意事項 {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- 完整支援所有隔離層級
- 具備優異的儲存點支援
- `SERIALIZABLE` 隔離層級採用 SSI（可序列化快照隔離）
- 能妥善處理高並行負載

### MySQL {#mysql}

- 交易必須使用 InnoDB 引擎
- `READ UNCOMMITTED` 與 `SERIALIZABLE` 的行為與 PostgreSQL 不同
- InnoDB 支援儲存點
- MyISAM 引擎不支援交易

### SQLite {#sqlite}

- 隔離層級支援有限（僅支援 `SERIALIZABLE` 與 `READ UNCOMMITTED`）
- 完整支援儲存點
- 單一寫入者模型（可並行讀取，寫入則獨佔鎖定）
- 建議考慮啟用 WAL 模式以提升並行效能

### MSSQL (SQL Server) {#mssql-sql-server}

- 完整支援交易及所有隔離層級
- 使用 `SAVE TRANSACTION` 而非 `SAVEPOINT`
- 支援快照隔離（類似 PostgreSQL 的 MVCC）
- 針對複雜的巢狀交易提供優異支援

## 使用交易進行測試 {#testing-with-transactions}

利用交易復原進行快速且彼此隔離的測試：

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

## 各模式的適用情境 {#when-to-use-each-pattern}

### 以下情況請使用 DAL `withTransaction`： {#use-dal-withtransaction-if}

✅ 主要使用函式式查詢
✅ 需要巢狀交易控制
✅ 需要最高彈性
✅ 建置自訂交易工作流程

### 以下情況請使用 ORM `transaction()`： {#use-orm-transaction-if}

✅ 廣泛使用 Repository 模式
✅ 需要協調多個 Repository
✅ 希望使用簡潔的高階 API
✅ 需要在 Repository 中搭配外掛程式

### 以下情況請使用 Base Repository `transaction()`： {#use-base-repository-transaction-if}

✅ 單一 Repository 的簡單操作
✅ 希望自動傳遞外掛程式（內部委派給 DAL）
✅ 希望支援儲存點（透過 DAL 委派）
✅ 獨立、自足的工作單元

## 遷移指南 {#migration-guide}

### 從 Base Repository 模式遷移至 DAL 模式 {#from-base-repository-pattern-to-dal-pattern}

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

這項變更帶來以下改進：
- ✅ 巢狀呼叫的儲存點支援
- ✅ 外掛程式傳遞
- ✅ 與 DAL/ORM 模式維持一致

### 破壞性變更注意事項 {#breaking-change-considerations}

從 `Transaction<DB>` 到 `DbContext<DB>` 的簽章變更幅度極小：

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

只需在交易參考前加上 `ctx.db.` 前綴即可！

## 其他資源 {#additional-resources}

如需詳細的實作範例，請參閱：
- DAL：`packages/dal/test/transaction.test.ts`
- Repository：`packages/repository/test/orm.test.ts`
- 巢狀交易：`packages/testing/test/transaction.test.ts`

如有問題或討論，請造訪 [Kysera GitHub 儲存庫](https://github.com/kysera-dev/kysera)。
