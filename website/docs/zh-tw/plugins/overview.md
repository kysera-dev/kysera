---
title: "外掛程式概觀"
description: "Kysera 外掛程式系統概觀"
slug: "/zh-tw/docs/plugins/overview"
locale: "zh-tw"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# 外掛程式系統 {#plugin-system}

Kysera 的外掛程式系統讓您無須修改核心程式碼，即可擴充 Repository 的功能。所有外掛程式都透過 **@kysera/executor** 的統一執行層運作，在 Repository 與 DAL 兩種模式中提供一致的行為。

## 可用的外掛程式 {#available-plugins}

| 外掛程式 | 套件 | 說明 |
| ---------------------------------------- | --------------------- | ---------------------------------------- |
| [軟刪除 (Soft Delete)](/zh-tw/docs/plugins/soft-delete) | `@kysera/soft-delete` | 將資料列標記為已刪除而不實際移除 |
| [稽核 (Audit)](/zh-tw/docs/plugins/audit) | `@kysera/audit` | 追蹤所有資料庫變更並保留歷史紀錄 |
| [時間戳記 (Timestamps)](/zh-tw/docs/plugins/timestamps) | `@kysera/timestamps` | 自動維護 created_at / updated_at |
| [RLS](/zh-tw/docs/plugins/rls) | `@kysera/rls` | 適用於多租戶應用程式的資料列級安全性 |

## 使用外掛程式 {#using-plugins}

### Repository 模式的基本設定 {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### DAL 模式的基本設定 {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## 外掛程式架構 {#plugin-architecture}

Kysera 的外掛程式系統建構於 **@kysera/executor** 之上，為 Repository 與 DAL 模式提供統一的執行層。外掛程式會經過驗證、依據相依性與優先順序排序，並能透過多種方式擴充功能：

### 1. 查詢攔截 {#1-query-interception}

在執行前修改查詢建構器。同時適用於 **Repository 與 DAL 兩種模式**：

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**攔截的操作：**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE，Kysely 0.28+)

### 2. Repository 擴充（僅限 Repository 模式） {#2-repository-extension-repository-only}

為 Repository 新增自訂方法：

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### 外掛程式生命週期 {#plugin-lifecycle}

外掛程式會經歷由執行器管理的完整生命週期：

1. **驗證（Validation）**：檢查外掛程式的相依性、衝突與循環參考
2. **排序（Ordering）**：透過結合優先順序的拓撲排序決定外掛程式順序
3. **初始化（Initialization）**：依序為每個外掛程式呼叫 `onInit()`
4. **執行（Execution）**：套用查詢攔截與 Repository 擴充
5. **清理（Cleanup）**：當執行器被銷毀時呼叫 `onDestroy()`（若有實作）

### 運作方式 {#how-it-works}

1. **createORM** 或 **createExecutor** 會驗證並初始化外掛程式
2. **Executor** 使用 Proxy 包裝 Kysely，藉此攔截查詢建構方法
3. **查詢攔截**會套用至：`selectFrom`、`insertInto`、`updateTable`、`deleteFrom`、`replaceInto`、`mergeInto`
4. **Repository 擴充**透過 `extendRepository()` 新增方法
5. **交易包裝**會在資料庫交易中保留外掛程式的行為
6. **清理**會在執行器銷毀時透過 `onDestroy()` 執行

**攔截的方法：**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## 外掛程式介面 {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="別名資料表"}
在 `interceptQuery` 中新增欄位條件時，請使用 `context.alias ?? context.table` 來限定欄位名稱 —— 一旦資料表設定了別名，SQL 中就只會將該別名視為有效的關聯名稱。
:::

## 外掛程式執行順序 {#plugin-order}

外掛程式的執行順序由 `resolvePluginOrder` 演算法決定：

1. **拓撲排序**：具有相依性的外掛程式「必須」在其相依項目之後執行
2. **優先順序**：在同一層級中，較高的 `priority` 會先執行（預設為 0）
3. **平手決勝（Tie-breaking）**：依名稱字母順序排列以確保穩定性

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="優先順序指南"}

- **1100**：Context 外掛程式（Schema 路由、請求範圍限定） - 在安全性外掛程式之前執行，以便安全性外掛程式讀取已解析的上下文；來自 `@kysera/executor` 的內建 `schemaPlugin` 即在此層級執行
- **1000**：Security 外掛程式（RLS） - 必須在所有其他操作之前強制執行存取原則
- **500**：Filter 外掛程式（soft-delete） - 在安全性檢查之後篩選資料列
- **100**：Transform 外掛程式（timestamps） - 修改寫入資料
- **50**：Audit 外掛程式 - 在所有資料轉換完成後擷取最終狀態
- **0**：預設優先順序
- **-100**：Debug 外掛程式 - 日誌記錄、效能分析（最後執行）

這些層級已作為 `PLUGIN_PRIORITIES`（`CONTEXT`、`SECURITY`、`FILTER`、`TRANSFORM`、`AUDIT`、`DEFAULT`、`DEBUG`）從 `@kysera/core` 匯出。
:::

## 外掛程式驗證 {#plugin-validation}

**@kysera/executor** 套件會在初始化期間驗證外掛程式以確保正確性：

**驗證檢查項目：**

- ✅ 無重複的外掛程式名稱
- ✅ 所有相依性皆已存在
- ✅ 無循環相依（透過 DFS 偵測）
- ✅ 無彼此衝突的外掛程式

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**驗證會自動於以下時機進行：**

- 呼叫 `createORM(db, plugins)` 時（透過 `createExecutor`）
- 直接呼叫 `createExecutor(db, plugins)` 時

如果在建立執行器期間有任何外掛程式的 `onInit()` 擲出錯誤，該失敗會以 `type` 為 `'INITIALIZATION_FAILED'` 的 `PluginValidationError` 呈現。

## 建立自訂外掛程式 {#creating-custom-plugins}

如需建立自訂外掛程式的詳細說明，請參閱[外掛程式編寫指南](/zh-tw/docs/plugins/authoring-guide)。

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
