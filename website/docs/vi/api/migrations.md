---
title: "@kysera/migrations"
description: "Tài liệu tham khảo API cho hệ thống migration"
slug: "/vi/docs/api/migrations"
locale: "vi"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Hệ thống migration cơ sở dữ liệu gọn nhẹ và an toàn kiểu (type-safe).

## Cài đặt {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Tổng quan {#overview}

**Phụ thuộc:** @kysera/core
**Phụ thuộc ngang hàng (Peer Dependencies):** kysely >=0.29.0 và zod ^4.3.6 — bắt buộc cả hai

Các schema tùy chọn của Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) được xuất
từ gốc gói cùng với các kiểu Input/Output và các hàm trợ giúp
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Các schema này
cũng có sẵn thông qua đường dẫn xuất phụ `@kysera/migrations/schemas`
dành cho các công cụ xác thực cấu hình migration.

## Lịch sử và tính toàn vẹn {#history-and-integrity}

`createMigrationHistory(options)` cấu hình nhật ký SQL. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` và `MigrationInspection` mô tả
adapter và báo cáo tính toàn vẹn chỉ đọc. Runner cung cấp `inspect()`,
`baseline(names)` và `adoptChecksums()` bên cạnh việc thực thi và kiểm tra trạng thái.
`MigrationChecksumError` xác định nội dung đã áp dụng bị thay đổi; `MigrationHookError`
xác định callback bị lỗi sau khi commit. Xem [cam kết thực thi và khôi phục](/vi/docs/guides/migrations#execution-and-recovery-contract)
để biết các đảm bảo về transaction, nhật ký cũ (legacy journal) và cách khôi phục an toàn.

## Tạo Migration {#creating-migrations}

### createMigration {#createmigration}

Tạo một migration đơn giản.

<!-- doc-snippet: skip -->
```typescript
function createMigration(
  name: string,
  up: (db: Kysely<any>) => Promise<void>,
  down?: (db: Kysely<any>) => Promise<void>
): Migration

interface Migration {
  name: string
  up: (db: Kysely<any>) => Promise<void>
  down?: (db: Kysely<any>) => Promise<void>
}
```

### Ví dụ {#example}

```typescript standalone
import { createMigration } from '@kysera/migrations'
import { sql } from 'kysely'

const migrations = [
  createMigration(
    '001_create_users',
    async db => {
      await db.schema
        .createTable('users')
        .addColumn('id', 'serial', col => col.primaryKey())
        .addColumn('email', 'varchar(255)', col => col.notNull().unique())
        .addColumn('name', 'varchar(100)', col => col.notNull())
        .addColumn('created_at', 'timestamp', col =>
          col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
        )
        .execute()
    },
    async db => {
      await db.schema.dropTable('users').execute()
    }
  )
]
```

### createMigrationWithMeta {#createmigrationwithmeta}

Tạo một migration kèm siêu dữ liệu (metadata).

<!-- doc-snippet: skip -->
```typescript
function createMigrationWithMeta(
  name: string,
  options: {
    up: (db: Kysely<any>) => Promise<void>
    down?: (db: Kysely<any>) => Promise<void>
    description?: string
    breaking?: boolean
    estimatedDuration?: number
    tags?: string[]
  }
): MigrationWithMeta
```

### defineMigrations {#definemigrations}

Định nghĩa nhiều migration một cách ngắn gọn.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Ví dụ {#example-1}

<!-- doc-snippet: skip -->
```typescript
const migrations = defineMigrations({
  '001_create_users': {
    description: 'Create users table',
    up: async (db) => {
      await db.schema.createTable('users')./* ... */.execute()
    },
    down: async (db) => {
      await db.schema.dropTable('users').execute()
    }
  },
  '002_add_posts': {
    description: 'Create posts table',
    breaking: false,
    up: async (db) => { /* ... */ },
    down: async (db) => { /* ... */ }
  }
})
```

## Thiết lập {#setup}

### setupMigrations {#setupmigrations}

Tạo bảng theo dõi `migrations` (khóa chính `name` + `executed_at`).
Có tính lũy đẳng (idempotent) — an toàn khi chạy nhiều lần. Migration runner tự động
gọi hàm này trước lần truy cập cơ sở dữ liệu đầu tiên, vì vậy bạn chỉ cần tự gọi
khi xây dựng công cụ tùy chỉnh.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Trình chạy Migration {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Tạo một migration runner.

<!-- doc-snippet: skip -->
```typescript
function createMigrationRunner(
  db: Kysely<any>,
  migrations: Migration[],
  options?: MigrationRunnerOptions
): MigrationRunner

interface MigrationRunnerOptions {
  dryRun?: boolean
  logger?: KyseraLogger
  useTransactions?: boolean
  stopOnError?: boolean
  verbose?: boolean
  /** Serialize concurrent runners via a database advisory lock (default: true) */
  advisoryLock?: boolean
  /** How long to wait for the advisory lock before failing (default: 60000) */
  lockTimeoutMs?: number
}
```

Khi bật `advisoryLock` (mặc định), các lần chạy `up()` đồng thời từ nhiều
phiên bản ứng dụng sẽ được tuần tự hóa thông qua khóa tư vấn (advisory lock)
của cơ sở dữ liệu; một runner không thể lấy được khóa trong khoảng `lockTimeoutMs`
sẽ ném ra `MigrationLockError`. Khóa này sẽ được bỏ qua khi chạy thử (dry run).

Cơ chế khóa tư vấn được triển khai cho **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) và **MSSQL** (`sp_getapplock` với
`@LockOwner = 'Session'`, giúp khóa tồn tại xuyên suốt các câu lệnh riêng lẻ của runner
và được giải phóng bằng `sp_releaseapplock`). Việc lấy và giải phóng khóa được
gắn cố định vào một kết nối duy nhất trong pool trên mọi dialect — khóa tư vấn có
phạm vi theo phiên (session-scoped). Trên SQLite, tùy chọn này không có tác dụng
(no-op, vì theo thiết kế chỉ có một luồng ghi tại một thời điểm).

MSSQL ánh xạ các mã kết quả của `sp_getapplock` như sau: `0`/`1` (được cấp khóa, được cấp khóa
sau khi chờ) là thành công; `-1` (hết thời gian chờ sau `lockTimeoutMs`) ném ra
`MigrationLockError`; `-2` (bị hủy), `-3` (nạn nhân deadlock) và `-999`
(lời gọi không hợp lệ) ném ra `DatabaseError` kèm tên mã lỗi.

### Các phương thức của Runner {#runner-methods}

<!-- doc-snippet: skip -->
```typescript
class MigrationRunner {
  // Run all pending migrations
  async up(): Promise<MigrationResult>

  // Rollback migrations (default: 1 step)
  async down(steps = 1): Promise<MigrationResult>

  // Get status
  async status(): Promise<MigrationStatus>

  // Reset all migrations
  async reset(): Promise<MigrationResult>

  // Run up to specific migration
  async upTo(targetName: string): Promise<MigrationResult>

  // Get executed migrations
  async getExecutedMigrations(): Promise<string[]>

  // Manual marking
  async markAsExecuted(name: string): Promise<void>
  async markAsRolledBack(name: string): Promise<void>
}
```

### MigrationResult {#migrationresult}

```typescript
interface MigrationResult {
  executed: string[]
  skipped: string[]
  failed: string[]
  duration: number
  dryRun: boolean
}
```

### MigrationStatus {#migrationstatus}

```typescript
interface MigrationStatus {
  executed: string[]
  pending: string[]
  total: number
}
```

### Ví dụ {#example-2}

```typescript
import { createMigrationRunner } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  verbose: true
})

// Run all pending
const result = await runner.up()
console.log(`Executed: ${result.executed.join(', ')}`)

// Check status
const status = await runner.status()
console.log(`Pending: ${status.pending.length}`)

// Rollback last migration
await runner.down(1)

// Reset all
await runner.reset()
```

## Các hàm gọi nhanh một dòng {#one-liner-functions}

### runMigrations {#runmigrations}

<!-- doc-snippet: skip -->
```typescript
async function runMigrations(
  db: Kysely<any>,
  migrations: Migration[],
  options?: MigrationRunnerOptions
): Promise<MigrationResult>
```

### rollbackMigrations {#rollbackmigrations}

<!-- doc-snippet: skip -->
```typescript
async function rollbackMigrations(
  db: Kysely<any>,
  migrations: Migration[],
  steps?: number,
  options?: MigrationRunnerOptions
): Promise<MigrationResult>
```

### getMigrationStatus {#getmigrationstatus}

<!-- doc-snippet: skip -->
```typescript
async function getMigrationStatus(
  db: Kysely<any>,
  migrations: Migration[],
  options?: Pick<MigrationRunnerOptions, 'logger' | 'verbose'>
): Promise<MigrationStatus>
```

### Ví dụ {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Chạy thử (Dry Run) {#dry-run}

Xem trước các migration mà không thực thi:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Hệ thống Plugin {#plugin-system}

### MigrationPlugin {#migrationplugin}

```typescript
interface MigrationPlugin {
  name: string
  version: string
  onInit?(runner: MigrationRunner): Promise<void> | void
  beforeMigration?(migration: Migration, operation: 'up' | 'down'): Promise<void> | void
  afterMigration?(
    migration: Migration,
    operation: 'up' | 'down',
    duration: number
  ): Promise<void> | void
  onMigrationError?(
    migration: Migration,
    operation: 'up' | 'down',
    error: unknown
  ): Promise<void> | void
}
```

### Plugin tích hợp sẵn {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Hàm factory bất đồng bộ chờ hook `onInit` của từng plugin và trả về một
thực thể `MigrationRunnerWithPlugins`.

<!-- doc-snippet: skip -->
```typescript
async function createMigrationRunnerWithPlugins<DB = unknown>(
  db: Kysely<DB>,
  migrations: Migration<DB>[],
  options?: MigrationRunnerWithPluginsOptions<DB>
): Promise<MigrationRunnerWithPlugins<DB>>

interface MigrationRunnerWithPluginsOptions<DB = unknown> extends MigrationRunnerOptions {
  /** Plugins to apply */
  plugins?: MigrationPlugin<DB>[]
}
```

### MigrationRunnerWithPlugins {#migrationrunnerwithplugins}

Lớp con của `MigrationRunner` ghi đè `up()` và `down()` để gọi các
hook vòng đời của plugin (`beforeMigration`, `afterMigration`,
`onMigrationError`) xung quanh mỗi migration. Tất cả các phương thức khác của runner
đều được kế thừa nguyên vẹn.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Cách sử dụng {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Xử lý lỗi {#error-handling}

```typescript
import { MigrationError, MigrationLockError } from '@kysera/migrations'

try {
  await runner.up()
} catch (error) {
  if (error instanceof MigrationLockError) {
    // Another instance holds the migration advisory lock and did not release
    // it within lockTimeoutMs. Increase lockTimeoutMs, or set
    // advisoryLock: false to bypass (unsafe with concurrent runners).
    console.error(error.message)
  } else if (error instanceof MigrationError) {
    console.error(`Migration ${error.migrationName} failed:`, error.cause)
    console.error(`Operation: ${error.operation}`)
  }
}
```

### Mã lỗi {#error-codes}

`MigrationError.code` sử dụng các mã thống nhất từ `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Lỗi cốt lõi {#core-errors}

Gốc gói xuất lại (re-export) `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` và kiểu `KyseraLogger` từ
`@kysera/core`. Bên cạnh `MigrationError` và `MigrationLockError`, runner
còn ném ra:

- `BadRequestError` — tùy chọn runner không hợp lệ hoặc tên migration bị trùng lặp
- `NotFoundError` — `upTo(targetName)` chỉ định một migration không tồn tại

## Thực hành tốt nhất {#best-practices}

### 1. Đặt tên Migration theo thứ tự {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Luôn bao gồm Down Migration {#2-always-include-down-migration}

```typescript
createMigration(
  '001_create_users',
  async db => {
    /* up */
  },
  async db => {
    /* down - always include! */
  }
)
```

### 3. Luôn dùng Dry Run trước {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Kiểm thử Migration {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  await runner.up()
  const upStatus = await runner.status()
  expect(upStatus.pending).toHaveLength(0)

  await runner.down()
  const downStatus = await runner.status()
  expect(downStatus.pending).toHaveLength(migrations.length)
})
```
