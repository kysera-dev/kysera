---
title: "@kysera/testing"
description: "API-Referenz der Test-Hilfsfunktionen"
slug: "/de/docs/api/testing"
locale: "de"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Test-Hilfsfunktionen für Kysera – Transaktionsisolation, Factories, Seeding und Test-Helfer.

## Installation {#installation}

Als Entwicklungsabhängigkeit installieren:

```bash
npm install --save-dev @kysera/testing
```

## Überblick {#overview}

**Abhängigkeiten:** @kysera/core
**Peer-Abhängigkeiten:** kysely >=0.29.0; optional: @kysera/executor, better-sqlite3

:::info{title="Pakettyp"}
Dies ist ein **Hilfspaket** für Tests. Es ist nicht Teil des Repository-/DAL-Musters – es stellt Test-Helfer bereit, die direkt mit Kysely-Instanzen arbeiten.
:::

## Hauptfunktionen {#key-features}

- **Testen mit Transaktions-Rollback** – Automatisches Rollback für isolierte, schnelle Tests
- **Datenbank-Bereinigungsstrategien** – Mehrere Strategien zum Bereinigen von Testdatenbanken
- **Testdaten-Factories** – Testdaten mit sinnvollen Standardwerten generieren
- **Datenbank-Seeding** – Kombinierbare Seeder für konsistente Testdaten
- **Test-Helfer** – Hilfsfunktionen für Assertions, Warten und Snapshots

## Schnellstart {#quick-start}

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

## Transaktionstests {#transaction-testing}

### testInTransaction() {#testintransaction}

In einer Transaktion testen, die automatisch zurückgerollt wird. **Schnellster Testansatz.**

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

Mit Savepoints für verschachtelte Transaktionstests testen.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Ein optionales drittes `logger`-Argument (Standardwert ist `silentLogger`) empfängt
Warnungen, wenn beim Zurückrollen zum Savepoint ein unerwarteter Fehler auftritt.

### testWithIsolation() {#testwithisolation}

Mit einem bestimmten Transaktionsisolationsgrad testen.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Isolationsgrade:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Verwendet unter der Haube kyselys dialektbewusstes `setIsolationLevel()` — pro Datenbank werden die korrekten
Anweisungen ausgegeben (MySQL setzt den Isolationsgrad *vor* Beginn
der Transaktion; ein rohes `SET TRANSACTION` innerhalb einer aktiven MySQL-Transaktion
würde fehlschlagen). Der Treiber von SQLite ignoriert Isolationseinstellungen (Single-Writer).

## Datenbankbereinigung {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Datenbank mit der angegebenen Strategie bereinigen.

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

Das dritte Argument ist entweder die Tabellenliste oder ein `CleanupOptions`-Objekt
(`{ tables, dialect?, logger? }`). Wenn `dialect` weggelassen wird, versucht `cleanDatabase`,
ihn aus der Kysely-Instanz zu ermitteln; eine explizite Übergabe wird
empfohlen. Die Liste `tables` ist für die Strategien `'delete'` und
`'truncate'` erforderlich.

**Strategien:**

- `'transaction'` – Keine Bereinigung (mit `testInTransaction` verwenden)
- `'delete'` – `DELETE FROM` für jede Tabelle (mittlere Geschwindigkeit, FK-sichere Reihenfolge erforderlich)
- `'truncate'` – `TRUNCATE TABLE` (schnellste Massenbereinigung, behandelt FKs automatisch)

**Sicherheitsfunktionen:**
- **Schutz vor SQL-Injection** – Tabellennamen werden vor der Interpolation in die rohen `TRUNCATE`-Anweisungen mit einem strengen Bezeichner-Regex validiert (muss mit einem Buchstaben oder Unterstrich beginnen; nur Buchstaben, Ziffern und Unterstriche)
- **Quoting von Bezeichnern** – Die Truncate-Pfade für MySQL und MSSQL setzen den validierten Namen zusätzlich in Anführungszeichen (Backticks / eckige Klammern); der PostgreSQL-Pfad interpoliert ihn ohne Anführungszeichen, sodass die Sicherheit auf der Regex-Validierung und nicht auf Escaping beruht

## Testdaten-Factories {#test-data-factories}

### createFactory() {#createfactory}

Generische Testdaten-Factory erstellen.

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

Mehrere Instanzen erstellen.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Factory mit integriertem Sequenzzähler.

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

## Datenbank-Seeding {#database-seeding}

### seedDatabase() {#seeddatabase}

Datenbank mit Testdaten befüllen.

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

Mehrere Seed-Funktionen kombinieren.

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

## Test-Helfer {#test-helpers}

### waitFor() {#waitfor}

Warten, bis eine Bedingung wahr ist.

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

Tabellenzustand für Vergleiche als Snapshot erfassen.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Zeilen in einer Tabelle zählen.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Zusichern, dass eine Zeile existiert.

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

Zusichern, dass keine Zeile existiert.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## TypeScript-Typen {#typescript-types}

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

## Bewährte Praktiken {#best-practices}

### 1. Transaktions-Rollback für Geschwindigkeit verwenden {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Factories einmal definieren {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Seeder kombinieren {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Die richtige Bereinigungsstrategie wählen {#4-choose-right-cleanup-strategy}

- **Transaction**: Am schnellsten (mit `testInTransaction` verwenden)
- **Truncate**: Schnelle Massenbereinigung, behandelt FKs automatisch
- **Delete**: Mittlere Geschwindigkeit, erfordert FK-sichere Reihenfolge

## Plugin-Tests {#plugin-testing}

Hilfsfunktionen zum Testen von Kysera-Plugins in Isolations- und Integrationsszenarien.

### createMockPlugin() {#createmockplugin}

Erstellt ein Mock-Plugin zum Testen von Plugin-Interaktionen und der Ausführungsreihenfolge.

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

**Rückgabewert:**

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

Umschließt ein vorhandenes Plugin, um alle Operationen aufzuzeichnen und dabei das ursprüngliche Verhalten beizubehalten.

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

**Rückgabewert:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Stellt sicher, dass sich ein Plugin bei einer bestimmten Operation wie erwartet verhält.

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

**Rückgabewert:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Erstellt eine In-Memory-SQLite-Datenbank für schnelle, isolierte Plugin-Tests.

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

:::note{title="Abhängigkeit"}
Erfordert `better-sqlite3` als Entwicklungsabhängigkeit:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Erstellt einen strukturierten Test-Harness für Plugin-Integrationstests mit Setup-, Execute-, Verify- und Teardown-Phasen.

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

**Harness-Methoden:**

| Methode | Beschreibung |
|--------|-------------|
| `setup()` | Erstellt Datenbank, wendet Schema an, führt `seedData` aus |
| `execute(fn)` | Führt Testfunktion mit Executor aus |
| `verify(result, assertions)` | Führt Assertions auf dem Ergebnis aus |
| `getDb()` | Gibt rohe Kysely-Instanz zurück |
| `teardown()` | Zerstört Datenbank, bereinigt Ressourcen |

### createTestExecutor() {#createtestexecutor}

Einmalige Alternative zum Harness: umschließt eine vorhandene Testdatenbank (z. B. aus `createInMemoryDatabase`) in einem pluginfähigen Executor. Mit `debug: true` wird ein Recorder-Plugin mit niedriger Priorität angehängt, das jede abgefangene Operation im zurückgegebenen `operations`-Array erfasst.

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

Erfordert das optionale Peer-Paket `@kysera/executor` (der Executor wird unter der Haube über `createExecutor` erstellt).

### Plugin-Testtypen {#plugin-testing-types}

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
