---
title: "@kysera/dal"
description: "Довідник API функціонального рівня доступу до даних"
slug: "/uk/docs/api/dal"
locale: "uk"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Функціональний рівень доступу до даних (DAL) для Kysera — функції запитів, передача контексту, підтримка плагінів і утиліти композиції.

## Встановлення {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Огляд {#overview}

**Залежності:** `@kysera/core`, `@kysera/executor` (peer-залежність: kysely >=0.29.0)

`@kysera/dal` надає функціональний підхід до роботи з базою даних як альтернативу традиційному патерну репозиторіїв. Замість класів і методів ви пишете **функції запитів**, які легко комбінуються, є типобезпечними та простими для тестування.

:::info
Передайте виконавець Kysera, щоб спільно використовувати перехоплювачі запитів, як-от фільтри м'якого видалення та політики RLS. Додавання часових міток і журнал аудиту є розширеннями репозиторію. Прямі операції запису через DAL потребують власної реалізації цих можливостей.
:::

## Ключові можливості {#key-features}

- **Функції запитів** — чисті функції замість методів репозиторію
- **Виведення типів** — типи значень, що повертаються, автоматично виводяться із запитів
- **Передача контексту** — явний контекст бази даних (без контейнерів впровадження залежностей)
- **Підтримка плагінів** — автоматичне перехоплення плагінами через інтеграцію з `@kysera/executor`
- **Підтримка транзакцій** — повноцінна робота з транзакціями та автоматичним поширенням плагінів
- **Утиліти композиції** — об'єднання запитів за допомогою `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Мінімальні залежності** — у runtime використовуються лише `@kysera/core` та `@kysera/executor` (peer-залежність: Kysely)
- **Повна типізація** — повна підтримка TypeScript із увімкненим суворим режимом (`strict`)

## Швидкий старт {#quick-start}

### Базове використання (без плагінів) {#basic-usage-without-plugins}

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

### Із плагінами (через KyseraExecutor) {#with-plugins-via-kyseraexecutor}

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

## Основні концепції {#core-concepts}

### Функції запитів {#query-functions}

Функції запитів — це базові будівельні блоки функціонального DAL. Вони приймають контекст бази даних та аргументи і повертають `Promise` з результатом:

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

**Виведення типу повернення:** TypeScript автоматично виводить тип результату з вашого запиту:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Контекст бази даних {#database-context}

`DbContext` обгортає екземпляр Kysely, `Transaction` або `KyseraExecutor`, надаючи метадані про контекст виконання:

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

### Транзакції {#transactions}

`withTransaction()` зберігає активний ланцюжок виконавця, метадані плагінів і схему. Вимкнений перехоплювач залишається вимкненим. Передавайте контекст функції зворотного виклику до кожного запиту, що належить до транзакції. Під час поєднання з репозиторієм використовуйте [переприв'язку транзакції](/uk/docs/core-concepts/transactions).

Виконуйте кілька запитів атомарно в межах транзакції:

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

**Поширення плагінів у транзакціях:** під час використання `KyseraExecutor` плагіни автоматично передаються до контекстів транзакцій:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Утиліти композиції {#composition-utilities}

### compose {#compose}

Послідовна композиція двох запитів:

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

Послідовний ланцюжок кількох перетворень:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Паралельне виконання кількох запитів:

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

Умовне виконання:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Перетворення масивів результатів:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Довідник API {#api-reference}

### Керування контекстом {#context-management}

#### createContext {#createcontext}

Створює контекст бази даних із будь-якого екземпляра БД.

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

**Параметри:**

- `db` — екземпляр бази даних (`Kysely`, `Transaction`, `KyseraExecutor` або `KyseraTransaction`)
- `options` — необов'язковий об'єкт конфігурації або булеве значення (булеве значення збережено для зворотної сумісності з `isTransaction`)

**Повертає:** `DbContext<DB>` із такими властивостями:

- `db` — екземпляр бази даних (обгорнутий схемою, якщо її вказано)
- `isTransaction` — булеве значення, що вказує, чи перебуває контекст усередині транзакції
- `schema` — схема PostgreSQL (якщо вказана)

**Примітки:**

- Підтримує як чисті екземпляри Kysely, так і `KyseraExecutor` із підтримкою плагінів
- Під час використання `KyseraExecutor` плагіни автоматично зберігаються в контексті
- Стан транзакції визначається за властивістю `isTransaction` в екземплярі бази даних
- Контекст є незмінним — будь-які модифікації повертають новий контекст
- Якщо вказано `schema`, екземпляр `db` обгортається за допомогою `.withSchema(schema)`

**Інтеграція з @kysera/executor:**

Коли ви передаєте `KyseraExecutor` до `createContext()`, перехоплювачі плагінів виконавця автоматично стають доступними всім запитам, які використовують цей контекст. Це дозволяє запитам DAL отримувати автоматичну фільтрацію (soft-delete, RLS) без додаткової конфігурації.

**Приклад:**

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

Допоміжна функція для створення контексту, обмеженого певною схемою.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Параметри:**

- `db` — екземпляр бази даних або виконавця (не транзакції — для них використовуйте `createContext`)
- `schema` — назва схеми PostgreSQL, до якої будуть прив'язані всі запити

**Повертає:** `DbContext<DB>` із застосованою схемою

**Примітки:**

- Простіший API порівняно з `createContext`, коли потрібна лише схема
- Не приймає `Transaction<DB>` або `KyseraTransaction<DB>` (лише для верхнього рівня)
- Внутрішньо викликає `createContext(db, { schema })`

**Сценарії використання:**

1. **Мультитенантні застосунки (патерн «схема на тенанта»):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Розділення доменів:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Виконує функцію з контекстом бази даних.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Створює контекст без транзакції. Підтримує як екземпляри Kysely, так і `KyseraExecutor`.

**Приклад:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Перевіряє, чи перебуває контекст усередині транзакції.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Приклад:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Нормалізує будь-який допустимий вхідний аргумент до `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Повертає вхідне значення без змін, якщо воно вже є `DbContext` (визначається через `isDbContext()`); інакше обгортає його за допомогою `createContext()`. Саме цей нормалізатор використовують вбудовані утиліти композиції (`compose`, `chain`, `parallel`, ...) — використовуйте його під час написання власних комбінаторів, щоб вони однаково приймали як контекст, так і сирий екземпляр бази даних:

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

### Створення запитів {#query-creation}

#### createQuery {#createquery}

Створює типізовану функцію запиту.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Функції запитів є основними будівельними блоками функціонального DAL. Вони отримують контекст бази даних та аргументи і повертають `Promise`. Тип результату автоматично виводиться із запиту. Підтримуються як чисті екземпляри Kysely, так і `KyseraExecutor` із плагінами.

**Приклад:**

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

Створює функцію запиту, яка вимагає наявності транзакції.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Викидає помилку при виклику поза контекстом транзакції.

**Приклад:**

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

Виконує функцію в межах транзакції.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Параметри:**

- `db` — екземпляр бази даних (Kysely або `KyseraExecutor`) або наявний `DbContext` (передайте контекст, щоб зберегти його схему та увімкнути вкладені точки збереження)
- `fn` — функція для виконання в межах контексту транзакції
- `options` — необов'язкові параметри транзакції (рівень ізоляції, логер, обробка помилок відкоту — див. нижче)

**Повертає:** `Promise<T>` — результат виконання функції

**Примітки:**

- Якщо база даних є екземпляром `KyseraExecutor`, плагіни автоматично передаються в контекст транзакції за допомогою `wrapTransaction()`
- Для звичайних екземплярів Kysely створюється стандартна транзакція Kysely без плагінів
- Функція отримує `DbContext<DB>` із `isTransaction: true`
- Дотримується семантики транзакцій Kysely (автоматичний коміт у разі успіху, автоматичний відкіт у разі помилки)
- Передача наявного `DbContext` (наприклад, із `createSchemaContext`) зберігає його схему в контексті транзакції

**Вкладені транзакції (точки збереження):**

`withTransaction()` підтримує вкладеність. При виклику всередині активної транзакції вона не відкриває нову транзакцію верхнього рівня, а натомість автоматично створює точку збереження (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` у MSSQL). У разі успіху точка збереження звільняється; якщо вкладена функція викидає помилку, відкочується лише точка збереження, а зовнішня транзакція залишається незмінною:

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

**Не** викликайте `ctx.db.transaction().execute()` всередині транзакції для створення точки збереження — це намагається відкрити вкладену транзакцію верхнього рівня, що Kysely 0.29 відхиляє. Натомість використовуйте вкладені виклики `withTransaction()`.

**Параметри транзакції:**

Параметр `options` дає змогу вказати рівень ізоляції:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Примітка:** параметр `isolationLevel` передається до Kysely, але може підтримуватися не всіма драйверами баз даних. Перевірте підтримку рівнів ізоляції в документації вашої бази даних і драйвера.

**Приклад:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Із KyseraExecutor (плагіни поширюються автоматично):**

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

### Утиліти композиції {#composition-utilities-1}

#### compose {#compose-1}

Послідовно об'єднує дві функції запитів. Результат першого запиту передається до другого.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Приклад:**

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

Послідовно застосовує кілька операцій до результату запиту.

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

Потрібно понад 7 перетворень? Об'єднайте ланцюжок у ще один `chain`: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Приклад:**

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

Виконує кілька запитів паралельно. Усі запити отримують однакові аргументи й виконуються одночасно.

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

**Приклад:**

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

Виконує запит за умови.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Приклад:**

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

Застосовує функцію перетворення до результатів запиту.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Приклад:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Типи TypeScript {#typescript-types}

### DbContext {#dbcontext}

Контекст бази даних для функцій запитів. Підтримує як чисті екземпляри Kysely, так і KyseraExecutor із підтримкою плагінів.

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

:::caution{title="Завжди створюйте контексти через API"}
`DbContext` містить маркерну властивість `[DB_CONTEXT_SYMBOL]: true`. Створені вручну літерали об'єктів, як-от `{ db, isTransaction: false }`, не мають цього маркера й не проходять перевірку `isDbContext()` — функції DAL розглядатимуть їх як сирі екземпляри бази даних (втрачаючи, зокрема, збереження схеми). Завжди створюйте контексти за допомогою `createContext()`, `createSchemaContext()` або `toContext()`.
:::

**Властивість schema:**

Якщо задано `schema`, усі запити, що виконуються через `ctx.db`, використовують вказану схему PostgreSQL замість типової (зазвичай 'public'). Схема застосовується через метод `.withSchema()` у Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Сигнатура функції запиту. Функція запиту приймає контекст бази даних або будь-який екземпляр бази даних і аргументи та повертає Promise із результатом.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Параметри виконання транзакції.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Примітка:** Параметр `isolationLevel` застосовується лише до транзакцій верхнього рівня — він встановлюється через `transactionBuilder.setIsolationLevel()` у Kysely перед початком транзакції. Для вкладених викликів (точок збереження) він ігнорується, а підтримка залежить від драйвера; перевірте документацію вашої бази даних і драйвера щодо підтримки рівнів ізоляції.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Розширені параметри транзакції з підтримкою логера та обробкою помилок відкату.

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

**Приклади:**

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

Помилка, що викидається, коли транзакційний запит виконується поза контекстом транзакції.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Розширює `DatabaseError` із `@kysera/core` для узгодженої ієрархії помилок — містить `code: 'DB_TRANSACTION_FAILED'` і підтримує `.toJSON()`.

**Типове повідомлення:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Коли викидається:** Запитами, створеними за допомогою `createTransactionalQuery()`, при виклику поза транзакцією.

**Приклад:**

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

### Утиліти виведення типів {#type-inference-utilities}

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

Тип результату для паралельного виконання запитів.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Примітка:** Тип має 3 параметри типу: `DB` (схема бази даних), `TArgs` (аргументи запиту) та `T` (об'єкт запитів).

### Розширені символи та утиліти {#advanced-symbols-and-utilities}

Для розширених сценаріїв використання (тестування, власне визначення контексту, налагодження) DAL експортує внутрішні символи:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Експортовані символи:**

- **`DB_CONTEXT_SYMBOL`** — символ, що використовується для ідентифікації об'єктів `DbContext`. Перевірка, чи є об'єкт контекстом: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** — символ-маркер, який встановлюється на екземплярах бази даних під час `withTransaction()`. Використовується для виявлення вкладених транзакцій.
- **`SAVEPOINT_COUNTER_SYMBOL`** — символ, що відображає останній ідентифікатор точки збереження, виданий для екземпляра бази даних. Сам лічильник є глобальним для процесу та монотонним — імена точок збереження (`kysera_sp_N`) унікальні в межах усього процесу, а не нумеруються `1..n` для кожної транзакції. Це гарантує відсутність колізій імен навіть за наявності похідних екземплярів (`withSchema()`, повторних обгортань виконавця).

**Захисник типу (Type Guard):**

- **`isDbContext<DB>(obj)`** — захисник типу, який повертає `true`, якщо `obj` є валідним об'єктом `DbContext`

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

:::caution{title="Внутрішні символи"}
Ці символи експортуються для розширених сценаріїв використання, але вважаються внутрішнім API. Використовуйте їх лише за потреби (наприклад, для тестування, налагодження, власного керування контекстом). Значення символів можуть змінюватися між версіями.
:::

### Реекспортовані типи виконавця {#re-exported-executor-types}

Для зручності `@kysera/dal` реекспортує типи з `@kysera/executor`:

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

**Реекспортовані типи:**

- **`Plugin`** — інтерфейс плагіна для створення власних плагінів
- **`KyseraExecutor<DB>`** — тип обгортки Kysely із підтримкою плагінів
- **`KyseraTransaction<DB>`** — тип обгортки Transaction із підтримкою плагінів
- **`AnyKyseraExecutor<DB>`** — об'єднання KyseraExecutor або KyseraTransaction
- **`QueryBuilderContext`** — контекст, що передається в хуки `interceptQuery`
- **`ExecutorConfig`** — конфігурація для створення виконавця
- **`KyseraExecutorMarker<DB>`** — маркерний інтерфейс для ідентифікації виконавців
- **`PluginValidationDetails`** — деталі помилок валідації плагінів
- **`PluginValidationErrorType`** — тип помилки валідації плагіна

**Реекспортовані класи:**

- **`PluginValidationError`** — помилка, що викидається при невдалій валідації плагіна

:::note{title="Функції виконавця не реекспортуються"}
Такі функції, як `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` та `wrapTransaction()`, **не** реекспортуються з `@kysera/dal`. Імпортуйте їх безпосередньо з `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Функції для роботи зі схемами (власні для DAL):**

- **`createSchemaContext()`** — створити контекст з областю видимості схеми (див. вище)
- **`CreateContextOptions`** — інтерфейс параметрів із властивістю `schema`

Дивіться [документацію @kysera/executor](/uk/docs/api/executor), щоб отримати повну інформацію про типи та функції виконавця.

### Збереження схеми в транзакціях {#schema-preservation-in-transactions}

Під час використання `withTransaction()` із контекстом, у якому вказано схему, передавайте **сам контекст** (а не `ctx.db`), і схема буде збережена автоматично:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Як це працює:**

1. `withTransaction()` перевіряє свій перший аргумент за допомогою `isDbContext()` — лише справжній `DbContext` (що містить маркер `DB_CONTEXT_SYMBOL`) надає доступ до `schema` батьківського контексту
2. Транзакція обгортається за допомогою `.withSchema()` з використанням схеми батьківського контексту
3. Результуючий контекст має встановлені як `isTransaction: true`, так і `schema`
4. Вкладені точки збереження також зберігають схему

:::caution{title="Передавайте контекст, а не ctx.db"}
Якщо ви передасте `ctx.db` (або сирий виконавець) замість контексту, `isDbContext()` поверне `false`, а `txCtx.schema` буде `undefined` — гарантія `txCtx.schema === 'tenant_123'` діє лише тоді, коли до `withTransaction()` передається сам `DbContext`.
:::

## Інтеграція з плагінами {#plugin-integration}

:::tip{title="Інтеграція з KyseraExecutor"}
**DAL безперешкодно інтегрується з `@kysera/executor` для підтримки плагінів!** Коли ви передаєте `KyseraExecutor` у запити DAL, плагіни-перехоплювачі запитів, як-от `@kysera/soft-delete` і `@kysera/rls`, застосовуються автоматично.
:::

### Як працює підтримка плагінів {#how-plugin-support-works}

DAL інтегрується з `@kysera/executor` для забезпечення підтримки плагінів. Інтеграція працює через два механізми системи плагінів:

1. **`interceptQuery`** — змінює конструктори запитів (додає умови WHERE, фільтри, політики) — **✅ Повністю підтримується в DAL через KyseraExecutor**
2. **`extendRepository`** — додає методи до репозиторіїв (softDelete, restore тощо) — **⚠️ Лише для репозиторіїв (не застосовується до DAL)**

### Використання плагінів із DAL {#using-plugins-with-dal}

Щоб використовувати плагіни з DAL, створіть `KyseraExecutor` із потрібними плагінами та передайте його у свої функції запитів:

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

**Що ви отримуєте з DAL + KyseraExecutor:**

- ✅ **Перехоплювачі запитів** (`interceptQuery`) — автоматична фільтрація та політики RLS (логування аудиту базується на `extendRepository` і не застосовується на шляху DAL — див. матрицю нижче)
- ✅ **Поширення плагінів у транзакціях** — плагіни автоматично працюють у `withTransaction()`
- ✅ **Типобезпека** — повна підтримка TypeScript зі збереженням схеми бази даних
- ⚠️ **Без розширень репозиторію** (`extendRepository`) — зручні методи, як-от `repo.softDelete()`, недоступні

DAL отримує автоматичну фільтрацію та політики, але не зручні методи. Це ідеально підходить для операцій із великою кількістю читань і складних запитів, де потрібна поведінка плагінів без шаблонного коду репозиторіїв.

### Матриця сумісності плагінів {#plugin-compatibility-matrix}

| Плагін                | Репозиторій                        | DAL із KyseraExecutor               | DAL без KyseraExecutor               |
| --------------------- | ---------------------------------- | ----------------------------------- | ------------------------------------ |
| `@kysera/soft-delete` | Автоматична фільтрація + методи    | Автоматична фільтрація ✅           | Потрібна ручна фільтрація            |
| `@kysera/timestamps`  | Автоматичні позначки часу          | Н/Д (використовує extendRepository) | Потрібні ручні позначки часу         |
| `@kysera/audit`       | Автоматичне логування + методи     | Н/Д (використовує extendRepository) | Потрібне ручне логування             |
| `@kysera/rls`         | Автоматична фільтрація + валідація | Автоматична фільтрація ✅           | Контекст доступний, ручна фільтрація |

### Приклади використання плагінів {#plugin-examples}

#### Базове використання плагінів {#basic-plugin-usage}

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

#### Транзакції з поширенням плагінів {#transactions-with-plugin-propagation}

Під час використання `withTransaction()` із `KyseraExecutor` плагіни автоматично поширюються на контекст транзакції:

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

**Як зберігається контекст транзакції**

Конструктор транзакцій верхнього рівня створюється з переданої бази даних або контексту. Виконавець Kysera передає транзакції свої активні перехоплювачі та метадані. DAL позначає її як транзакційну, зберігає батьківську схему та передає у функцію зворотного виклику. Повторне відновлення ланцюжка з повного налаштованого списку плагінів знову увімкнуло б вимкнені перехоплювачі. Сирий екземпляр Kysely не має ланцюжка Kysera для успадкування.

### Шаблони ручної інтеграції (без KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Якщо ви не використовуєте `KyseraExecutor`, ви все одно можете реалізувати поведінку, подібну до плагінів, вручну:

#### М'яке видалення в DAL {#soft-delete-in-dal}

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

#### Позначки часу в DAL {#timestamps-in-dal}

Використовуйте `formatTimestampForDb` із `@kysera/core` для формування рядків позначок часу, коректних для діалекту (MySQL/MSSQL відхиляють роздільник `T` і суфікс `Z` формату ISO 8601):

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

#### Контекст RLS у DAL {#rls-context-in-dal}

До контексту RLS (`rlsContext`) можна отримати доступ у DAL, але фільтри потрібно застосовувати вручну:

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

### Створення багаторазового проміжного ПЗ {#creating-reusable-middleware}

Для узгодженої поведінки, подібної до плагінів, у всіх запитах DAL:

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
## Коли використовувати DAL, а коли Repository {#when-to-use-dal-vs-repository}

| Сценарій                                             | Repository     | DAL із KyseraExecutor  | DAL без KyseraExecutor |
| ---------------------------------------------------- | -------------- | ---------------------- | ---------------------- |
| CRUD-операції з валідацією                           | ✅ Краще       | ⚠️ Ручна валідація     | ⚠️ Ручна валідація     |
| Складні довільні запити                              | ⚠️ Обмежено    | ✅ Відмінно            | ✅ Відмінно            |
| Багатотабличні транзакції                            | ⚠️ Багатослівно | ✅ Краще               | ✅ Краще               |
| Архітектура вертикальних зрізів                      | ⚠️ Не ідеально | ✅ Ідеально            | ✅ Ідеально            |
| Максимальне виведення типів                          | ⚠️ Середньо    | ✅ Відмінно            | ✅ Відмінно            |
| Tree-shaking                                         | ⚠️ Середньо    | ✅ Відмінно            | ✅ Відмінно            |
| Плагіни-перехоплювачі запитів (soft-delete, RLS)     | ✅ Вбудовано   | ✅ Вбудовано           | ❌ Вручну              |
| Плагіни розширення репозиторіїв (аудит, мітки часу)  | ✅ Вбудовано   | ❌ Не підтримується    | ❌ Не підтримується    |
| Мультитенантність із RLS                             | ✅ Вбудовано   | ✅ Вбудовано           | ⚠️ Ручна фільтрація    |
| Розмір бандлу                                        | ~12 KB         | ~7 KB                  | ~7 KB                  |

## Поєднання DAL і Repository (патерн CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

Ви можете використовувати обидва патерни в одному застосунку для різних цілей. Це називається **патерном CQRS-lite**: Repository для запису (Commands), DAL для читання (Queries).

### Підхід 1: Спільний KyseraExecutor (рекомендовано) {#approach-1-shared-kyseraexecutor-recommended}

Використовуйте єдиний `KyseraExecutor` як для DAL-запитів, так і для патернів Repository. Це гарантує узгоджену поведінку плагінів:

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

### Підхід 2: Контекст транзакції createORM (простіший) {#approach-2-createorm-transaction-context-simpler}

Використовуйте контекст транзакції менеджера репозиторіїв напряму як для Repository, так і для DAL-запитів. Контекст транзакції має тип `DbContext`, який можуть приймати DAL-запити:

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

:::tip{title="Спільний контекст плагінів"}
Обидва підходи забезпечують узгоджену поведінку плагінів між Repository та DAL:

- **Перехоплювачі запитів** (`interceptQuery`) є спільними — обидва патерни отримують автоматичну фільтрацію та політики
- **Розширення репозиторіїв** (`extendRepository`) доступні лише для Repository — це такі методи, як `softDelete()` і `restore()`
- **Контекст транзакції** — плагіни автоматично поширюються на транзакційні запити в обох патернах
  :::

**Переваги патерну CQRS-lite:**

- ✅ **Repository для запису** — валідація, методи розширення (softDelete, restore, аудит)
- ✅ **DAL для складного читання** — багатотабличні об'єднання, агрегації, довільні запити
- ✅ **Спільна фільтрація soft-delete** — узгоджена поведінка в обох патернах
- ✅ **Спільні політики RLS** — однакові правила безпеки для читання й запису
- ✅ **Узгоджені транзакції** — обидва патерни безшовно працюють в одній транзакції
- ✅ **Типобезпечна композиція** — повна підтримка TypeScript для обох патернів

## Повний приклад {#complete-example}

Передайте наявний екземпляр Kysely у `createDashboard` один раз під час запуску. Для кожного запиту передавайте числові ідентифікатори користувача та тенанта з вашого шару автентифікації. Обидва запити використовують одну й ту саму транзакцію та виключають видалені рядки. Якщо користувача немає або він не належить до цього тенанта, другий запит узагалі не виконується. Викличте `close` перед знищенням пулу бази даних.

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

## Дивіться також {#see-also}

- [API виконавця](/uk/docs/api/executor) — довідник із системи плагінів і KyseraExecutor
- [Посібник: Repository проти DAL](/uk/docs/guides/dal-vs-repository) — детальне порівняння та посібник із вибору
- [API репозиторію](/uk/docs/api/repository) — довідник із патерну Repository
- [Плагін Soft Delete](/uk/docs/plugins/soft-delete) — документація плагіна м'якого видалення
- [Плагін RLS](/uk/docs/plugins/rls) — документація плагіна безпеки на рівні рядків (Row-Level Security)
