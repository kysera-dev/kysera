---
title: "@kysera/testing"
description: "Справочник API утилит тестирования Kysera"
slug: "/ru/docs/api/testing"
locale: "ru"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Утилиты тестирования для Kysera — изоляция транзакций, фабрики, заполнение данными и вспомогательные функции для тестов.

## Установка {#installation}

Установите как зависимость для разработки:

```bash
npm install --save-dev @kysera/testing
```

## Обзор {#overview}

**Зависимости:** @kysera/core
**Peer-зависимости:** kysely >=0.29.0; опционально: @kysera/executor, better-sqlite3

:::info{title="Тип пакета"}
Это **вспомогательный пакет** для тестирования. Он не является частью паттерна Repository/DAL и предоставляет утилиты тестирования, которые работают напрямую с экземплярами Kysely.
:::

## Ключевые возможности {#key-features}

- **Тестирование с откатом транзакций** — автоматический откат для изолированных и быстрых тестов
- **Стратегии очистки базы данных** — несколько стратегий очистки тестовых баз данных
- **Фабрики тестовых данных** — генерация тестовых данных с разумными значениями по умолчанию
- **Заполнение базы данных (seeding)** — композируемые сидеры для согласованных тестовых данных
- **Тестовые хелперы** — утилиты для проверок, ожидания и снимков таблиц

## Быстрый старт {#quick-start}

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

## Тестирование в транзакциях {#transaction-testing}

### testInTransaction() {#testintransaction}

Запуск теста в транзакции, которая автоматически откатывается. **Самый быстрый способ тестирования.**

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

Тестирование с точками сохранения (savepoint) для вложенных транзакций.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Необязательный третий аргумент `logger` (по умолчанию `silentLogger`) получает
предупреждения, когда при откате к точке сохранения возникает непредвиденная ошибка.

### testWithIsolation() {#testwithisolation}

Тестирование с заданным уровнем изоляции транзакций.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Уровни изоляции:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Под капотом используется диалект-зависимый метод `setIsolationLevel()` из kysely — для
каждой базы данных формируются корректные выражения (MySQL устанавливает уровень *до*
начала транзакции; сырой `SET TRANSACTION` внутри активной транзакции MySQL завершился бы
ошибкой). Драйвер SQLite игнорирует настройки изоляции (один писатель).

## Очистка базы данных {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Очищает базу данных с использованием выбранной стратегии.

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

Третий аргумент — это либо список таблиц, либо объект `CleanupOptions`
(`{ tables, dialect?, logger? }`). Если `dialect` не указан, `cleanDatabase`
пытается определить его по экземпляру Kysely; рекомендуется передавать его явно.
Список `tables` обязателен для стратегий `'delete'` и `'truncate'`.

**Стратегии:**

- `'transaction'` — без очистки (используйте вместе с `testInTransaction`)
- `'delete'` — DELETE FROM для каждой таблицы (средняя скорость, требуется порядок с учётом внешних ключей)
- `'truncate'` — TRUNCATE TABLE (самая быстрая массовая очистка, автоматически обрабатывает внешние ключи)

**Механизмы безопасности:**
- **Защита от SQL-инъекций** — имена таблиц проверяются строгим регулярным выражением для идентификаторов (должно начинаться с буквы или подчёркивания; допустимы только буквы, цифры и подчёркивания) перед подстановкой в сырые выражения `TRUNCATE`
- **Экранирование идентификаторов** — пути truncate для MySQL и MSSQL дополнительно заключают проверенное имя в кавычки (обратные кавычки / квадратные скобки); путь PostgreSQL подставляет его без кавычек, поэтому безопасность опирается на проверку регулярным выражением, а не на экранирование

## Фабрики тестовых данных {#test-data-factories}

### createFactory() {#createfactory}

Создаёт универсальную фабрику тестовых данных.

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

Создаёт несколько экземпляров.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Фабрика со встроенным счётчиком последовательности.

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

## Заполнение базы данных {#database-seeding}

### seedDatabase() {#seeddatabase}

Заполняет базу данных тестовыми данными.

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

Объединяет несколько функций заполнения (сидеров).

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

## Тестовые хелперы {#test-helpers}

### waitFor() {#waitfor}

Ожидает выполнения условия.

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

Делает снимок состояния таблицы для последующего сравнения.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Подсчитывает количество строк в таблице.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Проверяет, что строка существует.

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

Проверяет, что строка не существует.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## Типы TypeScript {#typescript-types}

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

## Лучшие практики {#best-practices}

### 1. Используйте откат транзакций для скорости {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Определяйте фабрики один раз {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Компонуйте сидеры {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Выбирайте подходящую стратегию очистки {#4-choose-right-cleanup-strategy}

- **Transaction**: самая быстрая (используйте с `testInTransaction`)
- **Truncate**: быстрая массовая очистка, автоматически обрабатывает внешние ключи
- **Delete**: средняя скорость, требует порядка с учётом внешних ключей

## Тестирование плагинов {#plugin-testing}

Утилиты для тестирования плагинов Kysera в изоляции и интеграционных сценариях.

### createMockPlugin() {#createmockplugin}

Создаёт мок-плагин для тестирования взаимодействия плагинов и порядка их выполнения.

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

**Возвращает:**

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

Оборачивает существующий плагин для записи всех операций с сохранением исходного поведения.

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

**Возвращает:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Проверяет, что плагин ведёт себя ожидаемым образом для заданной операции.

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

**Возвращает:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Создаёт базу данных SQLite в памяти для быстрых и изолированных тестов плагинов.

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

:::note{title="Зависимость"}
Требует `better-sqlite3` в качестве зависимости для разработки:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Создаёт структурированный тестовый стенд (harness) для интеграционного тестирования плагинов с фазами подготовки, выполнения, проверки и очистки.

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

**Методы стенда:**

| Метод | Описание |
|--------|-------------|
| `setup()` | Создаёт базу данных, применяет схему, запускает `seedData` |
| `execute(fn)` | Выполняет тестовую функцию с исполнителем (executor) |
| `verify(result, assertions)` | Запускает проверки над результатом |
| `getDb()` | Возвращает сырой экземпляр Kysely |
| `teardown()` | Уничтожает базу данных, освобождает ресурсы |

### createTestExecutor() {#createtestexecutor}

Упрощённая альтернатива стенду: оборачивает существующую тестовую базу данных (например, от `createInMemoryDatabase`) в исполнитель с поддержкой плагинов. При `debug: true` в конец добавляется низкоприоритетный плагин-регистратор, который записывает каждую перехваченную операцию в возвращаемый массив `operations`.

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

Требует опциональную peer-зависимость `@kysera/executor` (под капотом исполнитель создаётся через `createExecutor`).

### Типы тестирования плагинов {#plugin-testing-types}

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
