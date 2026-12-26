---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "核心工具套件 API 參考"
slug: "/zh-tw/docs/api/core"
locale: "zh-tw"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

搭配 Kysely 進行資料庫操作的極簡核心工具。

**版本：** 0.10.7

## 安裝 {#installation}

```bash
npm install @kysera/core
```

## 概覽 {#overview}

**相依套件：** `@kysera/executor`（宣告為執行期相依套件，但僅用於型別匯入 — 不會增加任何執行期程式碼路徑）（peer：kysely >=0.29.0）
**支援的資料庫：** PostgreSQL、MySQL、SQLite、MSSQL

## 匯出項目 {#exports}

```typescript
// Error handling
export * from './errors'
export * from './error-codes'

// Pagination
export * from './pagination'

// Query Helpers
export * from './helpers'

// Types and Logger
export * from './types'
export * from './logger'

// Cursor Security (only the type is re-exported from main entry)
export type { CursorSecurityOptions } from './cursor-crypto'
// Functions available via '@kysera/core/cursor-crypto' subpath import

// Dialect Detection
export * from './dialect-detection'

// Plugin Base Utilities
export * from './plugin-base'

// Version
export * from './version'
```

:::info{title="已移至獨立套件的模組"}
以下模組已移至專屬套件，以實現更佳的 tree-shaking 與關注點分離：

- **除錯工具** → [`@kysera/debug`](/zh-tw/docs/api/debug)
- **健康檢查、重試、斷路器、優雅關閉** → [`@kysera/infra`](/zh-tw/docs/api/infra)
- **測試工具** → [`@kysera/testing`](/zh-tw/docs/api/testing)
  :::

## 模組 {#modules}

### [錯誤處理](/zh-tw/docs/api/core/errors) {#errors}

具備強型別錯誤的多資料庫錯誤解析。

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

亦可匯入統一錯誤碼系統：

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - 包含所有統一錯誤碼的常數物件（`DB_*`、`VALIDATION_*`、`RESOURCE_*`、`MIGRATION_*`、`PLUGIN_*` 等）
- `ErrorCode` - 所有錯誤碼字串的聯集型別
- `isValidErrorCode(code)` - 用於未知字串的型別守衛（Type guard）
- `getErrorCategory(code)` - 回傳錯誤碼的分類前綴（例如 `'DB'`、`'VALIDATION'`；若無前綴則回傳 `'UNKNOWN'`）

### [分頁](/zh-tw/docs/api/core/pagination) {#pagination}

支援可設定上下限的偏移（Offset）與游標（Cursor）分頁。

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(query, { page: 1, limit: 20 })

// Cursor pagination
const result = await paginateCursor(query, {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20
})
```

**分頁邊界**（內部常數 — 自動強制執行，未對外匯出）：
- 最大頁數：1,000,000
- 每頁最大筆數：10,000
- 預設筆數限制：20 筆
- `limit: 0` 會被視為特殊情況處理：不會擷取任何資料列（`data: []`）；`paginate()` 仍會執行 COUNT 查詢並回報 `totalPages: 0`
- 這些邊界可防止過度的資料庫負載與記憶體消耗

### 查詢輔助函式 {#query-helpers}

適用於常見查詢模式的輕量級工具函式。

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Lightweight offset pagination (without COUNT(*))
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Date range filtering
const posts = await applyDateRange(db.selectFrom('posts').selectAll(), 'created_at', {
  from: new Date('2024-01-01'),
  to: new Date('2024-12-31')
}).execute()

// Combine helpers for paginated date-filtered results
const analytics = await applyOffset(
  applyDateRange(db.selectFrom('events').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: startDate,
    to: endDate
  }),
  { limit: 100, offset: 0 }
).execute()
```

### [日誌記錄器](/zh-tw/docs/api/core/logger) {#logger}

可設定的日誌記錄介面。

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### 游標安全性 {#cursor-security}

使用 HMAC 簽章與 AES-256-GCM 加密來保護分頁游標的密碼學函式。

:::caution{title="金鑰長度需求"}
若金鑰長度少於 32 個字元，所有游標加密函式皆會**拋出錯誤**。請產生高強度金鑰（例如 `openssl rand -hex 32`）並透過組態提供。
:::

```typescript
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'

// Secret must be at least 32 characters (throws otherwise)
const secret = process.env.CURSOR_SECRET! // e.g. 64 hex chars from `openssl rand -hex 32`

// Sign a cursor with HMAC
const signed = signCursor(cursor, secret)

// Verify and extract cursor
const original = verifyCursor(signed, secret)

// Encrypt cursor with AES-256-GCM
const encrypted = encryptCursor(cursor, secret)

// Decrypt cursor
const decrypted = decryptCursor(encrypted, secret)
```

**匯出項目：**
- `signCursor(cursor, secret, algorithm?)` - 使用 HMAC 簽署游標
- `verifyCursor(signedCursor, secret, algorithm?)` - 驗證並擷取游標
- `encryptCursor(cursor, secret)` - 使用 AES-256-GCM 加密游標
- `decryptCursor(encryptedCursor, secret)` - 解密游標
- `CursorSecurityOptions` - 安全性選項型別

**CursorSecurityOptions**（由 `paginateCursor` 透過 `security` 選項接收）：

```typescript
interface CursorSecurityOptions {
  /** Secret key for signing/encryption - MUST be at least 32 characters (functions throw otherwise) */
  secret: string
  /** Enable AES-256-GCM encryption in addition to HMAC signing (default: false) */
  encrypt?: boolean
  /** HMAC algorithm for signing (default: 'sha256') */
  algorithm?: 'sha256' | 'sha384' | 'sha512'
}
```

### 方言偵測 {#dialect-detection}

從 Kysely 實例自動偵測資料庫方言。

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**匯出項目：**
- `detectDialect(executor)` - 從 Kysely 實例偵測資料庫方言
- `Dialect` - 支援的方言型別

### 版本資訊 {#version}

套件版本資訊。

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**匯出項目：**
- `VERSION` - 目前的套件版本常數

## 型別 {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

這是同時接受外掛感知執行器（plugin-aware executor）、一般 Kysely 實例與交易（transaction）的函式之正確參數型別。每當可能傳入 `KyseraExecutor`（來自 `@kysera/executor`）時，請使用它來取代 `Executor<DB>`：

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### 通用介面 {#common-interfaces}

```typescript
interface Timestamps {
  created_at: Date
  updated_at?: Date
}

interface SoftDelete {
  deleted_at: Date | null
}

interface AuditFields {
  created_by?: number
  updated_by?: number
}
```

### Logger 介面 {#logger-interface}

```typescript
interface KyseraLogger {
  trace(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
  fatal(message: string, ...args: unknown[]): void
}
```

### 查詢輔助介面 {#query-helper-interfaces}

```typescript
interface OffsetOptions {
  /** Maximum rows to return (max: 100). No default - omitting it applies no LIMIT */
  limit?: number
  /** Rows to skip (default: 0) */
  offset?: number
  /** Database dialect - lets the SQLite OFFSET workaround be skipped for other databases */
  dialect?: Dialect
}

interface DateRangeOptions {
  /** Start of date range (inclusive) */
  from?: Date
  /** End of date range (inclusive) */
  to?: Date
}
```

## 查詢輔助 API {#query-helpers-api}

### applyOffset {#applyoffset}

將 limit/offset 套用至查詢而不計算總筆數，是 `paginate()` 的輕量級替代方案。

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**特色：**

- 不執行 COUNT(\*) 查詢（在大型資料表上比 paginate 快約 50%）
- 無預設上限 — 省略 `limit` 時查詢不受筆數限制；若提供則會限制在 1-100 之間（防止意外執行大型查詢）
- Offset 必須為非負數
- 相容於 SQLite：當單獨使用 `offset` 而未指定 `limit` 時，由於 SQLite 規定 OFFSET 必須搭配 LIMIT，系統會自動補上一個較大的 LIMIT 值。當方言未知時也會套用此權宜處理（安全預設值）— 針對已知的非 SQLite 資料庫，可傳入 `dialect` 以略過此處理

**適用情境：** 無限捲動、「載入更多」按鈕、不需要總筆數的簡易列表。

### formatTimestampForDb {#formattimestampfordb}

將 `Date` 格式化為相容於資料庫的時間戳記字串。

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**依方言區分的輸出格式：**

- `mysql` / `mssql`：`YYYY-MM-DD HH:MM:SS.mmm` — 這些資料庫在 DATETIME/TIMESTAMP 欄位中不接受 ISO 8601 的 `T` 分隔符與 `Z` 後綴
- `postgres` / `sqlite`（以及預設值）：ISO 8601（`YYYY-MM-DDTHH:MM:SS.mmmZ`）

**範例：**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

手動寫入時間戳記時，請使用此函式取代 `new Date().toISOString()`，以確保格式在不同資料庫方言下皆維持正確。

### applyDateRange {#applydaterange}

為查詢套用日期範圍篩選條件。

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**特色：**

- 包含上下界（`>=` 與 `<=`）
- 處理 Date 物件（轉換為 ISO 字串）
- 若未提供 from 與 to，則原封不動回傳查詢

### executeCount {#executecount}

執行計數查詢並回傳數值結果。

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**範例：**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

執行分組計數查詢並回傳各分組的數量。

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**範例：**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

使用 `id` 欄位進行升序排列的簡易游標分頁，是 `paginateCursor` 的便利封裝函式。

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**範例：**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## 外掛基礎工具 {#plugin-base-utilities}

Core 提供建立 Kysera 外掛的基礎抽象層，可減少重複樣板程式碼，並確保整個外掛生態系的行為一致性。

### BasePluginOptions {#basepluginoptions}

所有 Kysera 外掛共用的選項。

```typescript
import type { BasePluginOptions, BasePluginOptionsWithPrimaryKey } from '@kysera/core'

// Define plugin-specific options by extending base options
interface MyPluginOptions extends BasePluginOptions {
  customOption: string
  anotherOption?: number
}

// With primary key support
interface AuditPluginOptions extends BasePluginOptionsWithPrimaryKey {
  auditTable?: string
  captureOldValues?: boolean
}
```

**BasePluginOptions 介面：**

```typescript
interface BasePluginOptions extends TableFilterConfig {
  /** Logger for plugin operations. @default silentLogger */
  logger?: KyseraLogger
  /** Tables to apply plugin to (whitelist) */
  tables?: string[]
  /** Tables to exclude from plugin processing */
  excludeTables?: string[]
}

interface BasePluginOptionsWithPrimaryKey extends BasePluginOptions {
  /** Primary key column name. @default 'id' */
  primaryKeyColumn?: string
}
```

### createPluginConfig() {#createpluginconfig}

建立已套用預設值的解析後外掛組態。

```typescript standalone
import { createPluginConfig, type BasePluginOptionsWithPrimaryKey } from '@kysera/core'
import { softDeletePlugin } from '@kysera/soft-delete'

interface SoftDeleteOptions extends BasePluginOptionsWithPrimaryKey {
  deletedAtColumn?: string
}

function configureSoftDelete(options: SoftDeleteOptions = {}) {
  const config = createPluginConfig('soft-delete', options)
  config.logger.debug('Initializing soft-delete plugin')
  // Keep the resolved table selection and primary key (default: id).
  return softDeletePlugin({ ...options, primaryKeyColumn: config.primaryKeyColumn })
}
```

**回傳值：**

```typescript
interface ResolvedPluginConfig {
  readonly name: string
  readonly logger: KyseraLogger
  readonly tables: string[] | undefined
  readonly excludeTables: string[]
  readonly primaryKeyColumn: string
}
```

### shouldApplyToTable() {#shouldapplytotable}

依據白名單／黑名單組態檢查外掛是否應處理指定資料表。請在自訂外掛中使用此函式，而非手動實作資料表篩選邏輯。

<!-- doc-snippet: skip -->
```typescript
function shouldApplyToTable(tableName: string, config: TableFilterConfig): boolean

interface TableFilterConfig {
  /** Tables to apply to (whitelist). When non-empty, takes precedence over excludeTables */
  tables?: string[]
  /** Tables to exclude (blacklist). Only consulted when no whitelist is set */
  excludeTables?: string[]
}
```

**規則：** 非空的 `tables` 白名單優先（僅符合清單中的資料表，忽略 `excludeTables`）；否則非空的 `excludeTables` 黑名單會排除其項目；若兩者皆未設定（或為空陣列），則符合所有資料表。

**範例：**

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { shouldApplyToTable, type TableFilterConfig } from '@kysera/core'

const config: TableFilterConfig = { excludeTables: ['migrations', 'audit_logs'] }

shouldApplyToTable('users', config)      // true
shouldApplyToTable('migrations', config) // false

const logPlugin: Plugin = {
  name: 'query-log',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (shouldApplyToTable(context.table, config)) console.log(context.operation, context.table)
    return qb
  }
}
```

由於 `BasePluginOptions` 擴充自 `TableFilterConfig`，由 `createPluginConfig()` 產生的組態物件可直接傳入。

### createPluginMetadata() {#createpluginmetadata}

建立包含可選預設值的外掛中繼資料。

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**回傳值：**

```typescript
interface PluginMetadata {
  name: string
  version: string
  dependencies?: readonly string[]
  priority?: number
  conflictsWith?: readonly string[]
}
```

### PLUGIN_PRIORITIES {#plugin_priorities}

不同外掛類型的建議優先順序數值。數值越高越先執行。

```typescript standalone
import { PLUGIN_PRIORITIES, type PluginPriority } from '@kysera/core'

const priorities = {
  CONTEXT: 1100,   // Schema routing, request scoping - run before security
  SECURITY: 1000,  // RLS, auth filters - run first among enforcement tiers
  FILTER: 500,     // Soft delete, tenant isolation
  TRANSFORM: 100,  // Timestamps, data transformation
  AUDIT: 50,       // Audit logging, change tracking
  DEFAULT: 0,      // Default priority
  DEBUG: -100      // Query logging, profiling - run last
} satisfies Record<keyof typeof PLUGIN_PRIORITIES, PluginPriority>
```

**執行順序：**

1. **CONTEXT (1100)** - Schema 路由、請求作用域（例如 `@kysera/executor` 的 `schemaPlugin`）— 在安全性外掛之前執行，讓安全性外掛能讀取解析後的上下文（例如 `metadata.__resolvedSchema`）
2. **SECURITY (1000)** - RLS、驗證篩選器
3. **FILTER (500)** - 軟刪除、租戶隔離
4. **TRANSFORM (100)** - 時間戳記、資料轉換
5. **AUDIT (50)** - 稽核日誌、變更追蹤
6. **DEFAULT (0)** - 未明確指定優先順序的外掛
7. **DEBUG (-100)** - 查詢日誌、效能剖析

**範例：**

```typescript standalone
import { PLUGIN_PRIORITIES, createPluginMetadata } from '@kysera/core'

// Security plugin - runs first
const rlsMetadata = createPluginMetadata('rls', '1.0.0', {
  priority: PLUGIN_PRIORITIES.SECURITY
})

// Audit plugin - runs after transforms
const auditMetadata = createPluginMetadata('audit', '1.0.0', {
  priority: PLUGIN_PRIORITIES.AUDIT
})
```

## 遷移指南 {#migration-guide}

如果您是從這些工具原本位於 `@kysera/core` 的較早版本升級：

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
