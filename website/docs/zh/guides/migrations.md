---
title: "迁移"
description: "数据库迁移策略"
slug: "/zh/docs/guides/migrations"
locale: "zh"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# 迁移 {#migrations}

使用 Kysera 进行数据库迁移的最佳实践。

## 执行与恢复契约 {#execution-and-recovery-contract}

库与 CLI 共用同一套执行引擎。当启用 `useTransactions: true` 时，迁移主体、历史记录行与校验和会在同一个事务中提交。PostgreSQL 咨询锁与迁移本身使用**同一个连接**，即使连接池大小为 1 也是如此。锁获取优先于初始化配置与待执行计划读取。同一个 runner 实例上的重叠调用会被拒绝；不同的 runner 实例之间通过数据库锁进行协调。

使用库 API 时请显式启用事务（出于兼容性考虑，默认值为 `false`）。PostgreSQL 与 SQLite 支持事务性 schema 变更。MySQL 的 DDL 可能会产生隐式提交：事务选项无法使这些语句具备回滚安全性。请采用扩展/收缩（expand/contract）发布策略并配合经过验证的恢复流程。请参阅 [PostgreSQL 咨询锁契约](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) 与 [MySQL 隐式提交](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html)。SQLite 没有跨进程咨询锁；并发写入方可能会因 busy 错误而失败。runner 及其框架适配器都不会盲目重试失败的迁移主体。包括发送邮件在内的外部副作用不会随 SQL 一起回滚。

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`、`inspect()` 和演练模式（dry run）不会创建表或采纳校验和。`down(0)` 不会回退任何迁移；负数、小数以及非有限数值的计数都会被拒绝。`strictRollback` 会在执行任何 `down` 函数之前检查完整的回滚计划。`upTo` 和 `reset` 与 `up`、`down` 使用相同的插件生命周期。

请为每个迁移提供稳定的 `checksum` 以验证其内容。CLI 会对迁移文件计算哈希值。库故意不对 `Function.toString()` 计算哈希：闭包的变化可能不会改变该字符串，而构建工具也可能在不改变行为的情况下修改该字符串。`inspect().unknownChecksums` 表示无法确立完整性，而**不**代表源码已通过验证。`adoptChecksums()` 是一项显式信任决策；它只填充缺失的校验和，绝不会替换已记录的值。`baseline(names)` 在不执行 DDL 的情况下记录经审核的现有 schema。这两个操作都会获取迁移锁并原子化地更新历史记录。

现有的迁移历史可以直接复用，无需复制到第二张记录表中：

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` 会内联存储摘要；`checksumTable` 支持传统的 `name/checksum/recorded_at` 附属表。请二选一使用。如果配置的内联校验和列在写入初始化时不存在，系统会自动添加该列。`orderColumn` 则更为严格：现有的日志表必须已经包含该列；runner 绝不会静默添加排序列。若未配置该列，时间戳相同时将回退到按迁移键名排序。整数型的日志表可以使用其数值版本顺序。请通过 `advisoryLockKey` 保留已部署的锁标识；PostgreSQL 文本标识使用 `hashtext`，以便与现有的应用锁保持兼容。

`MigrationChecksumError` 会阻止发生变更的迁移在任意方向上执行。带有 `applied: true` 的 `MigrationHookError` 表示 SQL 已提交，但后置钩子执行失败。解锁失败属于错误，而非一次成功的运行。当出现连接丢失或提交确认不确定的情况时，请重新连接并检查历史记录，然后再采取恢复措施。请在运维日志中保留原始的数据库异常原因；不要仅凭网络错误就自动重新应用迁移。

PostgreSQL 连接池的持有者还必须监听异步的 pool/client `error` 事件。仅处理查询拒绝（query rejection）并不能覆盖所有连接故障。请将诊断信息投递与迁移成功与否解耦：通知发送失败不能将已提交的 schema 变更判定为未应用的迁移。

## 创建迁移 {#creating-migrations}

### 使用 CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### 手动创建 {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## 迁移模式 {#migration-patterns}

### 创建表 {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### 添加列 {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### 修改列 {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### 添加索引 {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### 添加外键 {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## 运行迁移 {#running-migrations}

### 使用 API {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### 并发部署（咨询锁） {#concurrent-deployments-advisory-lock}

如果两个应用实例同时执行迁移，它们会看到相同的待执行列表并将每个迁移运行两次。自 v0.9 起，runner 默认使用数据库咨询锁对并发运行进行串行化：

- **PostgreSQL** — 轮询 `pg_try_advisory_lock` 直至达到 `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — 无操作（设计上即为单写入方）
- **MSSQL** — 暂不支持（无操作）

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

如果未能在规定时间内获取到锁，`up()`/`down()` 会抛出 `MigrationLockError` —— 很可能有另一个 runner 仍在执行迁移。

### 使用 CLI {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## 高级用法 {#advanced}

### 使用辅助函数定义迁移 {#defining-migrations-with-helpers}

`createMigration` 和 `createMigrationWithMeta` 用于构建迁移对象；`defineMigrations` 则将对象字面量转换为带有元数据的迁移数组：

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### 部分运行与基线化 {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Runner 插件 {#runner-plugins}

`MigrationRunnerWithPlugins` 会在每个迁移前后调用生命周期钩子（`onInit`、`beforeMigration`、`afterMigration`、`onMigrationError`）。本包内置了两个插件：

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

自定义插件需要实现 `MigrationPlugin` 接口：

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## 安全迁移 {#safe-migrations}

### 非破坏性变更 {#non-destructive-changes}

可在生产环境中安全运行且无需停机：

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### 破坏性变更 {#destructive-changes}

需要谨慎规划：

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### 破坏性变更的安全模式 {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## 最佳实践 {#best-practices}

### 1. 每个迁移只做一项变更 {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. 始终包含回滚迁移（Down Migration） {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. 尽可能使用事务 {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. 测试迁移 {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. 先使用演练模式（Dry Run） {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. 在生产环境迁移前进行备份 {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### 原子化迁移批次 {#atomic-migration-batches}

使用 `useTransactions: true, transactionMode: 'batch', stopOnError: true` 可以将整个 `up`、`upTo`、`down` 或 `reset` 操作作为一个整体提交。runner 会先获取咨询锁，在同一连接上开启单个事务，并在释放锁之前提交所有 schema 与历史记录变更。任意迁移失败都会回滚整个批次；迁移后插件钩子仅在提交完成后执行。后置钩子失败仍会报告带有 `applied: true` 的 `MigrationHookError`。

默认的 `transactionMode: 'migration'` 会分别提交每个迁移。批次模式不支持 MySQL（因为存在隐式 DDL 提交）以及由调用方自行管理的事务；它要求传入根 Kysely 句柄且设置 `stopOnError: true`。演练模式保持只读。长批次会更长时间地持有锁，因此仅在应用部署契约明确要求整批原子性时才选择此模式。

### PostgreSQL schema 解析 {#postgresql-schema-resolution}

历史记录适配器会通过连接的 `search_path` 解析未限定的日志表名称，包括向后回退到后续 schema。当日志表必须位于固定 schema 中时，请显式设置 `schema`。检查与写入操作会解析到同一张表，从而避免将租户日志表与公共（public）日志表混淆。
