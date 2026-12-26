---
title: "М'яке видалення"
description: "Плагін м'якого видалення для Kysera"
slug: "/uk/docs/plugins/soft-delete"
locale: "uk"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Плагін м'якого видалення {#soft-delete-plugin}

Позначайте записи як видалені без їхнього остаточного вилучення з бази даних. Фільтрація м'якого видалення працює автоматично як для патерну **Repository**, так і для патерну **DAL** через уніфікований шар `@kysera/executor`.

## Встановлення {#installation}

```bash
npm install @kysera/soft-delete
```

## Швидкий старт {#quick-start}

### Патерн Repository {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### Патерн DAL {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Конфігурація {#configuration}

Усі параметри є необов'язковими та мають розумні значення за замовчуванням:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Приклади конфігурації {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Розширення репозиторію {#repository-extensions}

Плагін додає наведені нижче методи до репозиторіїв, створених за допомогою `@kysera/repository`:

### Операції з окремим записом {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Метод                 | Опис                                     | Повертає            | Винятки                                 |
| --------------------- | ---------------------------------------- | ------------------- | --------------------------------------- |
| `softDelete(id)`      | Встановлює deleted_at на поточний час (згенерована клієнтом мітка часу у форматі діалекту — не SQL `CURRENT_TIMESTAMP`) | М'яко видалений запис | `NotFoundError`, якщо запис не існує    |
| `restore(id)`         | Встановлює deleted_at у NULL             | Відновлений запис   | `NotFoundError`, якщо не знайдено; `RecordNotDeletedError`, якщо запис не видалено |
| `hardDelete(id)`      | Остаточно видаляє запис (справжній DELETE) | void              | Н/Д                                     |
| `findWithDeleted(id)` | Знаходить за ID, включно з м'яко видаленими | Запис або null   | Н/Д                                     |

### Пакетні операції {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Метод                 | Опис                                 | Повертає                      | Винятки                                     |
| --------------------- | ------------------------------------ | ----------------------------- | ------------------------------------------- |
| `softDeleteMany(ids)` | М'яко видаляє кілька записів         | Масив м'яко видалених записів | Виводить попередження, якщо якісь записи не знайдено (повертає часткові результати) |
| `restoreMany(ids)`    | Відновлює кілька записів             | Масив відновлених записів     | Н/Д                                         |
| `hardDeleteMany(ids)` | Остаточно видаляє кілька записів     | void                          | Н/Д                                         |

### Методи запитів {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Метод                  | Опис                                              | Повертає                     |
| ---------------------- | ------------------------------------------------- | ---------------------------- |
| `findAll()`            | Повертає лише активні записи (автоматична фільтрація) | Масив не видалених записів |
| `findById(id)`         | Повертає лише якщо не видалено (автоматична фільтрація) | Запис або null             |
| `findAllWithDeleted()` | Повертає всі записи, включно з м'яко видаленими   | Масив усіх записів           |
| `findDeleted()`        | Повертає лише м'яко видалені записи               | Масив видалених записів      |

## Автоматична фільтрація запитів {#automatic-query-filtering}

Запити SELECT автоматично виключають м'яко видалені записи як у патерні Repository, так і в патерні DAL:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Як це працює {#how-it-works}

Плагін використовує перехоплення запитів із `@kysera/executor`:

1. `createORM` або `createExecutor` обгортає Kysely у виконавець, що підтримує плагіни
2. Виконавець перехоплює виклики `.selectFrom()`, `.updateTable()` і `.deleteFrom()` за допомогою Proxy
3. Коли будується запит, для кожного плагіна викликається `interceptQuery()`
4. Плагін м'якого видалення додає `WHERE deleted_at IS NULL` до конструктора запитів — фільтруючи результати SELECT та обмежуючи область рядків для UPDATE/DELETE
5. Відфільтрований запит виконується

**Це працює автоматично як у патерні Repository, так і в патерні DAL.**

Посилання з псевдонімами обробляються коректно: для `selectFrom('users as u')` плагін отримує базову назву `users` (тож списки дозволів `tables`/`excludeTables` продовжують спрацьовувати) і кваліфікує фільтр цим псевдонімом (`WHERE u.deleted_at IS NULL`). Форма перехресного з'єднання через масив (`selectFrom(['users as u', 'posts'])`) застосовує фільтр по одному разу для кожного відповідного запису таблиці.

Узагальнені табличні вирази (CTE) також обробляються коректно: виконавець реєструє рядкові назви, передані до `with()` / `withRecursive()`, тому назва CTE ніколи не сприймається помилково за таблицю з м'яким видаленням — `selectFrom('active_users')` для CTE не отримує фільтра. *Тіло* CTE все одно будується через виконавець і фільтрується у звичайному режимі.

### Поведінка фільтрації {#filtering-behavior}

| Тип запиту | Фільтрується? | Примітки                             |
| ---------- | ------------- | ------------------------------------ |
| SELECT     | ✅ Так        | Автоматично додається `WHERE deleted_at IS NULL` |
| INSERT     | ❌ Ні         | На вставку записів не впливає        |
| UPDATE     | ✅ Так        | Звужується умовою `deleted_at IS NULL` — м'яко видалені рядки недоторканні |
| DELETE     | ✅ Так        | Звужується умовою `deleted_at IS NULL`; не перетворюється на м'яке видалення — використовуйте `softDelete()` |

**Важливо**: інструкції DELETE обмежуються активними рядками, але НЕ перетворюються автоматично на м'яке видалення. Це зроблено навмисно заради простоти та явності. Використовуйте метод `softDelete()` для виконання м'якого видалення.

## Приклади використання {#usage-examples}

### Приклади патерну Repository {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### Приклади патерну DAL {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Комбінований патерн (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Схема бази даних {#database-schema}

Переконайтеся, що у ваших таблицях є стовпець deleted_at:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Підтримка транзакцій {#transaction-support}

Прив'яжіть репозиторії до транзакції за допомогою `withTransaction(trx)` перед внесенням змін. Сам лише виклик `orm.createRepository` усе одно прив'язує репозиторій до зовнішнього виконавця.

### Патерн Repository {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### Патерн DAL {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Каскадне м'яке видалення {#cascade-soft-delete}

Для пов'язаних сутностей реалізуйте каскадне м'яке видалення вручну:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**Плагіни автоматично передаються в транзакції**, тому фільтрація м'якого видалення працює коректно в обох патернах.

## Перевизначення для окремого запиту {#per-query-override}

Ви можете вимкнути фільтр м'якого видалення для окремих запитів без вимкнення жодного іншого плагіна, створивши похідний виконавець із прив'язаними метаданими.

### Використання withPluginMetadata (рекомендовано) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

Канал метаданих є ізольованим: на нього реагують лише ті плагіни, які явно зчитують певний ключ. Плагін м'якого видалення пропускає свій фільтр, коли `metadata.includeDeleted === true`; плагіни безпеки, такі як RLS, навмисно ігнорують цей канал, тому таке вимкнення фільтра не може розширити видимість даних орендаря.

### Чому не getRawDb? {#why-not-getrawdb}

`getRawDb()` повертає необроблений екземпляр Kysely та обходить **усі** перехоплювачі плагінів — не лише м'яке видалення. За наявності встановленого плагіна RLS це перетворює нешкідливий запит «включити видалені рядки» на витік даних між орендарями. Залиште `getRawDb()` для справді вільних від плагінів внутрішніх операцій і використовуйте `withPluginMetadata` для локалізованого вимкнення фільтрів.

## Найкращі практики {#best-practices}

### 1. Проєктування схеми {#1-schema-design}

Завжди використовуйте стовпці `deleted_at`, що допускають значення NULL:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Індекси бази даних {#2-database-indexes}

Створюйте часткові індекси для активних записів (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Для MySQL та SQLite використовуйте звичайні індекси:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Періодичне очищення {#3-periodic-cleanup}

Остаточно видаляйте старі м'яко видалені записи, щоб запобігти розростанню таблиць:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Каскадні операції {#4-cascade-operations}

Реалізуйте каскадне м'яке видалення для пов'язаних сутностей:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Обмеження унікальності {#5-unique-constraints}

Щоб забезпечити один активний рядок на електронну адресу, видаліть будь-яке безумовне обмеження унікальності для `email` у межах перевіреної міграції. `UNIQUE (email, deleted_at)` допускає кілька активних рядків, оскільки `deleted_at` може бути NULL. Перед відновленням видаленого запису обробіть можливий конфлікт із новішим активним рядком.

PostgreSQL та SQLite підтримують частковий унікальний індекс.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Для MySQL проіндексуйте обчислюване значення, яке дорівнює `NULL` лише для видалених рядків. Збережіть довжину та кодування порівняння вихідного стовпця email. Цей приклад передбачає, що активні рядки мають непорожній email.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Валідація схеми (необов'язково) {#schema-validation-optional}

Плагін м'якого видалення опціонально підтримує валідацію конфігурації за допомогою схем Zod:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
Основний пакет `@kysera/soft-delete` працює без встановленого Zod. Імпортуйте з `/schema` лише тоді, коли вам потрібна валідація під час виконання.
:::

## Архітектура {#architecture}

Плагін м'якого видалення використовує уніфікований шар `@kysera/executor`:

### Інтерфейс плагіна {#plugin-interface}

Плагін реалізує стандартний інтерфейс `Plugin` із `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Як це працює {#how-it-works-1}

1. **Перехоплення запитів**: хук `interceptQuery()` додає `WHERE deleted_at IS NULL` до запитів SELECT і звужує область рядків для інструкцій UPDATE/DELETE
2. **Розширення репозиторію**: хук `extendRepository()` додає методи м'якого видалення (softDelete, restore тощо)
3. **Локалізоване вимкнення фільтра**: методи розширення, яким потрібен доступ до м'яко видалених рядків (`restore()`, `findDeleted()`, ...), використовують канал `withPluginMetadata` внутрішньо замість обходу всіх плагінів
4. **Підтримка різних патернів**: працює як із патерном Repository, так і з патерном DAL

Перевірка існування запису в `restore()` додатково зчитує дані через кеш рядків на рівні операції з `@kysera/core` (v0.10+): коли плагін аудиту обгортає той самий виклик, його отримання старих значень має ідентичну видимість, і перевірка повторно використовує цей SELECT замість виконання другого запиту. Коли плагін працює окремо, поведінка не змінюється.

У PostgreSQL та SQLite метод `softDelete()` об'єднує зворотне зчитування після оновлення в одну інструкцію `UPDATE ... RETURNING` (v0.10+); MySQL та MSSQL зберігають двоетапний шлях UPDATE + SELECT. Результати та помилки однакові для всіх діалектів.

### Патерн перевизначення методів {#method-override-pattern}

**ВАЖЛИВО**: саме м'яке видалення використовує патерн **перевизначення методів (Method Override)** — `DELETE` ніколи не перетворюється непомітно:

| Операція              | Поведінка                                           |
| --------------------- | --------------------------------------------------- |
| ✅ Запити SELECT      | Автоматично фільтруються (`WHERE deleted_at IS NULL`) |
| ✅ Інструкції UPDATE  | Звужуються умовою `deleted_at IS NULL` — м'яко видалені рядки недоторканні |
| ✅ Інструкції DELETE  | Звужуються умовою `deleted_at IS NULL`; НЕ перетворюються на м'яке видалення |
| ✅ Методи репозиторію | Розширені методами `softDelete()`, `restore()` тощо |
| ✅ Остаточне видалення| Використовуйте метод `hardDelete()` для справжнього DELETE |

**Такий підхід є навмисним заради простоти та явності.** Користувачі повинні явно викликати `softDelete()` замість `delete()`, щоб виконати м'яке видалення.

### Характеристики продуктивності {#performance-characteristics}

- **Накладні витрати SELECT**: мінімальні (додає одну умову WHERE)
- **Пакетні операції**: один запит для кількох записів
- **Підтримка індексів**: рекомендуються часткові індекси (PostgreSQL)
- **Підтримка транзакцій**: повна відповідність ACID
## Дивіться також {#see-also}

- [Огляд плагінів](/uk/docs/plugins/overview)
- [Посібник зі створення плагінів](/uk/docs/plugins/authoring-guide)
- [Довідник API @kysera/soft-delete](/uk/docs/api/soft-delete)
- [Довідник API @kysera/executor](/uk/docs/api/executor)
- [Довідник API @kysera/dal](/uk/docs/api/dal)
