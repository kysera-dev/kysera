---
title: "Repository и DAL"
description: "Выбор между паттерном Repository и функциональным DAL"
slug: "/ru/docs/guides/dal-vs-repository"
locale: "ru"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository и функциональный DAL {#repository-vs-functional-dal}

Kysera предлагает два подхода к работе с данными: **паттерн Repository** (`@kysera/repository`) и **функциональный DAL** (`@kysera/dal`). Это руководство поможет вам выбрать подходящий подход для вашего проекта.

## Краткое руководство по выбору {#quick-decision-guide}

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

## Сравнение архитектуры {#architecture-comparison}

### Паттерн Repository {#repository-pattern}

Паттерн Repository предоставляет **объектно-ориентированную** абстракцию доступа к данным поверх таблиц базы данных:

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

### Функциональный DAL {#functional-dal}

Функциональный DAL предоставляет **компонуемые функции запросов** с автоматическим выводом типов:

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

## Сравнение возможностей {#feature-comparison}

| Возможность                        | Repository                        | Функциональный DAL                |
| ---------------------------------- | --------------------------------- | --------------------------------- |
| **Парадигма**                      | Объектно-ориентированная          | Функциональная                    |
| **Уровень абстракции**             | Высокий (методы репозитория)      | Низкий (функции запросов)         |
| **Вывод типов**                    | Явные дженерики                   | Автоматический из запросов        |
| **Плагины-перехватчики запросов**  | ✅ Встроено                       | ✅ Встроено (через createExecutor) |
| **Плагины расширения репозиториев** | ✅ Встроено                       | ❌ Не поддерживается              |
| **Валидация**                      | Встроенная (Zod, Valibot и др.)   | Ручная                            |
| **API транзакций**                 | `repo.transaction()`              | `withTransaction()`               |
| **Размер бандла**                  | ~12 КБ                            | ~7 КБ                             |
| **Кривая обучения**                | Умеренная                         | Крутая                            |
| **Шаблонный код**                  | Больше                            | Меньше                            |
| **Tree-shaking**                   | Средний                           | Отличный                          |
| **Тестирование**                   | Моки репозиториев                 | Моки функций/контекста            |
| **Поддержка плагинов**             | Полная                            | Через createExecutor              |

## Глубокий разбор архитектуры {#architecture-deep-dive}

Чтобы понять, как плагины работают с обоими паттернами, необходимо рассмотреть внутреннюю архитектуру.

### Архитектура системы плагинов {#the-plugin-system-architecture}

Система плагинов Kysera включает два различных механизма:

1. **Перехватчики запросов** (`interceptQuery`) — модифицируют конструкторы запросов до их выполнения
2. **Расширения репозиториев** (`extendRepository`) — добавляют новые методы в репозитории

Оба паттерна поддерживают **перехватчики запросов** через `@kysera/executor`. Только Repository поддерживает **расширения репозиториев**.

### Модель перехвата плагинами {#plugin-interception-model}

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

### Как KyseraExecutor обеспечивает работу плагинов в DAL {#how-kyseraexecutor-enables-dal-plugins}

Функция `createQuery` принимает либо чистый Kysely, либо `KyseraExecutor`:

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

`toContext` распознаёт существующий `DbContext` по маркеру `DB_CONTEXT_SYMBOL` и передаёт его без изменений; всё остальное (чистый Kysely или `KyseraExecutor`) оборачивается с помощью `createContext`.

Когда вы передаёте `KyseraExecutor` в запрос DAL:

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

`KyseraExecutor` представляет собой **Proxy**, который перехватывает вызовы `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) и `mergeInto`, применяя все хуки плагинов `interceptQuery` перед возвратом конструктора запросов.

### Техническая разница {#the-technical-difference}

| Аспект                      | Repository                                | DAL с createExecutor            | DAL без createExecutor          |
| --------------------------- | ----------------------------------------- | ------------------------------- | ------------------------------- |
| **Построение запросов**     | Через методы репозитория                  | Прямые вызовы `ctx.db.xxx()`    | Прямые вызовы `ctx.db.xxx()`    |
| **Точка перехвата**         | Proxy в KyseraExecutor                    | Proxy в KyseraExecutor          | Отсутствует                     |
| **Перехватчики запросов**   | ✅ Поддерживается                         | ✅ Поддерживается               | ❌ Недоступно                   |
| **Расширения репозиториев** | ✅ Поддерживается                         | ❌ Недоступно                   | ❌ Недоступно                   |
| **Расширение методов**      | `extendRepository` оборачивает CRUD-методы | Н/П — нет методов для обёртывания | Н/П — нет методов для обёртывания |

## Система плагинов {#plugin-system}

### Архитектура плагинов {#plugin-architecture}

Плагины Kysera имеют два механизма интеграции:

1. **Перехватчики запросов** (`interceptQuery`) — работают как с Repository, так и с DAL (через `KyseraExecutor`)
2. **Расширения репозиториев** (`extendRepository`) — работают только с паттерном Repository

### Как работают плагины {#how-plugins-work}

Плагины определяются со следующим интерфейсом:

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

### Поведение плагинов в зависимости от паттерна {#plugin-behavior-by-pattern}

| Плагин                  | Repository                                             | DAL с KyseraExecutor                | DAL без KyseraExecutor                |
| ----------------------- | ------------------------------------------------------ | ----------------------------------- | ------------------------------------- |
| **@kysera/soft-delete** | Автофильтрация `deleted_at IS NULL` + методы расширения | Автофильтрация `deleted_at IS NULL` | Необходимо фильтровать вручную        |
| **@kysera/timestamps**  | Автоустановка `created_at`/`updated_at`                | Н/П (использует `extendRepository`) | Необходимо задавать вручную           |
| **@kysera/audit**       | Автологирование всех изменений + методы расширения     | Н/П (использует `extendRepository`) | Необходимо логировать вручную         |
| **@kysera/rls**         | Автофильтрация по тенанту, проверка доступа            | Автофильтрация по тенанту           | Контекст доступен, фильтрация вручную |

**Ключевой вывод:** плагины, использующие только `interceptQuery` (например, фильтрация soft-delete и RLS-фильтрация), работают в DAL при использовании `KyseraExecutor`. Плагины, которые опираются на `extendRepository` (например, метод `restoreFromAudit()` в audit или автоматическая установка временных меток в timestamps), работают только с Repository.

### Пример: Soft Delete {#example-soft-delete}

**Repository (автоматическая фильтрация + методы расширения):**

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

**DAL с createExecutor (только автоматическая фильтрация):**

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

**DAL без createExecutor (ручная фильтрация):**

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

## Совместимость с RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository с RLS {#repository-with-rls}

RLS без проблем работает с Repository (автоматическая фильтрация + валидация):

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

### DAL с RLS (через createExecutor) {#dal-with-rls-via-createexecutor}

Фильтрация RLS работает автоматически при использовании `createExecutor`:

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

### DAL без createExecutor (ручная фильтрация) {#dal-without-createexecutor-manual-filtering}

Без `createExecutor` контекст RLS доступен, но фильтрацию нужно выполнять вручную:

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

### Поддержка возможностей RLS {#rls-feature-support}

| Возможность RLS                 | Repository | DAL с createExecutor     | DAL без createExecutor |
| ------------------------------- | ---------- | ------------------------ | ---------------------- |
| `rlsContext.runAsync()`         | ✅ Да      | ✅ Да                    | ✅ Да                  |
| `rlsContext.getContextOrNull()` | ✅ Да      | ✅ Да                    | ✅ Да                  |
| `rlsContext.asSystemAsync()`    | ✅ Да      | ✅ Да                    | ✅ Да                  |
| Автофильтрация SELECT           | ✅ Да      | ✅ Да                    | ❌ Нет                 |
| Автовалидация мутаций           | ✅ Да      | ❌ Нет (метод расширения) | ❌ Нет                 |
| `repo.withoutRLS()`             | ✅ Да      | ❌ Нет (метод расширения) | ❌ Нет                 |
| `repo.canAccess()`              | ✅ Да      | ❌ Нет (метод расширения) | ❌ Нет                 |

## Работа с транзакциями {#transaction-handling}

Оба паттерна поддерживают транзакции, но имеют разные API:

### Транзакции в Repository {#repository-transactions}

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

### Транзакции в DAL {#dal-transactions}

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

## Совмещение обоих паттернов (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Вы можете использовать оба паттерна в одном приложении в рамках подхода **CQRS-lite** с помощью `orm.transaction()`:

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

:::tip{title="Паттерн CQRS-lite"}
Метод `orm.transaction()` создаёт `DbContext`, который работает как с Repository, так и с DAL. Оба паттерна используют одни и те же перехватчики плагинов, обеспечивая согласованное поведение. Repository дополнительно получает методы расширения от плагинов.
:::

:::warning{title="Репозитории не присоединяются к транзакциям автоматически"}
Репозитории, созданные с помощью `orm.createRepository()`, остаются привязанными к базовому исполнителю (executor). Прямой вызов `userRepo.create()` внутри `orm.transaction()` выполнится **вне** транзакции — изменения не откатятся вместе с ней. Всегда выполняйте повторную привязку через `repo.withTransaction(trx)` внутри колбэка; перепривязанный репозиторий сохраняет все плагины.
:::

## Когда использовать каждый из паттернов {#when-to-use-each-pattern}

### Используйте Repository, когда: {#use-repository-when}

- Вам нужны **методы расширения репозитория** (`restoreFromAudit()`, автоматические временные метки на уровне репозитория)
- Вам нужна **автоматическая валидация** (Zod, Valibot и др.) для всех операций
- Ваша команда предпочитает **ООП-паттерны**
- Вы хотите иметь **единообразный API** для всех таблиц
- Вы строите **традиционную слоистую архитектуру**
- Вам нужны как перехватчики запросов, так и методы расширения от плагинов

### Используйте DAL с createExecutor, когда: {#use-dal-with-createexecutor-when}

- Вам нужны **плагины-перехватчики запросов** (фильтрация soft-delete, RLS-фильтрация)
- Вам нужны **сложные кастомные запросы**, выходящие за рамки CRUD
- Вы предпочитаете паттерны **функционального программирования**
- Вы хотите получить **максимальный вывод типов** из запросов
- Критичен **размер бандла** (7 КБ против 12 КБ для Repository)
- Вы используете **Vertical Slice Architecture**
- Вы хотите размещать запросы **рядом с кодом фич**
- Вам не нужны методы расширения репозиториев

### Используйте DAL без createExecutor, когда: {#use-dal-without-createexecutor-when}

- Вам не нужны никакие плагины
- Вы хотите **минимальные накладные расходы** и прямой доступ к Kysely
- Вы реализуете простые CRUD-операции
- Функциональность плагинов можно реализовать вручную при необходимости

### Используйте оба паттерна, когда: {#use-both-when}

- Repository применяется для **операций записи** с полной поддержкой плагинов (создание, обновление, удаление)
- DAL применяется для **сложных операций чтения** (отчёты, аналитика, агрегации)
- Вы хотите использовать общие плагины через `createExecutor` в обоих паттернах
- Разные команды имеют разные предпочтения
- Вы поэтапно мигрируете с одного паттерна на другой

## Руководство по миграции {#migration-guide}

### С Repository на DAL {#from-repository-to-dal}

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

### С DAL на Repository {#from-dal-to-repository}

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
## Лучшие практики {#best-practices}

### Для Repository {#for-repository}

1. **Держите репозитории тонкими** — только доступ к данным, без бизнес-логики
2. **Используйте паттерн фабрики** для внедрения зависимостей
3. **Определяйте чёткие схемы** для операций создания и обновления
4. **Не упорядочивайте плагины вручную** — порядок выполнения определяется свойством `priority` плагина (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), а не порядком элементов в массиве

### Для DAL {#for-dal}

1. **Создавайте переиспользуемые функции запросов** для типовых операций
2. **Используйте утилиты композиции** (`compose`, `parallel`, `chain`)
3. **Создавайте вспомогательные функции middleware** для сквозной функциональности
4. **Используйте `createTransactionalQuery`** для операций, требующих транзакций

### Для обоих подходов {#for-both}

1. **Выберите один паттерн в качестве основного**, чтобы избежать путаницы
2. **Зафиксируйте ваш выбор** в файле README проекта
3. **Соблюдайте единообразие** в рамках каждого модуля или функциональности
4. **Проводите тщательное тестирование** — оба паттерна предполагают разные подходы к тестированию

## Смотрите также {#see-also}

- [Repository API](/ru/docs/api/repository) — справочник по паттерну Repository
- [DAL API](/ru/docs/api/dal) — справочник по функциональному DAL
- [Обзор плагинов](/ru/docs/plugins/overview) — архитектура системы плагинов
- [Плагин RLS](/ru/docs/plugins/rls) — безопасность на уровне строк (Row-Level Security)
- [Лучшие практики](/ru/docs/guides/best-practices) — паттерны для продакшена
