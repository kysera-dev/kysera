---
title: "@kysera/testing"
description: "Dokumentacja API narzędzi do testowania"
slug: "/pl/docs/api/testing"
locale: "pl"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Narzędzia testowe dla Kysera — izolacja transakcji, fabryki, seedowanie i funkcje pomocnicze do testów.

## Instalacja {#installation}

Zainstaluj jako zależność deweloperską:

```bash
npm install --save-dev @kysera/testing
```

## Przegląd {#overview}

**Zależności:** @kysera/core
**Zależności równorzędne (Peer Dependencies):** kysely >=0.29.0; opcjonalne: @kysera/executor, better-sqlite3

:::info{title="Typ pakietu"}
To jest **pakiet narzędziowy** do testowania. Nie stanowi części wzorca Repository/DAL — dostarcza narzędzia pomocnicze do testów współpracujące bezpośrednio z instancjami Kysely.
:::

## Główne funkcje {#key-features}

- **Testowanie z wycofywaniem transakcji** — automatyczne wycofywanie (rollback) dla izolowanych, szybkich testów
- **Strategie czyszczenia bazy danych** — wiele strategii czyszczenia testowych baz danych
- **Fabryki danych testowych** — generowanie danych testowych z rozsądnymi wartościami domyślnymi
- **Seedowanie bazy danych** — komponowalne seedery dla spójnych danych testowych
- **Funkcje pomocnicze do testów** — narzędzia do asercji, oczekiwania i zrzutów stanu (snapshotów)

## Szybki start {#quick-start}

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

## Testowanie z transakcjami {#transaction-testing}

### testInTransaction() {#testintransaction}

Testuje w transakcji, która jest automatycznie wycofywana. **Najszybsze podejście do testowania.**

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

Testuje z punktami zapisu (savepoints) na potrzeby zagnieżdżonego testowania transakcji.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Opcjonalny trzeci argument `logger` (domyślnie `silentLogger`) otrzymuje
ostrzeżenia w przypadku wystąpienia nieoczekiwanego błędu podczas wycofywania do punktu zapisu.

### testWithIsolation() {#testwithisolation}

Testuje z określonym poziomem izolacji transakcji.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Poziomy izolacji:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Wykorzystuje pod spodem metodę `setIsolationLevel()` z Kysely świadomą dialektu — dla każdej bazy danych
emitowane są właściwe instrukcje (MySQL ustawia poziom *przed* rozpoczęciem
transakcji; surowe `SET TRANSACTION` wewnątrz aktywnej transakcji MySQL
zakończyłoby się błędem). Sterownik SQLite ignoruje ustawienia izolacji (pojedynczy pisarz).

## Czyszczenie bazy danych {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Czyści bazę danych przy użyciu określonej strategii.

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

Trzeci argument to lista tabel albo obiekt `CleanupOptions`
(`{ tables, dialect?, logger? }`). Gdy `dialect` zostanie pominięty, `cleanDatabase`
próbuje wykryć go na podstawie instancji Kysely; zalecane jest jednak przekazanie go jawnie. Lista `tables` jest wymagana dla strategii `'delete'` oraz `'truncate'`.

**Strategie:**

- `'transaction'` — brak czyszczenia (używaj z `testInTransaction`)
- `'delete'` — `DELETE FROM` dla każdej tabeli (średnia szybkość, wymagana kolejność bezpieczna dla kluczy obcych FK)
- `'truncate'` — `TRUNCATE TABLE` (najszybsze czyszczenie masowe, automatycznie obsługuje klucze obce FK)

**Funkcje bezpieczeństwa:**
- **Zapobieganie SQL injection** — nazwy tabel są walidowane za pomocą ścisłego wyrażenia regularnego dla identyfikatorów (musi zaczynać się od litery lub podkreślenia; wyłącznie litery, cyfry i podkreślenia) przed interpolacją do surowych instrukcji `TRUNCATE`
- **Cytowanie identyfikatorów** — ścieżki truncate dla MySQL i MSSQL dodatkowo otaczają zwalidowaną nazwę cudzysłowami identyfikatorowymi (backticki / nawiasy kwadratowe); ścieżka PostgreSQL interpoluje ją bez cytowania, więc bezpieczeństwo opiera się na walidacji wyrażeniem regularnym, a nie na eskejpowaniu

## Fabryki danych testowych {#test-data-factories}

### createFactory() {#createfactory}

Tworzy ogólną fabrykę danych testowych.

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

Tworzy wiele instancji.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Fabryka z wbudowanym licznikiem sekwencji.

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

## Seedowanie bazy danych {#database-seeding}

### seedDatabase() {#seeddatabase}

Wypełnia (seeduje) bazę danych danymi testowymi.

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

Łączy wiele funkcji seedujących.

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

## Funkcje pomocnicze do testów {#test-helpers}

### waitFor() {#waitfor}

Czeka, aż warunek będzie prawdziwy.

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

Tworzy zrzut stanu (snapshot) tabeli do porównania.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Zlicza wiersze w tabeli.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Sprawdza (asercja), czy wiersz istnieje.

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

Sprawdza (asercja), czy żaden wiersz nie istnieje.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## Typy TypeScript {#typescript-types}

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

## Dobre praktyki {#best-practices}

### 1. Używaj wycofywania transakcji dla szybkości {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Zdefiniuj fabryki raz {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Komponuj seedery {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Wybierz właściwą strategię czyszczenia {#4-choose-right-cleanup-strategy}

- **Transaction**: najszybsze (używaj z `testInTransaction`)
- **Truncate**: szybkie czyszczenie masowe, automatycznie obsługuje klucze obce (FK)
- **Delete**: średnia szybkość, wymaga kolejności bezpiecznej dla kluczy obcych (FK)

## Testowanie pluginów {#plugin-testing}

Narzędzia do testowania pluginów Kysera w izolacji oraz w scenariuszach integracyjnych.

### createMockPlugin() {#createmockplugin}

Tworzy mock pluginu do testowania interakcji między pluginami oraz kolejności ich wykonywania.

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

**Zwraca:**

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

Opakowuje istniejący plugin, aby rejestrować wszystkie operacje przy jednoczesnym zachowaniu oryginalnego zachowania.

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

**Zwraca:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Weryfikuje, czy plugin zachowuje się zgodnie z oczekiwaniami dla danej operacji.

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

**Zwraca:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Tworzy bazę danych SQLite w pamięci (in-memory) do szybkich, izolowanych testów pluginów.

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

:::note{title="Zależność"}
Wymaga `better-sqlite3` jako zależności deweloperskiej:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Tworzy ustrukturyzowane środowisko testowe (test harness) do testów integracyjnych pluginów z fazami setup, execute, verify i teardown.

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

**Metody środowiska testowego:**

| Metoda | Opis |
|--------|-------------|
| `setup()` | Tworzy bazę danych, stosuje schemat, uruchamia `seedData` |
| `execute(fn)` | Wykonuje funkcję testową za pomocą executora |
| `verify(result, assertions)` | Uruchamia asercje na wyniku |
| `getDb()` | Zwraca surową instancję Kysely |
| `teardown()` | Niszczy bazę danych i zwalnia zasoby |

### createTestExecutor() {#createtestexecutor}

Jednorazowa alternatywa dla środowiska testowego: opakowuje istniejącą testową bazę danych (np. z `createInMemoryDatabase`) w executor świadomy pluginów. Z opcją `debug: true` dołączany jest plugin rejestrujący o niskim priorytecie, który przechwytuje każdą przechwyconą operację w zwracanej tablicy `operations`.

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

Wymaga opcjonalnej zależności równorzędnej `@kysera/executor` (executor jest tworzony pod spodem przez `createExecutor`).

### Typy do testowania pluginów {#plugin-testing-types}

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
