---
title: "@kysera/migrations"
description: "Referencia de la API del sistema de migraciones"
slug: "/es/docs/api/migrations"
locale: "es"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Sistema de migraciones de bases de datos ligero y con seguridad de tipos.

## Instalación {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Descripción general {#overview}

**Dependencias:** @kysera/core
**Dependencias entre pares (Peer Dependencies):** kysely >=0.29.0 y zod ^4.3.6 — ambas obligatorias

Los esquemas de opciones de Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) se exportan
desde la raíz del paquete junto con sus tipos Input/Output y los helpers
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Los mismos esquemas
también están disponibles a través de la exportación de subruta `@kysera/migrations/schemas`
para herramientas que validan la configuración de migraciones.

## Historial e integridad {#history-and-integrity}

`createMigrationHistory(options)` configura el diario SQL. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` y `MigrationInspection` describen
el adaptador y el informe de integridad de solo lectura. El ejecutor expone `inspect()`,
`baseline(names)` y `adoptChecksums()` además de la ejecución y el estado.
`MigrationChecksumError` identifica contenido aplicado modificado; `MigrationHookError`
identifica un callback fallido tras el commit. Consulta el [contrato de ejecución y recuperación](/es/docs/guides/migrations#execution-and-recovery-contract)
para conocer las garantías transaccionales, los diarios heredados y la recuperación segura.

## Creación de migraciones {#creating-migrations}

### createMigration {#createmigration}

Crea una migración sencilla.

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

### Ejemplo {#example}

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

Crea una migración con metadatos.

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

Define múltiples migraciones de forma concisa.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Ejemplo {#example-1}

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

## Configuración {#setup}

### setupMigrations {#setupmigrations}

Crea la tabla de registro `migrations` (clave primaria `name` + `executed_at`).
Es idempotente: es seguro ejecutarla múltiples veces. El ejecutor de migraciones la llama
automáticamente antes de su primer acceso a la base de datos, por lo que llamarla manualmente
solo es necesario para herramientas personalizadas.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Ejecutor de migraciones {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Crea un ejecutor de migraciones.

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

Con `advisoryLock` habilitado (opción predeterminada), las ejecuciones concurrentes de `up()` desde varias
instancias de la aplicación se serializan mediante un bloqueo consultivo de base de datos; un
ejecutor que no pueda adquirir el bloqueo dentro de `lockTimeoutMs` lanza
`MigrationLockError`. El bloqueo se omite en las ejecuciones en seco.

El bloqueo consultivo está implementado para **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) y **MSSQL** (`sp_getapplock` con
`@LockOwner = 'Session'`, de modo que el bloqueo sobrevive entre las sentencias
individuales del ejecutor y se libera con `sp_releaseapplock`). La adquisición y liberación se
fijan a una única conexión del pool en cada dialecto, ya que los bloqueos consultivos tienen
ámbito de sesión. En SQLite la opción no realiza ninguna acción (escritor único por diseño).

MSSQL asigna los códigos de resultado de `sp_getapplock` de la siguiente manera: `0`/`1` (concedido, concedido
tras esperar) tienen éxito; `-1` (tiempo de espera agotado tras `lockTimeoutMs`) lanza
`MigrationLockError`; `-2` (cancelado), `-3` (víctima de interbloqueo) y `-999`
(llamada no válida) lanzan `DatabaseError` indicando el código.

### Métodos del ejecutor {#runner-methods}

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

### Ejemplo {#example-2}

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

## Funciones de una sola línea {#one-liner-functions}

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

### Ejemplo {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Ejecución en seco (Dry Run) {#dry-run}

Previsualiza las migraciones sin ejecutarlas:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Sistema de plugins {#plugin-system}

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

### Plugins integrados {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Fábrica asíncrona que espera al hook `onInit` de cada plugin y devuelve una
instancia de `MigrationRunnerWithPlugins`.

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

Subclase de `MigrationRunner` que sobrescribe `up()` y `down()` para invocar los
hooks del ciclo de vida de los plugins (`beforeMigration`, `afterMigration`,
`onMigrationError`) alrededor de cada migración. Todos los demás métodos del ejecutor se
heredan sin cambios.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Uso {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Manejo de errores {#error-handling}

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

### Códigos de error {#error-codes}

`MigrationError.code` utiliza los códigos unificados de `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Errores principales {#core-errors}

La raíz del paquete reexporta `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` y el tipo `KyseraLogger` desde
`@kysera/core`. Además de `MigrationError` y `MigrationLockError`, el ejecutor
lanza:

- `BadRequestError` — opciones del ejecutor no válidas o nombres de migración duplicados
- `NotFoundError` — `upTo(targetName)` indica una migración que no existe

## Buenas prácticas {#best-practices}

### 1. Nombra las migraciones secuencialmente {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Incluye siempre la migración down {#2-always-include-down-migration}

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

### 3. Usa primero la ejecución en seco {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Prueba las migraciones {#4-test-migrations}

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
