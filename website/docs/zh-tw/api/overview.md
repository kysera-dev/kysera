---
title: "API 概覽"
description: "所有 Kysera 套件的 API 參考概覽"
slug: "/zh-tw/docs/api/overview"
locale: "zh-tw"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# API 參考 {#api-reference}

所有 Kysera 套件的完整 API 文件。

:::info{title="什麼是 Kysera？"}
Kysera 是建構於 Kysely 之上的**型別安全資料存取工具組**，而非傳統的 ORM。它為常見的資料庫功能提供可組合的模式（Repository、DAL）與外掛，同時保有 Kysely 的輕量化理念與完整的 SQL 控制權。
:::

:::tip{title="統一執行層"}
Kysera 現已具備由 `@kysera/executor` 驅動的**統一執行層（Unified Execution Layer）**。這個基礎套件讓外掛能透過查詢攔截，無縫地同時運作於 Repository 與 DAL 模式。[深入了解架構](#architecture-overview)。
:::

## 架構概覽 {#architecture-overview}

Kysera 採用以 `@kysera/executor` 為基礎的分層架構：

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**核心概念：**

- **@kysera/executor** 為 Kysely 執行個體封裝了外掛攔截能力
- **查詢攔截器（Query interceptors）**（例如軟刪除篩選條件、RLS 政策）會透過執行器套用於 Repository 與 DAL 程式碼中支援的建構器呼叫。請參閱[攔截限制](/zh-tw/docs/api/executor#limitations)。
- **Repository 擴充功能**提供諸如 `repo.softDelete()` 與 `repo.restore()` 等方法，並為時間戳記與稽核日誌封裝 Repository 寫入操作。

## 套件索引 {#package-index}

### 核心套件 {#core-packages}

| 套件 | 說明 | 打包大小 |
| --- | --- | --- |
| [@kysera/core](/zh-tw/docs/api/core) | 核心公用程式 — 錯誤處理、分頁、日誌記錄器、型別 | ~8 KB |
| [@kysera/executor](/zh-tw/docs/api/executor) | **基礎層**：統一外掛執行層 | ~8 KB |
| [@kysera/repository](/zh-tw/docs/api/repository) | 具備驗證功能的 Repository 模式 | ~22 KB |
| [@kysera/dal](/zh-tw/docs/api/dal) | 函式式資料存取層（DAL） | ~4 KB |

### 基礎設施套件 {#infrastructure-packages}

| 套件 | 說明 | 打包大小 |
| --- | --- | --- |
| [@kysera/infra](/zh-tw/docs/api/infra) | 健康檢查、重試、斷路器、優雅關閉 | ~12 KB |
| [@kysera/dialects](/zh-tw/docs/api/dialects) | 方言專屬公用程式 — PostgreSQL、MySQL、SQLite、MSSQL | ~22 KB |
| [@kysera/debug](/zh-tw/docs/api/debug) | 查詢日誌、效能剖析、SQL 格式化 | ~5 KB |
| [@kysera/testing](/zh-tw/docs/api/testing) | 測試公用程式與工廠函式 | ~6 KB |
| [@kysera/migrations](/zh-tw/docs/api/migrations) | 資料庫遷移系統 | ~12 KB |

### 外掛套件 {#plugin-packages}

| 套件 | 說明 | 打包大小 |
| --- | --- | --- |
| [@kysera/soft-delete](/zh-tw/docs/api/soft-delete) | 軟刪除功能 | ~4 KB |
| [@kysera/timestamps](/zh-tw/docs/api/timestamps) | 自動時間戳記管理 | ~4 KB |
| [@kysera/audit](/zh-tw/docs/api/audit) | 完整的稽核日誌記錄 | ~12 KB |
| [@kysera/rls](/zh-tw/docs/api/rls) | 適用於多租戶架構的列級安全性（RLS） | ~53 KB |

## @kysera/core {#kyseracore}

包含錯誤處理、分頁與日誌記錄等核心公用程式。

| 模組 | 說明 |
| --- | --- |
| [錯誤處理](/zh-tw/docs/api/core/errors) | 多資料庫錯誤解析 |
| [分頁](/zh-tw/docs/api/core/pagination) | Offset 與 Cursor 分頁 |
| [日誌記錄器](/zh-tw/docs/api/core/logger) | 可設定的日誌介面 |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## 套件相依性 {#package-dependencies}

了解相依性階層有助於您選擇合適的套件。實線箭頭代表執行階段相依性（runtime dependencies）；虛線箭頭代表同儕相依性（peer dependencies）或僅限型別的匯入：

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

這四個外掛套件在執行階段皆相依於 `@kysera/core`，並將 `@kysera/executor` 宣告為 `Plugin` 介面的必要 peer dependency；`@kysera/audit`、`@kysera/rls` 與 `@kysera/timestamps` 也為其 Repository 擴充功能將 `@kysera/repository` 宣告為 peer dependency。在基礎設施層中，每個套件都相依於 `@kysera/core`，而 `@kysera/testing` 另外將 `@kysera/executor` 與 `better-sqlite3` 宣告為 peer dependency。

:::note
`@kysera/core` 在其 npm `dependencies` 中列出了 `@kysera/executor`，但僅從中匯入型別 — 不會將任何 executor 執行階段程式碼打包進 core 中。
:::

**外掛能力：**

| 外掛功能 | 適用於 Repository | 適用於 DAL |
| --- | --- | --- |
| 查詢攔截器（`interceptQuery`） | ✅ 是 | ✅ 是（透過 executor） |
| Repository 擴充（`extendRepository`） | ✅ 是 | ❌ 否 |

**範例：**

- `@kysera/soft-delete`：自動篩選在兩者皆可運作；`repo.softDelete()` 方法僅限於 Repository
- `@kysera/rls`：RLS 政策在兩者皆可運作；驗證方法僅限於 Repository
- `@kysera/timestamps`：僅限 Repository（無須查詢攔截）
- `@kysera/audit`：僅限 Repository（無須查詢攔截）

## @kysera/executor {#kyseraexecutor}

**基礎套件** — 統一外掛執行層，讓外掛能同時搭配 Repository 與 DAL 模式運作。[完整文件 →](/zh-tw/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**核心概念：** 為 Kysely 執行個體封裝外掛攔截功能，在執行前自動進行查詢修改（篩選、政策套用），同時維持完整的型別安全。

**主要特色：**

- 未註冊任何攔截器外掛時達成零額外開銷
- 自動外掛驗證（衝突、相依性、循環相依）
- 交易傳播 — 外掛在交易中自動生效
- 外掛優先權與相依性解析
- 需要時可使用 `getRawDb()` 繞過攔截器

**快速範例：**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

支援完整外掛功能的型別安全 Repository 模式實作。[完整文件 →](/zh-tw/docs/api/repository)

| 模組 | 說明 |
| --- | --- |
| [工廠函式](/zh-tw/docs/api/repository/factory) | Repository 工廠函式 |
| [驗證](/zh-tw/docs/api/repository/validation) | 驗證公用程式 |
| [型別定義](/zh-tw/docs/api/repository/types) | 型別定義 |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**外掛整合：** 內部使用 `@kysera/executor`，同時支援查詢攔截器（`interceptQuery`）與 Repository 擴充（`extendRepository`）。

## @kysera/dal {#kyseradal}

函式式資料存取層，透過 `KyseraExecutor` 支援可組合查詢與查詢攔截器。[完整文件 →](/zh-tw/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**外掛整合：** 與 `@kysera/executor` 協作以支援查詢攔截器外掛（soft-delete、RLS 等）。Repository 擴充外掛無法在 DAL 中使用。

## @kysera/dialects {#kyseradialects}

適用於 PostgreSQL、MySQL、SQLite 與 MSSQL 的方言專屬公用程式。[完整文件 →](/zh-tw/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**核心概念：** 為方言專屬操作提供統一的轉接器介面，實現可跨 PostgreSQL、MySQL、SQLite 與 MSSQL 運作的可攜式程式碼。

**主要特色：**

- 適用於所有支援方言的統一轉接器介面
- 連線 URL 解析與建構
- 資料庫內省（`tableExists`、`getTableColumns`、`getTables`）
- 錯誤偵測（唯一鍵、外鍵、非空值條件約束）
- 方言專屬 SQL 輔助函式（`escapeIdentifier`、`getCurrentTimestamp`、`formatDate`）
- 測試公用程式（`truncateAllTables`、`getDatabaseSize`）

**快速範例：**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

適用於正式環境應用程式的基礎設施公用程式。

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

偵錯與效能剖析公用程式。

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

適用於 Kysera 應用程式的測試公用程式。

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

資料庫遷移系統。

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## 外掛套件 {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

將資料標記為已刪除而不實際移除。

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

自動時間戳記管理。

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

完整的稽核日誌記錄。

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

適用於多租戶應用程式的列級安全性（RLS）。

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
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## 快速參考 {#quick-reference}

### 建立 Repository {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

原始的 Zod schema 不符合 `schemas` 預期的 `ValidationSchema` 介面 — 請使用 `zodAdapter()` 將其包裝（其他驗證器則使用 `valibotAdapter()` 或 `typeboxAdapter()`）。

### 使用外掛（統一方式） {#using-plugins-unified-approach}

透過統一執行層，建立帶有外掛的執行器，使其同時在 Repository 與 DAL 中運作：

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**重點提示：**

- **查詢攔截器外掛**（soft-delete、RLS）→ 加入執行器
- **Repository 擴充外掛**（timestamps、audit）→ 加入 `createORM`（外掛容器）
- 兩種模式共用相同的查詢攔截器以確保一致的行為
- `createORM` 是外掛容器與 Repository 管理器，而非傳統 ORM

### 錯誤處理 {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### 健康檢查 {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### 分頁 {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### 搭配外掛使用交易 {#transactions-with-plugins}

每次寫入都應使用交易控制代碼，而每次 DAL 讀取都應使用回呼內容（callback context）。

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## 版本相容性 {#version-compatibility}

| 套件 | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| 所有 13 個函式庫 | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` 執行階段相依性 | `>=22.18.0` | `>=1.0` |

工作區使用 Kysely 0.29.10。`@kysera/migrations` 必須搭配 Zod `^4.3.6`，而 `@kysera/repository` 則為選用。請參閱 [Node.js、Bun 與 Deno](/zh-tw/docs/guides/runtimes) 以了解驅動程式與執行環境測試矩陣。
## 資料庫支援 {#database-support}

下表彙整了各資料庫的功能支援情形。個別輔助函式的支援程度有所差異。特別需要注意的是，[Repository upsert 輔助函式](/zh-tw/docs/api/repository#upsert-helpers)需要明確指定 `ON CONFLICT` 目標，且 Repository 不會將 `RETURNING` 轉換為 SQL Server 的 `OUTPUT`。

| 功能 | PostgreSQL | MySQL | SQLite | MSSQL |
| --- | --- | --- | --- | --- |
| RETURNING 子句 | 原生支援 | 模擬支援 | 原生支援 | OUTPUT |
| JSONB 欄位 | 原生支援 | JSON 型別 | TEXT | NVARCHAR |
| 部分索引 | 支援 | 有限支援 | 支援 | 篩選索引 |
| 資料列層級安全性 | 原生支援 + 應用程式層 | 應用程式層 | 應用程式層 | 應用程式層 |
| 布林型別 | true/false | 1/0 | 1/0 | BIT (1/0) |
| 分頁 | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH |
