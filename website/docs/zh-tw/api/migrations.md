---
title: "@kysera/migrations"
description: "遷移系統 API 參考文件"
slug: "/zh-tw/docs/api/migrations"
locale: "zh-tw"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

輕量且型別安全的資料庫遷移系統。

## 安裝 {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## 概觀 {#overview}

**相依套件：** @kysera/core
**同儕相依套件（Peer Dependencies）：** kysely >=0.29.0 與 zod ^4.3.6 — 兩者皆為必要

Zod 選項結構描述（`MigrationRunnerOptionsSchema`、`MigrationDefinitionSchema`、
`MigrationPluginOptionsSchema`、`MigrationPluginSchema`、`MigrationStatusSchema`、
`MigrationResultSchema`、`MigrationRunnerWithPluginsOptionsSchema`）會從套件根目錄連同其 Input/Output 型別，以及
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition` 輔助函式一併匯出。
這些結構描述亦可透過 `@kysera/migrations/schemas` 子路徑匯出取得，方便用於驗證遷移設定的工具。

## 歷史記錄與完整性 {#history-and-integrity}

`createMigrationHistory(options)` 用於設定 SQL 日誌表。`MigrationHistory`、
`MigrationHistoryOptions`、`MigrationRecord` 與 `MigrationInspection` 用來描述配接器與唯讀的完整性報告。除了執行與狀態查詢外，執行器還提供 `inspect()`、`baseline(names)` 與 `adoptChecksums()`。
`MigrationChecksumError` 用於識別已套用的遷移內容遭變更的情況；`MigrationHookError` 用於識別在交易提交（commit）後回呼函式執行失敗的情況。有關交易保證、舊版日誌表與安全復原方式，請參閱[執行與復原契約](/zh-tw/docs/guides/migrations#execution-and-recovery-contract)。

## 建立遷移 {#creating-migrations}

### createMigration {#createmigration}

建立簡易遷移。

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

### 範例 {#example}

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

建立包含中繼資料的遷移。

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

以簡潔方式定義多個遷移。

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### 範例 {#example-1}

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

## 初始化設定 {#setup}

### setupMigrations {#setupmigrations}

建立 `migrations` 記錄資料表（`name` 主鍵 + `executed_at`）。此函式具冪等性，可安全地重複執行。遷移執行器會在首次存取資料庫前自動呼叫它，因此僅在建置自訂工具時才需手動呼叫。

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## 遷移執行器 {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

建立遷移執行器。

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

當啟用 `advisoryLock`（預設值）時，來自多個應用程式執行個體的並行 `up()` 執行會透過資料庫諮詢鎖定（advisory lock）進行序列化；若執行器無法在 `lockTimeoutMs` 內取得鎖定，則會擲出 `MigrationLockError`。模擬執行（dry run）時會略過鎖定。

諮詢鎖定已針對 **PostgreSQL**（`pg_try_advisory_lock`）、**MySQL**（`GET_LOCK`）與 **MSSQL**（`sp_getapplock` 搭配 `@LockOwner = 'Session'`，使鎖定在執行器的各個獨立陳述式之間維持有效，並透過 `sp_releaseapplock` 釋放）實作。由於諮詢鎖定為工作階段範圍（session-scoped），因此在所有資料庫方言（dialect）上，取得與釋放鎖定皆會固定使用同一個連線池連線。在 SQLite 上此選項為無操作（依設計為單一寫入者）。

MSSQL 會依下列方式對應 `sp_getapplock` 回傳代碼：`0`/`1`（取得鎖定、等待後取得鎖定）視為成功；`-1`（超過 `lockTimeoutMs` 逾時）擲出 `MigrationLockError`；`-2`（已取消）、`-3`（死結犧牲者）與 `-999`（無效呼叫）則擲出包含該代碼的 `DatabaseError`。

### 執行器方法 {#runner-methods}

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

### 範例 {#example-2}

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

## 單行便捷函式 {#one-liner-functions}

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

### 範例 {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## 模擬執行 {#dry-run}

預覽遷移而不實際執行：

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## 外掛系統 {#plugin-system}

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

### 內建外掛 {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

非同步工廠函式，會等待每個外掛的 `onInit` 掛鉤執行完成，並回傳一個 `MigrationRunnerWithPlugins` 執行個體。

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

`MigrationRunner` 的子類別，覆寫了 `up()` 與 `down()` 方法，以在每次遷移前後呼叫外掛生命週期掛鉤（`beforeMigration`、`afterMigration`、`onMigrationError`）。所有其他執行器方法皆維持原樣繼承。

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### 使用方式 {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## 錯誤處理 {#error-handling}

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

### 錯誤代碼 {#error-codes}

`MigrationError.code` 使用來自 `@kysera/core` 的統一錯誤代碼：

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### 核心錯誤 {#core-errors}

套件根目錄會重新匯出 `@kysera/core` 的 `DatabaseError`、`NotFoundError`、`BadRequestError`、`silentLogger` 與 `KyseraLogger` 型別。除了 `MigrationError` 與 `MigrationLockError` 外，執行器還會擲出：

- `BadRequestError` — 無效的執行器選項或重複的遷移名稱
- `NotFoundError` — `upTo(targetName)` 指定了不存在的遷移名稱

## 最佳實務 {#best-practices}

### 1. 依序命名遷移 {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. 一律包含 Down 遷移 {#2-always-include-down-migration}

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

### 3. 先使用模擬執行 {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. 測試遷移 {#4-test-migrations}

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
