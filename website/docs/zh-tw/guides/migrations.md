---
title: "資料庫遷移"
description: "資料庫遷移策略"
slug: "/zh-tw/docs/guides/migrations"
locale: "zh-tw"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# 資料庫遷移 {#migrations}

使用 Kysera 進行資料庫遷移的最佳實踐。

## 執行與復原契約 {#execution-and-recovery-contract}

函式庫與 CLI 共用同一個執行引擎。當設定 `useTransactions: true` 時，遷移主體、歷史記錄列與校驗和會在同一個交易中提交。PostgreSQL 諮詢鎖（advisory lock）與遷移本身會使用**同一個連線**，即使連線池大小為 1 亦同。取得鎖定會先於初始化設定及待執行計畫讀取。同一個執行器實例上重疊的呼叫會被拒絕；不同的執行器則透過資料庫鎖定進行協調。

使用函式庫時請明確啟用交易（相容性預設值為 `false`）。PostgreSQL 與 SQLite 支援交易式的結構變更。MySQL 的 DDL 可能會隱式提交：交易選項無法確保這類陳述式在回滾時的安全性。請採用擴充／收縮（expand/contract）部署策略與經過測試的復原程序。請參閱 [PostgreSQL advisory-lock contract](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) 與 [MySQL implicit commits](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html)。SQLite 沒有跨行程的諮詢鎖；並行寫入可能會因忙碌錯誤（busy error）而失敗。執行器及其框架配接器皆不會盲目重試失敗的遷移主體。外部副作用（包括寄送郵件）不會隨著 SQL 一起回滾。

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

`status()`、`inspect()` 與乾跑（dry run）不會建立資料表或採納校驗和。`down(0)` 不會還原任何項目；負數、小數與非有限數值的計數皆會被拒絕。`strictRollback` 會在執行任何 `down` 函式前檢查整個回滾計畫。`upTo` 與 `reset` 使用與 `up` 和 `down` 相同的外掛程式生命週期。

請為每個遷移提供穩定的 `checksum` 以驗證其內容。CLI 會對遷移檔案計算雜湊值。函式庫刻意不對 `Function.toString()` 計算雜湊：閉包可能在該字串未變更的情況下改變，而建置工具也可能在不改變行為的情況下更動該字串。`inspect().unknownChecksums` 表示無法確立完整性，**而非**來源已通過驗證。`adoptChecksums()` 是一項明確的信任決策；它會補齊缺失的校驗和，且絕不覆寫已記錄的值。`baseline(names)` 會記錄已審閱的既有結構而不執行 DDL。這兩項操作都會取得遷移鎖定並以原子方式更新歷史記錄。

既有的歷史記錄可直接沿用，無須複製到第二份記錄表：

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` 會在同張表中內嵌儲存摘要；`checksumTable` 則支援舊版的 `name/checksum/recorded_at` 附屬表。請擇一使用。若設定的內嵌校驗和欄位不存在，系統會在寫入初始化期間自動新增。`orderColumn` 則較為嚴格：既有的日誌表必須已包含該欄位；執行器絕不會靜默新增排序欄位。若無此欄位，時間戳記相同時將退回依遷移鍵值排序。整數型別的日誌可使用其數值版本順序。請透過 `advisoryLockKey` 保留已部署的鎖定識別；PostgreSQL 文字識別會使用 `hashtext`，以相容於既有的應用程式鎖定。

`MigrationChecksumError` 會阻止已變更的遷移朝任何方向執行。帶有 `applied: true` 的 `MigrationHookError` 表示 SQL 已提交，但後置勾點（after hook）失敗。解鎖失敗屬於錯誤，而非成功執行。若發生連線中斷或不確定的提交確認，請先重新連線並檢查歷史記錄，再採取復原行動。請在維運日誌中保留原始資料庫錯誤原因；切勿僅因網路錯誤就自動重新套用。

PostgreSQL 連線池的擁有者也必須監聽非同步的連線池／用戶端 `error` 事件。僅處理查詢拒絕無法涵蓋所有連線失敗情況。請將診斷通知與遷移成功與否分開處理：通知發送失敗不應讓已提交的結構變更被視為未套用的遷移。

## 建立遷移 {#creating-migrations}

### 使用 CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### 手動建立 {#manual-creation}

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

## 遷移模式 {#migration-patterns}

### 建立資料表 {#creating-tables}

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

### 新增欄位 {#adding-columns}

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

### 修改欄位 {#modifying-columns}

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

### 新增索引 {#adding-indexes}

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

### 新增外鍵 {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## 執行遷移 {#running-migrations}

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

### 並行部署（諮詢鎖） {#concurrent-deployments-advisory-lock}

兩個應用程式實例若同時執行遷移，雙方都會看到相同的待執行清單並將每個遷移執行兩次。自 v0.9 起，執行器會使用資料庫諮詢鎖（advisory lock）將並行執行序列化（預設啟用）：

- **PostgreSQL** — 輪詢 `pg_try_advisory_lock` 直至 `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — 無操作（設計上即為單一寫入者）
- **MSSQL** — 尚未支援（無操作）

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

若無法在時限內取得鎖定，`up()`／`down()` 會拋出 `MigrationLockError`——代表可能有另一個執行器仍在執行遷移。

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

## 進階用法 {#advanced}

### 使用輔助函式定義遷移 {#defining-migrations-with-helpers}

`createMigration` 與 `createMigrationWithMeta` 用於建構遷移物件；`defineMigrations` 則將物件字面值轉換為帶有中繼資料的遷移陣列：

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

### 部分執行與建立基準線 {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### 執行器外掛程式 {#runner-plugins}

`MigrationRunnerWithPlugins` 會在每個遷移前後呼叫生命週期勾點（`onInit`、`beforeMigration`、`afterMigration`、`onMigrationError`）。套件隨附兩個外掛程式：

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

自訂外掛程式需實作 `MigrationPlugin` 介面：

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

## 安全遷移 {#safe-migrations}

### 非破壞性變更 {#non-destructive-changes}

可安全地在正式環境中不停機執行：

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

### 破壞性變更 {#destructive-changes}

需要審慎規劃：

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

### 破壞性變更的安全模式 {#safe-patterns-for-destructive-changes}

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

## 最佳實踐 {#best-practices}

### 1. 每次遷移僅包含一項變更 {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. 務必包含 Down 遷移 {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. 使用交易（在可行的情況下） {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. 測試遷移 {#4-test-migrations}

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

### 5. 先使用乾跑（Dry Run）測試 {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. 正式環境遷移前先進行備份 {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### 原子性遷移批次 {#atomic-migration-batches}

使用 `useTransactions: true, transactionMode: 'batch', stopOnError: true` 可將整個 `up`、`upTo`、`down` 或 `reset` 操作一併提交。執行器會取得諮詢鎖，在同一個連線開啟單一交易，並在釋放鎖定前提交所有結構與歷史記錄變更。任何一個遷移失敗都會回滾整個批次；遷移後置外掛程式勾點僅在提交後執行。後置勾點失敗仍會回報帶有 `applied: true` 的 `MigrationHookError`。

預設的 `transactionMode: 'migration'` 會分別提交每個遷移。批次模式不支援 MySQL（因 DDL 會隱式提交）及呼叫端持有的交易；它需要根 Kysely 控制代碼並設定 `stopOnError: true`。乾跑仍維持唯讀。較長的批次會長時間持有鎖定，因此僅在整個批次的原子性屬於應用程式部署契約一部分時才選擇此模式。

### PostgreSQL 結構描述（Schema）解析 {#postgresql-schema-resolution}

歷史記錄配接器會透過連線的 `search_path` 解析未限定的日誌名稱，包括退回至後續的結構描述（schema）。當日誌必須位於固定結構描述時，請明確設定 `schema`。檢查與寫入會解析同一個關聯表，因此不會將租戶日誌與公用日誌混淆。
