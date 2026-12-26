---
title: "Миграции"
description: "Стратегии миграций баз данных"
slug: "/ru/docs/guides/migrations"
locale: "ru"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Миграции {#migrations}

Лучшие практики работы с миграциями баз данных в Kysera.

## Контракт выполнения и восстановления {#execution-and-recovery-contract}

Библиотека и CLI используют единый движок выполнения. При `useTransactions: true`
тело миграции, запись в истории и контрольная сумма фиксируются в одной транзакции.
Консультативная блокировка PostgreSQL и сама миграция используют **одно и то же соединение**,
в том числе при пуле из одного соединения. Захват блокировки предшествует настройке и чтению плана ожидающих миграций.
Пересекающиеся вызовы на одном и том же экземпляре раннера отклоняются; отдельные раннеры
координируются через блокировку базы данных.

Явно включайте транзакции при использовании библиотеки (значение по умолчанию для обратной совместимости —
`false`). PostgreSQL и SQLite поддерживают транзакционные изменения схемы. В MySQL
DDL-операторы могут вызывать неявный коммит: опция транзакции не сделает такие инструкции
безопасными для отката. Используйте поэтапное развёртывание (expand/contract) и проверенную процедуру восстановления.
См. [контракт консультативных блокировок PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
и [неявные коммиты в MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite не имеет межпроцессной консультативной блокировки; параллельные процессы записи могут завершиться с ошибкой занятости (`SQLITE_BUSY`). Ни раннер, ни его адаптеры фреймворков не повторяют слепо выполнение упавших
миграций. Внешние побочные эффекты, включая отправку писем, не откатываются вместе с SQL.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()` и пробные запуски (dry run) не создают таблицы и не принимают контрольные суммы.
`down(0)` ничего не откатывает; отрицательные, дробные и нечисловые значения количества отклоняются.
`strictRollback` проверяет весь план отката перед запуском какой-либо функции `down`.
`upTo` и `reset` используют тот же жизненный цикл плагинов, что и `up` и `down`.

Указывайте стабильный `checksum` для каждой миграции для проверки её содержимого. CLI вычисляет хэш
файлов миграций. Библиотека намеренно не хэширует `Function.toString()`:
замыкания могут меняться без изменения этой строки, а инструменты сборки могут менять
строку без изменения поведения. `inspect().unknownChecksums` означает, что целостность
не удалось установить, а **не** то, что исходный код прошёл проверку. `adoptChecksums()` —
это явное решение о доверии; метод заполняет отсутствующие контрольные суммы и никогда не заменяет
уже записанное значение. `baseline(names)` регистрирует проверенную существующую схему без
выполнения DDL. Обе операции захватывают блокировку миграций и атомарно обновляют историю.

Существующую историю можно переиспользовать вместо копирования во второй журнал:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` хранит дайджесты непосредственно в строке; `checksumTable` поддерживает устаревшую
дополнительную таблицу `name/checksum/recorded_at`. Используйте один из этих вариантов. Настроенный встроенный столбец контрольной суммы
добавляется при настройке записи, если отсутствует. `orderColumn` строже: существующий
журнал уже должен содержать его; раннер никогда не добавляет столбец упорядочивания молча.
Без него при совпадении временных меток используется сортировка по ключу миграции. Целочисленные журналы могут
использовать свой числовой порядок версий. Сохраняйте идентификатор развёрнутой блокировки с помощью
`advisoryLockKey`; текстовые идентификаторы PostgreSQL используют `hashtext`, что обеспечивает совместимость
с существующими блокировками приложения.

`MigrationChecksumError` останавливает выполнение изменённой миграции в любом
направлении. `MigrationHookError` с `applied: true` означает, что SQL зафиксирован, а
хук после миграции завершился ошибкой. Ошибка снятия блокировки — это ошибка, а не успешный запуск. При потере
соединения или неопределённом подтверждении коммита переподключитесь и проверьте историю,
прежде чем предпринимать действия по восстановлению. Сохраняйте исходную причину со стороны базы данных в рабочих
логах; не применяйте миграцию повторно автоматически только из-за сетевой ошибки.

Владелец пула PostgreSQL также должен отслеживать асинхронные события `error` пула и клиента.
Обработки отклонённых запросов недостаточно для покрытия всех сбоев соединения.
Отделяйте отправку диагностики от успеха миграции: сбой уведомления
не может превратить зафиксированное изменение схемы в неприменённую миграцию.

## Создание миграций {#creating-migrations}

### Через CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Создание вручную {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Паттерны миграций {#migration-patterns}

### Создание таблиц {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### Добавление столбцов {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### Изменение столбцов {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### Добавление индексов {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### Добавление внешних ключей {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Запуск миграций {#running-migrations}

### Через API {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### Параллельные деплои (консультативная блокировка) {#concurrent-deployments-advisory-lock}

Два экземпляра приложения, выполняющих миграцию одновременно, увидели бы один и тот же список
ожидающих миграций и запустили каждую миграцию дважды. Начиная с v0.9 раннер сериализует
параллельные запуски с помощью консультативной блокировки базы данных (включена по умолчанию):

- **PostgreSQL** — опрос `pg_try_advisory_lock` до истечения `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — пустая операция (по дизайну один писатель)
- **MSSQL** — пока не поддерживается (пустая операция)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Если блокировку не удаётся получить вовремя, `up()`/`down()` выбрасывают
`MigrationLockError` — вероятно, другой раннер всё ещё выполняет миграцию.

### Через CLI {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## Продвинутое использование {#advanced}

### Определение миграций с помощью хелперов {#defining-migrations-with-helpers}

`createMigration` и `createMigrationWithMeta` создают объекты миграций; `defineMigrations` преобразует литерал объекта в массив миграций с метаданными:

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### Частичные запуски и бейзлайнинг {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Плагины раннера {#runner-plugins}

`MigrationRunnerWithPlugins` вызывает хуки жизненного цикла (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) вокруг каждой миграции. В состав пакета входят два плагина:

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

Пользовательские плагины реализуют интерфейс `MigrationPlugin`:

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## Безопасные миграции {#safe-migrations}

### Недеструктивные изменения {#non-destructive-changes}

Безопасны для выполнения в production без простоя:

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### Деструктивные изменения {#destructive-changes}

Требуют тщательного планирования:

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### Безопасные паттерны для деструктивных изменений {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## Лучшие практики {#best-practices}

### 1. Одно изменение на миграцию {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Всегда включайте откат (down-миграцию) {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Используйте транзакции (когда это возможно) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Тестируйте миграции {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. Сначала используйте пробный запуск (dry run) {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Делайте резервную копию перед миграциями в production {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Атомарные пакеты миграций {#atomic-migration-batches}

Используйте `useTransactions: true, transactionMode: 'batch', stopOnError: true`, чтобы зафиксировать
всю операцию `up`, `upTo`, `down` или `reset` целиком. Раннер захватывает
консультативную блокировку, открывает одну транзакцию на том же соединении и фиксирует все
изменения схемы и истории перед освобождением блокировки. Упавшая миграция откатывает
весь пакет; хуки плагинов после миграции выполняются только после коммита. Сбой
хука после миграции по-прежнему сообщает `MigrationHookError` с `applied: true`.

Режим по умолчанию `transactionMode: 'migration'` фиксирует каждую миграцию отдельно.
Пакетный режим не поддерживается для MySQL (неявные коммиты DDL) и транзакции, принадлежащей вызывающей стороне;
он требует корневой экземпляр Kysely и `stopOnError: true`. Пробные запуски остаются доступными только для чтения.
Длинные пакеты удерживают блокировки дольше, поэтому выбирайте этот режим только тогда, когда атомарность
всего пакета является частью контракта развёртывания приложения.

### Разрешение схем в PostgreSQL {#postgresql-schema-resolution}

Адаптер истории разрешает неквалифицированные имена журналов через `search_path` соединения,
включая откат к последующим схемам. Указывайте `schema` явно, когда
журнал должен находиться в фиксированной схеме. Инспекция и запись разрешают одну и ту же
таблицу (relation), поэтому журнал арендатора не перепутается с общим журналом в схеме `public`.
