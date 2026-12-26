---
title: "@kysera/migrations"
description: "Referensi API sistem migrasi"
slug: "/id/docs/api/migrations"
locale: "id"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Sistem migrasi basis data yang ringan dan type-safe.

## Instalasi {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Ringkasan {#overview}

**Dependensi:** @kysera/core
**Peer Dependencies:** kysely >=0.29.0 dan zod ^4.3.6 — keduanya wajib

Skema opsi Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) diekspor dari
root paket bersama tipe Input/Output-nya serta helper
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Skema yang sama
juga tersedia melalui subpath export `@kysera/migrations/schemas` untuk tooling
yang memvalidasi konfigurasi migrasi.

## Riwayat dan integritas {#history-and-integrity}

`createMigrationHistory(options)` mengonfigurasi jurnal SQL. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord`, dan `MigrationInspection`
menjelaskan adapter serta laporan integritas read-only. Runner menyediakan
`inspect()`, `baseline(names)`, dan `adoptChecksums()` selain eksekusi dan
status. `MigrationChecksumError` menandai konten yang sudah diterapkan namun
berubah; `MigrationHookError` menandai callback yang gagal setelah commit. Lihat
[kontrak eksekusi dan pemulihan](/id/docs/guides/migrations#execution-and-recovery-contract)
untuk jaminan transaksi, jurnal lama, dan pemulihan yang aman.

## Membuat Migrasi {#creating-migrations}

### createMigration {#createmigration}

Membuat migrasi sederhana.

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

### Contoh {#example}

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

Membuat migrasi dengan metadata.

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

Mendefinisikan beberapa migrasi secara ringkas.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Contoh {#example-1}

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

## Pengaturan {#setup}

### setupMigrations {#setupmigrations}

Membuat tabel pencatatan `migrations` (kunci utama `name` + `executed_at`).
Idempoten — aman dijalankan berkali-kali. Runner migrasi memanggilnya secara
otomatis sebelum akses basis data pertamanya, sehingga memanggilnya sendiri
hanya diperlukan untuk tooling kustom.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Runner Migrasi {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Membuat runner migrasi.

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

Dengan `advisoryLock` yang diaktifkan (default), eksekusi `up()` yang berjalan
bersamaan dari beberapa instans aplikasi diserialisasi melalui advisory lock
basis data; runner yang tidak dapat memperoleh kunci dalam `lockTimeoutMs` akan
melempar `MigrationLockError`. Kunci ini dilewati untuk dry run.

Advisory locking diimplementasikan untuk **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`), dan **MSSQL** (`sp_getapplock` dengan
`@LockOwner = 'Session'`, sehingga kunci bertahan di seluruh pernyataan
individual runner dan dilepaskan dengan `sp_releaseapplock`). Perolehan dan
pelepasan kunci disematkan ke satu koneksi pool pada setiap dialek — advisory
lock bersifat session-scoped. Pada SQLite opsi ini adalah no-op (single-writer
secara desain).

MSSQL memetakan kode hasil `sp_getapplock` sebagai berikut: `0`/`1` (diberikan,
diberikan setelah menunggu) berhasil; `-1` (habis waktu setelah `lockTimeoutMs`)
melempar `MigrationLockError`; `-2` (dibatalkan), `-3` (korban deadlock), dan
`-999` (pemanggilan tidak valid) melempar `DatabaseError` dengan menyebutkan
kode tersebut.

### Metode Runner {#runner-methods}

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

### Contoh {#example-2}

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

## Fungsi Satu Baris {#one-liner-functions}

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

### Contoh {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Dry Run {#dry-run}

Pratinjau migrasi tanpa mengeksekusinya:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Sistem Plugin {#plugin-system}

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

### Plugin Bawaan {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Factory asinkron yang menunggu hook `onInit` setiap plugin dan mengembalikan
instans `MigrationRunnerWithPlugins`.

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

Subkelas `MigrationRunner` yang menimpa `up()` dan `down()` untuk memanggil
hook siklus hidup plugin (`beforeMigration`, `afterMigration`,
`onMigrationError`) di sekitar setiap migrasi. Semua metode runner lainnya
diwariskan tanpa perubahan.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Penggunaan {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Penanganan Error {#error-handling}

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

### Kode Error {#error-codes}

`MigrationError.code` menggunakan kode terpadu dari `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Error Inti {#core-errors}

Root paket mengekspor ulang `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger`, dan tipe `KyseraLogger` dari
`@kysera/core`. Selain `MigrationError` dan `MigrationLockError`, runner
melempar:

- `BadRequestError` — opsi runner tidak valid atau nama migrasi duplikat
- `NotFoundError` — `upTo(targetName)` menyebut nama migrasi yang tidak ada

## Praktik Terbaik {#best-practices}

### 1. Beri Nama Migrasi Secara Berurutan {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Selalu Sertakan Migrasi Down {#2-always-include-down-migration}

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

### 3. Gunakan Dry Run Terlebih Dahulu {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Uji Migrasi {#4-test-migrations}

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
