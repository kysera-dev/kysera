---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Справочник API плагина мягкого удаления"
slug: "/ru/docs/api/soft-delete"
locale: "ru"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Плагин мягкого удаления для Kysera — помечает записи как удалённые без их безвозвратного удаления из базы данных.

## Установка {#installation}

```bash
npm install @kysera/soft-delete
```

## Обзор {#overview}

| Метрика               | Значение                                           |
| --------------------- | -------------------------------------------------- |
| **Размер бандла**     | ~4 КБ (минифицированный)                           |
| **Зависимости**       | @kysera/core                                       |
| **Peer-зависимости**  | @kysera/executor, kysely >=0.29.0, zod (опционально) |

## Экспорты {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Отдельный экспорт"}
`SoftDeleteOptionsSchema` и `SoftDeleteOptionsSchemaType` **не** экспортируются из корня пакета. Импортируйте их из `@kysera/soft-delete/schema` — это позволяет оставить Zod опциональной зависимостью.
:::

## Архитектура {#architecture}

Плагин мягкого удаления использует **Unified Execution Layer** (`@kysera/executor`) для работы как с паттерном **Repository**, так и с паттерном **DAL**:

- **Интерфейс плагина**: реализует стандартный интерфейс `Plugin` из `@kysera/executor`
- **Перехват запросов**: использует хук `interceptQuery()` для фильтрации мягко удалённых записей в SELECT-запросах и сужения области строк в инструкциях UPDATE/DELETE
- **Расширения репозитория**: использует хук `extendRepository()` для добавления методов мягкого удаления в репозитории
- **Точечное отключение**: использует канал `withPluginMetadata()` из исполнителя, когда запросу необходимо видеть мягко удалённые строки, сохраняя все остальные плагины активными

### Как это работает {#how-it-works}

1. Исполнитель оборачивает Kysely в Proxy, который перехватывает вызовы `.selectFrom()`, `.updateTable()` и `.deleteFrom()`
2. При построении запроса вызывается `interceptQuery()` плагина
3. Плагин добавляет `WHERE deleted_at IS NULL` к построителю запросов — фильтруя результаты SELECT и сужая область строк UPDATE/DELETE
4. Отфильтрованный запрос выполняется
5. Это автоматически работает **как в паттерне Repository, так и в паттерне DAL**

## softDeletePlugin {#softdeleteplugin}

Создаёт экземпляр плагина мягкого удаления.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Примеры конфигурации {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Паттерн Repository {#repository-pattern}

При использовании с `@kysera/repository` плагин расширяет репозитории дополнительными методами.

### Настройка с Repository {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### Интерфейс SoftDeleteMethods {#softdeletemethods-interface}

Репозитории расширяются следующими методами:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

Мягко удаляет запись, устанавливая временную метку `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Параметры:**

- `id` — первичный ключ записи

**Возвращает:** мягко удалённую запись с установленным полем `deleted_at`

**Исключения:** `NotFoundError`, если запись не существует

**Пример:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Восстанавливает мягко удалённую запись, очищая временную метку `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Параметры:**

- `id` — первичный ключ записи

**Возвращает:** восстановленную запись с `deleted_at`, установленным в null

**Исключения:**

- `NotFoundError`, если запись не существует
- `RecordNotDeletedError`, если запись существует, но не была мягко удалена
- `SoftDeleteError`, если запись исчезает в процессе восстановления (состояние гонки)

Все три класса ошибок экспортируются из `@kysera/core`.

**Пример:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Безвозвратно удаляет запись из базы данных (в обход мягкого удаления).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Параметры:**

- `id` — первичный ключ записи

**Пример:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Находит запись по ID, включая мягко удалённые записи.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Параметры:**

- `id` — первичный ключ записи

**Возвращает:** запись или `null`, если не найдена

**Пример:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Находит все записи, включая мягко удалённые.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Возвращает:** массив всех записей, включая мягко удалённые

**Пример:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Находит только мягко удалённые записи.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Возвращает:** массив только мягко удалённых записей

**Пример:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Мягко удаляет несколько записей одним запросом (пакетная операция).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Параметры:**

- `ids` — массив первичных ключей

**Возвращает:** массив мягко удалённых записей

**Примечание:** если некоторые ID не найдены, записывается предупреждение в журнал и возвращаются частичные результаты. Операция не выбрасывает исключение для отсутствующих записей — вызывающий код может проверить длину возвращённого массива, чтобы определить, какие записи отсутствовали.

**Пример:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Восстанавливает несколько мягко удалённых записей одним запросом (пакетная операция).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Параметры:**

- `ids` — массив первичных ключей

**Возвращает:** массив восстановленных записей

**Пример:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Безвозвратно удаляет несколько записей одним запросом (пакетная операция).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Параметры:**

- `ids` — массив первичных ключей

**Пример:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Паттерн DAL {#dal-pattern}

Плагин бесшовно работает с `@kysera/dal` через единый слой исполнения.

### Настройка с DAL {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Поддержка транзакций (DAL) {#transaction-support-dal}

Плагины автоматически передаются в транзакции:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Обход фильтров (DAL) {#bypassing-filters-dal}

Чтобы включить мягко удалённые строки в DAL-запросы, создайте производный исполнитель с областью метаданных через `withPluginMetadata()` — отключается только фильтр мягкого удаления, а все остальные плагины (RLS, временные метки и т. д.) остаются активными:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Избегайте getRawDb() в таких случаях"}
`getRawDb()` обходит **все** перехватчики плагинов, а не только мягкое удаление. При установленном плагине RLS он также отключает фильтрацию по тенанту — это приводит к утечке данных между тенантами. Используйте `withPluginMetadata()` для точечного отключения.
:::

## Паттерн CQRS-lite {#cqrs-lite-pattern}

Комбинируйте Repository (запись) и DAL (чтение) с общими плагинами:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Автоматическая фильтрация запросов {#automatic-query-filtering}

Плагин автоматически отфильтровывает мягко удалённые записи из SELECT-запросов:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Реализация перехвата запросов {#query-interception-implementation}

Плагин использует `interceptQuery()` из интерфейса плагина `@kysera/executor`:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Как это работает:**

1. `createExecutor` оборачивает Kysely в Proxy
2. При вызове `.selectFrom()`, `.updateTable()` или `.deleteFrom()` срабатывает хук `interceptQuery()` плагина
3. К построителю запросов применяется фильтр `WHERE deleted_at IS NULL` — он фильтрует результаты SELECT и сужает область строк UPDATE/DELETE
4. Изменённый запрос выполняется
5. Работает **как в паттерне Repository, так и в паттерне DAL** автоматически

## Паттерн переопределения методов {#method-override-pattern}

**ВАЖНО**: Само мягкое удаление использует паттерн **переопределения методов** (**Method Override**) — `DELETE` никогда не преобразуется скрытно:

- ✅ **SELECT-запросы** автоматически фильтруются для исключения мягко удалённых записей
- ✅ **Инструкции UPDATE/DELETE** сужаются условием `deleted_at IS NULL` (мягко удалённые строки недоступны для изменения)
- ❌ **Операции DELETE** НЕ преобразуются автоматически в мягкое удаление
- ✅ Явно используйте метод `softDelete()` вместо `delete()`
- ✅ Используйте метод `hardDelete()`, чтобы обойти мягкое удаление и выполнить настоящий DELETE

Такая архитектура выбрана намеренно ради простоты и явности поведения.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Поддержка транзакций {#transaction-support}

Операции мягкого удаления соблюдают свойства ACID и корректно работают с транзакциями.

### Транзакции в паттерне Repository {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### Транзакции в паттерне DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Паттерн каскадного мягкого удаления {#cascade-soft-delete-pattern}

Для связанных сущностей реализуйте каскадное мягкое удаление вручную:

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() — точечное отключение {#withpluginmetadata---scoped-opt-out}

Методы расширения, которым требуется доступ к мягко удалённым строкам (`restore()`, `findAllWithDeleted()`, `findDeleted()` и т. д.), создают производный исполнитель с метаданными через `withPluginMetadata()` из `@kysera/executor`. На эти метаданные реагирует только фильтр мягкого удаления; все остальные плагины остаются активными:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="Почему не getRawDb()?"}
Прежний обходной путь через `getRawDb()` отключал **все** плагины — в связке с RLS вызов `findAllWithDeleted()` приводил к утечке строк других тенантов. `getRawDb()` по-прежнему доступен для внутреннего кода, которому действительно не нужны плагины, но для точечного отключения следует использовать `withPluginMetadata()`.
:::

## Схема базы данных {#database-schema}

Убедитесь, что ваши таблицы содержат столбец `deleted_at`:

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

## Типы TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Второй параметр — тип вашего базового репозитория; результат объединяет его методы с `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Тип схемы базы данных {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Тип плагина {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Вопросы производительности {#performance-considerations}

### Пакетные операции {#batch-operations}

Пакетные операции используют эффективные одиночные запросы:

| Записей | Время в цикле | Пакетное время | Ускорение |
| ------- | ------------- | -------------- | --------- |
| 10      | 200 мс        | 15 мс          | 13x       |
| 100     | 2000 мс       | 20 мс          | 100x      |
| 1000    | 20000 мс      | 50 мс          | 400x      |

### Частичный индекс (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Производительность запросов {#query-performance}

Фильтр мягкого удаления добавляет минимальные накладные расходы:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Лучшие практики {#best-practices}

### 1. Используйте nullable-поле deleted_at {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Обрабатывайте каскадное удаление {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Очищайте старые записи {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Комбинируйте с другими плагинами {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Используйте явные методы {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Обработка ошибок {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Полные примеры {#complete-examples}

### Пример с паттерном Repository {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### Пример с паттерном DAL {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### Пример с CQRS-lite {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Смотрите также {#see-also}

- [Руководство по плагину мягкого удаления](/ru/docs/plugins/soft-delete)
- [@kysera/executor](/ru/docs/api/executor) — Unified Execution Layer
- [@kysera/repository](/ru/docs/api/repository) — паттерн Repository
- [@kysera/dal](/ru/docs/api/dal) — Data Access Layer
- [@kysera/audit](/ru/docs/api/audit) — журнал аудита
