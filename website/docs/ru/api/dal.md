---
title: "@kysera/dal"
description: "Справочник API функционального уровня доступа к данным"
slug: "/ru/docs/api/dal"
locale: "ru"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Функциональный уровень доступа к данным (DAL) для Kysera — функции запросов, передача контекста, поддержка плагинов и утилиты композиции.

## Установка {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Обзор {#overview}

**Зависимости:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal` предоставляет функциональный подход к доступу к базе данных в качестве альтернативы традиционным паттернам репозиториев. Вместо классов и методов вы пишете **функции запросов**, которые легко компонуются, типобезопасны и просты в тестировании.

:::info
Передайте Kysera executor, чтобы использовать перехватчики запросов, такие как фильтры мягкого удаления и политики RLS. Внедрение временных меток и аудит-логирование являются расширениями репозитория. При прямой записи через DAL эти возможности необходимо обрабатывать отдельно.
:::

## Ключевые возможности {#key-features}

- **Функции запросов** — чистые функции вместо методов репозитория
- **Вывод типов** — типы возвращаемых значений выводятся из запросов автоматически
- **Передача контекста** — явный контекст базы данных (без контейнеров внедрения зависимостей)
- **Поддержка плагинов** — автоматический перехват запросов через интеграцию с `@kysera/executor`
- **Поддержка транзакций** — первоклассная работа с транзакциями и автоматическим распространением плагинов
- **Утилиты композиции** — объединение запросов с помощью `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Минимум зависимостей** — в рантайме только `@kysera/core` и `@kysera/executor` (peer: Kysely)
- **Полная типизация** — полноценная поддержка TypeScript со включённым strict-режимом

## Быстрый старт {#quick-start}

### Базовое использование (без плагинов) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### С плагинами (через KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Основные концепции {#core-concepts}

### Функции запросов {#query-functions}

Функции запросов — это строительные блоки функционального DAL. Они принимают контекст базы данных и аргументы и возвращают Promise с результатом:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Вывод типа возвращаемого значения:** TypeScript автоматически выводит тип возвращаемого значения из вашего запроса:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Контекст базы данных {#database-context}

`DbContext` оборачивает экземпляр Kysely, Transaction или KyseraExecutor, предоставляя метаданные о контексте выполнения:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Транзакции {#transactions}

`withTransaction()` сохраняет активную цепочку executor, метаданные плагинов и схему. Отключённый перехватчик остаётся отключённым. Передавайте контекст из колбэка в каждый запрос, относящийся к транзакции. При совместном использовании с репозиторием применяйте [перепривязку транзакции](/ru/docs/core-concepts/transactions).

Выполнение нескольких запросов атомарно внутри транзакции:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Распространение плагинов в транзакциях:** при использовании `KyseraExecutor` плагины автоматически передаются в контексты транзакций:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Утилиты композиции {#composition-utilities}

### compose {#compose}

Последовательная композиция двух запросов:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Цепочка из нескольких преобразований:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Конкурентное выполнение нескольких запросов:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Условное выполнение:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Преобразование массивов результатов:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Справочник API {#api-reference}

### Управление контекстом {#context-management}

#### createContext {#createcontext}

Создаёт контекст базы данных из любого экземпляра базы данных.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Параметры:**

- `db` — экземпляр базы данных (Kysely, Transaction, KyseraExecutor или KyseraTransaction)
- `options` — необязательный объект конфигурации или boolean (boolean сохраняется для обратной совместимости с `isTransaction`)

**Возвращает:** `DbContext<DB>` со следующими свойствами:

- `db` — экземпляр базы данных (обёрнутый в схему, если она указана)
- `isTransaction` — булево значение, указывающее, находится ли контекст внутри транзакции
- `schema` — схема PostgreSQL (если указана)

**Примечания:**

- Поддерживает как обычные экземпляры Kysely, так и KyseraExecutor с поддержкой плагинов
- При использовании KyseraExecutor плагины автоматически сохраняются в контексте
- Состояние транзакции определяется по свойству `isTransaction` у экземпляра базы данных
- Контекст иммутабелен — любые изменения возвращают новый контекст
- Если указана `schema`, экземпляр db оборачивается вызовом `.withSchema(schema)`

**Интеграция с @kysera/executor:**

Когда вы передаёте `KyseraExecutor` в `createContext()`, перехватчики плагинов этого executor автоматически становятся доступны всем запросам, использующим данный контекст. Это позволяет DAL-запросам получать преимущества автоматической фильтрации (мягкое удаление, RLS) без какой-либо дополнительной настройки.

**Пример:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Удобная функция для создания контекста, привязанного к схеме.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Параметры:**

- `db` — экземпляр базы данных или executor (не транзакция — для них используйте `createContext`)
- `schema` — имя схемы PostgreSQL, к которой привязываются все запросы

**Возвращает:** `DbContext<DB>` с применённой схемой

**Примечания:**

- Более простой API по сравнению с `createContext`, когда нужна только схема
- Не принимает `Transaction<DB>` или `KyseraTransaction<DB>` (только верхний уровень)
- Внутри вызывает `createContext(db, { schema })`

**Сценарии использования:**

1. **Мультитенантные приложения (паттерн schema-per-tenant):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Разделение доменов:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Выполняет функцию с контекстом базы данных.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Создаёт контекст без транзакции. Поддерживает экземпляры как Kysely, так и KyseraExecutor.

**Пример:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Проверяет, находится ли контекст внутри транзакции.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Пример:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Нормализует любой допустимый входной аргумент к `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Возвращает входное значение без изменений, если оно уже является `DbContext` (определяется через `isDbContext()`); в противном случае оборачивает его с помощью `createContext()`. Этот же нормализатор используется внутри встроенных утилит композиции (`compose`, `chain`, `parallel`, ...) — обращайтесь к нему при написании собственных комбинаторов, чтобы они одинаково принимали как контекст, так и обычный экземпляр базы данных:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Создание запросов {#query-creation}

#### createQuery {#createquery}

Создаёт типизированную функцию запроса.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Функции запросов — это основные строительные блоки функционального DAL. Они принимают контекст базы данных и аргументы и возвращают Promise. Тип результата автоматически выводится из запроса. Поддерживаются как обычные экземпляры Kysely, так и KyseraExecutor с поддержкой плагинов.

**Пример:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Создаёт функцию запроса, требующую наличия транзакции.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Выбрасывает ошибку при вызове вне контекста транзакции.

**Пример:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Выполняет функцию внутри транзакции.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Параметры:**

- `db` — экземпляр базы данных (Kysely или KyseraExecutor) либо существующий `DbContext` (передайте контекст, чтобы сохранить его схему и включить вложенные точки сохранения)
- `fn` — функция для выполнения в контексте транзакции
- `options` — необязательные параметры транзакции (уровень изоляции, логгер, обработка ошибок отката — см. ниже)

**Возвращает:** `Promise<T>` — результат выполнения функции

**Примечания:**

- Если база данных является `KyseraExecutor`, плагины автоматически распространяются в контекст транзакции с помощью `wrapTransaction()`
- Для обычных экземпляров Kysely создаёт стандартную транзакцию Kysely без плагинов
- Функция получает `DbContext<DB>` со значением `isTransaction: true`
- Следует семантике транзакций Kysely (автоматический коммит при успехе, автоматический откат при ошибке)
- Передача существующего `DbContext` (например, из `createSchemaContext`) сохраняет его схему в контексте транзакции

**Вложенные транзакции (точки сохранения):**

`withTransaction()` поддерживает вложенность. При вызове внутри существующей транзакции новая транзакция верхнего уровня не открывается — вместо этого автоматически создаётся точка сохранения (`SAVEPOINT kysera_sp_N`; в MSSQL — `SAVE TRANSACTION`). При успешном завершении точка сохранения освобождается; если вложенная функция выбрасывает исключение, откатывается только точка сохранения, а внешняя транзакция остаётся в силе:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

**Не** вызывайте `ctx.db.transaction().execute()` внутри транзакции для создания точки сохранения — это приводит к попытке открыть вложенную транзакцию верхнего уровня, что Kysely 0.29 запрещает. Вместо этого используйте вложенные вызовы `withTransaction()`.

**Параметры транзакции:**

Параметр `options` позволяет указать уровень изоляции:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Примечание:** параметр `isolationLevel` передаётся в Kysely, однако он может поддерживаться не всеми драйверами баз данных. Проверьте документацию вашей базы данных и драйвера относительно поддержки уровней изоляции.

**Пример:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**С KyseraExecutor (плагины распространяются):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Утилиты композиции {#composition-utilities-1}

#### compose {#compose-1}

Последовательно компонует две функции запросов. Результат первого запроса передаётся во второй.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Пример:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Объединяет в цепочку несколько операций над результатом запроса.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

Нужно больше 7 преобразований? Объедините цепочки: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Пример:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Выполняет несколько запросов параллельно. Все запросы получают одинаковые аргументы и выполняются конкурентно.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Пример:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Выполняет запрос условно.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Пример:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Применяет преобразование к результатам запроса.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Пример:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Типы TypeScript {#typescript-types}

### DbContext {#dbcontext}

Контекст базы данных для функций запросов. Поддерживает как обычные экземпляры Kysely, так и KyseraExecutor с поддержкой плагинов.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Всегда создавайте контексты через API"}
`DbContext` включает маркерное свойство `[DB_CONTEXT_SYMBOL]: true`. В объектных литералах, созданных вручную, таких как `{ db, isTransaction: false }`, этот маркер отсутствует, и проверка `isDbContext()` для них не проходит — функции DAL будут обрабатывать их как обычные экземпляры базы данных (теряя, среди прочего, сохранение схемы). Всегда создавайте контексты с помощью `createContext()`, `createSchemaContext()` или `toContext()`.
:::

**Свойство schema:**

Когда задано свойство `schema`, все запросы, выполняемые через `ctx.db`, используют указанную схему PostgreSQL вместо схемы по умолчанию (обычно 'public'). Схема применяется через метод `.withSchema()` в Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Сигнатура функции запроса. Функция запроса принимает контекст базы данных или любой экземпляр базы данных и аргументы, возвращая Promise с результатом.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Параметры выполнения транзакции.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Примечание:** Параметр `isolationLevel` применяется только к транзакциям верхнего уровня — он задаётся через метод Kysely `transactionBuilder.setIsolationLevel()` перед началом транзакции. Он игнорируется для вложенных вызовов (точек сохранения, savepoint), а поддержка со стороны драйверов различается; проверьте поддержку уровней изоляции в документации вашей базы данных и драйвера.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Расширенные параметры транзакции с поддержкой логгера и обработкой ошибок отката.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Примеры:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Ошибка, выбрасываемая при выполнении транзакционного запроса вне контекста транзакции.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Наследуется от `DatabaseError` из `@kysera/core` для единой иерархии ошибок — содержит `code: 'DB_TRANSACTION_FAILED'` и поддерживает `.toJSON()`.

**Сообщение по умолчанию:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Когда выбрасывается:** Запросами, созданными с помощью `createTransactionalQuery()`, при вызове вне транзакции.

**Пример:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Утилиты вывода типов {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Тип результата для параллельного выполнения запросов.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Примечание:** Тип принимает 3 параметра типа: `DB` (схема базы данных), `TArgs` (аргументы запроса) и `T` (объект запросов).

### Продвинутые символы и утилиты {#advanced-symbols-and-utilities}

Для продвинутых сценариев (тестирования, пользовательского определения контекста, отладки) DAL экспортирует внутренние символы:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Экспортируемые символы:**

- **`DB_CONTEXT_SYMBOL`** — символ, используемый для идентификации объектов `DbContext`. Проверка того, является ли объект контекстом: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** — символ-маркер, устанавливаемый на экземплярах базы данных во время `withTransaction()`. Используется для определения вложенных транзакций.
- **`SAVEPOINT_COUNTER_SYMBOL`** — символ, отражающий последний идентификатор точки сохранения (savepoint), выданный для экземпляра базы данных. Сам счётчик является глобальным для процесса и монотонным — имена точек сохранения (`kysera_sp_N`) уникальны в пределах всего процесса, а не нумеруются `1..n` для каждой транзакции. Это гарантирует отсутствие коллизий имён даже при использовании производных экземпляров (`withSchema()`, повторное оборачивание исполнителя).

**Защита типов (Type Guard):**

- **`isDbContext<DB>(obj)`** — защита типов (type guard), возвращающая `true`, если `obj` является корректным объектом `DbContext`

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Внутренние символы"}
Эти символы экспортируются для продвинутых сценариев, но считаются внутренним API. Используйте их только при необходимости (например, для тестирования, отладки, пользовательского управления контекстом). Значения символов могут меняться между версиями.
:::

### Реэкспортируемые типы исполнителя {#re-exported-executor-types}

Для удобства `@kysera/dal` реэкспортирует типы из `@kysera/executor`:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Реэкспортируемые типы:**

- **`Plugin`** — интерфейс плагина для создания собственных плагинов
- **`KyseraExecutor<DB>`** — тип обёртки Kysely с поддержкой плагинов
- **`KyseraTransaction<DB>`** — тип обёртки транзакции с поддержкой плагинов
- **`AnyKyseraExecutor<DB>`** — объединение KyseraExecutor или KyseraTransaction
- **`QueryBuilderContext`** — контекст, передаваемый в хуки `interceptQuery`
- **`ExecutorConfig`** — конфигурация для создания исполнителя
- **`KyseraExecutorMarker<DB>`** — маркерный интерфейс для идентификации исполнителей
- **`PluginValidationDetails`** — подробности ошибок валидации плагинов
- **`PluginValidationErrorType`** — тип ошибки валидации плагина

**Реэкспортируемые классы:**

- **`PluginValidationError`** — ошибка, выбрасываемая при сбое валидации плагина

:::note{title="Функции исполнителя не реэкспортируются"}
Такие функции, как `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` и `wrapTransaction()`, **не** реэкспортируются из `@kysera/dal`. Импортируйте их напрямую из `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Функции для работы со схемами (встроенные в DAL):**

- **`createSchemaContext()`** — создание контекста с областью видимости схемы (см. выше)
- **`CreateContextOptions`** — интерфейс параметров со свойством `schema`

Подробнее о типах и функциях исполнителя см. в [документации @kysera/executor](/ru/docs/api/executor).

### Сохранение схемы в транзакциях {#schema-preservation-in-transactions}

При использовании `withTransaction()` с контекстом, для которого задана схема, передавайте **сам контекст** (а не `ctx.db`), и схема будет автоматически сохранена:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Как это работает:**

1. `withTransaction()` проверяет свой первый аргумент с помощью `isDbContext()` — только настоящий `DbContext` (содержащий маркер `DB_CONTEXT_SYMBOL`) предоставляет доступ к `schema` родительского контекста
2. Транзакция оборачивается с помощью `.withSchema()` с использованием родительской схемы
3. В результирующем контексте установлены как `isTransaction: true`, так и `schema`
4. Вложенные точки сохранения (savepoint) также сохраняют схему

:::caution{title="Передавайте контекст, а не ctx.db"}
Если передать `ctx.db` (или обычный исполнитель) вместо контекста, `isDbContext()` вернёт `false`, а `txCtx.schema` будет `undefined` — гарантия `txCtx.schema === 'tenant_123'` действует только тогда, когда в `withTransaction()` передаётся сам `DbContext`.
:::

## Интеграция с плагинами {#plugin-integration}

:::tip{title="Интеграция с KyseraExecutor"}
**DAL бесшовно интегрируется с `@kysera/executor` для поддержки плагинов!** Когда вы передаёте `KyseraExecutor` в запросы DAL, плагины-перехватчики запросов, такие как `@kysera/soft-delete` и `@kysera/rls`, применяются автоматически.
:::

### Как работает поддержка плагинов {#how-plugin-support-works}

DAL интегрируется с `@kysera/executor` для обеспечения поддержки плагинов. Интеграция работает через два механизма системы плагинов:

1. **`interceptQuery`** — модифицирует построители запросов (добавляет условия WHERE, фильтры, политики) — **✅ Полностью поддерживается в DAL через KyseraExecutor**
2. **`extendRepository`** — добавляет методы в репозитории (softDelete, restore и др.) — **⚠️ Только для репозиториев (неприменимо к DAL)**

### Использование плагинов с DAL {#using-plugins-with-dal}

Чтобы использовать плагины с DAL, создайте `KyseraExecutor` с нужными плагинами и передайте его в ваши функции запросов:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**Что вы получаете с DAL + KyseraExecutor:**

- ✅ **Перехватчики запросов** (`interceptQuery`) — автоматическая фильтрация и политики RLS (журналирование аудита основано на `extendRepository` и не применяется на пути DAL — см. матрицу ниже)
- ✅ **Распространение плагинов в транзакциях** — плагины автоматически работают в `withTransaction()`
- ✅ **Типобезопасность** — полная поддержка TypeScript с сохранением схемы базы данных
- ⚠️ **Без расширений репозиториев** (`extendRepository`) — вспомогательные методы вроде `repo.softDelete()` недоступны

DAL получает автоматическую фильтрацию и политики, но без вспомогательных методов. Это идеально подходит для операций с преобладанием чтения и сложных запросов, где нужно поведение плагинов без шаблонного кода репозиториев.

### Матрица совместимости плагинов {#plugin-compatibility-matrix}

| Плагин                | Репозиторий                            | DAL с KyseraExecutor                  | DAL без KyseraExecutor                |
| --------------------- | -------------------------------------- | ------------------------------------- | ------------------------------------- |
| `@kysera/soft-delete` | Автоматическая фильтрация + методы     | Автоматическая фильтрация ✅          | Требуется ручная фильтрация           |
| `@kysera/timestamps`  | Автоматические временные метки         | Н/Д (использует extendRepository)     | Требуются ручные временные метки      |
| `@kysera/audit`       | Автоматическое журналирование + методы | Н/Д (использует extendRepository)     | Требуется ручное журналирование       |
| `@kysera/rls`         | Автоматическая фильтрация + валидация  | Автоматическая фильтрация ✅          | Контекст доступен, ручная фильтрация  |

### Примеры использования плагинов {#plugin-examples}

#### Базовое использование плагинов {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Транзакции с распространением плагинов {#transactions-with-plugin-propagation}

При использовании `withTransaction()` с `KyseraExecutor` плагины автоматически передаются в контекст транзакции:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Как сохраняется контекст транзакции**

Построитель транзакций верхнего уровня создаётся из переданной базы данных или контекста. Исполнитель Kysera передаёт в транзакцию свои активные перехватчики и метаданные. DAL помечает его как транзакционный, сохраняет родительскую схему и передаёт в колбэк. Повторное построение цепочки из полного списка настроенных плагинов снова включило бы отключённые перехватчики. У обычного экземпляра Kysely нет цепочки Kysera для наследования.

### Паттерны ручной интеграции (без KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Если вы не используете `KyseraExecutor`, вы всё равно можете реализовать аналогичное поведение вручную:

#### Мягкое удаление (Soft Delete) в DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Временные метки (Timestamps) в DAL {#timestamps-in-dal}

Используйте `formatTimestampForDb` из `@kysera/core` для получения корректных для диалекта строк временных меток (MySQL и MSSQL отклоняют разделитель `T` и суффикс `Z` из ISO 8601):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### Контекст RLS в DAL {#rls-context-in-dal}

К контексту RLS (`rlsContext`) можно обращаться в DAL, однако фильтры необходимо применять вручную:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Создание переиспользуемого промежуточного ПО (Middleware) {#creating-reusable-middleware}

Для единообразного поведения, подобного плагинам, во всех запросах DAL:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Когда использовать DAL, а когда Repository {#when-to-use-dal-vs-repository}

| Сценарий                                         | Repository    | DAL с KyseraExecutor | DAL без KyseraExecutor |
| ------------------------------------------------ | ------------- | -------------------- | ---------------------- |
| CRUD-операции с валидацией                       | ✅ Лучше      | ⚠️ Ручная валидация  | ⚠️ Ручная валидация    |
| Сложные пользовательские запросы                 | ⚠️ Ограниченно| ✅ Отлично           | ✅ Отлично             |
| Транзакции с несколькими таблицами               | ⚠️ Многословно| ✅ Лучше             | ✅ Лучше               |
| Архитектура вертикальных срезов (Vertical Slice) | ⚠️ Не идеально| ✅ Идеально          | ✅ Идеально            |
| Максимальный вывод типов                         | ⚠️ Средне     | ✅ Отлично           | ✅ Отлично             |
| Tree-shaking                                     | ⚠️ Средне     | ✅ Отлично           | ✅ Отлично             |
| Плагины перехвата запросов (soft-delete, RLS)    | ✅ Нативно    | ✅ Нативно           | ❌ Вручную             |
| Плагины расширения репозитория (audit, timestamps)| ✅ Нативно   | ❌ Не поддерживается | ❌ Не поддерживается   |
| Мультитенантность с RLS                          | ✅ Нативно    | ✅ Нативно           | ⚠️ Ручная фильтрация   |
| Размер бандла                                    | ~12 КБ        | ~7 КБ                | ~7 КБ                  |

## Совмещение DAL и Repository (паттерн CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

Вы можете использовать оба паттерна в одном приложении для разных задач. Это называется **паттерном CQRS-lite**: Repository — для записи (команд), DAL — для чтения (запросов).

### Подход 1: общий KyseraExecutor (рекомендуется) {#approach-1-shared-kyseraexecutor-recommended}

Используйте единый экземпляр `KyseraExecutor` как для DAL-запросов, так и для паттерна Repository. Это гарантирует согласованное поведение плагинов:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Подход 2: контекст транзакции createORM (проще) {#approach-2-createorm-transaction-context-simpler}

Используйте контекст транзакции менеджера репозиториев напрямую как для Repository, так и для DAL-запросов. Контекст транзакции представляет собой `DbContext`, который могут принимать DAL-запросы:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Общий контекст плагинов"}
Оба подхода обеспечивают согласованное поведение плагинов в Repository и DAL:

- **Перехватчики запросов** (`interceptQuery`) являются общими — оба паттерна получают автоматическую фильтрацию и политики
- **Расширения репозитория** (`extendRepository`) работают только в Repository — это такие методы, как `softDelete()` и `restore()`
- **Контекст транзакции** — плагины автоматически распространяются на транзакционные запросы в обоих паттернах
  :::

**Преимущества паттерна CQRS-lite:**

- ✅ **Repository для записи** — валидация, методы расширений (softDelete, restore, аудит)
- ✅ **DAL для сложного чтения** — объединения нескольких таблиц, агрегации, произвольные запросы
- ✅ **Общая фильтрация мягкого удаления** — согласованное поведение в обоих паттернах
- ✅ **Общие политики RLS** — единые правила безопасности для чтения и записи
- ✅ **Согласованные транзакции** — оба паттерна бесшовно работают в одной транзакции
- ✅ **Типобезопасная композиция** — полная поддержка TypeScript во всех паттернах

## Полный пример {#complete-example}

Передайте существующий экземпляр Kysely в `createDashboard` один раз при запуске. Для каждого запроса передавайте числовые идентификаторы пользователя и тенанта из вашего слоя аутентификации. Оба запроса используют одну и ту же транзакцию и исключают удалённые строки. Если пользователь отсутствует или находится вне тенанта, второй запрос не выполняется. Вызовите `close` перед уничтожением пула базы данных.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## См. также {#see-also}

- [API Executor](/ru/docs/api/executor) — справочник по системе плагинов и KyseraExecutor
- [Руководство: Repository и DAL](/ru/docs/guides/dal-vs-repository) — подробное сравнение и руководство по выбору
- [API Repository](/ru/docs/api/repository) — справочник по паттерну Repository
- [Плагин мягкого удаления (Soft Delete)](/ru/docs/plugins/soft-delete) — документация плагина мягкого удаления
- [Плагин RLS](/ru/docs/plugins/rls) — документация плагина Row-Level Security
