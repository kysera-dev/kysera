---
title: "@kysera/migrations"
description: "Referência da API do sistema de migrações"
slug: "/pt-br/docs/api/migrations"
locale: "pt-br"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Sistema de migrações de banco de dados leve e com segurança de tipos.

## Instalação {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Visão Geral {#overview}

**Dependências:** @kysera/core
**Dependências de Peer:** kysely >=0.29.0 e zod ^4.3.6 — ambas obrigatórias

Os schemas de opções do Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) são exportados
a partir da raiz do pacote junto com seus tipos de Input/Output e os helpers
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Os mesmos
schemas também estão disponíveis através da exportação de subcaminho `@kysera/migrations/schemas`
para ferramentas que validam configurações de migração.

## Histórico e integridade {#history-and-integrity}

`createMigrationHistory(options)` configura o diário SQL. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` e `MigrationInspection` descrevem
o adaptador e o relatório de integridade somente leitura. O executor expõe `inspect()`,
`baseline(names)` e `adoptChecksums()`, além da execução e do status.
`MigrationChecksumError` identifica conteúdo aplicado que foi alterado; `MigrationHookError`
identifica um callback que falhou após o commit. Consulte o [contrato de execução e recuperação](/pt-br/docs/guides/migrations#execution-and-recovery-contract)
para garantias de transação, diários legados e recuperação segura.

## Criando Migrações {#creating-migrations}

### createMigration {#createmigration}

Cria uma migração simples.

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

### Exemplo {#example}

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

Cria uma migração com metadados.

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

Define múltiplas migrações de forma concisa.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Exemplo {#example-1}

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

## Configuração Inicial {#setup}

### setupMigrations {#setupmigrations}

Cria a tabela de controle `migrations` (chave primária `name` + `executed_at`).
Idempotente — segura para executar múltiplas vezes. O executor de migrações a chama
automaticamente antes do primeiro acesso ao banco de dados, portanto chamá-la manualmente só é
necessário para ferramentas personalizadas.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Executor de Migrações {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Cria um executor de migrações.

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

Com `advisoryLock` habilitado (o padrão), execuções concorrentes de `up()` a partir de várias
instâncias da aplicação são serializadas por meio de um advisory lock no banco de dados; um
executor que não conseguir adquirir o bloqueio dentro de `lockTimeoutMs` lança
`MigrationLockError`. O bloqueio é ignorado em execuções de teste (dry runs).

O bloqueio consultivo (advisory locking) é implementado para **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) e **MSSQL** (`sp_getapplock` com
`@LockOwner = 'Session'`, para que o bloqueio permaneça ativo entre as instruções
individuais do executor e seja liberado com `sp_releaseapplock`). A aquisição e a liberação são
fixadas em uma única conexão do pool em todos os dialetos — advisory locks têm
escopo de sessão. No SQLite, a opção é uma operação nula (no-op), pois ele é single-writer por design.

O MSSQL mapeia os códigos de resultado de `sp_getapplock` da seguinte forma: `0`/`1` (concedido, concedido
após espera) obtêm sucesso; `-1` (tempo limite esgotado após `lockTimeoutMs`) lança
`MigrationLockError`; `-2` (cancelado), `-3` (vítima de deadlock) e `-999`
(chamada inválida) lançam `DatabaseError` informando o código.

### Métodos do Executor {#runner-methods}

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

### Exemplo {#example-2}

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

## Funções de Linha Única {#one-liner-functions}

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

### Exemplo {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Dry Run {#dry-run}

Pré-visualize as migrações sem executá-las:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Sistema de Plugins {#plugin-system}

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

### Plugins Integrados {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Fábrica assíncrona que aguarda o hook `onInit` de cada plugin e retorna uma
instância de `MigrationRunnerWithPlugins`.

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

Subclasse de `MigrationRunner` que sobrescreve `up()` e `down()` para invocar os
hooks de ciclo de vida do plugin (`beforeMigration`, `afterMigration`,
`onMigrationError`) ao redor de cada migração. Todos os outros métodos do executor são
herdados sem alterações.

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

## Tratamento de Erros {#error-handling}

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

### Códigos de Erro {#error-codes}

`MigrationError.code` usa os códigos unificados de `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Erros do Core {#core-errors}

A raiz do pacote reexporta `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` e o tipo `KyseraLogger` de
`@kysera/core`. Além de `MigrationError` e `MigrationLockError`, o executor
lança:

- `BadRequestError` — opções de executor inválidas ou nomes de migração duplicados
- `NotFoundError` — `upTo(targetName)` referencia uma migração que não existe

## Boas Práticas {#best-practices}

### 1. Nomeie as Migrações Sequencialmente {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Sempre Inclua a Migração Down {#2-always-include-down-migration}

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

### 3. Use Dry Run Primeiro {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Teste as Migrações {#4-test-migrations}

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
