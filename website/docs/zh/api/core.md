---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "核心工具包 API 参考"
slug: "/zh/docs/api/core"
locale: "zh"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

用于配合 Kysely 进行数据库操作的极简核心工具库。

**版本：** 0.10.7

## 安装 {#installation}

```bash
npm install @kysera/core
```

## 概述 {#overview}

**依赖项：** `@kysera/executor`（声明为运行时依赖，但仅用于类型导入——不会引入额外的运行时代码路径）（peer 依赖：`kysely >=0.29.0`）
**支持的数据库：** PostgreSQL、MySQL、SQLite、MSSQL

## 导出 {#exports}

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

:::info{title="模块已拆分至独立包"}
以下模块已迁移至独立包中，以实现更好的 Tree-Shaking 和关注点分离：

- **调试工具** → [`@kysera/debug`](/zh/docs/api/debug)
- **健康检查、重试、断路器、优雅停机** → [`@kysera/infra`](/zh/docs/api/infra)
- **测试工具** → [`@kysera/testing`](/zh/docs/api/testing)
  :::

## 模块 {#modules}

### [错误](/zh/docs/api/core/errors) {#errors}

支持多数据库的错误解析及类型化错误。

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

同时也可导入统一错误码系统：

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - 包含所有统一错误码的常量对象（`DB_*`、`VALIDATION_*`、`RESOURCE_*`、`MIGRATION_*`、`PLUGIN_*` 等）
- `ErrorCode` - 所有错误码字符串的联合类型
- `isValidErrorCode(code)` - 用于校验未知字符串的类型守卫
- `getErrorCategory(code)` - 返回错误码的分类前缀（例如 `'DB'`、`'VALIDATION'`；若无前缀则返回 `'UNKNOWN'`）

### [分页](/zh/docs/api/core/pagination) {#pagination}

支持可配置边界的偏移量分页（offset）和游标分页（cursor）。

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

**分页边界**（内部常量——自动强制执行，不对外导出）：
- 最大页码：1,000,000
- 每页最大条目数：10,000
- 默认限制数量（limit）：20 条
- `limit: 0` 会作为特殊情况处理：不会获取任何行数据（`data: []`）；但 `paginate()` 仍会执行 COUNT 查询，并返回 `totalPages: 0`
- 这些边界限制可防止过高的数据库负载和内存占用

### 查询辅助函数 {#query-helpers}

用于常见查询模式的轻量级工具函数。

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

### [日志器](/zh/docs/api/core/logger) {#logger}

可配置的日志接口。

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### 游标安全 {#cursor-security}

用于通过 HMAC 签名和 AES-256-GCM 加密来保护分页游标的密码学函数。

:::caution{title="密钥长度要求"}
如果密钥长度少于 32 个字符，所有游标加密/签名函数都会**抛出异常**。请生成强密钥（例如 `openssl rand -hex 32`）并通过配置提供。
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

**导出：**
- `signCursor(cursor, secret, algorithm?)` - 使用 HMAC 对游标签名
- `verifyCursor(signedCursor, secret, algorithm?)` - 验证并提取游标
- `encryptCursor(cursor, secret)` - 使用 AES-256-GCM 加密游标
- `decryptCursor(encryptedCursor, secret)` - 解密游标
- `CursorSecurityOptions` - 安全选项类型

**CursorSecurityOptions**（由 `paginateCursor` 通过 `security` 选项接收）：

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

### 方言检测 {#dialect-detection}

从 Kysely 实例中自动检测数据库方言。

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**导出：**
- `detectDialect(executor)` - 从 Kysely 实例检测数据库方言
- `Dialect` - 支持的方言类型

### 版本信息 {#version}

包版本信息。

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**导出：**
- `VERSION` - 当前包版本常量

## 类型 {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

对于需要同时兼容支持插件的执行器、普通 Kysely 实例以及事务的函数，这是正确的参数类型。只要可能传入 `KyseraExecutor`（来自 `@kysera/executor`），就应使用它而非 `Executor<DB>`：

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### 通用接口 {#common-interfaces}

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

### 日志器接口 {#logger-interface}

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

### 查询辅助函数接口 {#query-helper-interfaces}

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

## 查询辅助函数 API {#query-helpers-api}

### applyOffset {#applyoffset}

在不对总数进行计数的情况下为查询应用 limit/offset。这是 `paginate()` 的轻量级替代方案。

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**特性：**

- 无需执行 COUNT(\*) 查询（在大表上比 `paginate()` 快约 50%）
- 无默认 limit——省略 `limit` 时不对查询条数设限；若提供 `limit`，则会被限制在 1-100 之间（防止意外的超大查询）
- offset 必须为非负数
- 兼容 SQLite：由于 SQLite 要求 OFFSET 必须配合 LIMIT 使用，当使用 `offset` 而未指定 `limit` 时会自动添加一个较大的 LIMIT。当方言未知时也会应用此兼容处理（作为安全默认值）——对于已知的非 SQLite 数据库，可传入 `dialect` 以跳过该处理

**适用场景：** 无限滚动、“加载更多”按钮、不需要总数的简单列表。

### formatTimestampForDb {#formattimestampfordb}

将 `Date` 格式化为数据库兼容的时间戳字符串。

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**各数据库方言的输出格式：**

- `mysql` / `mssql`：`YYYY-MM-DD HH:MM:SS.mmm`——这些数据库的 DATETIME/TIMESTAMP 列不接受 ISO 8601 中的 `T` 分隔符和 `Z` 后缀
- `postgres` / `sqlite`（及默认情况）：ISO 8601（`YYYY-MM-DDTHH:MM:SS.mmmZ`）

**示例：**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

在手动写入时间戳时，请使用此函数替代 `new Date().toISOString()`，以确保在不同数据库方言下格式均正确。

### applyDateRange {#applydaterange}

为查询应用日期范围过滤条件。

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**特性：**

- 起止边界均包含在内（`>=` 和 `<=`）
- 自动处理 Date 对象（转换为 ISO 字符串）
- 若既未提供 `from` 也未提供 `to`，则原样返回查询

### executeCount {#executecount}

执行计数查询并返回数值结果。

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**示例：**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

执行分组计数查询并返回各分组的计数。

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**示例：**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

基于 `id` 列升序排列的简单游标分页。这是 `paginateCursor` 的便捷封装。

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**示例：**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## 插件基础工具 {#plugin-base-utilities}

核心包提供了用于创建 Kysera 插件的基础抽象，可减少样板代码并确保整个插件生态中的行为一致。

### BasePluginOptions {#basepluginoptions}

所有 Kysera 插件共享的通用选项。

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

**BasePluginOptions 接口：**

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

创建应用了默认值的已解析插件配置。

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

**返回值：**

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

根据白名单/黑名单配置检查插件是否应处理指定表。在自定义插件中请使用此函数，而不是自行编写表过滤逻辑。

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

**规则：** 非空的 `tables` 白名单优先生效（仅匹配列出的表，忽略 `excludeTables`）；否则，非空的 `excludeTables` 黑名单会排除其中的表；如果两者均未设置（或均为空数组），则匹配所有表。

**示例：**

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

由于 `BasePluginOptions` 继承自 `TableFilterConfig`，因此可以直接将 `createPluginConfig()` 生成的配置对象传入。

### createPluginMetadata() {#createpluginmetadata}

创建带可选默认值的插件元数据。

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**返回值：**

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

不同类型插件的推荐优先级数值。数值越高越先执行。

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

**执行顺序：**

1. **CONTEXT (1100)** - Schema 路由、请求作用域绑定（例如 `@kysera/executor` 的 `schemaPlugin`）——在安全插件之前执行，以便安全插件能够读取已解析的上下文（例如 `metadata.__resolvedSchema`）
2. **SECURITY (1000)** - 行级安全（RLS）、身份验证过滤器
3. **FILTER (500)** - 软删除、租户隔离
4. **TRANSFORM (100)** - 时间戳、数据转换
5. **AUDIT (50)** - 审计日志、变更追踪
6. **DEFAULT (0)** - 未显式指定优先级的插件
7. **DEBUG (-100)** - 查询日志、性能分析

**示例：**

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

## 迁移指南 {#migration-guide}

如果你正在从早期版本升级（当时这些工具还位于 `@kysera/core` 中）：

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
