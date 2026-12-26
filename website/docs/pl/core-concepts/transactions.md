---
title: "Transakcje"
description: "Kompleksowe zarządzanie transakcjami w Kysera"
slug: "/pl/docs/core-concepts/transactions"
locale: "pl"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transakcje {#transactions}

Kysera udostępnia **trzy wzorce transakcji** dla różnych zastosowań, zbudowane na warstwie bazowej **@kysera/executor**. Dzięki temu wtyczki działają automatycznie w transakcjach poprzez spójną propagację wtyczek.

## Przegląd wzorców transakcji {#transaction-patterns-overview}

| Wzorzec | Pakiet | Najlepszy do | Punkty zapisu | Wtyczki |
|---------|--------|--------------|---------------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Zapytania funkcyjne, zagnieżdżone transakcje | ✅ Tak | ✅ Tak |
| **ORM repozytoriów `transaction()`** | `@kysera/repository` | Wiele repozytoriów, złożone przepływy | ✅ Tak (przez DAL) | ✅ Tak |
| **Base Repository `transaction()`** | `@kysera/repository` | Operacje na jednym repozytorium | ✅ Tak (przez DAL) | ✅ Tak (przez DAL) |

:::tip{title="Rekomendacja"}
W większości przypadków użyj **wzorca 1** (DAL `withTransaction`) lub **wzorca 2** (ORM `transaction()`). Zapewniają one obsługę punktów zapisu, propagację wtyczek oraz lepszą kompozycyjność.
:::

## Wzorzec 1: DAL `withTransaction` (zalecany) {#pattern-1-dal-withtransaction-recommended}

**Podstawowe API transakcji z obsługą punktów zapisu i propagacją wtyczek.**

### Kiedy stosować {#use-when}

- Praca z funkcyjnymi zapytaniami DAL
- Potrzeba zagnieżdżonych transakcji (automatyczne punkty zapisu)
- Potrzeba filtrów wtyczek wewnątrz transakcji
- Wymagana maksymalna elastyczność i kontrola

### Możliwości {#features}

✅ Automatyczna obsługa punktów zapisu przy zagnieżdżonych wywołaniach
✅ Zachowane przechwytywanie przez wtyczki
✅ Współpraca z `KyseraExecutor`
✅ Kontrola poziomu izolacji
✅ Wycofywanie zmian przy błędzie z opcjonalną propagacją

### Podstawowy przykład {#basic-example}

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

### Zagnieżdżone transakcje z punktami zapisu {#nested-transactions-with-savepoints}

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

### Z poziomem izolacji {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Dostępne poziomy izolacji:**
- `read uncommitted`
- `read committed` (domyślny w większości baz danych)
- `repeatable read`
- `serializable`

## Wzorzec 2: ORM repozytoriów `transaction()` (zalecany dla wzorca Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**Wysokopoziomowe API transakcji do pracy z wieloma repozytoriami.**

### Kiedy stosować {#use-when-1}

- Korzystanie ze wzorca Repository (`createORM`)
- Konieczność koordynacji wielu repozytoriów
- Oczekiwanie czystego API repozytoriów (bez przekazywania executora)
- Potrzeba korzystania z wtyczek w repozytoriach

### Możliwości {#features-1}

✅ Wewnętrznie używa `withTransaction` (punkty zapisu + wtyczki)
✅ Czyste API — bez przekazywania executora
✅ Działa z repozytoriami rozszerzonymi przez wtyczki
✅ Bezpieczna typowo propagacja kontekstu

### Przykład {#example}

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

:::warning{title="Repozytoria nie dołączają automatycznie do transakcji"}
Repozytoria utworzone za pomocą `orm.createRepository()` pozostają powiązane z bazowym executorem. Wywołanie `userRepo.create()` bezpośrednio wewnątrz `orm.transaction()` wykona się **poza** transakcją — zapis nie zostanie wycofany razem z nią. Zawsze ponownie powiąż repozytorium za pomocą `repo.withTransaction(trx)` wewnątrz callbacku; ponownie powiązane repozytorium zachowuje wszystkie wtyczki.
:::

### Wzorzec CQRS-lite {#cqrs-lite-pattern}

Połącz Repository (zapisy) z DAL (złożone odczyty) w tej samej transakcji:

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

## Wzorzec 3: `transaction()` w Base Repository (proste przypadki z jednym repozytorium) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**Wygodne API transakcji dla operacji na pojedynczym repozytorium. Wewnętrznie deleguje do `withTransaction` z DAL.**

### Kiedy stosować {#use-when-2}

- Operacje na jednym repozytorium
- Potrzeba prostego, czystego API
- Oczekiwanie automatycznej obsługi punktów zapisu i wtyczek

### Możliwości {#features-2}

✅ Obsługa punktów zapisu (przez delegację do DAL)
✅ Propagacja wtyczek (przez delegację do DAL)
✅ Prosty interfejs oparty na callbacku

:::info{title="Szczegół implementacyjny"}
Od wersji v0.7.3 metoda `BaseRepository.transaction()` wewnętrznie deleguje do `withTransaction()` z pakietu `@kysera/dal`, zapewniając pełną obsługę punktów zapisu i wtyczek. Callback otrzymuje surowy obiekt `Transaction<DB>` w celu zachowania kompatybilności wstecznej.
:::

### Przykład {#example-1}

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

### Kiedy zamiast tego użyć wzorca 1 lub 2 {#when-to-use-pattern-12-instead}

Użyj wzorca 1 (DAL) lub wzorca 2 (ORM), gdy potrzebujesz:

- Koordynacji wielu repozytoriów w jednej transakcji
- Dostępu do pełnego obiektu `DbContext` z metadanymi
- Jawnej kontroli nad poziomami izolacji

## Wzorzec Executor {#the-executor-pattern}

Kluczem do obsługi transakcji w Kysera jest typ `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Pozwala to fabrykom repozytoriów współpracować zarówno ze zwykłymi instancjami bazy danych, jak i z transakcjami:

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

## Metody transakcyjne repozytoriów {#repository-transaction-methods}

### Metoda 1: Pakiety repozytoriów {#method-1-repository-bundles}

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

### Metoda 2: Wzorzec ContextAwareRepository {#method-2-contextawarerepository-pattern}

Najczystsze podejście wykorzystujące klasę abstrakcyjną `ContextAwareRepository`:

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

**Zalety:**
- Brak parametru `executor` w każdej metodzie
- Bezpieczeństwo typów: `withExecutor()` zwraca ten sam typ
- Zachowane niestandardowe właściwości

## Zagnieżdżone transakcje i punkty zapisu {#nested-transactions-and-savepoints}

### Automatyczne punkty zapisu (wzorzec 1 i 2) {#automatic-savepoints-pattern-1--2}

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

### Wzorzec 3 również obsługuje punkty zapisu {#pattern-3-also-supports-savepoints}

`transaction` deleguje do `withTransaction` z DAL. Powiąż repozytorium z zewnętrzną transakcją przed zagnieżdżeniem. Ponowne wywołanie `transaction` na oryginalnym repozytorium otwiera niezależną transakcję. Jeśli zagnieżdżone wywołanie zakończy się niepowodzeniem, wyjątek jest propagowany. Przechwytuj odzyskiwalne błędy wewnątrz zewnętrznego callbacku dopiero po pomyślnym wycofaniu do punktu zapisu.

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

### Walidacja punktów zapisu {#savepoint-validation}

- Nazwy punktów zapisu są generowane jako `kysera_sp_<N>`, gdzie `N` pochodzi z globalnego w procesie, monotonicznego licznika w `@kysera/dal` — z definicji unikalnego na wszystkich poziomach zagnieżdżenia
- `@kysera/dal` przed utworzeniem nazwy punktu zapisu sprawdza, czy licznik jest dodatnią liczbą całkowitą, a w przeciwnym razie rzuca opisowy błąd
- Błędy wycofywania zmian są logowane z pełnym kontekstem na potrzeby debugowania

### Składnia punktów zapisu zależna od dialektu {#dialect-specific-savepoint-syntax}

Jedynie MSSQL używa innej składni — PostgreSQL, MySQL oraz SQLite otrzymują identyczne instrukcje:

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

Kysera obsługuje te różnice automatycznie na podstawie dialektu.

## Zachowanie wtyczek w transakcjach {#plugin-behavior-in-transactions}

### Z `withTransaction` lub ORM `transaction()` {#with-withtransaction-or-orm-transaction}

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

### Z `transaction()` w Base Repository {#with-base-repository-transaction}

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

## Awaryjne wyjście z transakcji {#transaction-escape-hatch}

Czasami zachodzi potrzeba pominięcia przechwytywania przez wtyczki wewnątrz transakcji:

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

**Kiedy używać `getRawDb()`:**
- Operacje administracyjne wymagające wglądu we wszystkie dane (włącznie z usuniętymi miękko)
- Debugowanie i skrypty migracji danych
- Zapytania audytowe wymagające pełnej widoczności danych

## Dobre praktyki dotyczące transakcji {#transaction-best-practices}

### 1. Utrzymuj krótkie transakcje {#1-keep-transactions-short}

Minimalizuj czas trwania transakcji, aby unikać rywalizacji o blokady:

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

### 2. Nie mieszaj executorów {#2-dont-mix-executors}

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

### 3. Jawnie obsługuj wycofywanie zmian {#3-handle-rollbacks-explicitly}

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

### 4. Dobieraj poziomy izolacji odpowiednio do potrzeb {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Jawnie obsługuj zagnieżdżone błędy {#5-handle-nested-errors-explicitly}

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

### 6. Unikaj mieszania wzorców {#6-avoid-mixing-patterns}

Wybierz jeden wzorzec na zakres transakcji:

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

## Zarządzanie kontekstem transakcji {#transaction-context-management}

Podczas korzystania ze wzorca DAL lub ORM kontekst transakcji (`DbContext`) przechowuje executor bazy danych oraz stan transakcji:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Pozwala to:
- Przekazywać stan transakcji przez funkcyjne zapytania DAL
- Zachowywać przechwytywanie przez wtyczki pomiędzy zagnieżdżonymi wywołaniami

Jego struktura jest stała i tylko do odczytu — `DbContext` nie przenosi niestandardowych metadanych. Dla opcji wtyczek na poziomie pojedynczego zapytania użyj `withPluginMetadata()` z `@kysera/executor`, a dla kontekstu użytkownika lub najemcy użyj kontekstu RLS (`rlsContext` z `@kysera/rls`).

## Obsługa błędów i wycofywanie zmian {#error-handling-and-rollbacks}

### Automatyczne wycofywanie zmian {#automatic-rollback}

Wszystkie wzorce transakcji automatycznie wycofują zmiany w przypadku błędów:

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

### Częściowe wycofywanie z punktami zapisu {#partial-rollback-with-savepoints}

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

## Kwestie zależne od dialektu {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Pełna obsługa wszystkich poziomów izolacji
- Doskonała obsługa punktów zapisu
- Izolacja `SERIALIZABLE` wykorzystuje SSI (Serializable Snapshot Isolation)
- Bardzo dobrze radzi sobie z wysoką współbieżnością

### MySQL {#mysql}

- Silnik InnoDB jest wymagany do obsługi transakcji
- `READ UNCOMMITTED` oraz `SERIALIZABLE` zachowują się inaczej niż w PostgreSQL
- Punkty zapisu są obsługiwane w InnoDB
- Silnik MyISAM NIE obsługuje transakcji

### SQLite {#sqlite}

- Ograniczona obsługa poziomów izolacji (tylko `SERIALIZABLE` i `READ UNCOMMITTED`)
- Pełna obsługa punktów zapisu
- Model pojedynczego piszącego (współbieżne odczyty, wyłączne zapisy)
- Rozważ tryb WAL dla lepszej współbieżności

### MSSQL (SQL Server) {#mssql-sql-server}

- Pełna obsługa transakcji ze wszystkimi poziomami izolacji
- Używa `SAVE TRANSACTION` zamiast `SAVEPOINT`
- Obsługuje izolację migawkową (podobną do MVCC w PostgreSQL)
- Doskonała obsługa złożonych zagnieżdżonych transakcji

## Testowanie z użyciem transakcji {#testing-with-transactions}

Wykorzystuj wycofywanie transakcji do szybkich, izolowanych testów:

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

## Kiedy stosować poszczególne wzorce {#when-to-use-each-pattern}

### Użyj DAL `withTransaction`, jeśli: {#use-dal-withtransaction-if}

✅ Pracujesz głównie z zapytaniami funkcyjnymi
✅ Potrzebujesz kontroli nad zagnieżdżonymi transakcjami
✅ Wymagana jest maksymalna elastyczność
✅ Budujesz własne przepływy transakcyjne

### Użyj ORM `transaction()`, jeśli: {#use-orm-transaction-if}

✅ Intensywnie korzystasz ze wzorca Repository
✅ Koordynujesz wiele repozytoriów
✅ Chcesz czystego, wysokopoziomowego API
✅ Potrzebujesz wtyczek w repozytoriach

### Użyj `transaction()` w Base Repository, jeśli: {#use-base-repository-transaction-if}

✅ Masz pojedyncze repozytorium i prostą operację
✅ Chcesz automatycznej propagacji wtyczek (wewnętrznie deleguje do DAL)
✅ Chcesz obsługi punktów zapisu (przez delegację do DAL)
✅ Jest to odizolowane, samodzielne zadanie

## Przewodnik migracji {#migration-guide}

### Z wzorca Base Repository do wzorca DAL {#from-base-repository-pattern-to-dal-pattern}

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

Ta zmiana dodaje:
- ✅ Obsługę punktów zapisu dla wywołań zagnieżdżonych
- ✅ Propagację wtyczek
- ✅ Spójność ze wzorcami DAL/ORM

### Zmiany łamiące zgodność wsteczną {#breaking-change-considerations}

Zmiana sygnatury z `Transaction<DB>` na `DbContext<DB>` jest minimalna:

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

Dodaj prefiks `ctx.db.` do odwołań do transakcji — to wszystko!

## Dodatkowe zasoby {#additional-resources}

Szczegółowe przykłady implementacji znajdziesz w:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Zagnieżdżone: `packages/testing/test/transaction.test.ts`

W przypadku zgłoszeń lub dyskusji odwiedź [repozytorium Kysera na GitHubie](https://github.com/kysera-dev/kysera).
