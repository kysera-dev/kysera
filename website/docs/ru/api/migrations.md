---
title: "@kysera/migrations"
description: "Справочник API системы миграций"
slug: "/ru/docs/api/migrations"
locale: "ru"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Лёгкая, типобезопасная система миграций баз данных.

## Установка {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Обзор {#overview}

**Зависимости:** @kysera/core
**Peer-зависимости:** kysely >=0.29.0 и zod ^4.3.6 — требуются обе

Zod-схемы параметров (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) экспортируются
из корня пакета вместе с их типами Input/Output и вспомогательными функциями
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Те же схемы также
доступны через подпуть экспорта `@kysera/migrations/schemas` для инструментов,
проверяющих конфигурацию миграций.

## История и целостность {#history-and-integrity}

`createMigrationHistory(options)` настраивает SQL-журнал. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` и `MigrationInspection` описывают
адаптер и доступный только для чтения отчёт о целостности. Помимо выполнения и
статуса, исполнитель предоставляет методы `inspect()`, `baseline(names)` и
`adoptChecksums()`. `MigrationChecksumError` указывает на изменение содержимого
уже применённой миграции; `MigrationHookError` — на сбой коллбэка после коммита.
Гарантии транзакций, устаревшие журналы и безопасное восстановление описаны в
[контракте выполнения и восстановления](/ru/docs/guides/migrations#execution-and-recovery-contract).

## Создание миграций {#creating-migrations}

### createMigration {#createmigration}

Создание простой миграции.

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

### Пример {#example}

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

Создание миграции с метаданными.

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

Лаконичное определение нескольких миграций.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Пример {#example-1}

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

## Настройка {#setup}

### setupMigrations {#setupmigrations}

Создаёт служебную таблицу `migrations` (первичный ключ `name` + `executed_at`).
Идемпотентна — безопасна при повторном запуске. Исполнитель миграций вызывает её
автоматически перед первым обращением к базе данных, поэтому вызывать её
самостоятельно нужно только при разработке собственных инструментов.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Исполнитель миграций {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Создание исполнителя миграций.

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

Когда опция `advisoryLock` включена (по умолчанию), параллельные запуски `up()`
из нескольких экземпляров приложения сериализуются через рекомендательную
блокировку базы данных (advisory lock); исполнитель, не сумевший получить
блокировку в течение `lockTimeoutMs`, выбрасывает `MigrationLockError`. Для
пробных запусков (dry run) блокировка пропускается.

Рекомендательные блокировки реализованы для **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) и **MSSQL** (`sp_getapplock` с `@LockOwner = 'Session'`,
благодаря чему блокировка сохраняется между отдельными запросами исполнителя и
снимается через `sp_releaseapplock`). Получение и снятие блокировки привязаны к
одному соединению из пула для каждого диалекта — рекомендательные блокировки
действуют в рамках сессии. В SQLite эта опция не выполняет никаких действий
(один писатель по архитектуре).

Для MSSQL коды возврата `sp_getapplock` интерпретируются следующим образом:
`0`/`1` (выдана, выдана после ожидания) — успех; `-1` (таймаут по истечении
`lockTimeoutMs`) выбрасывает `MigrationLockError`; `-2` (отменена), `-3`
(жертва взаимной блокировки) и `-999` (некорректный вызов) выбрасывают
`DatabaseError` с указанием кода.

### Методы исполнителя {#runner-methods}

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

### Пример {#example-2}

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

## Однострочные функции {#one-liner-functions}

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

### Пример {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Пробный запуск {#dry-run}

Предварительный просмотр миграций без выполнения:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Система плагинов {#plugin-system}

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

### Встроенные плагины {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Асинхронная фабрика, которая ожидает выполнения хука `onInit` каждого плагина и
возвращает экземпляр `MigrationRunnerWithPlugins`.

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

Подкласс `MigrationRunner`, переопределяющий методы `up()` и `down()` для
вызова хуков жизненного цикла плагинов (`beforeMigration`, `afterMigration`,
`onMigrationError`) вокруг каждой миграции. Все остальные методы исполнителя
наследуются без изменений.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Использование {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Обработка ошибок {#error-handling}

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

### Коды ошибок {#error-codes}

`MigrationError.code` использует унифицированные коды из `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Базовые ошибки {#core-errors}

Корень пакета повторно экспортирует `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` и тип `KyseraLogger` из `@kysera/core`. Помимо
`MigrationError` и `MigrationLockError`, исполнитель выбрасывает:

- `BadRequestError` — некорректные параметры исполнителя или дублирующиеся имена миграций
- `NotFoundError` — `upTo(targetName)` указывает на несуществующую миграцию

## Рекомендации {#best-practices}

### 1. Используйте последовательные имена миграций {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Всегда добавляйте откат миграции {#2-always-include-down-migration}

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

### 3. Сначала выполняйте пробный запуск {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Тестируйте миграции {#4-test-migrations}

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
