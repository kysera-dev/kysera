---
title: "@kysera/migrations"
description: "Dokumentacja API systemu migracji"
slug: "/pl/docs/api/migrations"
locale: "pl"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Lekki, bezpieczny typowo system migracji baz danych.

## Instalacja {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Przegląd {#overview}

**Zależności:** @kysera/core
**Zależności równorzędne (Peer Dependencies):** kysely >=0.29.0 oraz zod ^4.3.6 — obie wymagane

Schematy opcji Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) są eksportowane
z głównego punktu wejścia pakietu wraz z ich typami Input/Output oraz funkcjami pomocniczymi
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Te same
schematy są również dostępne przez eksport podścieżki `@kysera/migrations/schemas`
dla narzędzi walidujących konfigurację migracji.

## Historia i integralność {#history-and-integrity}

`createMigrationHistory(options)` konfiguruje dziennik SQL. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` oraz `MigrationInspection` opisują
adapter i raport integralności tylko do odczytu. Runner udostępnia metody `inspect()`,
`baseline(names)` oraz `adoptChecksums()`, a także obsługuje wykonywanie migracji i sprawdzanie statusu.
`MigrationChecksumError` sygnalizuje zmianę zawartości już zastosowanej migracji; `MigrationHookError`
wskazuje na błąd wywołania zwrotnego po zatwierdzeniu transakcji (commit). Zobacz [kontrakt wykonania i odzyskiwania](/pl/docs/guides/migrations#execution-and-recovery-contract),
aby poznać gwarancje transakcyjne, obsługę starszych dzienników i bezpieczne odzyskiwanie stanu.

## Tworzenie migracji {#creating-migrations}

### createMigration {#createmigration}

Tworzy prostą migrację.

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

### Przykład {#example}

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

Tworzy migrację z metadanymi.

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

Definiuje zwięźle wiele migracji.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Przykład {#example-1}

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

## Przygotowanie {#setup}

### setupMigrations {#setupmigrations}

Tworzy tabelę pomocniczą `migrations` (klucz główny `name` + `executed_at`).
Operacja idempotentna — bezpieczna przy wielokrotnym uruchomieniu. Runner migracji wywołuje ją
automatycznie przed pierwszym dostępem do bazy danych, więc ręczne wywołanie jest potrzebne
tylko w niestandardowych narzędziach.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Runner migracji {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Tworzy runner migracji.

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

Przy włączonej opcji `advisoryLock` (ustawienie domyślne) współbieżne wywołania `up()` z kilku
instancji aplikacji są szeregowane za pomocą bazodanowej blokady doradczej (advisory lock);
runner, który nie zdoła uzyskać blokady w czasie `lockTimeoutMs`, rzuca wyjątek
`MigrationLockError`. Blokada jest pomijana podczas próbnego uruchomienia (dry run).

Blokowanie doradcze jest zaimplementowane dla **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) oraz **MSSQL** (`sp_getapplock` z parametrem
`@LockOwner = 'Session'`, dzięki czemu blokada utrzymuje się między poszczególnymi
instrukcjami runnera i jest zwalniana przez `sp_releaseapplock`). Uzyskanie i zwolnienie blokady
są przypięte do jednego połączenia z puli dla każdego dialektu — blokady doradcze mają zakres
sesyjny. W SQLite ta opcja jest operacją pustą (no-op) ze względu na architekturę z jednym zapisującym.

MSSQL mapuje kody wynikowe `sp_getapplock` w następujący sposób: `0`/`1` (przyznano, przyznano
po oczekiwaniu) oznaczają sukces; `-1` (przekroczenie limitu czasu `lockTimeoutMs`) rzuca
`MigrationLockError`; `-2` (anulowano), `-3` (ofiara zakleszczenia) oraz `-999`
(nieprawidłowe wywołanie) rzucają `DatabaseError` z podaniem kodu.

### Metody runnera {#runner-methods}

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

### Przykład {#example-2}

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

## Funkcje jednowierszowe {#one-liner-functions}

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

### Przykład {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Próbne uruchomienie (Dry Run) {#dry-run}

Podgląd migracji bez ich wykonywania:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## System wtyczek {#plugin-system}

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

### Wbudowane wtyczki {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Asynchroniczna fabryka, która oczekuje na zakończenie hooka `onInit` każdej wtyczki i zwraca
instancję `MigrationRunnerWithPlugins`.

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

Podklasa `MigrationRunner`, która nadpisuje metody `up()` i `down()`, aby wywoływać
hooki cyklu życia wtyczek (`beforeMigration`, `afterMigration`,
`onMigrationError`) wokół każdej migracji. Wszystkie pozostałe metody runnera są
dziedziczone bez zmian.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Użycie {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Obsługa błędów {#error-handling}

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

### Kody błędów {#error-codes}

`MigrationError.code` wykorzystuje zunifikowane kody z `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Błędy podstawowe {#core-errors}

Główny moduł pakietu ponownie eksportuje `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` oraz typ `KyseraLogger` z
`@kysera/core`. Oprócz `MigrationError` i `MigrationLockError` runner
rzuca również:

- `BadRequestError` — nieprawidłowe opcje runnera lub zduplikowane nazwy migracji
- `NotFoundError` — `upTo(targetName)` wskazuje migrację, która nie istnieje

## Dobre praktyki {#best-practices}

### 1. Nazywaj migracje sekwencyjnie {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Zawsze dołączaj migrację wycofującą (down) {#2-always-include-down-migration}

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

### 3. Najpierw używaj próbnego uruchomienia {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Testuj migracje {#4-test-migrations}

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
