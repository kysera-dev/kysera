---
title: "Транзакції"
description: "Комплексне керування транзакціями в Kysera"
slug: "/uk/docs/core-concepts/transactions"
locale: "uk"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Транзакції {#transactions}

Kysera надає **три патерни транзакцій** для різних сценаріїв використання, побудовані поверх базового шару **@kysera/executor**. Це гарантує, що плагіни автоматично працюватимуть у транзакціях завдяки узгодженому поширенню плагінів.

## Огляд патернів транзакцій {#transaction-patterns-overview}

| Патерн | Пакет | Найкраще підходить для | Точки збереження | Плагіни |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Функціональні запити, вкладені транзакції | ✅ Так | ✅ Так |
| **Repository ORM `transaction()`** | `@kysera/repository` | Кілька репозиторіїв, складні сценарії | ✅ Так (через DAL) | ✅ Так |
| **Base Repository `transaction()`** | `@kysera/repository` | Операції з одним репозиторієм | ✅ Так (через DAL) | ✅ Так (через DAL) |

:::tip{title="Рекомендація"}
Використовуйте **патерн 1** (DAL `withTransaction`) або **патерн 2** (ORM `transaction()`) для більшості сценаріїв. Вони забезпечують підтримку точок збереження, поширення плагінів і кращу композованість.
:::

## Патерн 1: DAL `withTransaction` (рекомендовано) {#pattern-1-dal-withtransaction-recommended}

**Основний API транзакцій із підтримкою точок збереження та поширенням плагінів.**

### Коли використовувати {#use-when}

- Робота з функціональними запитами DAL
- Потрібні вкладені транзакції (автоматичні точки збереження)
- Потрібні фільтри плагінів у транзакціях
- Потрібні максимальна гнучкість і контроль

### Можливості {#features}

✅ Автоматичне керування точками збереження для вкладених викликів
✅ Збереження перехоплення плагінами
✅ Робота з `KyseraExecutor`
✅ Керування рівнем ізоляції
✅ Відкат у разі помилки з опційним поширенням

### Базовий приклад {#basic-example}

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

### Вкладені транзакції з точками збереження {#nested-transactions-with-savepoints}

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

### Із рівнем ізоляції {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Доступні рівні ізоляції:**
- `read uncommitted`
- `read committed` (типово для більшості баз даних)
- `repeatable read`
- `serializable`

## Патерн 2: Repository ORM `transaction()` (рекомендовано для патерну Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**Високорівневий API транзакцій для роботи з кількома репозиторіями.**

### Коли використовувати {#use-when-1}

- Використання патерну Repository (`createORM`)
- Потрібно координувати кілька репозиторіїв
- Потрібен чистий API репозиторіїв (без передачі executor)
- Потрібні плагіни разом із репозиторіями

### Можливості {#features-1}

✅ Всередині використовує `withTransaction` (точки збереження + плагіни)
✅ Чистий API — без передачі executor
✅ Працює з репозиторіями, розширеними плагінами
✅ Типобезпечне поширення контексту

### Приклад {#example}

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

:::warning{title="Репозиторії не приєднуються до транзакцій автоматично"}
Репозиторії, створені через `orm.createRepository()`, залишаються прив'язаними до базового executor. Безпосередній виклик `userRepo.create()` усередині `orm.transaction()` виконається **поза** транзакцією — запис не буде відкочено разом із нею. Завжди переприв'язуйте репозиторій через `repo.withTransaction(trx)` усередині callback; переприв'язаний репозиторій зберігає всі плагіни.
:::

### Патерн CQRS-lite {#cqrs-lite-pattern}

Поєднуйте Repository (запис) із DAL (складне читання) в межах однієї транзакції:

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

## Патерн 3: `transaction()` у Base Repository (прості випадки для одного репозиторію) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**Зручний API транзакцій для операцій з одним репозиторієм. Всередині делегує виконання до `withTransaction` із DAL.**

### Коли використовувати {#use-when-2}

- Операції з одним репозиторієм
- Потрібен простий і зрозумілий API
- Потрібна автоматична підтримка точок збереження та плагінів

### Можливості {#features-2}

✅ Підтримка точок збереження (через делегування в DAL)
✅ Поширення плагінів (через делегування в DAL)
✅ Простий інтерфейс із callback

:::info{title="Деталь реалізації"}
Починаючи з v0.7.3, `BaseRepository.transaction()` усередині делегує виклик до `withTransaction()` із `@kysera/dal`, забезпечуючи повну підтримку точок збереження та плагінів. Для зворотної сумісності callback отримує сирий `Transaction<DB>`.
:::

### Приклад {#example-1}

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

### Коли натомість використовувати патерн 1 або 2 {#when-to-use-pattern-12-instead}

Використовуйте патерн 1 (DAL) або патерн 2 (ORM), коли вам потрібно:

- Координувати кілька репозиторіїв в одній транзакції
- Отримувати доступ до повного `DbContext` із метаданими
- Явно керувати рівнями ізоляції

## Патерн Executor {#the-executor-pattern}

Ключем до підтримки транзакцій у Kysera є тип `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Це дозволяє фабрикам репозиторіїв працювати як зі звичайними екземплярами бази даних, так і з транзакціями:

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

## Методи транзакцій репозиторію {#repository-transaction-methods}

### Метод 1: Пакети репозиторіїв {#method-1-repository-bundles}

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

### Метод 2: Патерн ContextAwareRepository {#method-2-contextawarerepository-pattern}

Найчистіший підхід із використанням абстрактного класу `ContextAwareRepository`:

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

**Переваги:**
- Немає параметра `executor` у кожному методі
- Типобезпечність: `withExecutor()` повертає той самий тип
- Зберігаються власні властивості

## Вкладені транзакції та точки збереження {#nested-transactions-and-savepoints}

### Автоматичні точки збереження (патерни 1 і 2) {#automatic-savepoints-pattern-1--2}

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

### Патерн 3 також підтримує точки збереження {#pattern-3-also-supports-savepoints}

`transaction` делегує виконання до `withTransaction` із DAL. Прив'яжіть репозиторій до зовнішньої транзакції перед вкладенням. Повторний виклик `transaction` на початковому репозиторії відкриє незалежну транзакцію. Якщо вкладений виклик завершиться з помилкою, виняток поширюється далі. Перехоплюйте відновлювану помилку в зовнішньому callback лише після успішного відкату до точки збереження.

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

### Валідація точок збереження {#savepoint-validation}

- Імена точок збереження генеруються у форматі `kysera_sp_<N>`, де `N` походить із глобального для процесу монотонного лічильника в `@kysera/dal` — унікального на всіх рівнях вкладеності за конструкцією
- `@kysera/dal` перевіряє, що лічильник є додатним цілим числом перед формуванням імені точки збереження, інакше викидає описову помилку
- Помилки відкату логуються з повним контекстом для налагодження

### Синтаксис точок збереження для різних діалектів {#dialect-specific-savepoint-syntax}

Лише MSSQL використовує інший синтаксис — PostgreSQL, MySQL та SQLite отримують однакові інструкції:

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

Kysera обробляє ці відмінності автоматично залежно від діалекту.

## Поведінка плагінів у транзакціях {#plugin-behavior-in-transactions}

### Із `withTransaction` або `transaction()` в ORM {#with-withtransaction-or-orm-transaction}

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

### Із `transaction()` у Base Repository {#with-base-repository-transaction}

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

## Механізм обходу для транзакцій {#transaction-escape-hatch}

Іноді потрібно обійти перехоплення плагінами всередині транзакції:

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

**Коли використовувати `getRawDb()`:**
- Адміністративні операції, яким потрібно бачити всі дані (включно з м'яко видаленими)
- Скрипти налагодження та міграції даних
- Аудиторські запити, яким потрібна повна видимість даних

## Найкращі практики роботи з транзакціями {#transaction-best-practices}

### 1. Тримайте транзакції короткими {#1-keep-transactions-short}

Мінімізуйте тривалість транзакції, щоб уникнути конкуренції за блокування:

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

### 2. Не змішуйте виконавці {#2-dont-mix-executors}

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

### 3. Обробляйте відкати явно {#3-handle-rollbacks-explicitly}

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

### 4. Використовуйте рівні ізоляції доречно {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Обробляйте вкладені помилки явно {#5-handle-nested-errors-explicitly}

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

### 6. Уникайте змішування патернів {#6-avoid-mixing-patterns}

Обирайте один патерн для кожної області дії транзакції:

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

## Керування контекстом транзакції {#transaction-context-management}

Під час використання патернів DAL або ORM контекст транзакції (`DbContext`) містить виконавець бази даних та стан транзакції:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Це дає змогу:
- Передавати стан транзакції через функціональні запити DAL
- Підтримувати перехоплення плагінами у вкладених викликах

Структура є фіксованою та доступною лише для читання (`readonly`) — `DbContext` не містить довільних метаданих. Для опцій плагінів на рівні окремого запиту використовуйте `withPluginMetadata()` із `@kysera/executor`; для контексту користувача або орендаря (tenant) використовуйте контекст RLS (`rlsContext` із `@kysera/rls`).

## Обробка помилок і відкати {#error-handling-and-rollbacks}

### Автоматичний відкат {#automatic-rollback}

Усі патерни транзакцій автоматично виконують відкат у разі виникнення помилок:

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

### Частковий відкат за допомогою точок збереження {#partial-rollback-with-savepoints}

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

## Особливості окремих діалектів {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Повна підтримка всіх рівнів ізоляції
- Відмінна підтримка точок збереження
- Ізоляція `SERIALIZABLE` використовує SSI (Serializable Snapshot Isolation)
- Добре справляється з високою конкурентністю

### MySQL {#mysql}

- Для транзакцій потрібен рушій InnoDB
- `READ UNCOMMITTED` та `SERIALIZABLE` поводяться інакше, ніж у PostgreSQL
- Точки збереження підтримуються в InnoDB
- Рушій MyISAM НЕ підтримує транзакції

### SQLite {#sqlite}

- Обмежена підтримка рівнів ізоляції (лише `SERIALIZABLE` та `READ UNCOMMITTED`)
- Точки збереження підтримуються повністю
- Модель з одним записувачем (конкурентне читання, ексклюзивний запис)
- Розгляньте режим WAL для кращої конкурентності

### MSSQL (SQL Server) {#mssql-sql-server}

- Повна підтримка транзакцій з усіма рівнями ізоляції
- Використовує `SAVE TRANSACTION` замість `SAVEPOINT`
- Підтримує ізоляцію знімків (подібну до MVCC у PostgreSQL)
- Відмінна підтримка складних вкладених транзакцій

## Тестування з транзакціями {#testing-with-transactions}

Використовуйте відкат транзакцій для швидких, ізольованих тестів:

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

## Коли використовувати кожен патерн {#when-to-use-each-pattern}

### Використовуйте DAL `withTransaction`, якщо: {#use-dal-withtransaction-if}

✅ Працюєте переважно з функціональними запитами
✅ Потрібен контроль над вкладеними транзакціями
✅ Потрібна максимальна гнучкість
✅ Будуєте власні сценарії транзакцій

### Використовуйте ORM `transaction()`, якщо: {#use-orm-transaction-if}

✅ Активно використовуєте патерн Repository
✅ Координуєте кілька репозиторіїв
✅ Потрібен чистий, високорівневий API
✅ Потрібні плагіни разом із репозиторіями

### Використовуйте `transaction()` у Base Repository, якщо: {#use-base-repository-transaction-if}

✅ Один репозиторій, проста операція
✅ Потрібне автоматичне поширення плагінів (всередині делегує до DAL)
✅ Потрібна підтримка точок збереження (через делегування в DAL)
✅ Ізольована, самодостатня операція

## Посібник із міграції {#migration-guide}

### Перехід від патерну Base Repository до патерну DAL {#from-base-repository-pattern-to-dal-pattern}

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

Ця зміна додає:
- ✅ Підтримку точок збереження для вкладених викликів
- ✅ Поширення плагінів
- ✅ Узгодженість із патернами DAL/ORM

### Що варто врахувати щодо критичних змін {#breaking-change-considerations}

Зміна сигнатури з `Transaction<DB>` на `DbContext<DB>` мінімальна:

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

Додайте префікс `ctx.db.` до звернень до транзакції — і все!

## Додаткові ресурси {#additional-resources}

Докладні приклади реалізації дивіться тут:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Nested: `packages/testing/test/transaction.test.ts`

Із питаннями чи для обговорення відвідайте [репозиторій Kysera на GitHub](https://github.com/kysera-dev/kysera).
