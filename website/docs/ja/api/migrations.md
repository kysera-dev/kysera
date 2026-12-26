---
title: "@kysera/migrations"
description: "マイグレーションシステムの API リファレンス"
slug: "/ja/docs/api/migrations"
locale: "ja"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

軽量で型安全なデータベースマイグレーションシステムです。

## インストール {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## 概要 {#overview}

**依存パッケージ:** @kysera/core
**ピア依存パッケージ:** kysely >=0.29.0 および zod ^4.3.6（いずれも必須）

Zod オプションスキーマ（`MigrationRunnerOptionsSchema`、`MigrationDefinitionSchema`、
`MigrationPluginOptionsSchema`、`MigrationPluginSchema`、`MigrationStatusSchema`、
`MigrationResultSchema`、`MigrationRunnerWithPluginsOptionsSchema`）は、その Input/Output 型および
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition` ヘルパーとともにパッケージルートからエクスポートされています。
マイグレーション設定を検証するツール向けに、同じスキーマがサブパスエクスポート `@kysera/migrations/schemas` からも利用できます。

## 履歴と整合性 {#history-and-integrity}

`createMigrationHistory(options)` で SQL ジャーナルを設定します。`MigrationHistory`、
`MigrationHistoryOptions`、`MigrationRecord`、および `MigrationInspection` は、
アダプターと読み取り専用の整合性レポートを記述します。ランナーは実行やステータス取得に加えて、
`inspect()`、`baseline(names)`、`adoptChecksums()` を公開しています。
`MigrationChecksumError` は適用済みコンテンツが変更されたことを示し、`MigrationHookError`
はコミット後のコールバックが失敗したことを示します。トランザクション保証、レガシージャーナル、および安全なリカバリについては、
[実行およびリカバリの規約](/ja/docs/guides/migrations#execution-and-recovery-contract)を参照してください。

## マイグレーションの作成 {#creating-migrations}

### createMigration {#createmigration}

シンプルなマイグレーションを作成します。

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

### 例 {#example}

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

メタデータ付きでマイグレーションを作成します。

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

複数のマイグレーションを簡潔に定義します。

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### 例 {#example-1}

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

## セットアップ {#setup}

### setupMigrations {#setupmigrations}

`migrations` 管理テーブル（主キー `name` + `executed_at`）を作成します。
べき等であり、複数回実行しても安全です。マイグレーションランナーが最初のデータベースアクセス前に
自動的に呼び出すため、自分で呼び出す必要があるのはカスタムツールを構築する場合のみです。

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## マイグレーションランナー {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

マイグレーションランナーを作成します。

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

`advisoryLock` が有効（デフォルト）の場合、複数のアプリケーションインスタンスからの同時 `up()` 実行は
データベースのアドバイザリロックによって直列化されます。`lockTimeoutMs` 以内にロックを取得できないランナーは
`MigrationLockError` をスローします。ドライラン時はロックがスキップされます。

アドバイザリロックは **PostgreSQL**（`pg_try_advisory_lock`）、
**MySQL**（`GET_LOCK`）、および **MSSQL**（`@LockOwner = 'Session'` を指定した `sp_getapplock` により、
ランナーの個別ステートメント間でもロックが維持され、`sp_releaseapplock` で解放される）で実装されています。
アドバイザリロックはセッションスコープであるため、取得と解放はどのダイアレクトでも単一のプール済み接続に固定して実行されます。
SQLite ではこのオプションは何も行いません（設計上シングルライターであるため）。

MSSQL では `sp_getapplock` の結果コードを次のようにマッピングします。`0`/`1`（取得成功、待機後に取得成功）は成功、
`-1`（`lockTimeoutMs` 経過後のタイムアウト）は `MigrationLockError` をスロー、
`-2`（キャンセル）、`-3`（デッドロックの犠牲）、および `-999`（無効な呼び出し）はコード名を含む `DatabaseError` をスローします。

### ランナーメソッド {#runner-methods}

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

### 例 {#example-2}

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

## ワンライナー関数 {#one-liner-functions}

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

### 例 {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## ドライラン {#dry-run}

実行せずにマイグレーションをプレビューします。

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## プラグインシステム {#plugin-system}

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

### 組み込みプラグイン {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

各プラグインの `onInit` フックを待機し、`MigrationRunnerWithPlugins` インスタンスを返す非同期ファクトリです。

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

`up()` と `down()` をオーバーライドして、各マイグレーションの前後にプラグインのライフサイクルフック
（`beforeMigration`、`afterMigration`、`onMigrationError`）を呼び出す `MigrationRunner` のサブクラスです。
その他のランナーメソッドはすべてそのまま継承されます。

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### 使い方 {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## エラーハンドリング {#error-handling}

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

### エラーコード {#error-codes}

`MigrationError.code` は `@kysera/core` の統一コードを使用します。

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### コアエラー {#core-errors}

パッケージルートでは `@kysera/core` から `DatabaseError`、`NotFoundError`、
`BadRequestError`、`silentLogger`、および `KyseraLogger` 型を再エクスポートしています。
`MigrationError` と `MigrationLockError` のほか、ランナーは次のエラーをスローします。

- `BadRequestError` — 無効なランナーオプションまたは重複するマイグレーション名
- `NotFoundError` — `upTo(targetName)` に存在しないマイグレーション名が指定された場合

## ベストプラクティス {#best-practices}

### 1. マイグレーションには連番の名前を付ける {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. 常にダウンマイグレーションを含める {#2-always-include-down-migration}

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

### 3. 最初にドライランを使用する {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. マイグレーションをテストする {#4-test-migrations}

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
