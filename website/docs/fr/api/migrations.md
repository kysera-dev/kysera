---
title: "@kysera/migrations"
description: "Référence de l'API du système de migration"
slug: "/fr/docs/api/migrations"
locale: "fr"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Système de migration de base de données léger et sûr vis-à-vis des types.

## Installation {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Vue d'ensemble {#overview}

**Dépendances :** @kysera/core
**Dépendances paires :** kysely >=0.29.0 et zod ^4.3.6 — toutes deux requises

Les schémas d'options Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) sont exportés
depuis la racine du paquet avec leurs types Input/Output ainsi que les utilitaires
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Les mêmes schémas
sont également disponibles via l'export de sous-chemin `@kysera/migrations/schemas`
pour les outils qui valident la configuration des migrations.

## Historique et intégrité {#history-and-integrity}

`createMigrationHistory(options)` configure le journal SQL. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` et `MigrationInspection` décrivent
l'adaptateur et le rapport d'intégrité en lecture seule. L'exécuteur expose `inspect()`,
`baseline(names)` et `adoptChecksums()` en plus de l'exécution et du statut.
`MigrationChecksumError` signale un contenu déjà appliqué qui a été modifié ; `MigrationHookError`
signale un rappel ayant échoué après le commit. Consultez le [contrat d'exécution et de reprise](/fr/docs/guides/migrations#execution-and-recovery-contract)
pour les garanties transactionnelles, les journaux historiques et la reprise sécurisée.

## Création de migrations {#creating-migrations}

### createMigration {#createmigration}

Créer une migration simple.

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

### Exemple {#example}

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

Créer une migration avec des métadonnées.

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

Définir plusieurs migrations de manière concise.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Exemple {#example-1}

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

## Initialisation {#setup}

### setupMigrations {#setupmigrations}

Crée la table de suivi `migrations` (clé primaire `name` + `executed_at`).
Idempotente — elle peut être exécutée plusieurs fois sans danger. L'exécuteur de
migrations l'appelle automatiquement avant son premier accès à la base de données,
vous n'avez donc besoin de l'appeler vous-même que pour des outils personnalisés.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Exécuteur de migrations {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Créer un exécuteur de migrations.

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

Lorsque `advisoryLock` est activé (par défaut), les exécutions simultanées de `up()`
depuis plusieurs instances d'application sont sérialisées via un verrou consultatif
de base de données ; un exécuteur qui ne parvient pas à acquérir le verrou dans le
délai `lockTimeoutMs` lève une erreur `MigrationLockError`. Le verrou est ignoré
lors des exécutions à blanc (dry runs).

Le verrouillage consultatif est implémenté pour **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) et **MSSQL** (`sp_getapplock` avec `@LockOwner = 'Session'`,
afin que le verrou persiste entre les instructions individuelles de l'exécuteur et
soit libéré avec `sp_releaseapplock`). L'acquisition et la libération sont épinglées
sur une seule connexion du pool sur chaque dialecte — les verrous consultatifs ont
une portée liée à la session. Sur SQLite, l'option est sans effet (un seul rédacteur
par conception).

MSSQL mappe les codes de résultat de `sp_getapplock` comme suit : `0`/`1` (accordé,
accordé après attente) réussissent ; `-1` (expiration après `lockTimeoutMs`) lève
`MigrationLockError` ; `-2` (annulé), `-3` (victime d'interblocage) et `-999`
(appel invalide) lèvent `DatabaseError` en précisant le code.

### Méthodes de l'exécuteur {#runner-methods}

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

### Exemple {#example-2}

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

## Fonctions en une ligne {#one-liner-functions}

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

### Exemple {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Simulation (Dry Run) {#dry-run}

Prévisualiser les migrations sans les exécuter :

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Système de plugins {#plugin-system}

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

### Plugins intégrés {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Fabrique asynchrone qui attend le hook `onInit` de chaque plugin et retourne une
instance `MigrationRunnerWithPlugins`.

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

Sous-classe de `MigrationRunner` qui redéfinit `up()` et `down()` pour appeler les
hooks de cycle de vie des plugins (`beforeMigration`, `afterMigration`,
`onMigrationError`) autour de chaque migration. Toutes les autres méthodes de
l'exécuteur sont héritées sans modification.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Utilisation {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Gestion des erreurs {#error-handling}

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

### Codes d'erreur {#error-codes}

`MigrationError.code` utilise les codes unifiés provenant de `@kysera/core` :

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Erreurs principales {#core-errors}

La racine du paquet réexporte `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` et le type `KyseraLogger` depuis
`@kysera/core`. En plus de `MigrationError` et `MigrationLockError`, l'exécuteur
lève :

- `BadRequestError` — options d'exécuteur invalides ou noms de migration en double
- `NotFoundError` — `upTo(targetName)` désigne une migration qui n'existe pas

## Bonnes pratiques {#best-practices}

### 1. Nommer les migrations de manière séquentielle {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Toujours inclure une migration descendante {#2-always-include-down-migration}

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

### 3. Utiliser d'abord la simulation (dry run) {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Tester les migrations {#4-test-migrations}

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
