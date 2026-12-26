---
title: "Міграції"
description: "Стратегії міграцій бази даних"
slug: "/uk/docs/guides/migrations"
locale: "uk"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Міграції {#migrations}

Найкращі практики для міграцій бази даних із Kysera.

## Контракт виконання та відновлення {#execution-and-recovery-contract}

Бібліотека та CLI використовують спільний рушій виконання. Коли `useTransactions: true`,
тіло міграції, рядок історії та контрольна сума фіксуються в одній транзакції.
Консультативне блокування PostgreSQL і сама міграція використовують **одне й те саме з'єднання**,
навіть за пулу розміром в одне з'єднання. Захоплення блокування передує налаштуванню та читанню плану очікуваних міграцій.
Виклики, що накладаються на одному й тому самому екземплярі раннера, відхиляються; окремі раннери
координуються через блокування бази даних.

У бібліотеці транзакції потрібно вмикати явно (для сумісності типове значення —
`false`). PostgreSQL і SQLite підтримують транзакційні зміни схеми. DDL у MySQL
може виконувати неявну фіксацію: параметр транзакції не зробить такі інструкції
безпечними для відкоту. Використовуйте розгортання за схемою expand/contract і перевірену процедуру відновлення.
Дивіться [контракт консультативних блокувань PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
та [неявні фіксації в MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite не має міжпроцесного консультативного блокування; конкурентні записи можуть завершуватися помилкою зайнятості (`busy`).
Ні раннер, ні його фреймворкові адаптери не повторюють наосліп невдалі тіла міграцій.
Зовнішні побічні ефекти, зокрема надсилання листів, не відкочуються разом із SQL.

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

`status()`, `inspect()` і пробні запуски не створюють таблиць і не приймають контрольні суми.
`down(0)` нічого не відкочує; від'ємні, дробові та нескінченні значення відхиляються.
`strictRollback` перевіряє весь план відкоту перед запуском будь-якої функції `down`.
`upTo` і `reset` використовують той самий життєвий цикл плагінів, що й `up` і `down`.

Надавайте стабільну `checksum` для кожної міграції, щоб перевіряти її вміст. CLI хешує
файли міграцій. Бібліотека навмисно не хешує `Function.toString()`:
замикання можуть змінюватися без зміни цього рядка, а інструменти збірки можуть змінювати
рядок без зміни поведінки. `inspect().unknownChecksums` означає, що цілісність
не вдалося встановити, а **не** те, що вихідний код було перевірено. `adoptChecksums()` —
це явне рішення про довіру; вона заповнює відсутні контрольні суми й ніколи не замінює
записане значення. `baseline(names)` фіксує перевірену наявну схему без
виконання DDL. Обидві операції захоплюють блокування міграцій та оновлюють історію атомарно.

Наявну історію можна перевикористати замість копіювання до другого журналу:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` зберігає дайджести в тій самій таблиці; `checksumTable` підтримує застарілу
допоміжну таблицю `name/checksum/recorded_at`. Використовуйте щось одне. Налаштований вбудований стовпець контрольної суми
додається під час підготовки до запису, якщо його немає. `orderColumn` суворіший: наявний
журнал уже повинен містити його; раннер ніколи не додає стовпець впорядкування мовчки.
Без нього в разі однакових часових міток використовується ключ міграції. Цілочислові журнали можуть
використовувати свій числовий порядок версій. Зберігайте ідентифікатор блокування поточного розгортання за допомогою
`advisoryLockKey`; текстові ідентифікатори PostgreSQL використовують `hashtext`, що забезпечує сумісність
із наявними блокуваннями застосунку.

`MigrationChecksumError` зупиняє виконання зміненої міграції в будь-якому напрямку.
`MigrationHookError` з `applied: true` означає, що SQL зафіксовано, але післядія (after-hook) завершилася з помилкою.
Помилка зняття блокування — це помилка, а не успішний запуск. У разі втрати
з'єднання або непевного підтвердження фіксації повторно підключіться й перевірте історію,
перш ніж виконувати дії з відновлення. Зберігайте першопричину з боку бази даних у робочих
логах; не застосовуйте міграцію повторно автоматично лише на підставі мережевої помилки.

Власник пулу PostgreSQL також повинен відстежувати асинхронні події `error` пулу/клієнта.
Самої обробки відхилених запитів недостатньо, щоб охопити всі збої з'єднання.
Тримайте надсилання діагностики окремо від успішності міграції: помилка сповіщення
не може перетворити зафіксовану зміну схеми на незастосовану міграцію.

## Створення міграцій {#creating-migrations}

### Використання CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Створення вручну {#manual-creation}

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

## Шаблони міграцій {#migration-patterns}

### Створення таблиць {#creating-tables}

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

### Додавання стовпців {#adding-columns}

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

### Зміна стовпців {#modifying-columns}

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

### Додавання індексів {#adding-indexes}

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

### Додавання зовнішніх ключів {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Запуск міграцій {#running-migrations}

### Використання API {#using-api}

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

### Конкурентні розгортання (консультативне блокування) {#concurrent-deployments-advisory-lock}

Два екземпляри застосунку, що запускають міграції одночасно, побачили б один і той самий список очікуваних
міграцій і виконали б кожну двічі. Починаючи з v0.9, раннер серіалізує
конкурентні запуски за допомогою консультативного блокування бази даних (увімкнено типово):

- **PostgreSQL** — опитування `pg_try_advisory_lock` до вичерпання `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — без дії (однопотоковий запис за архітектурою)
- **MSSQL** — поки що не підтримується (без дії)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Якщо блокування не вдається захопити вчасно, `up()`/`down()` викидають
`MigrationLockError` — імовірно, інший раннер досі виконує міграцію.

### Використання CLI {#using-cli-1}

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

## Розширені можливості {#advanced}

### Визначення міграцій за допомогою хелперів {#defining-migrations-with-helpers}

`createMigration` і `createMigrationWithMeta` створюють об'єкти міграцій; `defineMigrations` перетворює літерал об'єкта на масив міграцій із метаданими:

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

### Часткові запуски та створення базової лінії {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Плагіни раннера {#runner-plugins}

`MigrationRunnerWithPlugins` викликає хуки життєвого циклу (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) навколо кожної міграції. У комплекті з пакетом постачаються два плагіни:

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

Власні плагіни реалізують інтерфейс `MigrationPlugin`:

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

## Безпечні міграції {#safe-migrations}

### Недеструктивні зміни {#non-destructive-changes}

Безпечні для виконання в продакшені без простою:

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

### Деструктивні зміни {#destructive-changes}

Потребують ретельного планування:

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

### Безпечні патерни для деструктивних змін {#safe-patterns-for-destructive-changes}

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

## Найкращі практики {#best-practices}

### 1. Одна зміна на міграцію {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Завжди додавайте зворотну міграцію (down) {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Використовуйте транзакції (коли це можливо) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Тестуйте міграції {#4-test-migrations}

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

### 5. Спочатку використовуйте пробний запуск (dry run) {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Робіть резервну копію перед міграціями в продакшені {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Атомарні пакети міграцій {#atomic-migration-batches}

Використовуйте `useTransactions: true, transactionMode: 'batch', stopOnError: true`, щоб фіксувати
всю операцію `up`, `upTo`, `down` або `reset` разом. Раннер захоплює
консультативне блокування, починає одну транзакцію в тому самому з'єднанні й фіксує всі
зміни схеми та історії перед звільненням блокування. Невдала міграція відкочує
весь пакет; хуки плагінів після міграції виконуються лише після фіксації. Помилка
after-хука все одно повідомляє `MigrationHookError` із `applied: true`.

Типовий режим `transactionMode: 'migration'` фіксує кожну міграцію окремо.
Пакетний режим забороняє MySQL (неявні фіксації DDL) і транзакцію, якою керує викликач;
він вимагає кореневого екземпляра Kysely та `stopOnError: true`. Пробні запуски залишаються доступними лише для читання.
Довгі пакети утримують блокування довше, тому обирайте цей режим лише тоді, коли атомарність
усього пакета є частиною контракту розгортання застосунку.

### Розв'язання схем у PostgreSQL {#postgresql-schema-resolution}

Адаптер історії розв'язує некваліфіковані імена журналів через `search_path` з'єднання,
включно з переходом до наступних схем. Задайте `schema` явно, коли
журнал має знаходитися у фіксованій схемі. Інспекція та записи розв'язують одне й те саме
відношення, щоб журнал орендаря не переплутався з публічним журналом.
