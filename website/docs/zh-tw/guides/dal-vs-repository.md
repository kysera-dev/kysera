---
title: "Repository vs DAL"
description: "在 Repository 模式與函式型 DAL 之間做選擇"
slug: "/zh-tw/docs/guides/dal-vs-repository"
locale: "zh-tw"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository vs 函式型 DAL {#repository-vs-functional-dal}

Kysera 提供兩種資料存取方式：**Repository 模式**（`@kysera/repository`）與**函式型 DAL**（`@kysera/dal`）。本指南將協助您為專案選擇合適的方案。

## 快速決策指南 {#quick-decision-guide}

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

## 架構比較 {#architecture-comparison}

### Repository 模式 {#repository-pattern}

Repository 模式為資料表提供**物件導向**的資料存取抽象層：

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

### 函式型 DAL {#functional-dal}

函式型 DAL 提供具備自動型別推斷的**可組合查詢函式**：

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

## 功能比較 {#feature-comparison}

| 功能 | Repository | 函式型 DAL |
| -------------------------------- | ----------------------------- | ------------------------------- |
| **程式範式** | 物件導向 | 函式型 |
| **抽象層級** | 高（Repository 方法） | 低（查詢函式） |
| **型別推斷** | 明確指定泛型 | 從查詢自動推斷 |
| **查詢攔截器外掛** | ✅ 原生支援 | ✅ 原生支援（透過 createExecutor） |
| **Repository 擴充外掛** | ✅ 原生支援 | ❌ 不支援 |
| **資料驗證** | 內建（Zod、Valibot 等） | 手動 |
| **交易 API** | `repo.transaction()` | `withTransaction()` |
| **套件體積** | ~12 KB | ~7 KB |
| **學習曲線** | 中等 | 較陡峭 |
| **樣板程式碼** | 較多 | 較少 |
| **Tree-Shaking** | 中等 | 極佳 |
| **測試** | Mock Repository | Mock 函式／上下文 |
| **外掛支援** | 完整支援 | 透過 createExecutor |

## 架構深入解析 {#architecture-deep-dive}

若要了解外掛如何在兩種模式下運作，必須先檢視其內部架構。

### 外掛系統架構 {#the-plugin-system-architecture}

Kysera 的外掛系統包含兩種不同的機制：

1. **查詢攔截器**（`interceptQuery`）- 在執行前修改查詢建構器
2. **Repository 擴充**（`extendRepository`）- 為 Repository 新增方法

兩種模式皆透過 `@kysera/executor` 支援**查詢攔截器**。只有 Repository 模式支援 **Repository 擴充**。

### 外掛攔截模型 {#plugin-interception-model}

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

### KyseraExecutor 如何讓 DAL 支援外掛 {#how-kyseraexecutor-enables-dal-plugins}

`createQuery` 函式可接受原始的 Kysely 執行個體或 `KyseraExecutor`：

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

`toContext` 會透過 `DB_CONTEXT_SYMBOL` 標記辨識既有的 `DbContext`，並直接原樣傳遞；其他任何傳入值（原始 Kysely 或 `KyseraExecutor`）則會透過 `createContext` 包裝。

當您將 `KyseraExecutor` 傳遞給 DAL 查詢時：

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

`KyseraExecutor` 是一個 **Proxy**，會攔截 `selectFrom`、`insertInto`、`updateTable`、`deleteFrom`、`replaceInto`（MySQL）以及 `mergeInto` 的呼叫，並在回傳查詢建構器之前套用所有外掛的 `interceptQuery` 勾點。

### 技術差異 {#the-technical-difference}

| 面向 | Repository | 搭配 createExecutor 的 DAL | 不使用 createExecutor 的 DAL |
| ------------------------- | ------------------------------------- | --------------------------- | --------------------------- |
| **查詢建構** | 透過 Repository 方法 | 直接呼叫 `ctx.db.xxx()` | 直接呼叫 `ctx.db.xxx()` |
| **攔截點** | KyseraExecutor Proxy | KyseraExecutor Proxy | 無 |
| **查詢攔截器** | ✅ 支援 | ✅ 支援 | ❌ 無法使用 |
| **Repository 擴充** | ✅ 支援 | ❌ 無法使用 | ❌ 無法使用 |
| **方法擴充** | `extendRepository` 包裝 CRUD 方法 | 不適用 - 沒有可包裝的方法 | 不適用 - 沒有可包裝的方法 |

## 外掛系統 {#plugin-system}

### 外掛架構 {#plugin-architecture}

Kysera 外掛具有兩種整合機制：

1. **查詢攔截器**（`interceptQuery`）- 同時適用於 Repository 與 DAL（透過 `KyseraExecutor`）
2. **Repository 擴充**（`extendRepository`）- 僅適用於 Repository 模式

### 外掛運作方式 {#how-plugins-work}

外掛透過以下介面定義：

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

### 各模式下的外掛行為 {#plugin-behavior-by-pattern}

| 外掛 | Repository | 搭配 KyseraExecutor 的 DAL | 不使用 KyseraExecutor 的 DAL |
| ----------------------- | ----------------------------------------------------- | --------------------------------- | --------------------------------- |
| **@kysera/soft-delete** | 自動過濾 `deleted_at IS NULL` + 擴充方法 | 自動過濾 `deleted_at IS NULL` | 必須手動過濾 |
| **@kysera/timestamps** | 自動設定 `created_at`/`updated_at` | 不適用（使用 `extendRepository`） | 必須手動設定 |
| **@kysera/audit** | 自動記錄所有變更 + 擴充方法 | 不適用（使用 `extendRepository`） | 必須手動記錄 |
| **@kysera/rls** | 依租戶自動過濾，驗證存取權限 | 依租戶自動過濾 | 可取得上下文，需手動過濾 |

**關鍵洞見：** 僅使用 `interceptQuery` 的外掛（例如軟刪除過濾與 RLS 過濾），在使用 `KyseraExecutor` 時可搭配 DAL 運作。依賴 `extendRepository` 的外掛（例如稽核外掛的 `restoreFromAudit()` 方法或時間戳記的自動設定）則僅適用於 Repository。

### 範例：軟刪除 {#example-soft-delete}

**Repository（自動過濾 + 擴充方法）：**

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

**搭配 createExecutor 的 DAL（僅自動過濾）：**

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

**不使用 createExecutor 的 DAL（手動過濾）：**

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

## RLS（資料列層級安全性）相容性 {#rls-row-level-security-compatibility}

### 搭配 RLS 的 Repository {#repository-with-rls}

RLS 可與 Repository 無縫運作（自動過濾 + 驗證）：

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

### 搭配 RLS 的 DAL（透過 createExecutor） {#dal-with-rls-via-createexecutor}

透過 `createExecutor` 即可支援 RLS 自動過濾：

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

### 不使用 createExecutor 的 DAL（手動過濾） {#dal-without-createexecutor-manual-filtering}

若未使用 `createExecutor`，仍可取得 RLS 上下文，但須手動過濾：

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

### RLS 功能支援 {#rls-feature-support}

| RLS 功能 | Repository | 搭配 createExecutor 的 DAL | 不使用 createExecutor 的 DAL |
| ------------------------------- | ---------- | ------------------------ | -------------------------- |
| `rlsContext.runAsync()` | ✅ 支援 | ✅ 支援 | ✅ 支援 |
| `rlsContext.getContextOrNull()` | ✅ 支援 | ✅ 支援 | ✅ 支援 |
| `rlsContext.asSystemAsync()` | ✅ 支援 | ✅ 支援 | ✅ 支援 |
| 自動 SELECT 過濾 | ✅ 支援 | ✅ 支援 | ❌ 不支援 |
| 自動異動操作驗證 | ✅ 支援 | ❌ 不支援（擴充方法） | ❌ 不支援 |
| `repo.withoutRLS()` | ✅ 支援 | ❌ 不支援（擴充方法） | ❌ 不支援 |
| `repo.canAccess()` | ✅ 支援 | ❌ 不支援（擴充方法） | ❌ 不支援 |

## 交易處理 {#transaction-handling}

兩種模式皆支援交易，但使用不同的 API：

### Repository 交易 {#repository-transactions}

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

### DAL 交易 {#dal-transactions}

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

## 結合兩種模式（CQRS-lite） {#combining-both-patterns-cqrs-lite}

您可以透過 `orm.transaction()` 在同一個應用程式中採用 **CQRS-lite** 模式同時結合兩種寫法：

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

:::tip{title="CQRS-lite 模式"}
`orm.transaction()` 方法會建立一個同時適用於 Repository 與 DAL 模式的 `DbContext`。兩者共享相同的外掛攔截器，確保行為一致；而 Repository 還會額外獲得外掛提供的擴充方法。
:::

:::warning{title="Repository 不會自動加入交易"}
透過 `orm.createRepository()` 建立的 Repository 會維持繫結於基礎執行器。在 `orm.transaction()` 內部直接呼叫 `userRepo.create()` 將會在交易**之外**執行——該寫入操作不會隨著交易一起回滾。請務必在回呼函式內使用 `repo.withTransaction(trx)` 重新繫結；重新繫結後的 Repository 會保留所有外掛。
:::

## 何時使用各個模式 {#when-to-use-each-pattern}

### 適用 Repository 的時機： {#use-repository-when}

- 您需要 **Repository 擴充方法**（`restoreFromAudit()`、自動設定 Repository 時間戳記）
- 您需要在所有操作上進行**自動資料驗證**（Zod、Valibot 等）
- 您的團隊偏好 **OOP（物件導向）模式**
- 您希望所有資料表擁有一致的 **API 介面**
- 您正在建構**傳統分層架構**
- 您同時需要查詢攔截器與外掛的擴充方法

### 適用搭配 createExecutor 的 DAL 的時機： {#use-dal-with-createexecutor-when}

- 您需要**查詢攔截器外掛**（軟刪除過濾、RLS 過濾）
- 您需要超越基礎 CRUD 的**複雜自訂查詢**
- 您偏好**函式型程式設計**模式
- 您希望從查詢中獲得**最大化的型別推斷**
- **套件體積**是關鍵考量（7 KB 對比 Repository 的 12 KB）
- 您採用**垂直切片架構（Vertical Slice Architecture）**
- 您希望將查詢與功能程式碼**放在一起（colocated）**
- 您不需要 Repository 擴充方法

### 適用不使用 createExecutor 的 DAL 的時機： {#use-dal-without-createexecutor-when}

- 您不需要任何外掛
- 您希望有**最低的額外開銷**並直接存取 Kysely
- 您正在建構簡單的 CRUD 操作
- 必要時可以手動實作外掛功能

### 適用同時使用兩者的時機： {#use-both-when}

- 使用 Repository 處理需要完整外掛支援的**寫入操作**（建立、更新、刪除）
- 使用 DAL 處理**複雜讀取操作**（報表、分析、彙總查詢）
- 您希望透過 `createExecutor` 在兩種模式間共享外掛
- 不同團隊成員有不同的程式設計偏好
- 正在從其中一種模式漸進式遷移到另一種模式

## 遷移指南 {#migration-guide}

### 從 Repository 遷移至 DAL {#from-repository-to-dal}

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

### 從 DAL 遷移至 Repository {#from-dal-to-repository}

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
## 最佳實務 {#best-practices}

### 針對 Repository {#for-repository}

1. **保持 Repository 精簡** - 僅負責資料存取，不包含商業邏輯
2. **使用工廠模式**進行依賴注入
3. **定義清晰的 Schema** 用於建立/更新操作
4. **不要手動排序外掛** - 執行順序取決於外掛的 `priority`（RLS 1000 → 軟刪除 500 → 時間戳記 100 → 稽核 50），而非陣列順序

### 針對 DAL {#for-dal}

1. **建立可重複使用的查詢函式**以應對常見操作
2. **使用組合工具函式**（`compose`、`parallel`、`chain`）
3. **建立中介軟體輔助函式**以處理橫切關注點
4. **使用 `createTransactionalQuery`** 來執行需要交易（transaction）的操作

### 兩者皆適用 {#for-both}

1. **選擇一種模式作為主要模式**以避免混淆
2. **記錄您的選擇**於專案的 README 中
3. **保持一致**，在每個模組/功能內皆遵循相同模式
4. **徹底測試** - 兩種模式各有不同的測試方式

## 延伸閱讀 {#see-also}

- [Repository API](/zh-tw/docs/api/repository) - Repository 模式參考
- [DAL API](/zh-tw/docs/api/dal) - 函式式 DAL 參考
- [外掛概觀](/zh-tw/docs/plugins/overview) - 外掛系統架構
- [RLS 外掛](/zh-tw/docs/plugins/rls) - 資料列層級安全性（Row-Level Security）
- [最佳實務](/zh-tw/docs/guides/best-practices) - 正式環境模式
