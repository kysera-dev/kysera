---
title: "Testowanie"
description: "Strategie testowania w Kysera"
slug: "/pl/docs/guides/testing"
locale: "pl"
canonicalId: "guides/testing"
canonicalSha256: "b6ebba018bfc84ef"
---

# Testowanie {#testing}

Strategie i narzędzia do testowania aplikacji Kysera.

## Testowanie oparte na transakcjach {#transaction-based-testing}

Najszybsze podejście — każdy test uruchamia się w transakcji, która jest automatycznie wycofywana.

<!-- doc-snippet: skip -->
```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async (trx) => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // No cleanup needed - transaction rolls back!
    })
  })

  it('should find user by ID', async () => {
    await testInTransaction(db, async (trx) => {
      const repos = createRepos(trx)

      const created = await repos.users.create({ ... })
      const found = await repos.users.findById(created.id)

      expect(found).toEqual(created)
    })
  })
})
```

### Punkty zapisu dla zagnieżdżonych transakcji {#savepoints-for-nested-transactions}

Gdy testowany kod otwiera własne zagnieżdżone transakcje, użyj `testWithSavepoints` — tworzy ono punkt zapisu przed treścią testu i wycofuje zmiany do tego punktu po jego zakończeniu (opcjonalny trzeci argument `logger` raportuje nieoczekiwane błędy wycofania):

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async (trx) => {
    await createUserWithProfile(trx, userData)

    const user = await trx.selectFrom('users').selectAll().executeTakeFirst()
    expect(user).toBeDefined()
  })
})
```

### Testowanie na określonym poziomie izolacji {#testing-under-a-specific-isolation-level}

Funkcja `testWithIsolation` uruchamia transakcję z wycofaniem na jawnym poziomie izolacji (`'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`), korzystając ze świadomej dialektu metody `setIsolationLevel()` z Kysely:

```typescript
import { testWithIsolation } from '@kysera/testing'

it('detects write skew under serializable', async () => {
  await testWithIsolation(db, 'serializable', async (trx) => {
    // Test behavior under serializable isolation
  })
})
```

## Fabryki danych testowych {#test-data-factories}

Twórz spójne dane testowe za pomocą fabryk:

```typescript standalone
import { createFactory, createSequenceFactory, createMany } from '@kysera/testing'

// createFactory value functions take NO arguments - they're re-invoked on each build
const userFactory = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  status: 'active'
})

// Override specific fields
const admin = userFactory({ status: 'admin' })

// For sequential data, use createSequenceFactory - it passes a sequence number
const sequencedUser = createSequenceFactory(seq => ({
  email: `user${seq}@example.com`,
  name: `User ${seq}`,
  status: 'active'
}))

const user1 = sequencedUser() // { email: 'user1@...', name: 'User 1', ... }
const user2 = sequencedUser() // { email: 'user2@...', name: 'User 2', ... }

// Generate multiple
const users = createMany(sequencedUser, 10)
```

## Testowanie serwisów {#testing-services}

Testuj serwisy z wstrzykiwaniem zależności:

```typescript standalone
import { expect, it } from 'vitest'
import type { Kysely } from 'kysely'
import { testInTransaction } from '@kysera/testing'
import { createSimpleRepository, type Executor } from '@kysera/repository'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: number }
  profiles: { id: number; user_id: number }
}

function createRepositories(db: Executor<Database>) {
  return {
    users: createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
    profiles: createSimpleRepository<Database, 'profiles', Database['profiles']>(db, 'profiles', row => row)
  }
}

class UserService {
  constructor(private repos: ReturnType<typeof createRepositories>) {}

  createUserWithProfile(data: CreateUserInput) {
    return this.repos.users.transaction(async trx => {
      const repos = createRepositories(trx)
      const user = await repos.users.create(data)
      await repos.profiles.create({ user_id: user.id })
      return user
    })
  }
}

function testProfile(db: Kysely<Database>) {
  it('creates a user and a profile together', async () => {
    await testInTransaction<Database, void>(db, async trx => {
      const service = new UserService(createRepositories(trx))
      const user = await service.createUserWithProfile({ email: 'test@example.com', name: 'Test' })
      const profile = await trx.selectFrom('profiles').select('id')
        .where('user_id', '=', user.id).executeTakeFirst()
      expect(profile).toBeDefined()
    })
  })
}
```

## Testowanie transakcji {#testing-transactions}

Weryfikuj zachowanie wycofywania transakcji:

```typescript
it('should rollback on error', async () => {
  const initialCount = await countRows(db, 'users')

  await expect(
    db.transaction().execute(async trx => {
      const repos = createRepos(trx)
      await repos.users.create({ email: 'test@test.com', name: 'Test' })
      throw new Error('Force rollback')
    })
  ).rejects.toThrow('Force rollback')

  // Verify rollback
  const finalCount = await countRows(db, 'users')
  expect(finalCount).toBe(initialCount)
})
```

## Testowanie wtyczek {#testing-plugins}

Testuj zachowanie wtyczki miękkiego usuwania (soft delete):

```typescript standalone
import { it, expect } from 'vitest'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

type User = Database['users']

function registerSoftDeleteTest(db: Kysely<Database>) {
  it('hides a row until restored', async () => {
    await testInTransaction<Database, void>(db, async trx => {
      const orm = await createORM<Database>(trx, [softDeletePlugin()])
      const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const users = base as typeof base & SoftDeleteMethods<User>
      const created = await users.create({ email: 'test@example.com', name: 'Test User' })
      await users.softDelete(created.id)
      expect(await users.findById(created.id)).toBeNull()
      expect((await users.findWithDeleted(created.id))?.deleted_at).toBeTruthy()
      await users.restore(created.id)
      expect((await users.findById(created.id))?.email).toBe(created.email)
    })
  })
}
```

## Narzędzia do testowania wtyczek {#plugin-testing-utilities}

Pakiet `@kysera/testing` dostarcza dedykowane helpery do testowania wtyczek w izolacji.

### createMockPlugin {#createmockplugin}

Rejestruje każdą przechwyconą operację — przydatne do weryfikacji kompozycji i kolejności wykonywania wtyczek:

```typescript
import { createMockPlugin } from '@kysera/testing'
import { createExecutor } from '@kysera/executor'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => qb // Optional: transform the query or return it unmodified
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])
await executor.selectFrom('users').selectAll().execute()

expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

mockPlugin.reset() // Clear recorded operations
```

### spyOnPlugin {#spyonplugin}

Opakowuje rzeczywistą wtyczkę, rejestrując wywołania przy jednoczesnym zachowaniu jej działania:

```typescript
import { spyOnPlugin } from '@kysera/testing'

const spiedPlugin = spyOnPlugin(softDeletePlugin())
const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')
```

### createInMemoryDatabase {#createinmemorydatabase}

Tworzy bazę danych SQLite w pamięci na podstawie ciągu znaków ze schematem SQL (wymaga `better-sqlite3` jako zależności deweloperskiej):

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<Database>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    deleted_at TEXT
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])
await executor.insertInto('users').values({ email: 'test@example.com' }).execute()
```

### createPluginTestHarness {#createplugintestharness}

Ustrukturyzowane środowisko testowe setup/execute/verify/teardown do testów integracyjnych wtyczek, oparte na bazie danych w pamięci:

```typescript
import { createPluginTestHarness } from '@kysera/testing'

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin()],
  schema: `
    CREATE TABLE posts (
      id INTEGER PRIMARY KEY,
      title TEXT,
      deleted_at TEXT,
      created_at TEXT,
      updated_at TEXT
    )
  `
  // Optional: seedData: async executor => { ... }
})

await harness.setup()

const result = await harness.execute(executor =>
  executor.insertInto('posts').values({ title: 'Test Post' }).returningAll().executeTakeFirst()
)

harness.verify(result, r => {
  expect(r?.created_at).toBeDefined()
  expect(r?.updated_at).toBeDefined()
})

await harness.teardown()
```

Do testów jednostkowych metody `interceptQuery` wtyczki z mockiem konstruktora zapytań, funkcja `assertPluginBehavior(plugin, mockQb, context, assertions)` raportuje, czy wtyczka przechwyciła i zmodyfikowała zapytanie.

## Testowanie bezpieczeństwa (ochrona przed SQL Injection) {#testing-security-sql-injection-prevention}

Kysera domyślnie używa zapytań parametryzowanych. Przetestuj, czy dane wejściowe użytkownika są bezpiecznie obsługiwane:

```typescript standalone
import type { Kysely } from 'kysely'
import { it, expect } from 'vitest'
import { testInTransaction } from '@kysera/testing'

interface Database {
  users: { email: string; name: string; created_at: Date }
}

const columns = ['email', 'name', 'created_at'] as const

function sortColumn(input: string) {
  const column = columns.find(value => value === input)
  if (!column) throw new Error('Invalid sort column')
  return column
}

function checkQueries(db: Kysely<Database>) {
  it('binds values and allows only known identifiers', async () => {
    await testInTransaction(db, async trx => {
      const email = 'legit@example.com'
      await trx.insertInto('users').values({ email, name: 'Legit', created_at: new Date() }).execute()

      const lookup = trx.selectFrom('users').selectAll()
      expect(await lookup.where('email', '=', email).execute()).toHaveLength(1)
      expect(await lookup.where('email', '=', "o'brien@example.com").execute()).toHaveLength(0)

      const column = sortColumn('email')
      const row = await trx.selectFrom('users').select(column)
        .where('email', '=', email).orderBy(column).executeTakeFirstOrThrow()
      expect(row).toHaveProperty('email', email)
      expect(() => sortColumn('unknown_column')).toThrow('Invalid sort column')
    })
  })
}
```

## Strategie czyszczenia bazy danych {#database-cleanup-strategies}

### Transakcja (najszybsza) {#transaction-fastest}

```typescript
await testInTransaction(db, async trx => {
  // Test code - auto rollback
})
```

### Delete (zachowuje sekwencje) {#delete-preserves-sequences}

```typescript
beforeEach(async () => {
  await cleanDatabase(db, 'delete', ['users', 'posts'])
})
```

### Truncate (najdokładniejsza) {#truncate-most-thorough}

```typescript
afterAll(async () => {
  await cleanDatabase(db, 'truncate', ['posts', 'users'])
})
```

Zarówno strategia `'delete'`, jak i `'truncate'` wymagają podania listy tabel.

## Testy integracyjne {#integration-testing}

Testuj z użyciem prawdziwej bazy danych:

```typescript
import { seedDatabase, cleanDatabase } from '@kysera/testing'

describe('Integration', () => {
  beforeAll(async () => {
    // seedDatabase takes a function, not raw data
    await seedDatabase(db, async trx => {
      await trx
        .insertInto('users')
        .values([
          { email: 'alice@example.com', name: 'Alice', status: 'active' },
          { email: 'bob@example.com', name: 'Bob', status: 'active' }
        ])
        .execute()

      await trx
        .insertInto('posts')
        .values([
          { user_id: 1, title: 'Post 1' },
          { user_id: 2, title: 'Post 2' }
        ])
        .execute()
    })
  })

  afterAll(async () => {
    await cleanDatabase(db, 'truncate', ['posts', 'users'])
  })

  it('should handle complex query', async () => {
    const result = await db
      .selectFrom('users')
      .innerJoin('posts', 'posts.user_id', 'users.id')
      .where('users.status', '=', 'active')
      .select(['users.id', 'users.name', db.fn.count('posts.id').as('post_count')])
      .groupBy(['users.id', 'users.name'])
      .execute()

    expect(result.length).toBeGreaterThan(0)
  })
})
```

## Testowanie z użyciem Vitest {#testing-with-vitest}

```typescript example standalone
// vitest.config.ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    pool: 'forks' // Isolated processes for DB tests
  }
})
```

```typescript
// tests/setup.ts
import { db } from './db'

beforeAll(async () => {
  // Run migrations
  await runMigrations(db, migrations)
})

afterAll(async () => {
  await db.destroy()
})
```

## Dobre praktyki {#best-practices}

### 1. Używaj izolacji transakcji {#1-use-transaction-isolation}

<!-- doc-snippet: skip -->
```typescript
// Each test is isolated
await testInTransaction(db, async (trx) => { ... })
```

### 2. Twórz świeże dane dla każdego testu {#2-create-fresh-data-per-test}

```typescript
it('test 1', async () => {
  await testInTransaction(db, async trx => {
    const user = await createTestUser(trx) // Fresh data
    // Test...
  })
})
```

### 3. Testuj przypadki brzegowe {#3-test-edge-cases}

<!-- doc-snippet: skip -->
```typescript
it('should handle not found', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    const found = await repos.users.findById(999999)
    expect(found).toBeNull()
  })
})

it('should handle duplicate', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    await repos.users.create({ email: 'test@test.com', ... })

    await expect(
      repos.users.create({ email: 'test@test.com', ... })
    ).rejects.toThrow(UniqueConstraintError)
  })
})
```

### 4. Testuj walidację {#4-test-validation}

```typescript
it('should validate input', async () => {
  await testInTransaction(db, async trx => {
    const repos = createRepos(trx)

    await expect(repos.users.create({ email: 'invalid', name: '' })).rejects.toThrow()
  })
})
```

## Testowanie parsowania błędów {#testing-error-parsing}

Funkcja `parseDatabaseError()` w Kysera konwertuje surowe błędy sterowników na typowane błędy. **Nie** wykrywa ona dialektu automatycznie — drugi parametr wybiera parser i domyślnie przyjmuje wartość `'postgres'`:

```typescript standalone
import type { Kysely } from 'kysely'
import { it, expect } from 'vitest'
import { testInTransaction } from '@kysera/testing'
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

interface Database { users: { email: string; name: string } }

function checkDuplicateEmail(
  db: Kysely<Database>,
  dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql'
) {
  it('classifies a unique constraint failure', async () => {
    await testInTransaction(db, async trx => {
      const row = { email: 'test@example.com', name: 'Test' }
      const insert = () => trx.insertInto('users').values(row).execute()
      await insert()
      // Transform only the expected database rejection. A successful insert must fail the test.
      const duplicate = insert().catch((cause: unknown) => {
        throw parseDatabaseError(cause, dialect)
      })
      await expect(duplicate).rejects.toBeInstanceOf(UniqueConstraintError)
    })
  })
}
```
