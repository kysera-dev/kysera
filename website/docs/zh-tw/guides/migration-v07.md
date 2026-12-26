---
title: "遷移指南 v0.6 → v0.7"
description: "從 Kysera v0.6 升級至 v0.7"
slug: "/zh-tw/docs/guides/migration-v07"
locale: "zh-tw"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# 遷移指南：v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

本指南涵蓋從 Kysera v0.6 遷移至 v0.7 的步驟。v0.7 引入了**統一執行層（Unified Execution Layer）**，這項重大的架構改進讓外掛能與 Repository 及 DAL 模式無縫協作。

## 概覽 {#overview}

**0.7 版**為重要版本更新，引入了以下功能：

- **@kysera/executor** — 支援外掛感知查詢執行的全新基礎套件
- **統一外掛系統** — 外掛現在同時支援 Repository 與 DAL 模式
- **MSSQL (SQL Server) 支援** — 完整支援 Microsoft SQL Server
- **方言感知分頁** — 針對各資料庫方言最佳化的分頁機制
- **改進的外掛架構** — 更佳的效能與彈性

:::tip{title="對多數使用者而言無破壞性變更"}
如果您在使用 Repository 或 DAL 時未搭配外掛，**無需修改任何程式碼**。v0.7 的 API 保持向後相容。本指南主要針對希望善用新版外掛功能的使用者。
:::

## v0.7 新增功能 {#whats-new-in-v07}

### 1. 統一執行層（@kysera/executor） {#1-unified-execution-layer-kyseraexecutor}

v0.7 最大的變革在於引入了 `@kysera/executor`，這個全新的基礎套件位於 Kysely 與您的資料存取層之間：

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

在 v0.6 中，每種模式都直接與 Kysely 通訊，因此外掛行為僅存在（且受限）於 Repository 內部。而在 v0.7 中，兩種模式共用同一個執行器（executor），無論查詢是由哪種模式發起，都能套用相同的外掛攔截機制。

**主要優勢：**

- **單一外掛系統** — 撰寫一次外掛，即可同時用於 Repository 與 DAL
- **零額外負擔** — 未啟用外掛時不會產生任何效能損耗
- **型別安全** — 完整支援 TypeScript 並保留 Kysely 型別
- **交易傳播** — 外掛會自動在交易中運作

### 2. 外掛系統改進 {#2-plugin-system-improvements}

**v0.6 外掛架構：**
- 查詢攔截器僅適用於 Repository 模式
- DAL 不支援外掛
- 每種模式各自擁有獨立的外掛載入機制

**v0.7 外掛架構：**
- `createExecutor` 提供統一的外掛攔截機制
- Repository 與 DAL 皆可使用查詢攔截器外掛
- Repository 額外支援擴充外掛（restore()、softDelete() 等）
- 所有模式之間具備一致的外掛行為

### 3. MSSQL (SQL Server) 支援 {#3-mssql-sql-server-support}

已新增對 Microsoft SQL Server 的完整支援：

- 使用 `OFFSET/FETCH NEXT` 的 MSSQL 專屬分頁
- 透過 `TOP` 子句最佳化的游標分頁
- 正確的方言偵測與 SQL 產生
- 所有分頁函式皆接受選用的 `dialect: 'mssql'` 參數

### 4. 方言感知分頁 {#4-dialect-aware-pagination}

分頁函式現在已針對各種資料庫進行最佳化：

| 資料庫     | 偏移量分頁（Offset）  | 游標分頁（Cursor）         |
| ---------- | --------------------- | -------------------------- |
| PostgreSQL | `LIMIT/OFFSET`        | 標準 WHERE 子句            |
| MySQL      | `LIMIT/OFFSET`        | 標準 WHERE 子句            |
| SQLite     | `LIMIT/OFFSET`        | 標準 WHERE 子句            |
| MSSQL      | `OFFSET/FETCH NEXT`   | `TOP` 子句                 |

## 破壞性變更 {#breaking-changes}

:::warning{title="破壞性變更"}
雖然 v0.7 大多數功能都向後相容，但仍有幾項破壞性變更需要留意。
:::

### 1. 套件相依性 {#1-package-dependencies}

`@kysera/executor` 現已成為外掛系統的基礎：

- `@kysera/repository` 與 `@kysera/dal` 將其列為**一般相依套件（regular dependency）**——會隨這兩者自動安裝
- 外掛套件（`@kysera/soft-delete`、`@kysera/rls` 等）將其宣告為**同級相依套件（peer dependency）**

**必要操作：** 僅當您直接從 `@kysera/executor` 匯入內容（例如 `createExecutor`），或您的套件管理器不會自動安裝同級相依套件時，才需要明確新增此套件：

```bash
pnpm add @kysera/executor
```

### 2. 外掛架構變更 {#2-plugin-architecture-changes}

**v0.6：** 外掛是直接傳遞給 `createORM()` 或 Repository 工廠函式。

**v0.7：** 須先透過 `createExecutor()` 載入外掛，再將該執行器傳遞給 `createORM()`。

**變更前（v0.6）：**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**變更後（v0.7）：**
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

:::tip{title="簡化版 API"}
事實上，為了方便起見，v0.7 的 `createORM()` 仍然接受直接傳入外掛！兩種做法都能正常運作：

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

如果您同時使用 Repository 與 DAL 模式並希望共用外掛，請採用**做法 2**。
:::

### 3. DAL 外掛支援 {#3-dal-plugin-support}

**v0.6：** DAL 查詢**不支援外掛**，所有篩選條件都必須手動撰寫。

**v0.7：** DAL 查詢可透過 `createExecutor()` 支援外掛。

**變更前（v0.6）— 手動篩選：**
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

**變更後（v0.7）— 自動篩選：**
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

### 4. MSSQL 分頁必須包含 ORDER BY {#4-mssql-pagination-requires-order-by}

MSSQL 的 `OFFSET/FETCH NEXT` 語法**強制要求**包含 `ORDER BY` 子句：

**變更前（v0.6）— 未加 ORDER BY 可能仍可運作：**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**變更後（v0.7）— MSSQL 強制要求 ORDER BY：**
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

:::tip{title="指定資料庫方言"}
`dialect` 參數**不會**自動偵測——除非您明確傳入此參數，否則 `paginate` 與 `paginateCursor` 會輸出標準的 `LIMIT/OFFSET` SQL。PostgreSQL、MySQL 與 SQLite 不傳入即可正常運作；但在 MSSQL 上您必須傳入 `dialect: 'mssql'`。若要在執行階段動態取得方言，請使用 `@kysera/core` 提供的 `detectDialect(db)`。
:::

## 遷移步驟 {#migration-steps}

### 步驟 1：更新相依套件 {#step-1-update-dependencies}

將所有 Kysera 套件更新至 v0.7.x：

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

**v0.7 新增項目：**
- 若使用外掛，現在需要 `@kysera/executor`

### 步驟 2：更新匯入陳述式 {#step-2-update-imports}

基本用法無需更改任何匯入。若您有使用外掛，則可考慮匯入 `createExecutor`：

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### 步驟 3：更新 Repository 模式（若使用外掛） {#step-3-update-repository-pattern-if-using-plugins}

如果您在 Repository 模式中搭配使用外掛：

**變更前（v0.6）：**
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

**變更後（v0.7）— 選項 1（向後相容）：**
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

**變更後（v0.7）— 選項 2（DAL + Repository 建議做法）：**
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

**為什麼選擇選項 2？** 如果您同時使用 Repository 與 DAL 模式，選項 2 能讓您在兩種模式之間**共用同一個執行器與外掛**。

### 步驟 4：更新 DAL 模式（全新外掛支援） {#step-4-update-dal-pattern-new-plugin-support}

DAL 模式現在可透過 `createExecutor` 支援外掛：

**變更前（v0.6）— 不支援外掛：**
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

**變更後（v0.7）— 啟用外掛：**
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

**交易同樣適用：**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### 步驟 5：更新 MSSQL 分頁（若適用） {#step-5-update-pagination-for-mssql-if-applicable}

如果您使用 MSSQL，請確保所有偏移量分頁查詢皆包含 `ORDER BY` 子句：

**變更前（v0.6）：**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**變更後（v0.7）— MSSQL 強制要求 ORDER BY：**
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

**游標分頁（MSSQL 最佳化）：**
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

### 步驟 6：更新測試 {#step-6-update-tests}

若您的測試中有使用外掛，請更新測試初始化設定：

**變更前（v0.6）：**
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

**變更後（v0.7）：**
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

:::tip{title="資源清理"}
在測試結束或應用程式關閉時，務必呼叫 `destroyExecutor(executor)` 以清理外掛資源（連線、計時器等）。`executor.destroy()` 僅會銷毀底層的 Kysely 執行個體——它**不會**執行外掛的 `onDestroy` 勾點。
:::

## v0.7 新功能詳解 {#new-features-in-v07}

### 1. CQRS-lite 模式（Repository + DAL） {#1-cqrs-lite-pattern-repository--dal}

您現在可以在同一個應用程式中同時使用 Repository 與 DAL 模式，並**共用外掛**：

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

**優勢：**
- 使用 Repository 處理寫入操作（具備 `softDelete()`、`restore()` 等擴充方法）
- 使用 DAL 處理複雜讀取查詢（提供更佳的型別推斷與更低的額外負擔）
- 兩種模式之間共用外掛
- 單一交易可橫跨兩種模式

### 2. 執行器設定 {#2-executor-configuration}

在執行階段設定外掛行為：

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

### 3. 外掛生命週期勾點 {#3-plugin-lifecycle-hooks}

外掛現在支援 `onInit` 與 `onDestroy` 生命週期勾點：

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

### 4. 外掛驗證 {#4-plugin-validation}

自動外掛驗證可偵測衝突與缺少的相依項目：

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

**驗證檢查項目：**
- 重複的外掛名稱
- 缺少的相依套件
- 彼此衝突的外掛
- 循環相依

### 5. 原始資料庫存取 {#5-raw-database-access}

必要時可繞過外掛攔截器：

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

**適用情境：**
- 需要完整資料庫存取權限的管理員操作
- 外掛內部查詢（避免重複套用篩選）
- 對效能極為敏感的查詢

### 6. 多資料庫測試 {#6-multi-database-testing}

針對目前的 Kysera 程式碼簽出版本檢查遷移時，請在拋棄式服務上執行多資料庫測試套件。根目錄指令會委派給 `xec test-docker`，並由 Docker Compose 提供 PostgreSQL 與 MySQL。

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

如果 CI 已經預先佈建好專屬的測試服務，請設定主機與連接埠、等待服務就緒後，直接執行測試套件。

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## 棄用通知 {#deprecation-notices}

### 1. 搭配外掛時直接傳入 Kysely 執行個體（軟棄用） {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**已棄用的用法：**
在使用外掛時，將原始 Kysely 執行個體傳遞給 Repository 或 DAL。

**目前行為（v0.7）：**
仍可運作，但外掛將不會攔截 DAL 中的查詢。

**建議做法：**
請使用 `createExecutor()` 以取得外掛支援：

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**時程規劃：**
- v0.7：軟棄用（於文件中標示警告）
- v0.8：於主控台顯示棄用警告
- v1.0：使用外掛時可能會強制要求使用執行器

### 2. @kysera/dialects 中的輔助函式（軟棄用） {#2-helper-functions-in-kyseradialects-soft-deprecation}

**已棄用的用法：**
例如 `tableExists(db, table, dialect)` 等輔助函式。

**建議做法：**
改用轉接器模式（Adapter Pattern）：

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

**時程規劃：**
- v0.7：軟棄用（於文件中建議替代做法）
- 未來版本：可能會移除並全面改採轉接器模式

## 疑難排解 {#troubleshooting}

### 問題：「Cannot find module '@kysera/executor'」 {#issue-cannot-find-module-kyseraexecutor}

**原因：** 缺少同級相依套件。

**解決方法：** 安裝 `@kysera/executor`：

```bash
pnpm add @kysera/executor
```

### 問題：「MSSQL requires ORDER BY for offset pagination」 {#issue-mssql-requires-order-by-for-offset-pagination}

**原因：** MSSQL 的 `OFFSET/FETCH NEXT` 語法必須搭配 ORDER BY 子句。

**解決方法：** 在查詢中加入 `.orderBy()`：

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

### 問題：外掛未套用至 DAL 查詢 {#issue-plugins-not-applying-in-dal-queries}

**原因：** 傳入了原始 Kysely 執行個體而非執行器。

**解決方法：** 建立執行器並將其傳遞給 DAL 查詢：

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### 問題：測試中發生記憶體洩漏 {#issue-memory-leak-in-tests}

**原因：** 測試結束後未銷毀執行器。

**解決方法：** 在清理階段呼叫 `destroyExecutor(executor)`：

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

### 問題：升級後發生型別錯誤 {#issue-type-errors-after-upgrade}

**原因：** 型別定義已過時。

**解決方法：** 清除快取並重新建置：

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
## 效能考量 {#performance-considerations}

### 無外掛時零額外開銷 {#zero-overhead-when-no-plugins}

當未註冊任何外掛，或外掛未使用攔截器時，執行器具有**零額外開銷**：

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### 外掛攔截開銷 {#plugin-interception-overhead}

基準測試結果（相對於原生 Kysely）：

| 情境                         | 開銷     |
| ---------------------------- | -------- |
| 原生 Kysely                  | 1.0x     |
| 無外掛的執行器               | ~1.0x    |
| 含 1 個外掛的執行器          | ~1.1x    |
| 含 3 個外掛的執行器          | ~1.2x    |
| 含 5 個外掛的執行器          | ~1.3x    |

**最佳化建議：** 僅在需要的地方使用特定外掛，而非全域套用。

### 交易效能 {#transaction-performance}

交易會以極低的開銷繼承外掛：

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## 測試更新 {#testing-updates}

### 多資料庫測試 {#multi-database-testing}

若要在目前的 Kysera 檢出版本中將實驗性的 SQL Server 與 PostgreSQL 及 MySQL 一併納入測試，請使用相同的 [Docker 設定](/zh-tw/docs/guides/multi-database#docker-setup)並加上 `--mssql`。Xec 會負責啟動、執行測試與清理環境。

```bash
pnpm test:docker --mssql
```

### 測試工具 {#test-utilities}

v0.7 中的新測試工具：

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

## 後續步驟 {#next-steps}

遷移至 v0.7 後：

1. **閱讀執行器文件：** [API 參考](/zh-tw/docs/api/executor)
2. **探索外掛功能：** [外掛概覽](/zh-tw/docs/plugins/overview)
3. **檢閱最佳實務：** [最佳實務指南](/zh-tw/docs/guides/best-practices)
4. **嘗試 CQRS-lite 模式：** [Repository 與 DAL 比較指南](/zh-tw/docs/guides/dal-vs-repository)
5. **查看 MSSQL 支援：** [Dialects API](/zh-tw/docs/api/dialects)

## 取得協助 {#getting-help}

如果您在遷移過程中遇到問題：

- **文件：** 查閱 [API 參考](/zh-tw/docs/api/overview)
- **GitHub Issues：** [回報錯誤或提出問題](https://github.com/kysera-dev/kysera/issues)

## 延伸閱讀 {#see-also}

- [Executor API](/zh-tw/docs/api/executor) - 完整的執行器參考文件
- [Repository API](/zh-tw/docs/api/repository) - Repository 模式參考文件
- [DAL API](/zh-tw/docs/api/dal) - 函式式 DAL 參考文件
- [最佳實務](/zh-tw/docs/guides/best-practices) - 生產環境模式
- [Repository 與 DAL](/zh-tw/docs/guides/dal-vs-repository) - 模式比較
- [分頁指南](/zh-tw/docs/guides/pagination) - MSSQL 分頁支援
- [Dialects API](/zh-tw/docs/api/dialects) - 多資料庫支援
