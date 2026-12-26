---
title: "@kysera/migrations"
description: "迁移系统 API 参考"
slug: "/zh/docs/api/migrations"
locale: "zh"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

轻量级、类型安全的数据库迁移系统。

## 安装 {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## 概述 {#overview}

**依赖：** @kysera/core
**对等依赖：** kysely >=0.29.0 和 zod ^4.3.6 —— 两者均为必需

Zod 选项 Schema（`MigrationRunnerOptionsSchema`、`MigrationDefinitionSchema`、
`MigrationPluginOptionsSchema`、`MigrationPluginSchema`、`MigrationStatusSchema`、
`MigrationResultSchema`、`MigrationRunnerWithPluginsOptionsSchema`）及其
Input/Output 类型，连同 `parseMigrationRunnerOptions` /
`safeParseMigrationRunnerOptions` / `parseMigrationDefinition` /
`safeParseMigrationDefinition` 辅助函数，均从包根目录导出。对于需要校验迁移配置的工具，
也可以通过 `@kysera/migrations/schemas` 子路径导出获取相同的 Schema。

## 历史记录与完整性 {#history-and-integrity}

`createMigrationHistory(options)` 用于配置 SQL 日志表。`MigrationHistory`、
`MigrationHistoryOptions`、`MigrationRecord` 和 `MigrationInspection` 描述了适配器及
只读的完整性报告。除了执行和状态查询外，运行器还暴露了 `inspect()`、
`baseline(names)` 和 `adoptChecksums()` 方法。`MigrationChecksumError`
用于标识已应用迁移的内容变更；`MigrationHookError` 用于标识提交后失败的回调。
有关事务保证、旧版日志表及安全恢复的详细信息，请参阅[执行与恢复契约](/zh/docs/guides/migrations#execution-and-recovery-contract)。

## 创建迁移 {#creating-migrations}

### createMigration {#createmigration}

创建一个简单迁移。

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

### 示例 {#example}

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

创建一个带元数据的迁移。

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

简洁地定义多个迁移。

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### 示例 {#example-1}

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

## 初始化设置 {#setup}

### setupMigrations {#setupmigrations}

创建 `migrations` 记录表（`name` 主键 + `executed_at`）。
该操作具有幂等性，可安全地多次运行。迁移运行器会在首次访问数据库前自动调用它，
因此仅在编写自定义工具时才需要手动调用。

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## 迁移运行器 {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

创建迁移运行器。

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

启用 `advisoryLock`（默认启用）后，来自多个应用实例的并发 `up()` 执行将通过数据库咨询锁（advisory lock）串行化；
如果运行器无法在 `lockTimeoutMs` 内获取锁，则会抛出 `MigrationLockError`。
空运行（dry run）会跳过该锁。

咨询锁针对 **PostgreSQL**（`pg_try_advisory_lock`）、
**MySQL**（`GET_LOCK`）和 **MSSQL**（使用 `@LockOwner = 'Session'` 的
`sp_getapplock`，使锁在运行器的各个独立语句间保持有效，并通过
`sp_releaseapplock` 释放）进行了实现。在每种数据库方言上，锁的获取与释放都绑定到
连接池中的同一个连接——因为咨询锁是会话作用域的。在 SQLite 上该选项为空操作（其设计本身即为单写入者）。

MSSQL 对 `sp_getapplock` 返回码的映射如下：`0`/`1`（立即授予、等待后授予）表示成功；
`-1`（超过 `lockTimeoutMs` 超时）抛出 `MigrationLockError`；
`-2`（已取消）、`-3`（死锁牺牲品）和 `-999`（无效调用）
会抛出包含该返回码的 `DatabaseError`。

### 运行器方法 {#runner-methods}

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

### 示例 {#example-2}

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

## 单行便捷函数 {#one-liner-functions}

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

### 示例 {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## 空运行（Dry Run） {#dry-run}

在不实际执行的情况下预览迁移：

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## 插件系统 {#plugin-system}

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

### 内置插件 {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

异步工厂函数，会等待每个插件的 `onInit` 钩子完成并返回一个
`MigrationRunnerWithPlugins` 实例。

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

`MigrationRunner` 的子类，重写了 `up()` 和 `down()` 以在每次迁移前后调用
插件生命周期钩子（`beforeMigration`、`afterMigration`、
`onMigrationError`）。运行器的所有其他方法均原样继承。

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### 用法 {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## 错误处理 {#error-handling}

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

### 错误代码 {#error-codes}

`MigrationError.code` 使用来自 `@kysera/core` 的统一错误码：

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### 核心错误 {#core-errors}

包根目录重新导出了来自 `@kysera/core` 的 `DatabaseError`、`NotFoundError`、
`BadRequestError`、`silentLogger` 以及 `KyseraLogger` 类型。除 `MigrationError`
和 `MigrationLockError` 外，运行器还会抛出：

- `BadRequestError` — 无效的运行器选项或重复的迁移名称
- `NotFoundError` — `upTo(targetName)` 指定了不存在的迁移名称

## 最佳实践 {#best-practices}

### 1. 按顺序命名迁移 {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. 始终包含回滚（Down）迁移 {#2-always-include-down-migration}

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

### 3. 先使用空运行预览 {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. 测试迁移 {#4-test-migrations}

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
