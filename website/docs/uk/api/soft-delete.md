---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Довідник API плагіна м'якого видалення"
slug: "/uk/docs/api/soft-delete"
locale: "uk"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Плагін м'якого видалення для Kysera — позначайте записи як видалені без остаточного вилучення з бази даних.

## Встановлення {#installation}

```bash
npm install @kysera/soft-delete
```

## Огляд {#overview}

| Показник              | Значення                                           |
| --------------------- | -------------------------------------------------- |
| **Розмір бандлу**     | ~4 KB (мініфікований)                              |
| **Залежності**        | @kysera/core                                       |
| **Peer-залежності**   | @kysera/executor, kysely >=0.29.0, zod (опційно)   |

## Експорти {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Окремий експорт"}
`SoftDeleteOptionsSchema` та `SoftDeleteOptionsSchemaType` **не** експортуються з кореня пакета. Імпортуйте їх із `@kysera/soft-delete/schema` — це дає змогу залишати Zod опційною залежністю.
:::

## Архітектура {#architecture}

Плагін м'якого видалення використовує **Unified Execution Layer** (`@kysera/executor`) для роботи з обома патернами — **Repository** та **DAL**:

- **Інтерфейс плагіна**: реалізує стандартний інтерфейс `Plugin` із `@kysera/executor`
- **Перехоплення запитів**: використовує хук `interceptQuery()` для фільтрації м'яко видалених записів із SELECT-запитів і звуження області рядків в інструкціях UPDATE/DELETE
- **Розширення репозиторіїв**: використовує хук `extendRepository()` для додавання методів м'якого видалення до репозиторіїв
- **Точкове вимкнення**: використовує канал `withPluginMetadata()` з executor, коли запит має бачити м'яко видалені рядки, залишаючи всі інші плагіни активними

### Як це працює {#how-it-works}

1. Executor обгортає Kysely у Proxy, який перехоплює виклики `.selectFrom()`, `.updateTable()` і `.deleteFrom()`
2. Під час побудови запиту викликається метод плагіна `interceptQuery()`
3. Плагін додає `WHERE deleted_at IS NULL` до конструктора запитів — фільтруючи результати SELECT і звужуючи область рядків для UPDATE/DELETE
4. Відфільтрований запит виконується
5. Це працює автоматично в **обох патернах — Repository і DAL**

## softDeletePlugin {#softdeleteplugin}

Створює екземпляр плагіна м'якого видалення.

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

### Приклади конфігурації {#configuration-examples}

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

## Патерн Repository {#repository-pattern}

Під час використання з `@kysera/repository` плагін розширює репозиторії додатковими методами.

### Налаштування з Repository {#setup-with-repository}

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

### Інтерфейс SoftDeleteMethods {#softdeletemethods-interface}

Репозиторії розширюються такими методами:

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

М'яко видаляє запис, встановлюючи мітку часу `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Параметри:**

- `id` — первинний ключ запису

**Повертає:** м'яко видалений запис із встановленим значенням `deleted_at`

**Викидає:** `NotFoundError`, якщо запис не існує

**Приклад:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Відновлює м'яко видалений запис, очищаючи мітку часу `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Параметри:**

- `id` — первинний ключ запису

**Повертає:** відновлений запис зі значенням `deleted_at`, встановленим у null

**Викидає:**

- `NotFoundError`, якщо запис не існує
- `RecordNotDeletedError`, якщо запис існує, але не є м'яко видаленим
- `SoftDeleteError`, якщо запис зникає під час відновлення (стан гонитви)

Усі три класи помилок експортуються з `@kysera/core`.

**Приклад:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Остаточно видаляє запис із бази даних (в обхід м'якого видалення).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Параметри:**

- `id` — первинний ключ запису

**Приклад:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Знаходить запис за ID, включно з м'яко видаленими записами.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Параметри:**

- `id` — первинний ключ запису

**Повертає:** запис або `null`, якщо його не знайдено

**Приклад:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Знаходить усі записи, включно з м'яко видаленими.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Повертає:** масив усіх записів, включно з м'яко видаленими

**Приклад:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Знаходить лише м'яко видалені записи.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Повертає:** масив лише м'яко видалених записів

**Приклад:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

М'яко видаляє кілька записів одним запитом (пакетна операція).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Параметри:**

- `ids` — масив первинних ключів

**Повертає:** масив м'яко видалених записів

**Примітка:** Якщо деякі ID не знайдено, у журнал записується попередження та повертаються часткові результати. Операція не викидає виняток через відсутні записи — код виклику може перевірити довжину повернутого масиву, щоб виявити відсутні записи.

**Приклад:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Відновлює кілька м'яко видалених записів одним запитом (пакетна операція).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Параметри:**

- `ids` — масив первинних ключів

**Повертає:** масив відновлених записів

**Приклад:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Остаточно видаляє кілька записів одним запитом (пакетна операція).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Параметри:**

- `ids` — масив первинних ключів

**Приклад:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Патерн DAL {#dal-pattern}

Плагін безшовно працює з `@kysera/dal` через уніфікований шар виконання (executor).

### Налаштування з DAL {#setup-with-dal}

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

### Підтримка транзакцій (DAL) {#transaction-support-dal}

Плагіни автоматично передаються у транзакції:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Обхід фільтрів (DAL) {#bypassing-filters-dal}

Щоб включити м'яко видалені рядки в DAL-запити, отримайте executor з областю метаданих за допомогою `withPluginMetadata()` — вимикається лише фільтр м'якого видалення, а кожен інший плагін (RLS, часові мітки, ...) залишається активним:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Уникайте getRawDb() для цього"}
`getRawDb()` обходить **усі** перехоплювачі плагінів, а не лише м'яке видалення. Якщо встановлено плагін RLS, це також прибирає фільтрацію за тенантом — призводячи до витоку даних між тенантами. Використовуйте `withPluginMetadata()` для точкового вимкнення.
:::

## Патерн CQRS-lite {#cqrs-lite-pattern}

Поєднуйте Repository (запис) та DAL (читання) зі спільними плагінами:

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

## Автоматична фільтрація запитів {#automatic-query-filtering}

Плагін автоматично відфільтровує м'яко видалені записи із SELECT-запитів:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Реалізація перехоплення запитів {#query-interception-implementation}

Плагін використовує `interceptQuery()` з інтерфейсу `Plugin` пакета `@kysera/executor`:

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

**Як це працює:**

1. `createExecutor` обгортає Kysely у Proxy
2. Коли викликається `.selectFrom()`, `.updateTable()` або `.deleteFrom()`, спрацьовує хук плагіна `interceptQuery()`
3. До конструктора запитів застосовується фільтр `WHERE deleted_at IS NULL` — він фільтрує результати SELECT і звужує область рядків для UPDATE/DELETE
4. Змінений запит виконується
5. Автоматично працює в **обох патернах — Repository і DAL**

## Патерн перевизначення методів {#method-override-pattern}

**ВАЖЛИВО**: саме м'яке видалення використовує патерн **перевизначення методів** (**Method Override**) — `DELETE` ніколи не перетворюється неявно:

- ✅ **SELECT-запити** автоматично фільтруються для виключення м'яко видалених записів
- ✅ **Інструкції UPDATE/DELETE** звужуються умовою `deleted_at IS NULL` (м'яко видалені рядки недоторканні)
- ❌ **Операції DELETE** НЕ перетворюються автоматично на м'яке видалення
- ✅ Використовуйте метод `softDelete()` явно замість `delete()`
- ✅ Використовуйте метод `hardDelete()`, щоб обійти м'яке видалення та виконати справжній DELETE

Така архітектура обрана навмисно заради простоти та явності.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Підтримка транзакцій {#transaction-support}

Операції м'якого видалення дотримуються властивостей ACID і коректно працюють із транзакціями.

### Транзакції у патерні Repository {#repository-pattern-transactions}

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

### Транзакції у патерні DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Патерн каскадного м'якого видалення {#cascade-soft-delete-pattern}

Для пов'язаних сутностей реалізуйте каскадне м'яке видалення вручну:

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

## withPluginMetadata() — точкове вимкнення {#withpluginmetadata---scoped-opt-out}

Методи розширення, які повинні мати доступ до м'яко видалених рядків (`restore()`, `findAllWithDeleted()`, `findDeleted()`, ...), отримують executor з областю метаданих через `withPluginMetadata()` із `@kysera/executor`. На метадані реагує лише фільтр м'якого видалення; усі інші плагіни залишаються активними:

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

:::warning{title="Чому не getRawDb()?"}
Попередній обхід через `getRawDb()` вимикав **усі** плагіни — у поєднанні з RLS метод `findAllWithDeleted()` призводив до витоку рядків інших тенантів. `getRawDb()` залишається доступним для внутрішньої логіки, якій справді не потрібні плагіни, але для точкового вимкнення слід використовувати `withPluginMetadata()`.
:::

## Схема бази даних {#database-schema}

Переконайтеся, що ваші таблиці мають стовпець `deleted_at`:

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

## Типи TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Другий параметр — це тип вашого базового репозиторію; результат поєднує його методи з `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Тип схеми бази даних {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Тип плагіна {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Питання продуктивності {#performance-considerations}

### Пакетні операції {#batch-operations}

Пакетні операції використовують ефективні поодинокі запити:

| Записи | Час у циклі | Пакетний час | Прискорення |
| ------ | ----------- | ------------ | ----------- |
| 10     | 200ms       | 15ms         | 13x         |
| 100    | 2000ms      | 20ms         | 100x        |
| 1000   | 20000ms     | 50ms         | 400x        |

### Частковий індекс (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Продуктивність запитів {#query-performance}

Фільтр м'якого видалення додає мінімальні накладні витрати:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Найкращі практики {#best-practices}

### 1. Використовуйте nullable deleted_at {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Обробляйте каскадне видалення {#2-handle-cascade-delete}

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

### 3. Очищуйте старі записи {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Поєднуйте з іншими плагінами {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Використовуйте явні методи {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Обробка помилок {#error-handling}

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

## Повні приклади {#complete-examples}

### Приклад патерну Repository {#repository-pattern-example}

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

### Приклад патерну DAL {#dal-pattern-example}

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

### Приклад CQRS-lite {#cqrs-lite-example}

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

## Див. також {#see-also}

- [Посібник із плагіна м'якого видалення](/uk/docs/plugins/soft-delete)
- [@kysera/executor](/uk/docs/api/executor) — уніфікований шар виконання
- [@kysera/repository](/uk/docs/api/repository) — патерн Repository
- [@kysera/dal](/uk/docs/api/dal) — шар доступу до даних (DAL)
- [@kysera/audit](/uk/docs/api/audit) — журнал аудиту
