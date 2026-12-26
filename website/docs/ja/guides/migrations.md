---
title: "マイグレーション"
description: "データベースマイグレーション戦略"
slug: "/ja/docs/guides/migrations"
locale: "ja"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# マイグレーション {#migrations}

Kyseraにおけるデータベースマイグレーションのベストプラクティスです。

## 実行およびリカバリ契約 {#execution-and-recovery-contract}

ライブラリとCLIは単一の実行エンジンを共有しています。`useTransactions: true` を設定すると、マイグレーション本体、履歴行、およびチェックサムが同じトランザクション内でコミットされます。PostgreSQLのアドバイザリーロックとマイグレーション自体は、プールサイズが1の場合も含めて**同じコネクション**を使用します。ロックの取得は、セットアップや未適用プランの読み取りよりも先に行われます。同一ランナーインスタンス上で重複する呼び出しは拒否され、別のランナー同士はデータベースロックを通じて調整されます。

ライブラリを使用する場合は、トランザクションを明示的に有効にしてください（互換性のためのデフォルトは `false` です）。PostgreSQLおよびSQLiteはトランザクション内でのスキーマ変更をサポートしています。MySQLのDDLは暗黙的にコミットされる場合があり、トランザクションオプションを指定してもそれらの文をロールバック安全にすることはできません。expand/contract（拡張/縮小）ロールアウトと、検証済みのリカバリ手順を使用してください。[PostgreSQLのアドバイザリーロックの契約](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)および[MySQLの暗黙的コミット](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html)を参照してください。SQLiteにはプロセス間アドバイザリーロックがないため、同時書き込みはビジーエラーで失敗する可能性があります。ランナーもそのフレームワークアダプタも、失敗したマイグレーション本体を盲目的にリトライすることはありません。メール送信などの外部副作用はSQLとともにはロールバックされません。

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

`status()`、`inspect()`、およびドライランは、テーブルの作成やチェックサムの採用（adopt）を行いません。`down(0)` は何もロールバックしません。負数、小数、および有限でないカウントは拒否されます。`strictRollback` は、いずれかの `down` 関数を実行する前にロールバックプラン全体をチェックします。`upTo` と `reset` は `up` や `down` と同じプラグインライフサイクルを使用します。

内容を検証するために、各マイグレーションに安定した `checksum` を指定してください。CLIはマイグレーションファイルをハッシュ化します。ライブラリは意図的に `Function.toString()` をハッシュ化しません。その文字列を変更せずにクロージャが変わることも、動作を変えずにビルドツールが文字列を変更することもあるためです。`inspect().unknownChecksums` は整合性を確立できなかったことを意味し、ソースが検証されたことを意味するものでは**ありません**。`adoptChecksums()` は明示的な信頼の決定であり、欠落しているチェックサムを補完しますが、記録済みの値を置き換えることはありません。`baseline(names)` はDDLを実行せずに、レビュー済みの既存スキーマを記録します。どちらの操作もマイグレーションロックを取得し、履歴をアトミックに更新します。

既存の履歴は、2つ目の台帳にコピーする代わりに再利用できます。

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` はダイジェストをインラインで保存し、`checksumTable` はレガシーな `name/checksum/recorded_at` サイドカーテーブルをサポートします。どちらか一方を使用してください。設定されたインラインのチェックサムカラムが存在しない場合、書き込みセットアップ時に追加されます。`orderColumn` はより厳格で、既存の履歴テーブル（journal）にすでに含まれている必要があり、ランナーが暗黙的に順序付けカラムを追加することはありません。これがない場合、タイムスタンプが同じときはマイグレーションキーにフォールバックします。整数ベースの履歴テーブルでは数値バージョンの順序を使用できます。`advisoryLockKey` でデプロイ済みのロックIDを保持できます。PostgreSQLのテキストIDは `hashtext` を使用するため、既存のアプリケーションロックとの互換性を維持できます。

`MigrationChecksumError` は、変更されたマイグレーションがいずれの方向にも実行されないよう停止します。`applied: true` を持つ `MigrationHookError` は、SQLがコミットされた後にafterフックが失敗したことを意味します。ロック解除の失敗はエラーであり、成功した実行とはみなされません。接続の切断やコミット確認が不確実な場合は、リカバリ措置を講じる前に再接続して履歴を検査してください。運用ログには元のデータベース側の原因を残し、ネットワークエラーのみを根拠に自動再適用しないでください。

PostgreSQLプールの所有者は、非同期のプール/クライアントの `error` イベントも監視する必要があります。クエリのrejection処理だけでは、すべての接続障害をカバーできません。診断情報の送信はマイグレーションの成否から切り離してください。通知の失敗によって、コミット済みのスキーマ変更が未適用マイグレーションに変わることはありません。

## マイグレーションの作成 {#creating-migrations}

### CLIを使用する方法 {#using-cli}

```bash
kysera migrate create add_users_table
```

### 手動作成 {#manual-creation}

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

## マイグレーションパターン {#migration-patterns}

### テーブルの作成 {#creating-tables}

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

### カラムの追加 {#adding-columns}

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

### カラムの変更 {#modifying-columns}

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

### インデックスの追加 {#adding-indexes}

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

### 外部キーの追加 {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## マイグレーションの実行 {#running-migrations}

### APIを使用する方法 {#using-api}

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

### 同時デプロイ（アドバイザリーロック） {#concurrent-deployments-advisory-lock}

2つのアプリケーションインスタンスが同時にマイグレーションを実行すると、両方が同じ未適用リストを参照して各マイグレーションを2回実行してしまいます。v0.9以降、ランナーはデータベースのアドバイザリーロック（デフォルトで有効）を使用して同時実行をシリアライズします。

- **PostgreSQL** — `lockTimeoutMs` までポーリングされる `pg_try_advisory_lock`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — no-op（設計上シングルライターのため）
- **MSSQL** — 未サポート（no-op）

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

時間内にロックを取得できない場合、`up()`/`down()` は `MigrationLockError` をスローします（おそらく別のランナーがまだマイグレーションを実行中です）。

### CLIを使用する方法 {#using-cli-1}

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

## 高度な使い方 {#advanced}

### ヘルパーを使用したマイグレーションの定義 {#defining-migrations-with-helpers}

`createMigration` と `createMigrationWithMeta` はマイグレーションオブジェクトを構築し、`defineMigrations` はオブジェクトリテラルをメタデータ付きのマイグレーション配列に変換します。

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

### 部分実行とベースライン化 {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### ランナープラグイン {#runner-plugins}

`MigrationRunnerWithPlugins` は各マイグレーションの前後でライフサイクルフック（`onInit`、`beforeMigration`、`afterMigration`、`onMigrationError`）を呼び出します。パッケージには2つのプラグインが同梱されています。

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

カスタムプラグインは `MigrationPlugin` インターフェースを実装します。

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

## 安全なマイグレーション {#safe-migrations}

### 非破壊的な変更 {#non-destructive-changes}

ダウンタイムなしで本番環境に安全に適用できる変更です。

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

### 破壊的な変更 {#destructive-changes}

慎重な計画が必要な変更です。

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

### 破壊的な変更に対する安全なパターン {#safe-patterns-for-destructive-changes}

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

## ベストプラクティス {#best-practices}

### 1. 1マイグレーションにつき1つの変更 {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. 常にDownマイグレーションを含める {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. トランザクションを使用する（可能な場合） {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. マイグレーションをテストする {#4-test-migrations}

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

### 5. 最初にドライランを使用する {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. 本番マイグレーション前にバックアップを取得する {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### アトミックなマイグレーションバッチ {#atomic-migration-batches}

`up`、`upTo`、`down`、または `reset` 操作全体をまとめてコミットするには、`useTransactions: true, transactionMode: 'batch', stopOnError: true` を使用します。ランナーはアドバイザリーロックを取得し、同じコネクション上で1つのトランザクションを開始して、ロックを解放する前にすべてのスキーマ変更と履歴変更をコミットします。マイグレーションが失敗するとバッチ全体がロールバックされ、マイグレーション後のプラグインフックはコミット後にのみ実行されます。afterフックの失敗は引き続き `applied: true` の `MigrationHookError` として報告されます。

デフォルトの `transactionMode: 'migration'` では、各マイグレーションを個別にコミットします。バッチモードはMySQL（暗黙的DDLコミットがあるため）および呼び出し側が所有するトランザクションを拒否し、ルートのKyselyハンドルと `stopOnError: true` を必要とします。ドライランは引き続き読み取り専用です。長いバッチはロックをより長く保持するため、バッチ全体のアトミック性がアプリケーションのデプロイ契約の一部である場合にのみこのモードを選択してください。

### PostgreSQLのスキーマ解決 {#postgresql-schema-resolution}

履歴アダプタは、後続のスキーマへのフォールバックを含め、コネクションの `search_path` を通じて非修飾の履歴テーブル名を解決します。履歴テーブルを固定のスキーマに配置する必要がある場合は、`schema` を明示的に設定してください。検査と書き込みは同じリレーションを解決するため、テナントの履歴テーブルがパブリックの履歴テーブルと混同されることはありません。
