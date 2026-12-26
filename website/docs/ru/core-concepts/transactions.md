---
title: "Транзакции"
description: "Комплексное управление транзакциями в Kysera"
slug: "/ru/docs/core-concepts/transactions"
locale: "ru"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Транзакции {#transactions}

Kysera предоставляет **три паттерна транзакций** для различных сценариев использования, построенных поверх базового уровня **@kysera/executor**. Это гарантирует автоматическую работу плагинов внутри транзакций за счёт согласованного распространения плагинов.

## Обзор паттернов транзакций {#transaction-patterns-overview}

| Паттерн | Пакет | Лучше всего подходит для | Точки сохранения | Плагины |
|---------|-------|--------------------------|------------------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Функциональных запросов, вложенных транзакций | ✅ Да | ✅ Да |
| **Repository ORM `transaction()`** | `@kysera/repository` | Нескольких репозиториев, сложных сценариев | ✅ Да (через DAL) | ✅ Да |
| **Base Repository `transaction()`** | `@kysera/repository` | Операций с одним репозиторием | ✅ Да (через DAL) | ✅ Да (через DAL) |

:::tip{title="Рекомендация"}
Для большинства сценариев используйте **паттерн 1** (DAL `withTransaction`) или **паттерн 2** (ORM `transaction()`). Они обеспечивают поддержку точек сохранения (savepoint), распространение плагинов и лучшую композируемость.
:::

## Паттерн 1: DAL `withTransaction` (рекомендуемый) {#pattern-1-dal-withtransaction-recommended}

**Основной API транзакций с поддержкой точек сохранения и распространением плагинов.**

### Когда использовать {#use-when}

- При работе с функциональными запросами DAL
- Когда нужны вложенные транзакции (автоматические точки сохранения)
- Когда в транзакциях необходимы фильтры плагинов
- Когда требуются максимальная гибкость и контроль

### Возможности {#features}

✅ Автоматическая обработка точек сохранения для вложенных вызовов
✅ Сохранение перехвата плагинами
✅ Работа с `KyseraExecutor`
✅ Управление уровнем изоляции
✅ Откат при ошибке с опциональным распространением

### Базовый пример {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Вложенные транзакции с точками сохранения {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### С уровнем изоляции {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Доступные уровни изоляции:**
- `read uncommitted`
- `read committed` (по умолчанию для большинства баз данных)
- `repeatable read`
- `serializable`

## Паттерн 2: Repository ORM `transaction()` (рекомендуется для паттерна Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**Высокоуровневый API транзакций для работы с несколькими репозиториями.**

### Когда использовать {#use-when-1}

- При использовании паттерна Repository (`createORM`)
- Когда нужно координировать несколько репозиториев
- Когда нужен чистый API репозиториев (без передачи executor)
- Когда нужны плагины совместно с репозиториями

### Возможности {#features-1}

✅ Внутри использует `withTransaction` (точки сохранения + плагины)
✅ Чистый API — без передачи executor
✅ Работает с репозиториями, расширенными плагинами
✅ Типобезопасное распространение контекста

### Пример {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Репозитории не присоединяются к транзакциям автоматически"}
Репозитории, созданные с помощью `orm.createRepository()`, остаются привязанными к базовому executor. Прямой вызов `userRepo.create()` внутри `orm.transaction()` выполнится **вне** транзакции — запись не откатится вместе с ней. Всегда перепривязывайте репозиторий с помощью `repo.withTransaction(trx)` внутри callback-функции; перепривязанный репозиторий сохраняет все плагины.
:::

### Паттерн CQRS-lite {#cqrs-lite-pattern}

Сочетайте Repository (записи) и DAL (сложные чтения) в одной транзакции:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Паттерн 3: Base Repository `transaction()` (простые сценарии с одним репозиторием) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**Удобный API транзакций для операций с одним репозиторием. Внутри делегирует выполнение функции `withTransaction` из DAL.**

### Когда использовать {#use-when-2}

- Операции с одним репозиторием
- Нужен простой и понятный API
- Требуется автоматическая поддержка точек сохранения и плагинов

### Возможности {#features-2}

✅ Поддержка точек сохранения (через делегирование в DAL)
✅ Распространение плагинов (через делегирование в DAL)
✅ Простой интерфейс с callback-функцией

:::info{title="Детали реализации"}
Начиная с версии v0.7.3, метод `BaseRepository.transaction()` внутри делегирует выполнение функции `withTransaction()` из `@kysera/dal`, обеспечивая полную поддержку точек сохранения и плагинов. Для обратной совместимости callback получает необработанный `Transaction<DB>`.
:::

### Пример {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Когда вместо этого использовать паттерн 1 или 2 {#when-to-use-pattern-12-instead}

Используйте паттерн 1 (DAL) или паттерн 2 (ORM), когда вам необходимо:

- Координировать несколько репозиториев в одной транзакции
- Иметь доступ к полному `DbContext` с метаданными
- Явно управлять уровнями изоляции

## Паттерн Executor {#the-executor-pattern}

Ключом к поддержке транзакций в Kysera является тип `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Это позволяет фабрикам репозиториев работать как с обычными экземплярами базы данных, так и с транзакциями:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Методы транзакций для репозиториев {#repository-transaction-methods}

### Метод 1: Наборы репозиториев {#method-1-repository-bundles}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Метод 2: Паттерн ContextAwareRepository {#method-2-contextawarerepository-pattern}

Самый чистый подход с использованием абстрактного класса `ContextAwareRepository`:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Преимущества:**
- Отсутствие параметра `executor` в каждом методе
- Типобезопасность: `withExecutor()` возвращает тот же тип
- Сохранение пользовательских свойств

## Вложенные транзакции и точки сохранения {#nested-transactions-and-savepoints}

### Автоматические точки сохранения (паттерны 1 и 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### Паттерн 3 также поддерживает точки сохранения {#pattern-3-also-supports-savepoints}

`transaction` делегирует выполнение функции `withTransaction` из DAL. Привяжите репозиторий к внешней транзакции перед вложением. Повторный вызов `transaction` на исходном репозитории откроет независимую транзакцию. При сбое вложенного вызова исключение пробрасывается наружу. Перехватывайте восстанавливаемую ошибку внутри внешнего callback только после успешного отката до точки сохранения.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Проверка точек сохранения {#savepoint-validation}

- Имена точек сохранения генерируются в виде `kysera_sp_<N>`, где `N` берётся из глобального для процесса монотонного счётчика в `@kysera/dal`, что гарантирует уникальность на всех уровнях вложенности по самой конструкции
- `@kysera/dal` проверяет, что счётчик является положительным целым числом перед формированием имени точки сохранения, и в противном случае выбрасывает информативную ошибку
- Ошибки отката логируются с полным контекстом для отладки

### Синтаксис точек сохранения для конкретных диалектов {#dialect-specific-savepoint-syntax}

Отличающийся синтаксис использует только MSSQL — PostgreSQL, MySQL и SQLite получают идентичные выражения:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera обрабатывает эти различия автоматически на основе диалекта.

## Поведение плагинов в транзакциях {#plugin-behavior-in-transactions}

### С `withTransaction` или ORM `transaction()` {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### С `transaction()` в Base Repository {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Аварийный выход из транзакции {#transaction-escape-hatch}

Иногда в транзакции требуется обойти перехват плагинами:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**Когда использовать `getRawDb()`:**
- Административные операции, которым нужно видеть все данные (включая мягко удалённые)
- Скрипты отладки и миграции данных
- Запросы аудита, которым необходима полная видимость данных

## Лучшие практики работы с транзакциями {#transaction-best-practices}

### 1. Делайте транзакции короткими {#1-keep-transactions-short}

Минимизируйте длительность транзакции во избежание конкуренции за блокировки:

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Не смешивайте executor-ы {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Обрабатывайте откаты явно {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. Выбирайте уровни изоляции осознанно {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Обрабатывайте вложенные ошибки явно {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Избегайте смешивания паттернов {#6-avoid-mixing-patterns}

Выбирайте один паттерн на область действия транзакции:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Управление контекстом транзакции {#transaction-context-management}

При использовании паттернов DAL или ORM контекст транзакции (`DbContext`) хранит executor базы данных и состояние транзакции:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Это позволяет вам:
- Передавать состояние транзакции через функциональные запросы DAL
- Сохранять перехват плагинами при вложенных вызовах

Структура является фиксированной и доступной только для чтения — `DbContext` не хранит пользовательские метаданные. Для опций плагинов на уровне отдельных запросов используйте `withPluginMetadata()` из `@kysera/executor`; для контекста пользователя/арендатора используйте контекст RLS (`rlsContext` из `@kysera/rls`).

## Обработка ошибок и откаты {#error-handling-and-rollbacks}

### Автоматический откат {#automatic-rollback}

Все паттерны транзакций автоматически выполняют откат при возникновении ошибок:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Частичный откат с точками сохранения {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Особенности различных диалектов {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Полная поддержка всех уровней изоляции
- Отличная поддержка точек сохранения
- Изоляция `SERIALIZABLE` использует SSI (Serializable Snapshot Isolation)
- Хорошо справляется с высокой конкурентностью

### MySQL {#mysql}

- Для транзакций требуется движок InnoDB
- `READ UNCOMMITTED` и `SERIALIZABLE` ведут себя иначе, чем в PostgreSQL
- Точки сохранения поддерживаются в InnoDB
- Движок MyISAM НЕ поддерживает транзакции

### SQLite {#sqlite}

- Ограниченная поддержка уровней изоляции (только `SERIALIZABLE` и `READ UNCOMMITTED`)
- Полная поддержка точек сохранения
- Модель с одним пишущим процессом (конкурентное чтение, эксклюзивная запись)
- Рассмотрите использование режима WAL для лучшей конкурентности

### MSSQL (SQL Server) {#mssql-sql-server}

- Полная поддержка транзакций со всеми уровнями изоляции
- Использует `SAVE TRANSACTION` вместо `SAVEPOINT`
- Поддерживает изоляцию снимков (snapshot isolation, аналогично MVCC в PostgreSQL)
- Отличная поддержка сложных вложенных транзакций

## Тестирование с транзакциями {#testing-with-transactions}

Используйте откат транзакций для быстрых и изолированных тестов:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Когда использовать каждый паттерн {#when-to-use-each-pattern}

### Используйте DAL `withTransaction`, если: {#use-dal-withtransaction-if}

✅ Вы в основном работаете с функциональными запросами
✅ Вам нужен контроль над вложенными транзакциями
✅ Требуется максимальная гибкость
✅ Вы строите собственные рабочие процессы с транзакциями

### Используйте ORM `transaction()`, если: {#use-orm-transaction-if}

✅ Вы активно используете паттерн Repository
✅ Координируете несколько репозиториев
✅ Хотите чистый высокоуровневый API
✅ Вам нужны плагины совместно с репозиториями

### Используйте Base Repository `transaction()`, если: {#use-base-repository-transaction-if}

✅ Работаете с одним репозиторием и простой операцией
✅ Хотите автоматическое распространение плагинов (внутри делегирует в DAL)
✅ Нужна поддержка точек сохранения (через делегирование в DAL)
✅ Выполняете изолированную, самодостаточную операцию

## Руководство по миграции {#migration-guide}

### Переход с паттерна Base Repository на паттерн DAL {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Это изменение добавляет:
- ✅ Поддержку точек сохранения для вложенных вызовов
- ✅ Распространение плагинов
- ✅ Согласованность с паттернами DAL и ORM

### Критические изменения {#breaking-change-considerations}

Изменение сигнатуры с `Transaction<DB>` на `DbContext<DB>` минимально:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Добавьте префикс `ctx.db.` к обращениям к транзакции — вот и всё!

## Дополнительные ресурсы {#additional-resources}

Подробные примеры реализации можно найти здесь:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Вложенные транзакции: `packages/testing/test/transaction.test.ts`

По вопросам или для обсуждений посетите [репозиторий Kysera на GitHub](https://github.com/kysera-dev/kysera).
