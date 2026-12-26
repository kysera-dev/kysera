---
title: "@kysera/migrations"
description: "Довідник API системи міграцій"
slug: "/uk/docs/api/migrations"
locale: "uk"
canonicalId: "api/migrations"
canonicalSha256: "546b4194c6368ae0"
---

# @kysera/migrations {#kysera-migrations}

Легка та типобезпечна система міграцій баз даних.

## Встановлення {#installation}

```bash
npm install @kysera/migrations kysely zod
```

## Огляд {#overview}

**Залежності:** @kysera/core
**Рівноправні залежності (Peer Dependencies):** kysely >=0.29.0 та zod ^4.3.6 — обидві обов'язкові

Схеми параметрів Zod (`MigrationRunnerOptionsSchema`, `MigrationDefinitionSchema`,
`MigrationPluginOptionsSchema`, `MigrationPluginSchema`, `MigrationStatusSchema`,
`MigrationResultSchema`, `MigrationRunnerWithPluginsOptionsSchema`) експортуються
з кореня пакета разом з їхніми типами Input/Output та допоміжними функціями
`parseMigrationRunnerOptions` / `safeParseMigrationRunnerOptions` /
`parseMigrationDefinition` / `safeParseMigrationDefinition`. Ті самі схеми також
доступні через підшлях експорту `@kysera/migrations/schemas` для інструментів,
які валідують конфігурацію міграцій.

## Історія та цілісність {#history-and-integrity}

`createMigrationHistory(options)` налаштовує SQL-журнал. `MigrationHistory`,
`MigrationHistoryOptions`, `MigrationRecord` та `MigrationInspection` описують
адаптер і звіт про цілісність лише для читання. Виконавець надає методи
`inspect()`, `baseline(names)` та `adoptChecksums()` на додаток до виконання
й отримання статусу. `MigrationChecksumError` ідентифікує змінений вміст уже
застосованої міграції; `MigrationHookError` ідентифікує збій зворотного виклику
після фіксації (commit). Дивіться [контракт виконання та відновлення](/uk/docs/guides/migrations#execution-and-recovery-contract),
щоб дізнатися про гарантії транзакцій, застарілі журнали та безпечне відновлення.

## Створення міграцій {#creating-migrations}

### createMigration {#createmigration}

Створити просту міграцію.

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

### Приклад {#example}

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

Створити міграцію з метаданими.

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

Лаконічно визначити кілька міграцій.

<!-- doc-snippet: skip -->
```typescript
function defineMigrations(definitions: MigrationDefinitions): MigrationWithMeta[]

type MigrationDefinitions = Record<string, MigrationDefinition>
```

### Приклад {#example-1}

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

## Налаштування {#setup}

### setupMigrations {#setupmigrations}

Створити службову таблицю `migrations` (первинний ключ `name` + `executed_at`).
Ідемпотентна функція — безпечна для багаторазового запуску. Виконавець міграцій
викликає її автоматично перед першим зверненням до бази даних, тому
самостійний виклик потрібен лише для власних інструментів.

<!-- doc-snippet: skip -->
```typescript
async function setupMigrations(db: Kysely<unknown>): Promise<void>
```

## Виконавець міграцій {#migration-runner}

### createMigrationRunner {#createmigrationrunner}

Створити виконавця міграцій.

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

Коли увімкнено `advisoryLock` (типово), паралельні запуски `up()` з кількох
екземплярів застосунку серіалізуються через рекомендаційне блокування бази даних
(advisory lock); виконавець, який не зміг отримати блокування протягом
`lockTimeoutMs`, викидає `MigrationLockError`. Для пробних запусків (dry run)
блокування пропускається.

Рекомендаційне блокування реалізовано для **PostgreSQL** (`pg_try_advisory_lock`),
**MySQL** (`GET_LOCK`) та **MSSQL** (`sp_getapplock` із `@LockOwner = 'Session'`,
завдяки чому блокування зберігається між окремими запитами виконавця та
звільняється через `sp_releaseapplock`). Захоплення та звільнення блокування
прив'язані до одного з'єднання з пулу для кожного діалекту — рекомендаційні
блокування мають область дії сесії. У SQLite цей параметр не виконує жодних дій
(за своєю архітектурою запис виконує один клієнт).

MSSQL відображає коди результатів `sp_getapplock` так: `0`/`1` (надано, надано
після очікування) — успіх; `-1` (таймаут після `lockTimeoutMs`) викидає
`MigrationLockError`; `-2` (скасовано), `-3` (жертва взаємоблокування) та `-999`
(некоректний виклик) викидають `DatabaseError` із зазначенням коду.

### Методи виконавця {#runner-methods}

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

### Приклад {#example-2}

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

## Однорядкові функції {#one-liner-functions}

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

### Приклад {#example-3}

```typescript
// Quick usage
await runMigrations(db, migrations)
await rollbackMigrations(db, migrations, 1)
const status = await getMigrationStatus(db, migrations)
```

## Пробний запуск {#dry-run}

Попередній перегляд міграцій без їх виконання:

```typescript
const result = await runMigrations(db, migrations, { dryRun: true })
console.log('Would execute:', result.executed)
```

## Система плагінів {#plugin-system}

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

### Вбудовані плагіни {#built-in-plugins}

```typescript
// Logging plugin
const loggingPlugin = createLoggingPlugin(logger)

// Metrics plugin
const metricsPlugin = createMetricsPlugin()
```

### createMigrationRunnerWithPlugins {#createmigrationrunnerwithplugins}

Асинхронна фабрика, яка очікує на виконання хука `onInit` кожного плагіна та
повертає екземпляр `MigrationRunnerWithPlugins`.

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

Підклас `MigrationRunner`, який перевизначає `up()` та `down()`, щоб викликати
хуки життєвого циклу плагіна (`beforeMigration`, `afterMigration`,
`onMigrationError`) навколо кожної міграції. Усі інші методи виконавця
успадковуються без змін.

<!-- doc-snippet: skip -->
```typescript
class MigrationRunnerWithPlugins<DB = unknown> extends MigrationRunner<DB> {
  constructor(db: Kysely<DB>, migrations: Migration<DB>[], options?: MigrationRunnerWithPluginsOptions<DB>)

  // Returns a copy of the registered plugin list
  getPlugins(): MigrationPlugin<DB>[]
}
```

### Використання {#usage}

```typescript
import { createMigrationRunnerWithPlugins, createLoggingPlugin } from '@kysera/migrations'

const runner = await createMigrationRunnerWithPlugins(db, migrations, {
  plugins: [createLoggingPlugin()]
})

runner.getPlugins() // => [loggingPlugin]
```

## Обробка помилок {#error-handling}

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

### Коди помилок {#error-codes}

`MigrationError.code` використовує уніфіковані коди з `@kysera/core`:

```typescript
import { MigrationErrorCodes, type MigrationErrorCode } from '@kysera/migrations'

MigrationErrorCodes.UP_FAILED         // ErrorCodes.MIGRATION_UP_FAILED
MigrationErrorCodes.DOWN_FAILED       // ErrorCodes.MIGRATION_DOWN_FAILED
MigrationErrorCodes.VALIDATION_FAILED // ErrorCodes.MIGRATION_VALIDATION_FAILED
```

### Базові помилки {#core-errors}

Корінь пакета повторно експортує `DatabaseError`, `NotFoundError`,
`BadRequestError`, `silentLogger` та тип `KyseraLogger` із `@kysera/core`. Окрім
`MigrationError` та `MigrationLockError`, виконавець викидає:

- `BadRequestError` — некоректні параметри виконавця або дублікати назв міграцій
- `NotFoundError` — `upTo(targetName)` вказує на неіснуючу міграцію

## Найкращі практики {#best-practices}

### 1. Іменуйте міграції послідовно {#1-name-migrations-sequentially}

```
001_create_users.ts
002_create_posts.ts
003_add_email_to_users.ts
```

### 2. Завжди додавайте зворотну міграцію {#2-always-include-down-migration}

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

### 3. Спочатку використовуйте пробний запуск {#3-use-dry-run-first}

```typescript
// Preview changes with dry run runner
const dryRunner = createMigrationRunner(db, migrations, { dryRun: true })
await dryRunner.up()

// Then execute with normal runner
const runner = createMigrationRunner(db, migrations)
await runner.up()
```

### 4. Тестуйте міграції {#4-test-migrations}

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
