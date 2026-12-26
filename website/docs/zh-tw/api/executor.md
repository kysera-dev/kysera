---
title: "@kysera/executor"
description: "統一執行層 API 參考"
slug: "/zh-tw/docs/api/executor"
locale: "zh-tw"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Kysera 的統一執行層 —— 具備外掛感知能力的 Kysely 包裝器，讓外掛能無縫搭配 Repository 與 DAL 模式運作。

## 安裝 {#installation}

```bash
npm install @kysera/executor kysely
```

## 概述 {#overview}

**相依套件：** 無（peer: kysely >=0.29.0）

`@kysera/executor` 提供統一的外掛系統，能無縫搭配 Repository 與 DAL 模式運作。它為 Kysely 實例加上外掛攔截能力，同時維持完整的型別安全，並在未啟用外掛時保持零額外開銷。

## 核心特性 {#key-features}

- **統一外掛系統** - 同時適用於 Repository 與 DAL 的單一外掛架構
- **零額外開銷** - 未註冊攔截器外掛時不造成效能損耗
- **型別安全** - 完整支援 TypeScript 並保留 Kysely 型別
- **交易支援** - 外掛會自動在交易中傳遞
- **外掛驗證** - 偵測衝突、缺少的相依項目與循環相依
- **跨執行階段** - 支援 Node.js、Bun 與 Deno

## 快速開始 {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**攔截的方法：**

執行器（executor）會攔截以下 Kysely 方法以套用外掛：

- `selectFrom(table)` - SELECT 查詢
- `insertInto(table)` - INSERT 查詢
- `updateTable(table)` - UPDATE 查詢
- `deleteFrom(table)` - DELETE 查詢
- `replaceInto(table)` - MySQL REPLACE 查詢
- `mergeInto(table)` - SQL MERGE 查詢（Kysely 0.28+）

**資料表參考格式：**

kysely 接受的所有字串格式都能被正確解析 —— 外掛一律會收到*基礎*資料表名稱，確保允許清單持續符合，同時也會取得別名以進行正確的欄位限定：

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`、`context.alias = 'u'`
- `'auth.users as u'` → 額外包含 `context.schema = 'auth'`
- `['users as u', 'posts']`（交叉聯結 cross join）→ 每個項目各執行一次外掛
- 子查詢 / 動態建構器引數會直接透傳而不進行攔截

新增欄位條件的外掛必須使用 `context.alias ?? context.table` 進行限定
（一旦資料表指定了別名，SQL 就只會以該別名作為關聯名稱）。
原始運算式可透過 `context.tableExpression` 取得，並匯出 `parseTableReference(expression)` 供自訂工具使用。

**衍生實例（kysely 0.29 涵蓋範圍）：**

回傳衍生實例的 Kysely API 會被重新包裝，因此不會在無意間遺失外掛攔截功能：

- `withSchema()` — 搭配結構描述（schema）內容重新代理（LRU 快取）
- `with()` / `withRecursive()` — CTE 回呼函式會收到具備外掛感知能力的建立器；kysely 0.29 的直接運算式形式（`with(name, query)`）則直接透傳
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — 重新代理
- `withPlugin()` / `withoutPlugins()` 會保留 Kysera 攔截器。`withoutPlugins()` 會移除 Kysely 外掛，包含由 `withSchema()` 設定的結構描述。在執行特定結構描述的查詢前，請重新套用該範圍。
- `transaction()` — 完整的建構器介面，包含 `setIsolationLevel()` 與 `setAccessMode()`；回呼函式會收到具備外掛感知能力的交易實例
- `startTransaction()` — 受控交易具備外掛感知能力，包含由 `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()` 指令回傳的交易
- `connection()` — 回呼函式會收到具備外掛感知能力的單一連線實例

所有其他 Kysely 方法都會原封不動地透傳（原生的 `#private` getter，如 `db.schema`、`db.fn`、`db.dynamic`，皆可透過代理正常運作）。

## 核心函式 {#core-functions}

### createExecutor {#createexecutor}

建立一個具備外掛感知能力的執行器，並執行非同步外掛初始化。

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**參數：**

- `db` - Kysely 資料庫實例
- `plugins` - 要套用的外掛陣列（預設值：`[]`）
- `config.enabled` - 在執行階段啟用/停用外掛攔截（預設值：`true`）

**回傳值：** `KyseraExecutor<DB>` - 具備外掛感知能力的 Kysely 包裝器

**範例：**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**外掛初始化：**

外掛會依序進行以下處理：

1. 驗證是否存在衝突與相依項目問題
2. 依優先權與相依性排序（拓撲排序）
3. 透過 `onInit` 生命週期掛鉤初始化（非同步）
4. 快取以實現高效率攔截

**效能：**

- **無外掛 / 無攔截器：** 回傳輕量級 Proxy，僅加上 `__kysera*` 標記屬性並完全跳過查詢攔截（趨近於零開銷）。衍生實例 API（`transaction()`、`connection()`、`withSchema()`、`with()`）仍會回傳重新包裝的實例，以保留標記與外掛
- **有攔截器：** 使用具備方法快取的最佳化 Proxy

### destroyExecutor {#destroyexecutor}

銷毀執行器並呼叫所有外掛的清理掛鉤。

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**參數：**

- `executor` - 要銷毀的 KyseraExecutor 實例

**回傳值：** `Promise<void>` - 當所有外掛的 `onDestroy` 掛鉤完成時解析

**範例：**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**使用情境：**

- 應用程式關閉 - 清理外掛資源（連線、計時器等）
- 測試 - 確保各測試之間處於乾淨狀態
- 熱重載 - 在建立新執行器前銷毀舊執行器
- 資源管理 - 明確釋放外掛資源

**行為說明：**

- 以相反順序呼叫每個外掛的 `onDestroy()` 掛鉤（相依項目最後執行）
- 略過沒有 `onDestroy` 掛鉤的外掛
- 會收集 `onDestroy` 掛鉤中的錯誤 —— 所有掛鉤仍會繼續執行，最後再統一拋出一個聚合錯誤
- 重複呼叫會再次觸發 `onDestroy` 掛鉤 —— 請確保僅呼叫一次

### createExecutorSync {#createexecutorsync}

`createExecutor` 的同步版本，會跳過非同步外掛初始化。

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**參數：**

- `db` - Kysely 資料庫實例
- `plugins` - 要套用的外掛陣列（預設值：`[]`）
- `config.enabled` - 啟用/停用外掛攔截（預設值：`true`）

**回傳值：** `KyseraExecutor<DB>` - 具備外掛感知能力的 Kysely 包裝器

**範例：**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**使用情境：**

- 沒有 `onInit` 掛鉤的外掛
- 對效能要求極高的初始化路徑
- 不需要進行初始化的測試情境

**限制：**

- 不會呼叫 `plugin.onInit()` 掛鉤
- 需要非同步初始化的外掛將無法正常運作

### isKyseraExecutor {#iskyseraexecutor}

用於檢查某個值是否為 `KyseraExecutor` 的型別守衛（type guard）。

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**參數：**

- `value` - 要檢查的 Kysely 或 KyseraExecutor 實例

**回傳值：** 若值為 KyseraExecutor 則回傳 `true`，否則回傳 `false`

**範例：**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

從 KyseraExecutor 取得外掛清單。

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**參數：**

- `executor` - KyseraExecutor 實例

**回傳值：** 依執行順序排列的外掛陣列

**範例：**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

從執行器取得原始 Kysely 實例，略過外掛攔截器。

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**參數：**

- `executor` - Kysely 或 KyseraExecutor 實例

**回傳值：** 不含外掛攔截的原始 Kysely 實例

**範例：**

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

**使用情境：**

- 不應觸發攔截器的外掛內部查詢
- 避免重複過濾（例如軟刪除外掛檢查自身的記錄）
- 需要完整資料庫存取權限的管理員操作
- 必須避免外掛開銷的效能關鍵查詢

**安全性：**

請謹慎使用 —— 略過外掛可能會暴露已刪除的記錄、違反 RLS 原則等。
**當您只需要選擇性停用單一外掛的行為時，請優先使用 `withPluginMetadata`** —— `getRawDb` 會一次停用所有外掛。

### withPluginMetadata {#withpluginmetadata}

衍生一個以外掛中繼資料為起點的執行器 —— 這是比 `getRawDb` 更安全且具範圍限制的替代方案。

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**參數：**

- `executor` - Kysely 或 KyseraExecutor 實例（若非 KyseraExecutor 則原樣回傳）
- `metadata` - 合併至每個 `QueryBuilderContext.metadata` 的基礎中繼資料

**範例：**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**使用情境：**

- 必須僅跳過該外掛自身述詞的外掛內部查詢（軟刪除的 `findAllWithDeleted`/`restore`/`hardDelete` 正是使用此機制）
- 傳遞外掛從 `context.metadata` 讀取的每次呼叫*行為*旗標

:::danger{title="外掛作者的安全契約"}
任何持有該執行器的呼叫端都可以存取此通道，且**不具任何驗證身分內容**。外掛可以在此處採納行為層級的選擇性停用（例如軟刪除資料列的可見性、詳細程度），但**絕不可**採納安全性繞過。`@kysera/rls` 會刻意完全忽略此通道 —— 其唯一的繞過機制皆為受內容綁定且可稽核的（`ctx.auth.isSystem`、`bypassRoles`、`repo.withoutRLS()`）。
:::

### wrapTransaction {#wraptransaction}

使用執行器的外掛來包裝交易。

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**參數：**

- `trx` - Kysely 交易實例
- `plugins` - 要套用的外掛陣列

**回傳值：** `KyseraTransaction<DB>` - 具備外掛感知能力的交易

**範例：**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**注意：** 通常不需要手動呼叫 —— `executor.transaction()` 會自動包裝交易。

### applyPlugins {#applyplugins}

手動將外掛套用至查詢建構器。

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**參數：**

- `qb` - 查詢建構器實例
- `plugins` - 要套用的外掛陣列
- `context` - 查詢內容（operation、table、metadata）

**回傳值：** 經修改的查詢建構器

**範例：**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**使用情境：**

- 自動攔截無法運作的動態查詢建構
- 自訂查詢建構器模式
- 獨立測試外掛行為

### validatePlugins {#validateplugins}

驗證外掛是否有衝突、相依項目缺失與循環相依。

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**參數：**

- `plugins` - 要驗證的外掛陣列

**拋出：** 若驗證失敗則拋出 `PluginValidationError`

**範例：**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**驗證檢查項目：**

1. **重複名稱** - 每個外掛都必須具備唯一的名稱
2. **缺少相依項目** - 所有相依的外掛都必須已註冊
3. **衝突** - 互相衝突的外掛無法同時載入
4. **循環相依** - 相依圖必須為無環圖（acyclic）

**錯誤類型：**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

使用搭配優先權的拓撲排序來解析外掛執行順序。

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**參數：**

- `plugins` - 要排序的外掛陣列

**回傳值：** 依執行順序排列的外掛陣列

**範例：**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**排序演算法：**

1. **拓撲排序** - 有相依項目的外掛會在其相依項目之後執行
2. **優先權** - 在同一層級中，優先權較高者優先執行（預設值：0）
3. **同分決勝（Tie-Breaking）** - 依名稱字母順序排列以維持穩定性

**優先權指南：**

- **1100**：結構描述/內容外掛 - 在任何項目執行前建立內容環境
- **1000**：安全性外掛（RLS）- 必須在其他外掛看到資料前先進行過濾
- **500**：過濾外掛（軟刪除）- 控制資料列可見性
- **100**：轉換外掛（時間戳記）- 修改值
- **50**：稽核外掛 - 擷取最終狀態
- **0**：標準外掛（預設值）

### parseTableReference {#parsetablereference}

以與 Kysely 完全相同的方式解析資料表運算式字串。適合需要從運算式解析基礎資料表名稱的自訂外掛與工具。

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**範例：**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

比照 Kysely 自身的語法（`parseAliasedTable`），別名分隔符號為字面的**小寫**字串 `' as '` —— `'users AS u'` 不會被拆開 —— 而結構描述分隔符號為 `.`。
## 型別 {#types}

### Plugin {#plugin}

用於擴充 Kysera 功能的外掛介面。

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**interceptQuery 中的錯誤包裝：**

如果外掛的 `interceptQuery` 擲出錯誤，執行器會將其包裝在包含內容資訊的通用 `Error` 中；原始錯誤則會保留在 `error.cause`：

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

這同時適用於自動攔截（透過 Proxy）以及手動呼叫 `applyPlugins()`。由於此包裝機制，針對外掛自身錯誤類別的 `instanceof` 檢查必須在 `error.cause` 上執行，而不是在捕捉到的錯誤本身上執行。（從 `onInit` 擲出的錯誤會以不同方式包裝——包裝為類型是 `INITIALIZATION_FAILED` 的 `PluginValidationError`。）

**外掛 Hook：**

| Hook               | 呼叫時機                                  | 使用情境                                |
| ------------------ | ----------------------------------------- | --------------------------------------- |
| `onInit`           | 在 `createExecutor` 期間呼叫一次          | 初始化設定、驗證、Schema 檢查           |
| `onDestroy`        | 在清理期間（手動或關閉時）                | 關閉連線、釋放資源                      |
| `interceptQuery`   | 在查詢執行之前                            | 新增 WHERE 子句、修改查詢               |
| `extendRepository` | 建立 Repository 時（僅限 Repository 模式） | 新增自訂方法                            |

**範例：**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

傳遞給 `interceptQuery` Hook 的上下文。

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Schema 上下文：**

當使用 `executor.withSchema()` 時，`schema` 屬性會包含目前的 Schema 名稱。這讓外掛能根據 Schema 上下文調整其行為：

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**範例：**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Metadata 用法：**

`metadata` 物件有兩個用途：外掛可以寫入值供鏈中的其他外掛讀取，而應用程式碼可以透過 `withPluginMetadata(executor, {...})` 預先填入值，以選擇停用特定外掛的行為（例如用於軟刪除的 `{ includeDeleted: true }`）。

:::note{title="安全性合約"}
任何持有執行器的呼叫端都可以存取 metadata 通道，且不需要任何驗證上下文。外掛可以選擇尊重來自該通道的*行為性*停用設定（資料列可見性、詳細程度等），但絕不能尊重安全性繞過設定——`@kysera/rls` 刻意完全忽略此通道。
:::

外掛可以使用 `context.metadata` 進行通訊：

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

具外掛感知能力的 Kysely 包裝器型別。

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**屬性：**

- `__kysera` - 型別標記（始終為 `true`）
- `__plugins` - 依執行順序排列的已註冊外掛
- `__rawDb` - 略過攔截器的原始 Kysely 執行個體
- `__schema` - 目前的 Schema 上下文（當使用 `withSchema()` 時）

**範例：**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

具外掛感知能力的 Transaction 包裝器型別。

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

從 `KyseraExecutor` 建立的交易會自動繼承外掛：

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

建立執行器的設定。

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**範例：**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

當外掛驗證失敗時擲出的錯誤。

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**範例：**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

可由外掛擴充的類 Repository 物件之基礎介面。

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

此介面代表類 Repository 物件要能被外掛擴充所需滿足的最小合約。它的設計同時支援 `@kysera/repository` 模式與自訂的 Repository 實作。

### isRepositoryLike {#isrepositorylike}

用於檢查物件是否為類 Repository 物件的型別防護（Type guard）。

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**參數：**

- `obj` - 要檢查的物件

**傳回值：** 若該物件為類 Repository 物件則傳回 `true`，否則傳回 `false`

**範例：**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## 攔截的方法 {#intercepted-methods}

執行器會攔截以下 Kysely 方法以套用外掛：

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

方法與操作的對應關係會在內部處理：

| 方法             | 操作        |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**方法攔截：**

| Kysely 方法          | 操作型別       | 是否套用外掛    |
| -------------------- | -------------- | --------------- |
| `selectFrom(table)`  | `'select'`     | ✅ 是           |
| `insertInto(table)`  | `'insert'`     | ✅ 是           |
| `updateTable(table)` | `'update'`     | ✅ 是           |
| `deleteFrom(table)`  | `'delete'`     | ✅ 是           |
| `replaceInto(table)` | `'replace'`    | ✅ 是           |
| `mergeInto(table)`   | `'merge'`      | ✅ 是           |
| 未列於上方的方法     | 不適用         | ❌ 直接透傳（繫結至目標物件） |

**這代表：**

- 只有以資料表起始的方法會觸發外掛攔截
- 建構器方法（`.where()`、`.select()`、`.join()` 等）會原封不動直接透傳
- 執行方法（`.execute()`、`.executeTakeFirst()`）會原封不動直接透傳
- Schema 方法（`.schema`、`.introspection`）會原封不動直接透傳
- 衍生執行個體方法（`withSchema()`、`transaction()`、`with()` 等）會重新包裝，確保攔截不會無聲遺失——請參閱[快速入門](#quick-start)中的衍生執行個體清單

**範例：**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## 限制 {#limitations}

雖然執行器提供了強大的外掛功能，但仍有一些需要注意的限制：

### 1. SQL 範本字串 {#1-sql-template-strings-sql}

原始 SQL 範本字串會完全略過外掛攔截：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**解決方案：** 當需要使用外掛時，請改用 Kysely 的查詢建構器方法，而非原始 SQL。

### 2. CTE（一般資料表運算式） {#2-ctes-common-table-expressions}

使用 `.with()` 和 `.withRecursive()` 的 CTE **會**被攔截。執行器會包裝回呼函式，使 CTE 定義中的查詢經過外掛 Proxy，且 `.with()` 的結果也會被包裝：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. 動態查詢建構 {#3-dynamic-query-building}

在執行器上下文之外建構的查詢不會獲得外掛攔截：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**解決方案：** 務必從執行器而非原始資料庫執行個體開始建構查詢。

### 4. 子查詢 {#4-subqueries}

在運算式內部使用 `.selectFrom()` 建立的子查詢不會觸發攔截：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**解決方案：** 使用 JOIN 取代子查詢，或手動套用外掛篩選條件。

### 5. Schema 內省 {#5-schema-introspection}

Kysely 的 Schema 內省方法會略過外掛：

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**注意：** 這是預期行為——內省僅用於中繼資料，不應進行篩選。

## 使用模式 {#usage-patterns}

### 搭配 Repository 模式 {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### 搭配 DAL 模式 {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### 交易傳播 {#transaction-propagation}

外掛會自動透過交易進行傳播：

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### 略過外掛 {#bypassing-plugins}

使用 `getRawDb` 來略過外掛攔截器：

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

### 自訂外掛範例 {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## 架構 {#architecture}

### 運作原理 {#how-it-works}

執行器會根據外掛設定採用不同的策略：

**1. 僅標記路徑（Marker-Only Path）**（沒有外掛，或沒有任何外掛具有 `interceptQuery`）：

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

執行個體永遠不會透過 `Object.assign` 進行突變——Kysely 依賴 `#private` 欄位，直接突變呼叫端的執行個體會將標記洩漏到該執行個體上。`__plugins` 始終反映您傳入的外掛（即使沒有攔截器，它們仍可能提供 `extendRepository` 或生命週期 Hook）。

即使在此路徑上，也並非所有項目都會直接以原始方式轉發：衍生執行個體 API（`transaction()`、`connection()`、`withSchema()`、`with()` 等）仍會傳回重新包裝的執行個體，使標記與外掛在衍生後得以保留。一般查詢方法則會繫結至底層的 Kysely 執行個體並直接透傳。

**2. Proxy 路徑（Proxy Path）**（具備攔截器）：

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### 攔截的方法 {#intercepted-methods-1}

以下方法會觸發外掛攔截：

| 方法                 | 操作        | 上下文                  |
| -------------------- | ----------- | ----------------------- |
| `selectFrom(table)`  | `'select'`  | 用於 SELECT 的查詢建構器 |
| `insertInto(table)`  | `'insert'`  | 用於 INSERT 的查詢建構器 |
| `updateTable(table)` | `'update'`  | 用於 UPDATE 的查詢建構器 |
| `deleteFrom(table)`  | `'delete'`  | 用於 DELETE 的查詢建構器 |
| `replaceInto(table)` | `'replace'` | 用於 REPLACE 的查詢建構器 |
| `mergeInto(table)`   | `'merge'`   | 用於 MERGE 的查詢建構器  |

未列於上方的方法會不經攔截直接透傳（繫結至目標物件）；衍生執行個體方法（`withSchema()`、`transaction()`、`with()` 等）會傳回重新包裝的執行個體，確保外掛永遠不會無聲遺失。

:::note{title="一般資料表運算式（CTE）內部的攔截"}
在 `with()` 與 `withRecursive()` 中，回呼函式會接收一個具外掛感知能力的查詢建立器。在該回呼中讀取實體資料表（例如 `qb.selectFrom('users')`）時，會執行查詢攔截器。後續未限定 Schema 而直接讀取 CTE 名稱時則會略過攔截器，因此執行器絕不會對 CTE 結果加上額外的篩選條件。

即使 CTE 具有相同的名稱，指定了 Schema 的實體資料表或寫入目標仍會受到攔截。直接傳遞給 `with()` 的預建運算式會保留建立它的建構器所套用的規則。請透過執行器建構該運算式，以套用 Kysera 篩選條件。
:::

### 外掛生命週期 {#plugin-lifecycle}

1. **驗證** - `validatePlugins()` 檢查衝突、相依性與循環相依
2. **排序** - `resolvePluginOrder()` 依優先順序執行拓樸排序
3. **初始化** - 依序呼叫每個外掛的 `onInit()`（非同步）
4. **篩選** - 僅將具有 `interceptQuery` 的外掛快取為攔截器
5. **執行** - 在每次呼叫受攔截的方法時套用攔截器

### 交易處理 {#transaction-handling}

交易會自動繼承外掛：

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

亦支援透過 `wrapTransaction(trx, plugins)` 進行手動包裝。

請注意，經過包裝的交易與連線建構器在結構上與 Kysely 的建構器相容，但**並非**它們的 `instanceof`；當某個程式庫強制要求原生類別時，`__rawDb` 即為逃生出口。它們的型別匯出為 `WrappedTransactionBuilder<DB>`（來自 `executor.transaction()`，包含 `setAccessMode` / `setIsolationLevel` / `execute`）與 `WrappedControlledTransactionBuilder<DB>`（來自 `executor.startTransaction()`），供您在自己的型別簽章中使用。

## 效能 {#performance}

### 零額外開銷快速路徑 {#zero-overhead-fast-paths}

執行器採用多種最佳化策略：

1. **無外掛 / 無攔截器：** 傳回僅含標記的 Proxy（近乎零額外開銷）
2. **具備攔截器：** 使用最佳化的 Proxy，具備：
   - 方法快取（避免重複呼叫 `.bind()`）
   - 基於 Set 的查詢（時間複雜度為 O(1) 而非 O(n)）
   - 已快取的受攔截方法
   - 已快取的交易包裝器

### 效能基準測試 {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Schema 外掛 {#schema-plugin}

executor 套件內建 Schema 外掛，用於在所有查詢中統一管理 schema。

### schemaPlugin {#schemaplugin}

建立具備驗證與解析能力的 schema 管理外掛。

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### 使用範例 {#usage-examples}

**搭配預設 schema 的基本用法：**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="僅進行驗證與中繼資料處理 — 不會重寫查詢"}
`schemaPlugin` **不會**將查詢重寫為另一個 schema。它的 `interceptQuery` 僅會驗證 schema（依據 `allowedSchemas`），並將解析後的 schema 記錄在 `context.metadata.__resolvedSchema` 中供下游外掛使用。若要實際將查詢路由至指定 schema，請使用 `executor.withSchema('...')` — 如下方的多租戶範例所示。
:::

**搭配允許的 schema 白名單：**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**搭配 schema 白名單的多租戶用法：**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**動態 schema 解析（個別查詢的中繼資料）：**

使用 `resolveSchema` 針對每次查詢計算 *已解析的 schema* — 供驗證以及下游外掛使用。它不會改變 SQL 實際執行的目標 schema：

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

解析後的值會依據 `allowedSchemas` 進行驗證（依 `strictValidation` 設定拋出錯誤或回退），並儲存在 `context.metadata.__resolvedSchema` 中，讓安全性或過濾外掛可以透過 `getResolvedSchema()` 讀取。若要實際進行 schema 路由，請搭配 `executor.withSchema()` 使用。

**搭配 schema 驗證：**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

從查詢上下文中繼資料取得已解析 schema 的工具函式。

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

供其他外掛用來存取已解析的 schema：

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

當 schema 驗證失敗時拋出的錯誤。

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**範例：**

當從 `interceptQuery` 拋出時，executor 會將該錯誤包裝在通用的 `Error` 中，原始錯誤則可透過 `error.cause` 取得（參閱 [interceptQuery 中的錯誤包裝](#plugin)）— 因此請檢查 `error.cause`：

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

在執行 `createExecutor()` 期間（亦即從 `onInit` 拋出，例如無效的 `defaultSchema`），該錯誤則會以 `INITIALIZATION_FAILED` 類型的 `PluginValidationError` 形式呈現。

### 外掛詳細資訊 {#plugin-details}

- **名稱：** `@kysera/schema`
- **版本：** `1.0.0`
- **優先級：** `1100`（CONTEXT 層級 — 刻意高於 1000 的 SECURITY/RLS 層級）

CONTEXT 層級的優先級能確保在 RLS（優先級 1000）等安全性外掛與軟刪除（優先級 500）等過濾外掛處理查詢之前，先解析好 schema 上下文，使其能夠讀取 `metadata.__resolvedSchema`。

## 延伸閱讀 {#see-also}

- [Repository API](/zh-tw/docs/api/repository) - Repository 模式參考
- [DAL API](/zh-tw/docs/api/dal) - 函式式資料存取層（DAL）參考
- [外掛概覽](/zh-tw/docs/plugins/overview) - 外掛系統概覽
- [外掛開發指南](/zh-tw/docs/plugins/authoring-guide) - 建立自訂外掛
- [軟刪除外掛](/zh-tw/docs/api/soft-delete) - 軟刪除功能
- [RLS 外掛](/zh-tw/docs/api/rls) - 資料列層級安全性（Row-Level Security）
