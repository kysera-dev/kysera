---
title: "@kysera/testing"
description: "Довідник API утиліт для тестування"
slug: "/uk/docs/api/testing"
locale: "uk"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Утиліти тестування для Kysera — ізоляція транзакцій, фабрики, наповнення бази даних (seeding) та допоміжні функції для тестів.

## Встановлення {#installation}

Встановіть як залежність розробки:

```bash
npm install --save-dev @kysera/testing
```

## Огляд {#overview}

**Залежності:** @kysera/core
**Peer-залежності:** kysely >=0.29.0; необов'язкові: @kysera/executor, better-sqlite3

:::info{title="Тип пакета"}
Це **допоміжний пакет** для тестування. Він не є частиною патерну Repository/DAL — він надає хелпери для тестування, які працюють безпосередньо з екземплярами Kysely.
:::

## Ключові можливості {#key-features}

- **Тестування з відкатом транзакцій** — автоматичний відкат для ізольованих швидких тестів
- **Стратегії очищення бази даних** — кілька стратегій для очищення тестових баз даних
- **Фабрики тестових даних** — генерація тестових даних із розумними значеннями за замовчуванням
- **Наповнення бази даних** — компоновані сідери для узгоджених тестових даних
- **Хелпери для тестування** — утиліти для перевірок (assertions), очікування та знімків стану

## Швидкий старт {#quick-start}

```typescript
import { testInTransaction, createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

it('creates user', async () => {
  await testInTransaction(db, async trx => {
    const userData = createUser({ name: 'Alice' })
    const user = await trx.insertInto('users').values(userData).returningAll().executeTakeFirst()
    expect(user?.name).toBe('Alice')
  })
  // Database automatically rolled back - no cleanup needed!
})
```

## Тестування в транзакціях {#transaction-testing}

### testInTransaction() {#testintransaction}

Виконання тесту в транзакції, яка автоматично відкочується. **Найшвидший підхід до тестування.**

```typescript
import { testInTransaction } from '@kysera/testing'

it('creates and queries user', async () => {
  await testInTransaction(db, async trx => {
    await trx.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()
    const user = await trx
      .selectFrom('users')
      .where('email', '=', 'test@example.com')
      .selectAll()
      .executeTakeFirst()
    expect(user?.name).toBe('Test')
  })
  // Automatically rolled back
})
```

### testWithSavepoints() {#testwithsavepoints}

Тестування з точками збереження (savepoints) для перевірки вкладених транзакцій.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Необов'язковий третій аргумент `logger` (за замовчуванням `silentLogger`) отримує
попередження, коли під час відкату до точки збереження виникає неочікувана помилка.

### testWithIsolation() {#testwithisolation}

Тестування з певним рівнем ізоляції транзакцій.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Рівні ізоляції:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Під капотом використовує діалектно-орієнтований метод `setIsolationLevel()` із kysely — для кожної
бази даних формуються правильні оператори (MySQL встановлює рівень *перед* початком
транзакції; сирий `SET TRANSACTION` усередині активної транзакції MySQL призвів би до
помилки). Драйвер SQLite ігнорує налаштування ізоляції (один записувач).

## Очищення бази даних {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Очищення бази даних за допомогою вказаної стратегії.

```typescript
import { cleanDatabase } from '@kysera/testing'

// Truncate - fast bulk cleanup
afterEach(async () => {
  await cleanDatabase(db, 'truncate', ['users', 'orders', 'order_items'])
})

// Delete - requires FK-safe order (children first)
afterEach(async () => {
  await cleanDatabase(db, 'delete', ['order_items', 'orders', 'users'])
})

// Options form - pass the dialect explicitly (recommended)
afterEach(async () => {
  await cleanDatabase(db, 'truncate', {
    dialect: 'postgres',
    tables: ['users', 'orders', 'order_items']
  })
})
```

Третій аргумент — це або список таблиць, або об'єкт `CleanupOptions`
(`{ tables, dialect?, logger? }`). Якщо `dialect` опущено, `cleanDatabase`
намагається визначити його за екземпляром Kysely; рекомендується передавати його явно.
Список `tables` є обов'язковим для стратегій `'delete'` та `'truncate'`.

**Стратегії:**

- `'transaction'` — без очищення (використовуйте з `testInTransaction`)
- `'delete'` — DELETE FROM для кожної таблиці (середня швидкість, потрібен порядок, безпечний для зовнішніх ключів)
- `'truncate'` — TRUNCATE TABLE (найшвидше масове очищення, автоматично враховує зовнішні ключі)

**Засоби безпеки:**
- **Запобігання SQL-ін'єкціям** — імена таблиць перевіряються суворим регулярним виразом для ідентифікаторів (повинно починатися з літери або підкреслення; лише літери, цифри та підкреслення) перед підстановкою в сирі оператори `TRUNCATE`
- **Екранування ідентифікаторів** — шляхи truncate для MySQL і MSSQL додатково беруть перевірене ім'я в лапки (зворотні апострофи / квадратні дужки); шлях PostgreSQL підставляє його без лапок, тому безпека покладається на перевірку регулярним виразом, а не на екранування

## Фабрики тестових даних {#test-data-factories}

### createFactory() {#createfactory}

Створення універсальної фабрики тестових даних.

```typescript standalone
import { createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

const user1 = createUser() // Use defaults
const admin = createUser({ role: 'admin' }) // Override
```

### createMany() {#createmany}

Створення кількох екземплярів.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Фабрика з вбудованим лічильником послідовності.

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

const createUser = createSequenceFactory(seq => ({
  id: seq,
  email: `user-${seq}@example.com`,
  name: `User ${seq}`
}))

const user1 = createUser() // { id: 1, email: 'user-1@...' }
const user2 = createUser() // { id: 2, email: 'user-2@...' }
```

## Наповнення бази даних {#database-seeding}

### seedDatabase() {#seeddatabase}

Наповнення бази даних тестовими даними.

```typescript
import { seedDatabase } from '@kysera/testing'

beforeAll(async () => {
  await seedDatabase(db, async trx => {
    await trx
      .insertInto('users')
      .values([
        { email: 'alice@example.com', name: 'Alice' },
        { email: 'bob@example.com', name: 'Bob' }
      ])
      .execute()
  })
})
```

### composeSeeders() {#composeseeders}

Об'єднання кількох функцій-сідерів.

```typescript standalone
import type { Kysely } from 'kysely'
import { composeSeeders, seedDatabase, type SeedFunction } from '@kysera/testing'

interface Database {
  users: { id: number; name: string }
  posts: { id: number; user_id: number; title: string }
}

const seedUsers: SeedFunction<Database> = async trx => {
  await trx.insertInto('users').values({ id: 1, name: 'Alice' }).execute()
}
const seedPosts: SeedFunction<Database> = async trx => {
  await trx.insertInto('posts').values({ id: 2, user_id: 1, title: 'Welcome' }).execute()
}

// Call from beforeAll with an empty test database.
function seed(db: Kysely<Database>) {
  return seedDatabase(db, composeSeeders([seedUsers, seedPosts]))
}
```

## Хелпери для тестування {#test-helpers}

### waitFor() {#waitfor}

Очікування, доки умова не стане істинною.

```typescript
import { waitFor } from '@kysera/testing'

await waitFor(async () => {
  const user = await db
    .selectFrom('users')
    .where('email', '=', 'test@example.com')
    .executeTakeFirst()
  return user !== undefined
})

// With options
await waitFor(async () => (await getProcessedCount()) >= 10, {
  timeout: 10000,
  interval: 200,
  timeoutMessage: 'Jobs did not complete'
})
```

### snapshotTable() {#snapshottable}

Зняття знімка стану таблиці для порівняння.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Підрахунок рядків у таблиці.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Перевірка того, що рядок існує.

```typescript standalone
import { assertRowExists } from '@kysera/testing'
import { z } from 'zod'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function checkUser(db: Kysely<Database>) {
  const row = await assertRowExists(db, 'users', { email: 'test@example.com' })
  // assertRowExists verifies presence, then validate the returned unknown row.
  return z.object({ name: z.literal('Test User') }).parse(row)
}
```

### assertRowNotExists() {#assertrownotexists}

Перевірка того, що жодного рядка не існує.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## Типи TypeScript {#typescript-types}

```typescript
type IsolationLevel = 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
type CleanupStrategy = 'truncate' | 'transaction' | 'delete'
type FactoryFunction<T> = (overrides?: Partial<T>) => T
type SeedFunction<DB> = (trx: Transaction<DB>) => Promise<void>

// Per-field defaults for createFactory: plain values or zero-arg functions
type FactoryDefaults<T extends Record<string, unknown>> = {
  [K in keyof T]: T[K] | (() => T[K])
}

// Re-exported from @kysera/core for convenience
type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql'

interface WaitForOptions {
  timeout?: number // Default: 5000
  interval?: number // Default: 100
  timeoutMessage?: string
}
```

## Найкращі практики {#best-practices}

### 1. Використовуйте відкат транзакцій для швидкості {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Визначайте фабрики один раз {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Компонуйте сідери {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Обирайте правильну стратегію очищення {#4-choose-right-cleanup-strategy}

- **Transaction**: найшвидша (використовуйте з `testInTransaction`)
- **Truncate**: швидке масове очищення, автоматично обробляє зовнішні ключі
- **Delete**: середня швидкість, вимагає порядку, безпечного для зовнішніх ключів

## Тестування плагінів {#plugin-testing}

Утиліти для тестування плагінів Kysera в ізоляції та в інтеграційних сценаріях.

### createMockPlugin() {#createmockplugin}

Створює mock-плагін для тестування взаємодії плагінів і порядку виконання.

```typescript
import { createMockPlugin } from '@kysera/testing'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => {
    console.log(`Intercepted ${ctx.operation} on ${ctx.table}`)
    return qb // Return unmodified
  },
  priority: 100
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])

// Run some queries
await executor.selectFrom('users').selectAll().execute()

// Check recorded operations
expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

// Reset tracking
mockPlugin.reset()
```

**Повертає:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named MockPlugin interface to import
Plugin & {
  operations: RecordedOperation[]
  reset: () => void
}

interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}
```

### spyOnPlugin() {#spyonplugin}

Обгортає наявний плагін для запису всіх операцій зі збереженням початкової поведінки.

```typescript
import { spyOnPlugin } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const spiedPlugin = spyOnPlugin(softDeletePlugin())

const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

// Verify the plugin was called
expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')

// Reset call tracking
spiedPlugin.reset()
```

**Повертає:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Перевіряє, що плагін поводиться очікуваним чином для заданої операції.

```typescript
import { assertPluginBehavior } from '@kysera/testing'
import type { QueryBuilderContext } from '@kysera/executor'

const plugin = softDeletePlugin({ deletedAtColumn: 'deleted_at' })

const result = assertPluginBehavior(
  plugin,
  { where: () => mockQb }, // Mock query builder
  { operation: 'select', table: 'users', metadata: {} } as QueryBuilderContext,
  { shouldModifyQuery: true }
)

expect(result.intercepted).toBe(true)
expect(result.modified).toBe(true)
expect(result.error).toBeUndefined()
```

**Повертає:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Створює базу даних SQLite в пам'яті для швидких ізольованих тестів плагінів.

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT,
    deleted_at TEXT
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    user_id INTEGER
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])

// Run tests against in-memory database
await executor.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()

// Clean up
await db.destroy()
```

:::note{title="Залежність"}
Потребує `better-sqlite3` як залежність розробки:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Створює структуроване тестове середовище (test harness) для інтеграційного тестування плагінів з етапами налаштування, виконання, перевірки та очищення.

```typescript standalone
import { createPluginTestHarness } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated } from 'kysely'
import assert from 'node:assert/strict'

interface Database {
  posts: {
    id: Generated<number>
    title: string
    deleted_at: string | null
    created_at: string | null
    updated_at: string | null
  }
}

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin({ setUpdatedAtOnInsert: true })],
  schema: `CREATE TABLE posts (
    id INTEGER PRIMARY KEY, title TEXT, deleted_at TEXT, created_at TEXT, updated_at TEXT
  )`,
  seedData: async executor => {
    await executor.insertInto('posts').values({ title: 'Seed Post' }).execute()
  }
})

try {
  await harness.setup()
  const post = await harness.execute(async executor => {
    // Timestamps are added by repository extensions, not by raw insertInto().
    const orm = await createORM<Database>(executor, [])
    const posts = orm.createRepository(db => createSimpleRepository(db, 'posts', row => row))
    return posts.create({ title: 'Test Post' })
  })
  harness.verify(post, row => {
    assert.equal(row.title, 'Test Post')
    assert.ok(row.created_at)
    assert.ok(row.updated_at)
  })
} finally {
  await harness.teardown()
}
```

**Методи тестового середовища:**

| Метод | Опис |
|--------|-------------|
| `setup()` | Створює базу даних, застосовує схему, запускає seedData |
| `execute(fn)` | Виконує тестову функцію з виконавцем (executor) |
| `verify(result, assertions)` | Запускає перевірки (assertions) для результату |
| `getDb()` | Повертає сирий екземпляр Kysely |
| `teardown()` | Знищує базу даних, очищує ресурси |

### createTestExecutor() {#createtestexecutor}

Альтернатива тестовому середовищу в один виклик: обгортає наявну тестову базу даних (наприклад, із `createInMemoryDatabase`) у виконавець із підтримкою плагінів. При `debug: true` додається плагін-реєстратор із низьким пріоритетом, який фіксує кожну перехоплену операцію в повернутому масиві `operations`.

```typescript
import { createInMemoryDatabase, createTestExecutor } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, deleted_at TEXT)
`)

const { executor, operations, cleanup } = await createTestExecutor({
  db,
  plugins: [softDeletePlugin()],
  debug: true
})

// Queries through `executor` are intercepted by the plugins;
// queries through `db` bypass them
const users = await executor.selectFrom('users').selectAll().execute()
expect(operations[0]?.operation).toBe('select')

await cleanup() // destroys the underlying database
```

<!-- doc-snippet: skip -->
```typescript
function createTestExecutor<DB>(
  options: CreateTestExecutorOptions<DB>
): Promise<TestExecutorResult<DB>>
```

Потребує необов'язкової peer-залежності `@kysera/executor` (під капотом виконавець створюється через `createExecutor`).

### Типи для тестування плагінів {#plugin-testing-types}

```typescript
interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}

interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}

interface PluginAssertionOptions {
  expectedOperation?: QueryBuilderContext['operation']
  expectedTable?: string
  shouldModifyQuery?: boolean
}

// Mock executor context for unit-testing plugin hooks without a database
interface MockOperationContext {
  operation: QueryBuilderContext['operation']
  table: string
  executor: Kysely<unknown> | Transaction<unknown>
}

// Options for createTestExecutor()
interface CreateTestExecutorOptions<DB> {
  db: Kysely<DB> // database to wrap (e.g. from createInMemoryDatabase)
  plugins: Plugin[] // plugins to apply to the executor
  debug?: boolean // record intercepted operations on the result's `operations`
}

// Result of createTestExecutor()
interface TestExecutorResult<DB> {
  executor: KyseraExecutor<DB> // plugin-aware executor
  db: Kysely<DB> // the underlying database (bypasses plugins)
  operations: RecordedOperation[] // empty unless debug: true
  cleanup: () => Promise<void> // destroys the underlying database
}
```
