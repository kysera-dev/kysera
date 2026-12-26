---
title: "概觀"
description: "Kysera 的核心概念與架構"
slug: "/zh-tw/docs/core-concepts/overview"
locale: "zh-tw"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# 核心概念概觀 {#core-concepts-overview}


Kysera 是一套基於分層架構建構的**型別安全資料存取工具包**，讓你可以只取用所需的部分，同時維持完整的型別安全與生產環境就緒能力。

:::info{title="Kysera 不是什麼"}
Kysera **不是傳統的 ORM**。它沒有：

- 實體映射（Entity mapping）或 Active Record 模式
- Unit of Work 或 Identity Map
- 延遲載入（Lazy loading）或自動關聯載入
- 隱藏的狀態管理或變更追蹤（Change tracking）

相反地，Kysera 在 Kysely 的查詢建構器之上提供了輕量級的模式（Repository、DAL）與外掛。
:::

## 分層架構 {#layered-architecture}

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

各分層代表的是採用程度，而非套件相依關係——每一層都是可選的，且基礎設施套件是位在堆疊旁而非堆疊內部（沒有其他套件相依於它們）。請參閱[架構](/zh-tw/docs/core-concepts/architecture)以了解實際的相依性圖表。

### 第 0 層：Kysely 基礎 {#layer-0-kysely-foundation}

你可以直接使用 Kysely，無需任何 Kysera 包裝器：

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### 第 1 層：核心公用程式 {#layer-1-core-utilities}

極簡的核心套件（約 8KB）提供了必備的公用程式：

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

### 第 2 層：基礎層 - 統一執行 {#layer-2-foundation-layer---unified-execution}

`@kysera/executor` 套件是 Kysera 外掛系統的**基礎**，為 Kysely 提供了一個支援外掛的包裝器：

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

**核心特性：**

- **查詢攔截（Query Interception）** - 外掛可以在查詢執行前修改查詢
- **零額外開銷（Zero Overhead）** - 當未註冊任何攔截器外掛時，不會造成效能損耗
- **型別安全（Type Safe）** - 完整支援 TypeScript，並保留 Kysely 的型別推斷
- **交易傳遞（Transaction Propagation）** - 外掛會在交易中自動運作
- **外掛驗證（Plugin Validation）** - 偵測衝突、缺少的相依性以及循環相依性

**為何 `@kysera/executor` 是基礎：**

- **實現統一的外掛系統** - 外掛可同時在 Repository 與 DAL 模式下運作
- **查詢攔截** - 無需修改程式碼即可自動進行過濾（軟刪除、RLS）
- **最小相依性** - 專注且精簡的套件，`@kysera/dal` 與 `@kysera/repository` 皆相依於它
- **交易傳遞** - 外掛在巢狀交易中也能自動運作

### 第 1.5 層：基礎設施（可選用） {#layer-15-infrastructure-opt-in}

從獨立套件加入生產環境公用程式：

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

### 第 3 層：資料存取 {#layer-3-data-access}

選擇你的資料存取風格：

**Repository 模式** - 具備驗證與**完整外掛支援**的結構化 CRUD：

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

**函式式 DAL** - 透過 `KyseraExecutor` 實現型別推斷查詢並具備**查詢攔截器支援**：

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

:::tip{title="在 Repository 與 DAL 之間選擇"}
這兩種模式現在都透過 `@kysera/executor` 支援查詢攔截器外掛：

- **Repository**：查詢攔截器 + 擴充方法（例如 `repo.softDelete()`）
- **搭配 KyseraExecutor 的 DAL**：僅支援查詢攔截器（自動過濾）
- **未搭配 KyseraExecutor 的 DAL**：不支援外掛（一切皆需手動處理）

當你需要擴充方法與資料驗證時，請使用 **Repository**。
當你需要外掛過濾功能但不想負擔 Repository 的額外結構時，請使用**搭配 KyseraExecutor 的 DAL**。
詳細比較請參閱 [Repository 與 DAL 比較指南](/zh-tw/docs/guides/dal-vs-repository)。
:::

### 第 4 層：外掛 {#layer-4-plugins}

透過外掛擴充 Repository 功能：

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## 核心概念 {#key-concepts}

### 統一執行層 {#unified-execution-layer}

`@kysera/executor` 套件提供了 `KyseraExecutor`，這是一個支援外掛的 Kysely 包裝器：

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

這使得以下功能成為可能：

1. **外掛攔截** - 在查詢執行前修改查詢
2. **交易傳遞** - 外掛會在交易中自動運作
3. **統一的外掛系統** - 相同的外掛可同時套用於 Repository 與 DAL 模式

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

**外掛類型：**

- **查詢攔截器（Query Interceptors）**（`interceptQuery`） - 可同時在 Repository 與 DAL 中運作
- **Repository 擴充（Repository Extensions）**（`extendRepository`） - 僅能在 Repository 中運作

### Executor 模式（舊版） {#executor-pattern-legacy}

`Executor` 型別讓工廠函式能夠同時支援 `Kysely` 與 `Transaction`：

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

此模式現已透過 `KyseraExecutor` 獲得強化，並擴充了外掛支援能力：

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

### 智慧驗證 {#smart-validation}

Kysera 採用智慧驗證策略以達到最佳效能：

- **輸入驗證**：一律啟用（驗證使用者資料）
- **輸出驗證**：可自行設定（開發環境 vs 生產環境）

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

### 型別映射 {#type-mapping}

Kysera 透過三層型別系統維持完整的型別安全：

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

## 下一步 {#whats-next}

- [架構](/zh-tw/docs/core-concepts/architecture) - 深入了解系統架構
- [Repository 模式](/zh-tw/docs/core-concepts/repository-pattern) - 認識 Repository 的用法
- [Repository 與 DAL](/zh-tw/docs/guides/dal-vs-repository) - 選擇合適的資料存取模式
- [交易](/zh-tw/docs/core-concepts/transactions) - 交易處理方式
- [驗證](/zh-tw/docs/core-concepts/validation) - 資料驗證策略
- [錯誤處理](/zh-tw/docs/core-concepts/error-handling) - 錯誤型別與解析
