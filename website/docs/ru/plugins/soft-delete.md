---
title: "Мягкое удаление"
description: "Плагин мягкого удаления для Kysera"
slug: "/ru/docs/plugins/soft-delete"
locale: "ru"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Плагин мягкого удаления {#soft-delete-plugin}

Помечает записи как удалённые без их безвозвратного удаления из базы данных. Фильтрация мягко удалённых записей работает автоматически как с паттерном **Repository**, так и с паттерном **DAL** через единый слой `@kysera/executor`.

## Установка {#installation}

```bash
npm install @kysera/soft-delete
```

## Быстрый старт {#quick-start}

### Паттерн Repository {#repository-pattern}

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

### Паттерн DAL {#dal-pattern}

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

## Конфигурация {#configuration}

Все параметры опциональны и имеют разумные значения по умолчанию:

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

### Примеры конфигурации {#configuration-examples}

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

## Расширения репозитория {#repository-extensions}

Плагин добавляет следующие методы в репозитории, созданные с помощью `@kysera/repository`:

### Операции с одной записью {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Метод                 | Описание                                                                                                                                      | Возвращает              | Исключения                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `softDelete(id)`      | Устанавливает в deleted_at текущее время (временная метка, сгенерированная на клиенте и отформатированная под диалект — не SQL `CURRENT_TIMESTAMP`) | Мягко удалённая запись  | `NotFoundError`, если запись не существует                                    |
| `restore(id)`         | Устанавливает для deleted_at значение NULL                                                                                                    | Восстановленная запись  | `NotFoundError`, если запись не найдена, `RecordNotDeletedError`, если не удалена |
| `hardDelete(id)`      | Безвозвратно удаляет запись (реальный DELETE)                                                                                                 | void                    | Н/Д                                                                           |
| `findWithDeleted(id)` | Ищет по ID, включая мягко удалённые записи                                                                                                    | Запись или null         | Н/Д                                                                           |

### Пакетные операции {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Метод                 | Описание                                  | Возвращает                      | Исключения                                                                           |
| --------------------- | ----------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------ |
| `softDeleteMany(ids)` | Мягко удаляет несколько записей           | Массив мягко удалённых записей  | Выводит предупреждение, если какие-либо записи не найдены (возвращает частичный результат) |
| `restoreMany(ids)`    | Восстанавливает несколько записей         | Массив восстановленных записей  | Н/Д                                                                                  |
| `hardDeleteMany(ids)` | Безвозвратно удаляет несколько записей    | void                            | Н/Д                                                                                  |

### Методы запросов {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Метод                  | Описание                                                            | Возвращает                   |
| ---------------------- | ------------------------------------------------------------------- | ---------------------------- |
| `findAll()`            | Возвращает только активные записи (автоматическая фильтрация)       | Массив неудалённых записей   |
| `findById(id)`         | Возвращает запись, только если она не удалена (автоматическая фильтрация) | Запись или null         |
| `findAllWithDeleted()` | Возвращает все записи, включая мягко удалённые                      | Массив всех записей          |
| `findDeleted()`        | Возвращает только мягко удалённые записи                            | Массив удалённых записей     |

## Автоматическая фильтрация запросов {#automatic-query-filtering}

Запросы SELECT автоматически исключают мягко удалённые записи как в паттерне Repository, так и в паттерне DAL:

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

### Принцип работы {#how-it-works}

Плагин использует перехват запросов из `@kysera/executor`:

1. `createORM` или `createExecutor` оборачивает Kysely в исполнитель (executor), поддерживающий плагины
2. Исполнитель перехватывает вызовы `.selectFrom()`, `.updateTable()` и `.deleteFrom()` с помощью Proxy
3. При построении запроса для каждого плагина вызывается `interceptQuery()`
4. Плагин мягкого удаления добавляет `WHERE deleted_at IS NULL` к построителю запросов — фильтруя результаты SELECT и сужая область затрагиваемых строк для UPDATE/DELETE
5. Отфильтрованный запрос выполняется

**Это работает автоматически как в паттерне Repository, так и в паттерне DAL.**

Ссылки с псевдонимами обрабатываются корректно: для `selectFrom('users as u')` плагин получает базовое имя `users` (поэтому списки `tables`/`excludeTables` продолжают срабатывать) и уточняет фильтр псевдонимом (`WHERE u.deleted_at IS NULL`). Форма перекрёстного соединения массивом (`selectFrom(['users as u', 'posts'])`) применяет фильтр по одному разу для каждого подходящего элемента таблицы.

Обобщённые табличные выражения (CTE) также обрабатываются корректно: исполнитель регистрирует строковые имена, переданные в `with()` / `withRecursive()`, поэтому имя CTE никогда не принимается за таблицу с мягким удалением — `selectFrom('active_users')` для CTE не получает фильтра. При этом *тело* CTE по-прежнему строится через исполнитель и фильтруется обычным образом.

### Поведение фильтрации {#filtering-behavior}

| Тип запроса | Фильтруется? | Примечания                                                                                       |
| ----------- | ------------ | ------------------------------------------------------------------------------------------------ |
| SELECT      | ✅ Да        | Автоматическое условие `WHERE deleted_at IS NULL`                                                |
| INSERT      | ❌ Нет       | Операции вставки не затрагиваются                                                                |
| UPDATE      | ✅ Да        | Ограничивается условием `deleted_at IS NULL` — мягко удалённые строки неприкосновенны            |
| DELETE      | ✅ Да        | Ограничивается условием `deleted_at IS NULL`; не преобразуется в мягкое удаление — используйте `softDelete()` |

**Важно**: Операции DELETE ограничиваются активными строками, но НЕ преобразуются автоматически в мягкое удаление. Это сделано намеренно ради простоты и явности поведения. Для выполнения мягкого удаления используйте метод `softDelete()`.

## Примеры использования {#usage-examples}

### Примеры для паттерна Repository {#repository-pattern-examples}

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

### Примеры для паттерна DAL {#dal-pattern-examples}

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

### Комбинированный паттерн (CQRS-lite) {#combined-pattern-cqrs-lite}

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

## Схема базы данных {#database-schema}

Убедитесь, что ваши таблицы содержат столбец deleted_at:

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

## Поддержка транзакций {#transaction-support}

Привяжите репозитории к транзакции с помощью `withTransaction(trx)` перед внесением изменений. Простой вызов `orm.createRepository` по-прежнему привязывает репозиторий к внешнему исполнителю.

### Паттерн Repository {#repository-pattern-1}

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

### Паттерн DAL {#dal-pattern-1}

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

### Каскадное мягкое удаление {#cascade-soft-delete}

Для связанных сущностей реализуйте каскадное мягкое удаление вручную:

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

**Плагины автоматически передаются в транзакции**, поэтому фильтрация мягкого удаления корректно работает в обоих паттернах.

## Переопределение на уровне запроса {#per-query-override}

Вы можете отключить фильтр мягкого удаления для конкретных запросов без отключения других плагинов, создав производный исполнитель с областью видимости метаданных.

### Использование withPluginMetadata (рекомендуется) {#using-withpluginmetadata-recommended}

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

Канал метаданных имеет ограниченную область действия: на него реагируют только те плагины, которые явно считывают определённый ключ. Плагин мягкого удаления пропускает свой фильтр, когда `metadata.includeDeleted === true`; плагины безопасности, такие как RLS, намеренно игнорируют этот канал, поэтому такое отключение не может расширить видимость данных арендатора (tenant).

### Почему не getRawDb? {#why-not-getrawdb}

`getRawDb()` возвращает исходный экземпляр Kysely и обходит **все** перехватчики плагинов, а не только мягкое удаление. При установленном плагине RLS это превращает безобидный запрос на включение удалённых строк в межарендаторную (cross-tenant) утечку данных. Оставьте `getRawDb()` для действительно свободной от плагинов внутренней логики, а для точечного отключения фильтрации используйте `withPluginMetadata`.

## Лучшие практики {#best-practices}

### 1. Проектирование схемы {#1-schema-design}

Всегда используйте столбцы `deleted_at`, допускающие значение NULL:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Индексы базы данных {#2-database-indexes}

Создавайте частичные индексы для активных записей (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Для MySQL и SQLite используйте обычные индексы:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Периодическая очистка {#3-periodic-cleanup}

Безвозвратно удаляйте старые мягко удалённые записи, чтобы предотвратить раздувание таблиц:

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

### 4. Каскадные операции {#4-cascade-operations}

Реализуйте каскадное мягкое удаление для связанных сущностей:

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

### 5. Уникальные ограничения {#5-unique-constraints}

Чтобы гарантировать наличие только одной активной строки на один email, удалите любое безусловное уникальное ограничение на `email` в рамках проверенной миграции. Ограничение `UNIQUE (email, deleted_at)` допускает наличие нескольких активных строк, поскольку `deleted_at` может принимать значение NULL. Перед восстановлением удалённой записи обработайте потенциальный конфликт с более новой активной строкой.

PostgreSQL и SQLite поддерживают частичный уникальный индекс.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

В MySQL проиндексируйте вычисляемое значение, которое равно `NULL` только для удалённых строк. Убедитесь, что длина и сопоставление (collation) соответствуют исходному столбцу email. В этом примере предполагается, что у активных строк поле email не равно NULL.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Валидация схемы (опционально) {#schema-validation-optional}

Плагин мягкого удаления опционально поддерживает валидацию конфигурации с помощью схемы Zod:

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
Основной пакет `@kysera/soft-delete` работает и без установленного Zod. Импортируйте из `/schema` только в том случае, если вам нужна валидация во время выполнения.
:::

## Архитектура {#architecture}

Плагин мягкого удаления использует единый слой `@kysera/executor`:

### Интерфейс плагина {#plugin-interface}

Плагин реализует стандартный интерфейс `Plugin` из `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Принцип работы {#how-it-works-1}

1. **Перехват запросов**: Хук `interceptQuery()` добавляет `WHERE deleted_at IS NULL` к запросам SELECT и сужает область затрагиваемых строк для инструкций UPDATE/DELETE
2. **Расширения репозитория**: Хук `extendRepository()` добавляет методы мягкого удаления (softDelete, restore и др.)
3. **Точечное отключение**: Методы расширения, которым необходим доступ к мягко удалённым строкам (`restore()`, `findDeleted()`, ...), внутренне используют канал `withPluginMetadata` вместо обхода всех плагинов
4. **Кросс-паттерновая поддержка**: Работает как с паттерном Repository, так и с паттерном DAL

Проверка существования записи в `restore()` дополнительно выполняется через пооперационный кэш строк `@kysera/core` (v0.10+): когда плагин аудита оборачивает тот же вызов, его выборка старых значений имеет идентичную область видимости, и проверка повторно использует этот SELECT вместо выполнения второго запроса. При изолированном запуске плагина поведение не меняется.

В PostgreSQL и SQLite метод `softDelete()` объединяет последующее чтение обновлённой записи в единую инструкцию `UPDATE ... RETURNING` (v0.10+); в MySQL и MSSQL сохраняется двухшаговый путь UPDATE + SELECT. Результаты и ошибки идентичны во всех диалектах.

### Паттерн переопределения методов {#method-override-pattern}

**ВАЖНО**: Само мягкое удаление использует паттерн **переопределения методов (Method Override)** — инструкция `DELETE` никогда не преобразуется незаметно:

| Операция               | Поведение                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| ✅ Запросы SELECT      | Автоматически фильтруются (`WHERE deleted_at IS NULL`)                                        |
| ✅ Инструкции UPDATE   | Ограничиваются условием `deleted_at IS NULL` — мягко удалённые строки неприкосновенны         |
| ✅ Инструкции DELETE   | Ограничиваются условием `deleted_at IS NULL`; НЕ преобразуются в мягкое удаление              |
| ✅ Методы репозитория  | Расширяются методами `softDelete()`, `restore()` и др.                                        |
| ✅ Жёсткое удаление    | Используйте метод `hardDelete()` для реального DELETE                                         |

**Такая архитектура выбрана намеренно ради простоты и явности.** Для выполнения мягкого удаления пользователи должны явно вызывать `softDelete()` вместо `delete()`.

### Характеристики производительности {#performance-characteristics}

- **Накладные расходы на SELECT**: Минимальные (добавляется одно условие WHERE)
- **Пакетные операции**: Один запрос для нескольких записей
- **Поддержка индексов**: Рекомендуются частичные индексы (PostgreSQL)
- **Поддержка транзакций**: Полное соответствие требованиям ACID
## Смотрите также {#see-also}

- [Обзор плагинов](/ru/docs/plugins/overview)
- [Руководство по созданию плагинов](/ru/docs/plugins/authoring-guide)
- [Справочник API @kysera/soft-delete](/ru/docs/api/soft-delete)
- [Справочник API @kysera/executor](/ru/docs/api/executor)
- [Справочник API @kysera/dal](/ru/docs/api/dal)
