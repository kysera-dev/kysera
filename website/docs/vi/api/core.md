---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Tài liệu tham khảo API của gói tiện ích lõi"
slug: "/vi/docs/api/core"
locale: "vi"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Các tiện ích lõi tối giản cho các thao tác cơ sở dữ liệu với Kysely.

**Phiên bản:** 0.10.7

## Cài đặt {#installation}

```bash
npm install @kysera/core
```

## Tổng quan {#overview}

**Phụ thuộc (Dependencies):** `@kysera/executor` (được khai báo là phụ thuộc runtime, nhưng chỉ dùng để import kiểu dữ liệu — không thêm đường dẫn mã thực thi nào ở runtime) (peer: kysely >=0.29.0)
**Hỗ trợ cơ sở dữ liệu:** PostgreSQL, MySQL, SQLite, MSSQL

## Các thành phần xuất (Exports) {#exports}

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

:::info{title="Các mô-đun đã được chuyển sang các gói riêng biệt"}
Các mô-đun sau đây đã được chuyển sang các gói chuyên biệt để tối ưu tree-shaking và tách biệt trách nhiệm:

- **Tiện ích gỡ lỗi** → [`@kysera/debug`](/vi/docs/api/debug)
- **Kiểm tra tình trạng (health checks), thử lại (retry), ngắt mạch (circuit breaker), tắt hệ thống (shutdown)** → [`@kysera/infra`](/vi/docs/api/infra)
- **Tiện ích kiểm thử** → [`@kysera/testing`](/vi/docs/api/testing)
  :::

## Các mô-đun {#modules}

### [Lỗi (Errors)](/vi/docs/api/core/errors) {#errors}

Phân tích lỗi đa cơ sở dữ liệu với các kiểu lỗi có định kiểu.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Hệ thống mã lỗi thống nhất cũng có thể được import:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Đối tượng hằng số chứa mọi mã lỗi thống nhất (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Kiểu union của tất cả các chuỗi mã lỗi
- `isValidErrorCode(code)` - Type guard cho các chuỗi chưa rõ kiểu
- `getErrorCategory(code)` - Trả về tiền tố danh mục của mã lỗi (ví dụ: `'DB'`, `'VALIDATION'`; `'UNKNOWN'` nếu không có tiền tố)

### [Phân trang (Pagination)](/vi/docs/api/core/pagination) {#pagination}

Phân trang dựa trên offset và con trỏ (cursor) với các giới hạn có thể cấu hình.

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

**Giới hạn phân trang** (các hằng số nội bộ — được thực thi tự động, không được xuất ra ngoài):
- Số trang tối đa: 1,000,000
- Số mục tối đa trên mỗi trang: 10,000
- Giới hạn mặc định: 20 mục
- `limit: 0` được xử lý như một trường hợp đặc biệt: không có hàng nào được lấy (`data: []`); `paginate()` vẫn chạy truy vấn COUNT và trả về `totalPages: 0`
- Các giới hạn này giúp ngăn ngừa tải cơ sở dữ liệu và mức sử dụng bộ nhớ quá mức

### Trình trợ giúp truy vấn {#query-helpers}

Các hàm tiện ích gọn nhẹ cho các mẫu truy vấn phổ biến.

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

### [Logger](/vi/docs/api/core/logger) {#logger}

Giao diện ghi log có thể cấu hình.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Bảo mật con trỏ (Cursor Security) {#cursor-security}

Các hàm mật mã để bảo mật con trỏ phân trang bằng chữ ký HMAC và mã hóa AES-256-GCM.

:::caution{title="Yêu cầu về độ dài khóa bí mật"}
Tất cả các hàm mã hóa con trỏ sẽ **ném lỗi (throw)** nếu khóa bí mật ngắn hơn 32 ký tự. Hãy tạo một khóa bí mật mạnh (ví dụ: `openssl rand -hex 32`) và cung cấp nó thông qua cấu hình.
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

**Các thành phần xuất:**
- `signCursor(cursor, secret, algorithm?)` - Ký con trỏ bằng HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` - Xác minh và trích xuất con trỏ
- `encryptCursor(cursor, secret)` - Mã hóa con trỏ bằng AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` - Giải mã con trỏ
- `CursorSecurityOptions` - Kiểu tùy chọn bảo mật

**CursorSecurityOptions** (được `paginateCursor` chấp nhận thông qua tùy chọn `security`):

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

### Nhận diện Dialect {#dialect-detection}

Tự động nhận diện dialect cơ sở dữ liệu từ các thực thể Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Các thành phần xuất:**
- `detectDialect(executor)` - Nhận diện dialect cơ sở dữ liệu từ thực thể Kysely
- `Dialect` - Kiểu dữ liệu cho các dialect được hỗ trợ

### Phiên bản {#version}

Thông tin phiên bản của gói.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Các thành phần xuất:**
- `VERSION` - Hằng số phiên bản hiện tại của gói

## Các kiểu dữ liệu {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Kiểu tham số đúng cho các hàm cần chấp nhận các executor có hỗ trợ plugin cũng như các thực thể Kysely thuần túy và giao dịch (transaction). Hãy dùng nó thay cho `Executor<DB>` bất cứ khi nào một `KyseraExecutor` (từ `@kysera/executor`) có thể được truyền vào:

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Các giao diện chung {#common-interfaces}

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

### Giao diện Logger {#logger-interface}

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

### Giao diện trình trợ giúp truy vấn {#query-helper-interfaces}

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

## API trình trợ giúp truy vấn {#query-helpers-api}

### applyOffset {#applyoffset}

Áp dụng limit/offset cho một truy vấn mà không đếm tổng số. Giải pháp thay thế gọn nhẹ cho `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Tính năng:**

- Không có truy vấn COUNT(\*) (nhanh hơn ~50% so với paginate trên các bảng lớn)
- Không có giới hạn mặc định — bỏ qua `limit` sẽ giữ nguyên truy vấn không giới hạn; khi được cung cấp, nó được kẹp trong khoảng 1-100 (ngăn ngừa các truy vấn lớn ngoài ý muốn)
- Offset phải là số không âm
- Tương thích SQLite: khi `offset` được sử dụng mà không có `limit`, một LIMIT lớn sẽ tự động được thêm vào vì SQLite yêu cầu LIMIT đi kèm với OFFSET. Giải pháp khắc phục này cũng được áp dụng khi chưa xác định được dialect (mặc định an toàn) — hãy truyền `dialect` để bỏ qua bước này cho các cơ sở dữ liệu không phải SQLite đã biết

**Trường hợp sử dụng:** Cuộn vô hạn (infinite scroll), nút "Tải thêm", các danh sách đơn giản không cần tổng số lượng.

### formatTimestampForDb {#formattimestampfordb}

Định dạng một `Date` thành chuỗi dấu thời gian (timestamp) tương thích với cơ sở dữ liệu.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Đầu ra theo từng dialect:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — các cơ sở dữ liệu này từ chối dấu phân cách `T` và hậu tố `Z` của ISO 8601 trong các cột DATETIME/TIMESTAMP
- `postgres` / `sqlite` (và mặc định): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Ví dụ:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Hãy dùng hàm này thay cho `new Date().toISOString()` khi ghi dấu thời gian thủ công, để định dạng luôn chính xác trên mọi dialect.

### applyDateRange {#applydaterange}

Áp dụng bộ lọc khoảng ngày cho một truy vấn.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Tính năng:**

- Bao gồm cả hai mốc biên (`>=` và `<=`)
- Xử lý các đối tượng Date (chuyển đổi sang chuỗi ISO)
- Trả về truy vấn không thay đổi nếu không cung cấp cả from lẫn to

### executeCount {#executecount}

Thực thi truy vấn đếm và trả về kết quả dạng số.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Ví dụ:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Thực thi truy vấn đếm theo nhóm và trả về số lượng theo từng nhóm.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Ví dụ:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Phân trang dựa trên con trỏ đơn giản sử dụng cột `id` theo thứ tự tăng dần. Một hàm bao (wrapper) tiện lợi quanh `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Ví dụ:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Tiện ích cơ sở cho Plugin {#plugin-base-utilities}

Core cung cấp các lớp trừu tượng cơ sở để tạo plugin Kysera, giúp giảm mã lặp lại và đảm bảo hành vi nhất quán trên toàn hệ sinh thái plugin.

### BasePluginOptions {#basepluginoptions}

Các tùy chọn chung được chia sẻ bởi tất cả plugin Kysera.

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

**Giao diện BasePluginOptions:**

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

Tạo một cấu hình plugin đã được phân giải với các giá trị mặc định được áp dụng.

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

**Giá trị trả về:**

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

Kiểm tra xem một plugin có nên xử lý một bảng nhất định hay không, tuân theo cấu hình danh sách cho phép (whitelist)/danh sách loại trừ (blacklist). Hãy dùng hàm này thay vì tự viết logic lọc bảng trong các plugin tùy chỉnh.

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

**Quy tắc:** danh sách cho phép `tables` không rỗng sẽ được ưu tiên (chỉ các bảng được liệt kê mới khớp, `excludeTables` bị bỏ qua); ngược lại, danh sách loại trừ `excludeTables` không rỗng sẽ từ chối các mục trong đó; nếu không thiết lập cả hai (hoặc mảng rỗng), mọi bảng đều khớp.

**Ví dụ:**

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

Vì `BasePluginOptions` kế thừa `TableFilterConfig`, đối tượng cấu hình được tạo bởi `createPluginConfig()` có thể được truyền trực tiếp vào.

### createPluginMetadata() {#createpluginmetadata}

Tạo siêu dữ liệu (metadata) cho plugin với các giá trị mặc định tùy chọn.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Giá trị trả về:**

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

Các giá trị độ ưu tiên được khuyến nghị cho các loại plugin khác nhau. Độ ưu tiên cao hơn = chạy trước.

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

**Thứ tự thực thi:**

1. **CONTEXT (1100)** - Định tuyến schema, định phạm vi yêu cầu (ví dụ: `schemaPlugin` của `@kysera/executor`) — chạy trước bước bảo mật để các plugin bảo mật có thể đọc được ngữ cảnh đã phân giải (chẳng hạn như `metadata.__resolvedSchema`)
2. **SECURITY (1000)** - RLS, bộ lọc xác thực
3. **FILTER (500)** - Xóa mềm (soft delete), cô lập tenant
4. **TRANSFORM (100)** - Dấu thời gian (timestamps), chuyển đổi dữ liệu
5. **AUDIT (50)** - Ghi nhật ký kiểm tra (audit logging), theo dõi thay đổi
6. **DEFAULT (0)** - Các plugin không có độ ưu tiên rõ ràng
7. **DEBUG (-100)** - Ghi log truy vấn, phân tích hiệu năng (profiling)

**Ví dụ:**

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

## Hướng dẫn di chuyển {#migration-guide}

Nếu bạn đang nâng cấp từ phiên bản cũ hơn nơi các tiện ích này nằm trong `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
