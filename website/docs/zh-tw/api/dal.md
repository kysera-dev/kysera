---
title: "@kysera/dal"
description: "函數式資料存取層 API 參考文件"
slug: "/zh-tw/docs/api/dal"
locale: "zh-tw"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Kysera 的函數式資料存取層（Functional Data Access Layer）——提供查詢函式、上下文傳遞、外掛程式支援以及組合工具。

## 安裝 {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## 概述 {#overview}

**相依套件：**`@kysera/core`、`@kysera/executor`（peer 相依：kysely >=0.29.0）

`@kysera/dal` 提供了一種函數式的資料庫存取方式，作為傳統儲存庫（Repository）模式的替代方案。您不需要撰寫類別與方法，而是撰寫可組合、型別安全且易於測試的**查詢函式**。

:::info
傳入 Kysera executor 即可共用查詢攔截器，例如軟刪除（soft-delete）篩選器與 RLS 政策。時間戳記注入與稽核日誌屬於儲存庫擴充功能；直接使用 DAL 進行寫入操作時，需自行處理這些功能。
:::

## 核心功能 {#key-features}

- **查詢函式** - 使用純函式取代儲存庫方法
- **型別推斷** - 自動從查詢推斷回傳型別
- **上下文傳遞** - 明確的資料庫上下文（無需相依性注入容器）
- **外掛程式支援** - 透過整合 `@kysera/executor` 自動實現外掛程式攔截
- **交易支援** - 原生級的交易處理，並自動傳遞外掛程式
- **組合工具** - 使用 `compose`、`chain`、`parallel`、`conditional`、`mapResult` 組合查詢
- **精簡相依** - 執行期僅相依於 `@kysera/core` 與 `@kysera/executor`（peer 相依：Kysely）
- **完整型別支援** - 完整的 TypeScript 支援，且啟用嚴格模式（strict mode）

## 快速開始 {#quick-start}

### 基本用法（不含外掛程式） {#basic-usage-without-plugins}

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

### 搭配外掛程式（透過 KyseraExecutor） {#with-plugins-via-kyseraexecutor}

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

## 核心概念 {#core-concepts}

### 查詢函式 {#query-functions}

查詢函式是函數式 DAL 的基本建構模組。它們接收資料庫上下文與參數，並回傳帶有結果的 Promise：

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

**回傳型別推斷：**TypeScript 會自動從您的查詢推斷回傳型別：

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### 資料庫上下文 {#database-context}

`DbContext` 會包裝 Kysely 實例、Transaction 或 KyseraExecutor，提供執行上下文的中繼資料：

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

### 交易 {#transactions}

`withTransaction()` 會保留目前啟用的 executor 鏈、外掛程式中繼資料與 schema。已停用的攔截器會維持停用狀態。請將回呼函式的上下文傳遞給屬於該交易的每一個查詢。若混用儲存庫，請參閱[交易重新繫結](/zh-tw/docs/core-concepts/transactions)。

在交易中以原子方式執行多個查詢：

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

**交易中的外掛程式傳遞：**使用 `KyseraExecutor` 時，外掛程式會自動傳遞至交易上下文：

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## 組合工具 {#composition-utilities}

### compose {#compose}

循序組合兩個查詢：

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

串連多個轉換操作：

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

併發執行多個查詢：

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

依條件執行查詢：

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

轉換陣列結果：

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## API 參考 {#api-reference}

### 上下文管理 {#context-management}

#### createContext {#createcontext}

從任何資料庫實例建立資料庫上下文。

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

**參數：**

- `db` - 資料庫實例（Kysely、Transaction、KyseraExecutor 或 KyseraTransaction）
- `options` - 選用的設定物件或布林值（布林值用於向下相容 `isTransaction`）

**回傳值：**具有下列屬性的 `DbContext<DB>`：

- `db` - 資料庫實例（若有指定 schema 則會包裝該 schema）
- `isTransaction` - 指出此上下文是否位於交易內的布林值
- `schema` - PostgreSQL schema（若有指定）

**注意事項：**

- 支援原生的 Kysely 實例與支援外掛程式的 KyseraExecutor
- 使用 KyseraExecutor 時，外掛程式會自動保留在上下文中
- 透過資料庫實例上的 `isTransaction` 屬性偵測交易狀態
- 上下文是不可變的（immutable）——任何修改都會回傳新的上下文
- 當指定 `schema` 時，db 實例會透過 `.withSchema(schema)` 進行包裝

**與 @kysera/executor 整合：**

當您將 `KyseraExecutor` 傳入 `createContext()` 時，該 executor 的外掛程式攔截器會自動套用至所有使用此上下文的查詢。這讓 DAL 查詢無需額外設定即可受惠於自動篩選（軟刪除、RLS）。

**範例：**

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

建立限定於特定 schema 的上下文之便利函式。

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**參數：**

- `db` - 資料庫或 executor 實例（不可為交易——交易請使用 `createContext`）
- `schema` - 要將所有查詢限定於其中的 PostgreSQL schema 名稱

**回傳值：**已套用 schema 的 `DbContext<DB>`

**注意事項：**

- 當只需要指定 schema 時，這是比 `createContext` 更簡潔的 API
- 不接受 `Transaction<DB>` 或 `KyseraTransaction<DB>`（僅限最上層使用）
- 內部會呼叫 `createContext(db, { schema })`

**使用情境：**

1. **多租戶應用程式（schema-per-tenant 模式）：**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **領域分離（Domain separation）：**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

使用資料庫上下文執行函式。

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

建立不含交易的上下文。同時支援 Kysely 與 KyseraExecutor 實例。

**範例：**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

檢查上下文是否位於交易中。

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**範例：**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

將任何支援的輸入正規化為 `DbContext`。

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

若輸入已經是 `DbContext`（透過 `isDbContext()` 偵測），則原樣回傳；否則透過 `createContext()` 包裝。這與內建組合工具（`compose`、`chain`、`parallel` 等）內部使用的正規化函式相同——在撰寫自訂組合子（combinator）時使用它，即可讓組合子同時相容上下文或原始資料庫實例：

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

### 建立查詢 {#query-creation}

#### createQuery {#createquery}

建立具備型別的查詢函式。

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

查詢函式是函數式 DAL 的核心建構模組。它們接收資料庫上下文與參數，並回傳 Promise。結果型別會從查詢中自動推斷。支援原生 Kysely 實例與支援外掛程式的 KyseraExecutor。

**範例：**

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

建立必須在交易中執行的查詢函式。

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

如果在交易上下文之外呼叫，將會拋出錯誤。

**範例：**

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

在交易中執行函式。

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**參數：**

- `db` - 資料庫實例（Kysely 或 KyseraExecutor）或現有的 `DbContext`（傳入上下文可保留其 schema 並啟用儲存點巢狀交易）
- `fn` - 要在交易上下文中執行的函式
- `options` - 選用的交易選項（隔離層級、日誌記錄器、回滾錯誤處理——詳見下文）

**回傳值：**`Promise<T>` - 函式的執行結果

**注意事項：**

- 若資料庫為 `KyseraExecutor`，外掛程式會使用 `wrapTransaction()` 自動傳遞至交易上下文
- 對於純 Kysely 實例，則建立不含外掛程式的標準 Kysely 交易
- 函式會收到 `isTransaction: true` 的 `DbContext<DB>`
- 遵循 Kysely 的交易語意（成功時自動提交，發生錯誤時自動回滾）
- 傳入現有的 `DbContext`（例如來自 `createSchemaContext`）會在交易上下文中保留其 schema

**巢狀交易（儲存點 / Savepoints）：**

`withTransaction()` 支援巢狀呼叫。當在現有交易內部呼叫時，它不會開啟新的最上層交易——而是自動改為建立儲存點（`SAVEPOINT kysera_sp_N`；在 MSSQL 上則為 `SAVE TRANSACTION`）。成功時會釋放儲存點；若巢狀函式拋出錯誤，只會回滾該儲存點，外部交易仍保持完整：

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

請**勿**在交易內部呼叫 `ctx.db.transaction().execute()` 來取得儲存點——這會嘗試開啟巢狀的最上層交易，而 Kysely 0.29 會拒絕此操作。請改用巢狀的 `withTransaction()` 呼叫。

**交易選項：**

`options` 參數允許指定隔離層級（isolation level）：

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**注意：**`isolationLevel` 選項會傳遞給 Kysely，但並非所有資料庫驅動程式都支援。請查閱您的資料庫與驅動程式文件以確認隔離層級支援情況。

**範例：**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**搭配 KyseraExecutor（自動傳遞外掛程式）：**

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

### 組合工具 {#composition-utilities-1}

#### compose {#compose-1}

循序組合兩個查詢函式。第一個查詢的結果會傳遞給第二個查詢。

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**範例：**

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

將多個操作串連至查詢結果上。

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

需要超過 7 個轉換步驟嗎？您可以將已串連的查詢再次串連：`chain(chain(getUser, t1, ..., t7), t8, t9)`。

**範例：**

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

平行執行多個查詢。所有查詢都會接收相同的參數並同時執行。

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

**範例：**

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

依條件執行查詢。

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**範例：**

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

對查詢結果進行映射（map）轉換。

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**範例：**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## TypeScript 型別 {#typescript-types}

### DbContext {#dbcontext}

用於查詢函式的資料庫上下文。同時支援原始 Kysely 實例與支援外掛的 KyseraExecutor。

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

:::caution{title="務必透過 API 建立上下文"}
`DbContext` 包含 `[DB_CONTEXT_SYMBOL]: true` 標記屬性。手動建構的物件字面值（例如 `{ db, isTransaction: false }`）缺乏此標記，會在 `isDbContext()` 檢查時失敗 — DAL 函式會將其視為原始資料庫實例（導致失去 schema 保留等行為）。請務必使用 `createContext()`、`createSchemaContext()` 或 `toContext()` 建立上下文。
:::

**Schema 屬性：**

當設定 `schema` 時，所有透過 `ctx.db` 執行的查詢都會使用指定的 PostgreSQL schema，而非預設值（通常為 'public'）。該 schema 是透過 Kysely 的 `.withSchema()` 方法套用的。

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

查詢函式簽章。查詢函式接受資料庫上下文或任何資料庫實例及參數，並回傳包含結果的 Promise。

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

交易執行的選項。

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**注意：**`isolationLevel` 選項僅適用於頂層交易 — 它會在交易開始前透過 Kysely 的 `transactionBuilder.setIsolationLevel()` 設定。對於巢狀（savepoint）呼叫則會被忽略，且不同驅動程式的支援程度各異；請查閱您的資料庫與驅動程式文件以確認隔離等級支援情況。

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

擴充的交易選項，支援記錄器（logger）與回滾錯誤處理。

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

**範例：**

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

當交易查詢在交易上下文之外執行時拋出的錯誤。

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

繼承自 `@kysera/core` 的 `DatabaseError` 以維持一致的錯誤階層 — 它帶有 `code: 'DB_TRANSACTION_FAILED'` 並支援 `.toJSON()`。

**預設訊息：**`'Query requires a transaction. Use withTransaction() to execute this query.'`

**拋出時機：**由 `createTransactionalQuery()` 建立的查詢在交易外被呼叫時拋出。

**範例：**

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

### 型別推斷工具 {#type-inference-utilities}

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

平行查詢執行的結果型別。

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**注意：**此型別有 3 個型別參數：`DB`（資料庫 schema）、`TArgs`（查詢參數）與 `T`（查詢物件）。

### 進階 Symbol 與工具函式 {#advanced-symbols-and-utilities}

針對進階使用情境（測試、自訂上下文偵測、除錯），DAL 匯出了內部 symbol：

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**匯出的 Symbol：**

- **`DB_CONTEXT_SYMBOL`** - 用於識別 `DbContext` 物件的 Symbol。檢查物件是否為上下文：`obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - 在 `withTransaction()` 期間設定於資料庫實例上的 Symbol 標記。用於巢狀交易偵測。
- **`SAVEPOINT_COUNTER_SYMBOL`** - 反映為資料庫實例發出的最後一個 savepoint ID 的 Symbol。計數器本身為行程全域且單調遞增 — savepoint 名稱（`kysera_sp_N`）在整個行程中皆為唯一，而非依每個交易從 `1..n` 編號。這即使在涉及衍生實例（`withSchema()`、executor 重新包裝）時也能確保名稱不發生衝突。

**型別守衛（Type Guard）：**

- **`isDbContext<DB>(obj)`** - 型別守衛，若 `obj` 為有效的 `DbContext` 物件則回傳 `true`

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

:::caution{title="內部 Symbol"}
這些 symbol 雖為進階使用情境而匯出，但仍屬於內部 API。請僅在必要時使用（例如測試、除錯、自訂上下文管理）。這些 symbol 的值可能會在版本之間變更。
:::

### 重新匯出的 Executor 型別 {#re-exported-executor-types}

為方便使用，`@kysera/dal` 重新匯出了來自 `@kysera/executor` 的型別：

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

**重新匯出的型別：**

- **`Plugin`** - 用於建立自訂外掛的 Plugin 介面
- **`KyseraExecutor<DB>`** - 支援外掛的 Kysely 包裝器型別
- **`KyseraTransaction<DB>`** - 支援外掛的 Transaction 包裝器型別
- **`AnyKyseraExecutor<DB>`** - `KyseraExecutor` 或 `KyseraTransaction` 的聯集型別
- **`QueryBuilderContext`** - 傳遞給 `interceptQuery` 掛鉤的上下文
- **`ExecutorConfig`** - 建立 executor 的設定
- **`KyseraExecutorMarker<DB>`** - 用於識別 executor 的標記介面
- **`PluginValidationDetails`** - 外掛驗證錯誤的詳細資訊
- **`PluginValidationErrorType`** - 外掛驗證錯誤的類型

**重新匯出的類別：**

- **`PluginValidationError`** - 當外掛驗證失敗時拋出的錯誤

:::note{title="未重新匯出的 Executor 函式"}
像是 `createExecutor()`、`destroyExecutor()`、`isKyseraExecutor()`、`getPlugins()`、`getRawDb()` 和 `wrapTransaction()` 等函式**不會**從 `@kysera/dal` 重新匯出。請直接從 `@kysera/executor` 匯入：

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Schema 相關函式（DAL 原生）：**

- **`createSchemaContext()`** - 建立限縮至特定 schema 的上下文（見上文）
- **`CreateContextOptions`** - 帶有 `schema` 屬性的選項介面

請參閱 [@kysera/executor 文件](/zh-tw/docs/api/executor) 以取得 executor 型別與函式的完整詳細資訊。

### 交易中的 Schema 保留 {#schema-preservation-in-transactions}

當配合啟用 schema 的上下文使用 `withTransaction()` 時，請傳入**上下文本身**（而非 `ctx.db`），schema 就會自動保留：

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**運作方式：**

1. `withTransaction()` 會使用 `isDbContext()` 檢查其第一個參數 — 只有真正的 `DbContext`（帶有 `DB_CONTEXT_SYMBOL` 標記）才會公開父層的 `schema`
2. 交易會使用父層的 schema 透過 `.withSchema()` 進行包裝
3. 產生的上下文同時設定了 `isTransaction: true` 與 `schema`
4. 巢狀 savepoint 亦會保留該 schema

:::caution{title="請傳入上下文，而非 ctx.db"}
如果您傳入的是 `ctx.db`（或原始 executor）而非上下文，`isDbContext()` 會回傳 `false`，且 `txCtx.schema` 將為 `undefined` — 只有在將 `DbContext` 本身傳遞給 `withTransaction()` 時，`txCtx.schema === 'tenant_123'` 的保證才會成立。
:::

## 外掛整合 {#plugin-integration}

:::tip{title="KyseraExecutor 整合"}
**DAL 與 `@kysera/executor` 無縫整合以提供外掛支援！** 當您將 `KyseraExecutor` 傳遞給 DAL 查詢時，像 `@kysera/soft-delete` 和 `@kysera/rls` 這類查詢攔截器外掛將會自動套用。
:::

### 外掛支援如何運作 {#how-plugin-support-works}

DAL 與 `@kysera/executor` 整合以啟用外掛支援。此整合透過外掛系統的兩種機制運作：

1. **`interceptQuery`** - 修改查詢建構器（加入 WHERE 子句、篩選條件、政策） - **✅ 透過 KyseraExecutor 在 DAL 中完整支援**
2. **`extendRepository`** - 為儲存庫新增方法（softDelete、restore 等） - **⚠️ 僅限儲存庫（不適用於 DAL）**

### 在 DAL 中使用外掛 {#using-plugins-with-dal}

若要在 DAL 中使用外掛，請使用您的外掛建立 `KyseraExecutor`，並將其傳遞給您的查詢函式：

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

**使用 DAL + KyseraExecutor 可獲得的功能：**

- ✅ **查詢攔截器（`interceptQuery`）** - 自動篩選與 RLS 政策（稽核日誌為基於 `extendRepository` 實作，不會套用於 DAL 路徑 — 請參閱下方的相容性矩陣）
- ✅ **交易外掛傳遞** - 外掛會在 `withTransaction()` 中自動運作
- ✅ **型別安全** - 完整的 TypeScript 支援，並保留資料庫 schema
- ⚠️ **無儲存庫擴充（`extendRepository`）** - 不提供像 `repo.softDelete()` 這類便捷方法

DAL 可獲得自動篩選與政策套用，但不包含便捷方法。這非常適合以讀取為主的操作以及需要外掛行為但不想撰寫儲存庫樣板程式碼的複雜查詢。

### 外掛相容性矩陣 {#plugin-compatibility-matrix}

| 外掛                  | Repository                      | 搭配 KyseraExecutor 的 DAL     | 不搭配 KyseraExecutor 的 DAL |
| --------------------- | ------------------------------- | ------------------------------ | ---------------------------- |
| `@kysera/soft-delete` | 自動篩選 + 方法                 | 自動篩選 ✅                    | 需手動篩選                   |
| `@kysera/timestamps`  | 自動時間戳記                    | 不適用（使用 extendRepository） | 需手動處理時間戳記           |
| `@kysera/audit`       | 自動記錄日誌 + 方法             | 不適用（使用 extendRepository） | 需手動記錄日誌               |
| `@kysera/rls`         | 自動篩選 + 驗證                 | 自動篩選 ✅                    | 可存取上下文，需手動篩選     |

### 外掛範例 {#plugin-examples}

#### 基本外掛用法 {#basic-plugin-usage}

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

#### 具備外掛傳遞的交易 {#transactions-with-plugin-propagation}

當配合 `KyseraExecutor` 使用 `withTransaction()` 時，外掛會自動傳遞至交易上下文：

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

**交易上下文如何保留**

頂層交易建構器會根據提供的資料庫或上下文建立。Kysera executor 會將其作用中的攔截器與中繼資料傳遞給該交易。DAL 會將其標記為交易性、保留父層 schema 並將其傳遞給回呼函式。若從完整設定的外掛清單重新建構鏈結，會重新啟用已停用的攔截器。原始 Kysely 實例則沒有可繼承的 Kysera 鏈結。

### 手動整合模式（不使用 KyseraExecutor） {#manual-integration-patterns-without-kyseraexecutor}

如果您不使用 `KyseraExecutor`，仍然可以手動實作類似外掛的行為：

#### DAL 中的軟刪除 {#soft-delete-in-dal}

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

#### DAL 中的時間戳記 {#timestamps-in-dal}

使用來自 `@kysera/core` 的 `formatTimestampForDb` 以取得符合資料庫方言的時間戳記字串（MySQL/MSSQL 不接受 ISO 8601 的 `T` 分隔符號與 `Z` 後綴）：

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

#### DAL 中的 RLS 上下文 {#rls-context-in-dal}

可以在 DAL 中存取 RLS 上下文（`rlsContext`），但您必須手動套用篩選條件：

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

### 建立可重複使用的中介軟體 {#creating-reusable-middleware}

為了在所有 DAL 查詢中維持一致的類外掛行為：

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
## 何時使用 DAL 與 Repository {#when-to-use-dal-vs-repository}

| 情境 | Repository | 搭配 KyseraExecutor 的 DAL | 不搭配 KyseraExecutor 的 DAL |
| ---- | ---------- | ------------------------- | --------------------------- |
| 含驗證的 CRUD 操作 | ✅ 更佳 | ⚠️ 需手動驗證 | ⚠️ 需手動驗證 |
| 複雜的自訂查詢 | ⚠️ 受限 | ✅ 優異 | ✅ 優異 |
| 跨資料表交易 | ⚠️ 較繁瑣 | ✅ 更佳 | ✅ 更佳 |
| 垂直切片架構（Vertical Slice Architecture） | ⚠️ 不太理想 | ✅ 理想 | ✅ 理想 |
| 最大化型別推斷 | ⚠️ 中等 | ✅ 優異 | ✅ 優異 |
| Tree-shaking | ⚠️ 中等 | ✅ 優異 | ✅ 優異 |
| 查詢攔截器外掛（軟刪除、RLS） | ✅ 原生支援 | ✅ 原生支援 | ❌ 需手動處理 |
| Repository 擴充外掛（稽核、時間戳記） | ✅ 原生支援 | ❌ 不支援 | ❌ 不支援 |
| 搭配 RLS 的多租戶架構 | ✅ 原生支援 | ✅ 原生支援 | ⚠️ 需手動過濾 |
| 套件體積（Bundle size） | ~12 KB | ~7 KB | ~7 KB |

## 結合 DAL 與 Repository（CQRS-lite 模式） {#combining-dal-and-repository-cqrs-lite-pattern}

您可以在同一個應用程式中針對不同目的同時使用這兩種模式。這稱為 **CQRS-lite 模式**：使用 Repository 處理寫入（Commands），使用 DAL 處理讀取（Queries）。

### 方式一：共用 KyseraExecutor（建議） {#approach-1-shared-kyseraexecutor-recommended}

對 DAL 查詢與 Repository 模式使用單一的 `KyseraExecutor`。這能確保一致的外掛行為：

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

### 方式二：createORM 交易上下文（較簡潔） {#approach-2-createorm-transaction-context-simpler}

直接在 Repository 與 DAL 查詢中使用 Repository 管理器的交易上下文（transaction context）。該交易上下文為 `DbContext`，DAL 查詢可以直接接收它：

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

:::tip{title="共用外掛上下文"}
兩種方式都能確保 Repository 與 DAL 之間具備一致的外掛行為：

- **查詢攔截器**（`interceptQuery`）是共用的 — 兩種模式都會獲得自動過濾與原則套用
- **Repository 擴充**（`extendRepository`）僅限 Repository 使用 — 例如 `softDelete()` 與 `restore()` 等方法
- **交易上下文** — 外掛會自動傳播至兩種模式中的交易式查詢
  :::

**CQRS-lite 模式的優點：**

- ✅ **使用 Repository 處理寫入** — 提供驗證與擴充方法（softDelete、restore、稽核）
- ✅ **使用 DAL 處理複雜讀取** — 跨資料表聯結、彙總與自訂查詢
- ✅ **共用軟刪除過濾** — 兩種模式具備一致的行為
- ✅ **共用 RLS 原則** — 讀取與寫入套用相同的安全性規則
- ✅ **一致的交易** — 兩種模式能在同一筆交易中無縫協作
- ✅ **型別安全的組合** — 跨模式享有完整的 TypeScript 支援

## 完整範例 {#complete-example}

在啟動時將現有的 Kysely 執行個體傳入 `createDashboard` 一次即可。針對每個請求，從您的驗證層傳入數值型的使用者 ID 與租戶 ID。兩個查詢會使用同一筆交易並排除已刪除的資料列。若使用者不存在或不屬於該租戶，第二個查詢就不會執行。在銷毀資料庫連線池前，請先呼叫 `close`。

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

## 延伸閱讀 {#see-also}

- [Executor API](/zh-tw/docs/api/executor) - 外掛系統與 KyseraExecutor 參考文件
- [Repository 與 DAL 指南](/zh-tw/docs/guides/dal-vs-repository) - 詳細比較與決策指南
- [Repository API](/zh-tw/docs/api/repository) - Repository 模式參考文件
- [軟刪除（Soft Delete）外掛](/zh-tw/docs/plugins/soft-delete) - 軟刪除外掛文件
- [RLS 外掛](/zh-tw/docs/plugins/rls) - 資料列層級安全性（Row-Level Security）外掛文件
