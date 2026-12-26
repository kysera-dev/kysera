---
title: "@kysera/migrations"
description: "API-Referenz für das Migrationssystem"
slug: "/de/docs/api/migrations"
locale: "de"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Leichtgewichtiges, typsicheres Datenbank-Migrationssystem.

## Installation {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Überblick {#overview}

**Abhängigkeiten:** @kysera/core
**Peer-Abhängigkeiten:** kysely >=0.29.0 und zod ^4.3.6 — beide erforderlich

Die Zod-Optionsschemas (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) werden
zusammen mit ihren Input/Output-Typen und den Hilfsfunktionen
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition` aus dem Paket-Root
exportiert. Dieselben Schemas sind auch über den Subpath-Export
`@kysera/migrations/schemas` für Tooling verfügbar, das Migrationskonfigurationen validiert.

## Verlauf und Integrität {#history-and-integrity}

`createMigrationHistory(options)` konfiguriert das SQL-Journal. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` und `MigrationInspection` beschreiben
den Adapter und den schreibgeschützten Integritätsbericht. Der Runner stellt neben
Ausführung und Status auch `inspect()`, `baseline(names)` und `adoptChecksums()`
bereit. `MigrationChecksumError` kennzeichnet geänderte, bereits angewendete Inhalte;
`MigrationHookError` kennzeichnet einen fehlgeschlagenen Callback nach dem Commit.
Siehe den [Ausführungs- und Wiederherstellungsvertrag](/de/docs/guides/migrations#execution-and-recovery-contract)
für Transaktionsgarantien, Legacy-Journale und eine sichere Wiederherstellung.

## Migrationen erstellen {#creating-migrations}

### createMigration {#createmigration}

Eine einfache Migration erstellen.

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

### Beispiel {#example}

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

Eine Migration mit Metadaten erstellen.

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

Mehrere Migrationen kompakt definieren.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Beispiel {#example-1}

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

## Einrichtung {#setup}

### setupMigrations {#setupmigrations}

Erstellt die `migrations`-Verwaltungstabelle (`name` als Primärschlüssel + `executed_at`).
Idempotent — kann problemlos mehrfach ausgeführt werden. Der Migration Runner ruft
sie vor dem ersten Datenbankzugriff automatisch auf, sodass ein manueller Aufruf
nur für eigenes Tooling nötig ist.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Migration Runner {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Einen Migration Runner erstellen.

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

Bei aktiviertem `advisoryLock` (Standard) werden gleichzeitige `up()`-Läufe mehrerer
Anwendungsinstanzen über einen Datenbank-Advisory-Lock serialisiert; ein Runner,
der den Lock nicht innerhalb von `lockTimeoutMs` erwerben kann, wirft
`MigrationLockError`. Bei Dry Runs wird der Lock übersprungen.

Advisory Locking ist für **PostgreSQL** (`pg_try_advisory_lock`), **MySQL**
(`GET_LOCK`) und **MSSQL** (`sp_getapplock` mit `@LockOwner = 'Session'`, sodass
der Lock über die einzelnen Statements des Runners hinweg bestehen bleibt und mit
`sp_releaseapplock` freigegeben wird) implementiert. Erwerb und Freigabe sind bei
jedem Dialekt an eine einzelne gepoolte Verbindung gebunden — Advisory Locks sind
sitzungsgebunden. Unter SQLite ist die Option ein No-Op (konstruktionsbedingt
Single-Writer).

MSSQL bildet die Ergebnis-Codes von `sp_getapplock` wie folgt ab: `0`/`1`
(gewährt, nach Warten gewährt) sind erfolgreich; `-1` (Timeout nach
`lockTimeoutMs`) wirft `MigrationLockError`; `-2` (abgebrochen), `-3`
(Deadlock-Opfer) und `-999` (ungültiger Aufruf) werfen `DatabaseError` mit
Angabe des Codes.

### Runner-Methoden {#runner-methods}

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

### Beispiel {#example-2}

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

## Einzeiler-Funktionen {#one-liner-functions}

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

### Beispiel {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Dry Run {#dry-run}

Vorschau von Migrationen ohne Ausführung:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Plugin-System {#plugin-system}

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

### Integrierte Plugins {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Asynchrone Factory, die den `onInit`-Hook jedes Plugins abwartet und eine
`MigrationRunnerWithPlugins`-Instanz zurückgibt.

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

Unterklasse von `MigrationRunner`, die `up()` und `down()` überschreibt, um die
Plugin-Lifecycle-Hooks (`beforeMigration`, `afterMigration`, `onMigrationError`)
rund um jede Migration aufzurufen. Alle übrigen Runner-Methoden werden unverändert
geerbt.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Verwendung {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Fehlerbehandlung {#error-handling}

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

### Fehlercodes {#error-codes}

`MigrationError.code` verwendet die einheitlichen Codes aus `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Kernfehler {#core-errors}

Das Paket-Root re-exportiert `DatabaseError`, `NotFoundError`, `BadRequestError`,
`silentLogger` sowie den Typ `KyseraLogger` aus `@kysera/core`. Neben
`MigrationError` und `MigrationLockError` wirft der Runner:

- `BadRequestError` — ungültige Runner-Optionen oder doppelte Migrationsnamen
- `NotFoundError` — `upTo(targetName)` nennt eine Migration, die nicht existiert

## Best Practices {#best-practices}

### 1. Migrationen fortlaufend benennen {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Immer eine Down-Migration einbinden {#2-always-include-down-migration}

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

### 3. Zuerst Dry Run verwenden {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Migrationen testen {#4-test-migrations}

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
