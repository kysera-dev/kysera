---
title: "@kysera/migrations"
description: "Riferimento API del sistema di migrazione"
slug: "/it/docs/api/migrations"
locale: "it"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Sistema di migrazione del database leggero e type-safe.

## Installazione {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Panoramica {#overview}

**Dipendenze:** @kysera/core
**Dipendenze peer:** kysely >=0.29.0 e zod ^4.3.6 — entrambe obbligatorie

Gli schemi di opzioni Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) vengono esportati
dalla radice del pacchetto insieme ai rispettivi tipi Input/Output e agli helper
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Gli stessi
schemi sono disponibili anche tramite l'export del sottopercorso `@kysera/migrations/schemas`
per gli strumenti che validano la configurazione delle migrazioni.

## Cronologia e integrità {#history-and-integrity}

`createMigrationHistory(options)` configura il registro SQL. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` e `MigrationInspection` descrivono
l'adattatore e il report di integrità in sola lettura. Il runner espone `inspect()`,
`baseline(names)` e `adoptChecksums()` oltre all'esecuzione e allo stato.
`MigrationChecksumError` identifica contenuti applicati modificati; `MigrationHookError`
identifica una callback fallita dopo il commit. Consulta il [contratto di esecuzione e ripristino](/it/docs/guides/migrations#execution-and-recovery-contract)
per le garanzie transazionali, i registri legacy e il ripristino sicuro.

## Creazione delle migrazioni {#creating-migrations}

### createMigration {#createmigration}

Crea una migrazione semplice.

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

### Esempio {#example}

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

Crea una migrazione con metadati.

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

Definisci più migrazioni in modo conciso.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Esempio {#example-1}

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

## Configurazione iniziale {#setup}

### setupMigrations {#setupmigrations}

Crea la tabella di tracciamento `migrations` (chiave primaria `name` + `executed_at`).
Idempotente — sicura da eseguire più volte. Il runner delle migrazioni la invoca
automaticamente prima del primo accesso al database, quindi chiamarla manualmente è
necessario solo per strumenti personalizzati.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Runner delle migrazioni {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Crea un runner per le migrazioni.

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

Con `advisoryLock` abilitato (impostazione predefinita), le esecuzioni concorrenti di `up()` da parte di più
istanze dell'applicazione vengono serializzate tramite un advisory lock del database; un
runner che non riesce ad acquisire il lock entro `lockTimeoutMs` lancia
`MigrationLockError`. Il lock viene saltato durante i dry run.

L'advisory locking è implementato per **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) e **MSSQL** (`sp_getapplock` con
`@LockOwner = 'Session'`, in modo che il lock permanga tra le singole istruzioni
del runner e venga rilasciato con `sp_releaseapplock`). Acquisizione e rilascio sono
vincolati a una singola connessione dal pool su ogni dialetto — gli advisory lock hanno
ambito di sessione. Su SQLite l'opzione non ha effetto (scrittore singolo per progettazione).

MSSQL mappa i codici di risultato di `sp_getapplock` come segue: `0`/`1` (concesso, concesso
dopo attesa) hanno successo; `-1` (timeout dopo `lockTimeoutMs`) lancia
`MigrationLockError`; `-2` (annullato), `-3` (vittima di deadlock) e `-999`
(chiamata non valida) lanciano `DatabaseError` indicando il codice.

### Metodi del runner {#runner-methods}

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

### Esempio {#example-2}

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

## Funzioni one-liner {#one-liner-functions}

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

### Esempio {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Esecuzione di prova (Dry Run) {#dry-run}

Visualizza l'anteprima delle migrazioni senza eseguirle:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Sistema di plugin {#plugin-system}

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

### Plugin integrati {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Factory asincrona che attende l'hook `onInit` di ciascun plugin e restituisce un'istanza
`MigrationRunnerWithPlugins`.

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

Sottoclasse di `MigrationRunner` che sovrascrive `up()` e `down()` per invocare gli
hook del ciclo di vita dei plugin (`beforeMigration`, `afterMigration`,
`onMigrationError`) attorno a ciascuna migrazione. Tutti gli altri metodi del runner vengono
ereditati invariati.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Utilizzo {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Gestione degli errori {#error-handling}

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

### Codici di errore {#error-codes}

`MigrationError.code` utilizza i codici unificati di `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Errori principali {#core-errors}

La radice del pacchetto riesporta `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` e il tipo `KyseraLogger` da
`@kysera/core`. Oltre a `MigrationError` e `MigrationLockError`, il runner
lancia:

- `BadRequestError` — opzioni del runner non valide o nomi di migrazione duplicati
- `NotFoundError` — `upTo(targetName)` indica una migrazione inesistente

## Buone pratiche {#best-practices}

### 1. Nomina le migrazioni in sequenza {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Includi sempre la migrazione di rollback (down) {#2-always-include-down-migration}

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

### 3. Usa prima il dry run {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Testa le migrazioni {#4-test-migrations}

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
