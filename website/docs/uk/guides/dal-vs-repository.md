---
title: "Repository проти DAL"
description: "Вибір між патерном Repository та функціональним DAL"
slug: "/uk/docs/guides/dal-vs-repository"
locale: "uk"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository проти функціонального DAL {#repository-vs-functional-dal}

Kysera пропонує два підходи до доступу до даних: **патерн Repository** (`@kysera/repository`) та **функціональний DAL** (`@kysera/dal`). Цей посібник допоможе вам вибрати правильний підхід для вашого проєкту.

## Швидкий посібник із вибору {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## Порівняння архітектур {#architecture-comparison}

### Патерн Repository {#repository-pattern}

Патерн Repository надає **об'єктно-орієнтовану** абстракцію доступу до даних над таблицями бази даних:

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

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### Функціональний DAL {#functional-dal}

Функціональний DAL надає **компоновані функції запитів** з автоматичним виведенням типів:

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## Порівняння можливостей {#feature-comparison}

| Можливість | Repository | Функціональний DAL |
| -------------------------------- | ----------------------------- | ------------------------------- |
| **Парадигма** | Об'єктно-орієнтована | Функціональна |
| **Рівень абстракції** | Високий (методи репозиторію) | Низький (функції запитів) |
| **Виведення типів** | Явні дженерики | Автоматичне із запитів |
| **Плагіни-перехоплювачі запитів** | ✅ Вбудовано | ✅ Вбудовано (через createExecutor) |
| **Плагіни розширення репозиторію** | ✅ Вбудовано | ❌ Не підтримується |
| **Валідація** | Вбудована (Zod, Valibot тощо) | Ручна |
| **API транзакцій** | `repo.transaction()` | `withTransaction()` |
| **Розмір бандлу** | ~12 КБ | ~7 КБ |
| **Крива навчання** | Помірна | Крута |
| **Шаблонний код** | Більше | Менше |
| **Tree-Shaking** | Середній | Відмінний |
| **Тестування** | Моки репозиторіїв | Моки функцій/контексту |
| **Підтримка плагінів** | Повна | Через createExecutor |

## Поглиблений огляд архітектури {#architecture-deep-dive}

Щоб зрозуміти, як плагіни працюють з обома патернами, потрібно розглянути внутрішню архітектуру.

### Архітектура системи плагінів {#the-plugin-system-architecture}

Система плагінів Kysera має два окремі механізми:

1. **Перехоплювачі запитів** (`interceptQuery`) — змінюють конструктори запитів перед виконанням
2. **Розширення репозиторію** (`extendRepository`) — додають нові методи до репозиторіїв

Обидва патерни підтримують **перехоплювачі запитів** через `@kysera/executor`. Лише Repository підтримує **розширення репозиторію**.

### Модель перехоплення плагінів {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### Як KyseraExecutor забезпечує роботу плагінів у DAL {#how-kyseraexecutor-enables-dal-plugins}

Функція `createQuery` приймає або чистий екземпляр Kysely, або `KyseraExecutor`:

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` розпізнає наявний `DbContext` за його маркером `DB_CONTEXT_SYMBOL` і передає його без змін; усе інше (чистий Kysely або `KyseraExecutor`) обгортається за допомогою `createContext`.

Коли ви передаєте `KyseraExecutor` у запит DAL:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

`KyseraExecutor` — це **Proxy**, який перехоплює виклики `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) та `mergeInto`, застосовуючи всі хуки `interceptQuery` плагінів перед поверненням конструктора запитів.

### Технічна різниця {#the-technical-difference}

| Аспект | Repository | DAL із createExecutor | DAL без createExecutor |
| ------------------------- | ------------------------------------- | --------------------------- | --------------------------- |
| **Побудова запитів** | Через методи репозиторію | Прямі виклики `ctx.db.xxx()` | Прямі виклики `ctx.db.xxx()` |
| **Точка перехоплення** | KyseraExecutor Proxy | KyseraExecutor Proxy | Немає |
| **Перехоплювачі запитів** | ✅ Підтримуються | ✅ Підтримуються | ❌ Недоступні |
| **Розширення репозиторію** | ✅ Підтримуються | ❌ Недоступні | ❌ Недоступні |
| **Розширення методів** | `extendRepository` обгортає CRUD-методи | Не застосовується — немає методів для обгортання | Не застосовується — немає методів для обгортання |

## Система плагінів {#plugin-system}

### Архітектура плагінів {#plugin-architecture}

Плагіни Kysera мають два механізми інтеграції:

1. **Перехоплювачі запитів** (`interceptQuery`) — працюють як з Repository, так і з DAL (через `KyseraExecutor`)
2. **Розширення репозиторію** (`extendRepository`) — працюють лише з патерном Repository

### Як працюють плагіни {#how-plugins-work}

Плагіни визначаються за допомогою такого інтерфейсу:

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Поведінка плагінів залежно від патерну {#plugin-behavior-by-pattern}

| Плагін | Repository | DAL із KyseraExecutor | DAL без KyseraExecutor |
| ----------------------- | ----------------------------------------------------- | --------------------------------- | --------------------------------- |
| **@kysera/soft-delete** | Автоматично фільтрує `deleted_at IS NULL` + методи розширення | Автоматично фільтрує `deleted_at IS NULL` | Потрібно фільтрувати вручну |
| **@kysera/timestamps** | Автоматично встановлює `created_at`/`updated_at` | Не застосовується (використовує `extendRepository`) | Потрібно встановлювати вручну |
| **@kysera/audit** | Автоматично журналює всі зміни + методи розширення | Не застосовується (використовує `extendRepository`) | Потрібно журналювати вручну |
| **@kysera/rls** | Автоматично фільтрує за тенантом, перевіряє доступ | Автоматично фільтрує за тенантом | Контекст доступний, фільтрація вручну |

**Ключова ідея:** Плагіни, які використовують лише `interceptQuery` (наприклад, фільтрація м'якого видалення та фільтрація RLS), працюють у DAL за умови використання `KyseraExecutor`. Плагіни, які покладаються на `extendRepository` (наприклад, метод `restoreFromAudit()` плагіна audit або автоматичне встановлення часових міток плагіна timestamps), працюють лише з Repository.

### Приклад: м'яке видалення {#example-soft-delete}

**Repository (автоматична фільтрація + методи розширення):**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**DAL із createExecutor (лише автоматична фільтрація):**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**DAL без createExecutor (ручна фільтрація):**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## Сумісність із RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository із RLS {#repository-with-rls}

RLS бездоганно працює з Repository (автоматична фільтрація + валідація):

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL із RLS (через createExecutor) {#dal-with-rls-via-createexecutor}

Фільтрація RLS працює автоматично з `createExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### DAL без createExecutor (ручна фільтрація) {#dal-without-createexecutor-manual-filtering}

Без `createExecutor` контекст RLS доступний, але фільтрація виконується вручну:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### Підтримка можливостей RLS {#rls-feature-support}

| Можливість RLS | Repository | DAL із createExecutor | DAL без createExecutor |
| ------------------------------- | ---------- | ------------------------ | -------------------------- |
| `rlsContext.runAsync()` | ✅ Так | ✅ Так | ✅ Так |
| `rlsContext.getContextOrNull()` | ✅ Так | ✅ Так | ✅ Так |
| `rlsContext.asSystemAsync()` | ✅ Так | ✅ Так | ✅ Так |
| Автоматична фільтрація SELECT | ✅ Так | ✅ Так | ❌ Ні |
| Автоматична валідація мутацій | ✅ Так | ❌ Ні (метод розширення) | ❌ Ні |
| `repo.withoutRLS()` | ✅ Так | ❌ Ні (метод розширення) | ❌ Ні |
| `repo.canAccess()` | ✅ Так | ❌ Ні (метод розширення) | ❌ Ні |

## Робота з транзакціями {#transaction-handling}

Обидва патерни підтримують транзакції, але мають різні API:

### Транзакції в Repository {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### Транзакції в DAL {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Поєднання обох патернів (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Ви можете використовувати обидва патерни в одному застосунку за допомогою патерну **CQRS-lite** через `orm.transaction()`:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Патерн CQRS-lite"}
Метод `orm.transaction()` створює `DbContext`, який працює як із патерном Repository, так і з патерном DAL. Обидва спільно використовують ті самі перехоплювачі плагінів, що гарантує узгоджену поведінку. Repository додатково отримує методи розширення від плагінів.
:::

:::warning{title="Репозиторії не приєднуються до транзакцій автоматично"}
Репозиторії, створені за допомогою `orm.createRepository()`, залишаються прив'язаними до базового виконавця (executor). Прямий виклик `userRepo.create()` всередині `orm.transaction()` виконається **поза** транзакцією — запис не буде відкочено разом із нею. Завжди переприв'язуйте репозиторій через `repo.withTransaction(trx)` всередині колбеку; переприв'язаний репозиторій зберігає всі плагіни.
:::

## Коли використовувати кожен патерн {#when-to-use-each-pattern}

### Використовуйте Repository, коли: {#use-repository-when}

- Вам потрібні **методи розширення репозиторію** (`restoreFromAudit()`, автоматичні часові мітки репозиторію)
- Вам потрібна **автоматична валідація** (Zod, Valibot тощо) для всіх операцій
- Ваша команда надає перевагу **ООП-патернам**
- Ви хочете мати **узгоджений API** для всіх таблиць
- Ви будуєте **традиційну шарову архітектуру**
- Вам потрібні як перехоплювачі запитів, ТАК і методи розширення від плагінів

### Використовуйте DAL із createExecutor, коли: {#use-dal-with-createexecutor-when}

- Вам потрібні **плагіни-перехоплювачі запитів** (фільтрація м'якого видалення, фільтрація RLS)
- Вам потрібні **складні, кастомні запити** поза межами CRUD
- Ви надаєте перевагу патернам **функціонального програмування**
- Ви хочете отримати **максимальне виведення типів** із запитів
- **Розмір бандлу** є критичним (7 КБ проти 12 КБ для репозиторію)
- Ви використовуєте **Vertical Slice Architecture**
- Ви хочете **розміщувати запити поруч** із кодом відповідної фічі
- Вам не потрібні методи розширення репозиторію

### Використовуйте DAL без createExecutor, коли: {#use-dal-without-createexecutor-when}

- Вам не потрібні жодні плагіни
- Ви хочете **мінімальні накладні витрати** та прямий доступ до Kysely
- Ви реалізуєте прості CRUD-операції
- Функціональність плагінів можна реалізувати вручну за потреби

### Використовуйте обидва патерни, коли: {#use-both-when}

- Repository — для **операцій запису** з повною підтримкою плагінів (створення, оновлення, видалення)
- DAL — для **складних операцій читання** (звіти, аналітика, агрегації)
- Ви хочете спільно використовувати плагіни через `createExecutor` в обох патернах
- Різні команди мають різні вподобання
- Ви поступово мігруєте з одного патерну на інший

## Посібник із міграції {#migration-guide}

### З Repository на DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### З DAL на Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## Найкращі практики {#best-practices}

### Для Repository {#for-repository}

1. **Тримайте репозиторії тонкими** - лише доступ до даних, без бізнес-логіки
2. **Використовуйте патерн фабрики** для впровадження залежностей
3. **Визначайте чіткі схеми** для операцій створення та оновлення
4. **Не впорядковуйте плагіни вручну** - порядок виконання визначається властивістю `priority` плагіна (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), а не порядком у масиві

### Для DAL {#for-dal}

1. **Створюйте повторно використовувані функції запитів** для типових операцій
2. **Використовуйте утиліти композиції** (`compose`, `parallel`, `chain`)
3. **Створюйте middleware-хелпери** для наскрізної функціональності
4. **Використовуйте `createTransactionalQuery`** для операцій, які потребують транзакцій

### Для обох підходів {#for-both}

1. **Оберіть один патерн як основний**, щоб уникнути плутанини
2. **Задокументуйте свій вибір** у README проєкту
3. **Дотримуйтеся послідовності** в межах кожного модуля або функціональності
4. **Ретельно тестуйте** - обидва патерни мають різні підходи до тестування

## Дивіться також {#see-also}

- [Repository API](/uk/docs/api/repository) - Довідник патерну Repository
- [DAL API](/uk/docs/api/dal) - Довідник функціонального DAL
- [Огляд плагінів](/uk/docs/plugins/overview) - Архітектура системи плагінів
- [Плагін RLS](/uk/docs/plugins/rls) - Безпека на рівні рядків (Row-Level Security)
- [Найкращі практики](/uk/docs/guides/best-practices) - Продакшн-патерни
