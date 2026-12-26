---
title: "@kysera/migrations"
description: "Migrasyon sistemi API referansı"
slug: "/tr/docs/api/migrations"
locale: "tr"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Hafif, tür güvenli veritabanı migrasyon sistemi.

## Kurulum {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Genel Bakış {#overview}

**Bağımlılıklar:** `@kysera/core`
**Eş Bağımlılıklar (Peer Dependencies):** `kysely` >=0.29.0 ve `zod` ^4.3.6 — her ikisi de gereklidir

Zod seçenek şemaları (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`), Input/Output
türleri ve `parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition` yardımcılarıyla
birlikte paket kökünden dışa aktarılır. Aynı şemalar, migrasyon yapılandırmasını
doğrulayan araçlar için `@kysera/migrations/schemas` alt yol dışa aktarımı
üzerinden de kullanılabilir.

## Geçmiş ve bütünlük {#history-and-integrity}

`createMigrationHistory(options)` SQL günlüğünü yapılandırır. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` ve `MigrationInspection`
bağdaştırıcıyı ve salt okunur bütünlük raporunu tanımlar. Çalıştırıcı, yürütme ve
duruma ek olarak `inspect()`, `baseline(names)` ve `adoptChecksums()`
metotlarını sunar. `MigrationChecksumError` değişmiş uygulanan içeriği tanımlar;
`MigrationHookError` ise commit sonrası başarısız olan bir geri çağırmayı (callback)
tanımlar. İşlem (transaction) garantileri, eski günlükler ve güvenli kurtarma
için [yürütme ve kurtarma sözleşmesine](/tr/docs/guides/migrations#execution-and-recovery-contract)
bakın.

## Migrasyon Oluşturma {#creating-migrations}

### createMigration {#createmigration}

Basit bir migrasyon oluşturun.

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

### Örnek {#example}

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

Üst verilerle (metadata) bir migrasyon oluşturun.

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

Birden fazla migrasyonu özlü bir şekilde tanımlayın.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Örnek {#example-1}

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

## Kurulum {#setup}

### setupMigrations {#setupmigrations}

`migrations` kayıt defteri tablosunu (`name` birincil anahtar + `executed_at`)
oluşturur. İdempotenttir — birden çok kez çalıştırılması güvenlidir. Migrasyon
çalıştırıcısı ilk veritabanı erişiminden önce bunu otomatik olarak çağırır; bu
nedenle kendiniz çağırmanız yalnızca özel araçlar için gereklidir.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Migrasyon Çalıştırıcı {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Bir migrasyon çalıştırıcısı oluşturun.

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

`advisoryLock` etkinleştirildiğinde (varsayılan), birkaç uygulama örneğinden
gelen eşzamanlı `up()` çalıştırmaları bir veritabanı danışma kilidi (advisory lock)
aracılığıyla sıraya konur; `lockTimeoutMs` içinde kilidi alamayan bir çalıştırıcı
`MigrationLockError` fırlatır. Deneme çalıştırmaları (dry run) için kilit atlanır.

Danışma kilitlemesi **PostgreSQL** (`pg_try_advisory_lock`), **MySQL** (`GET_LOCK`)
ve **MSSQL** (`@LockOwner = 'Session'` ile `sp_getapplock`; böylece kilit
çalıştırıcının tekil ifadeleri boyunca korunur ve `sp_releaseapplock` ile serbest
bırakılır) için uygulanmıştır. Alma ve bırakma işlemleri her diyalektte tek bir
havuzlanmış (pooled) bağlantıya sabitlenir — danışma kilitleri oturum kapsamlıdır.
SQLite üzerinde bu seçenek etkisizdir (tasarım gereği tek yazıcı).

MSSQL, `sp_getapplock` sonuç kodlarını şu şekilde eşler: `0`/`1` (verildi,
bekledikten sonra verildi) başarılı olur; `-1` (`lockTimeoutMs` sonrası zaman
aşımı) `MigrationLockError` fırlatır; `-2` (iptal edildi), `-3` (kilitlenme
kurbanı) ve `-999` (geçersiz çağrı) kodu adlandıran `DatabaseError` fırlatır.

### Çalıştırıcı Metotları {#runner-methods}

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

### Örnek {#example-2}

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

## Tek Satırlık Fonksiyonlar {#one-liner-functions}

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

### Örnek {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Deneme Çalıştırması (Dry Run) {#dry-run}

Migrasyonları yürütmeden önizleyin:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Eklenti Sistemi {#plugin-system}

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

### Yerleşik Eklentiler {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Her eklentinin `onInit` kancasını (hook) bekleyen ve bir `MigrationRunnerWithPlugins`
örneği döndüren eşzamansız (async) fabrika fonksiyonu.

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

Her migrasyonun etrafında eklenti yaşam döngüsü kancalarını (`beforeMigration`,
`afterMigration`, `onMigrationError`) çağırmak için `up()` ve `down()` metotlarını
geçersiz kılan `MigrationRunner` alt sınıfı. Diğer tüm çalıştırıcı metotları
değişmeden miras alınır.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Kullanım {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Hata Yönetimi {#error-handling}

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

### Hata Kodları {#error-codes}

`MigrationError.code`, `@kysera/core` içindeki birleşik kodları kullanır:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Çekirdek Hatalar {#core-errors}

Paket kökü, `@kysera/core` içinden `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` ve `KyseraLogger` türünü yeniden dışa
aktarır. `MigrationError` ve `MigrationLockError` dışında çalıştırıcı şunları
fırlatır:

- `BadRequestError` — geçersiz çalıştırıcı seçenekleri veya yinelenen migrasyon adları
- `NotFoundError` — `upTo(targetName)` var olmayan bir migrasyonu adlandırır

## En İyi Uygulamalar {#best-practices}

### 1. Migrasyonları Sıralı Adlandırın {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Her Zaman Down Migrasyonu Ekleyin {#2-always-include-down-migration}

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

### 3. Önce Deneme Çalıştırmasını Kullanın {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Migrasyonları Test Edin {#4-test-migrations}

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
