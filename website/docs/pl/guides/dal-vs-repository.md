---
title: "Repository a DAL"
description: "Wybór między wzorcem Repository a Functional DAL"
slug: "/pl/docs/guides/dal-vs-repository"
locale: "pl"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository a Functional DAL {#repository-vs-functional-dal}

Kysera oferuje dwa podejścia do dostępu do danych: **wzorzec Repository** (`@kysera/repository`) oraz **Functional DAL** (`@kysera/dal`). Ten przewodnik pomoże Ci wybrać odpowiednie rozwiązanie dla Twojego projektu.

## Szybki przewodnik wyboru {#quick-decision-guide}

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

## Porównanie architektur {#architecture-comparison}

### Wzorzec Repository {#repository-pattern}

Wzorzec Repository zapewnia **obiektową** abstrakcję dostępu do danych ponad tabelami bazy danych:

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

### Functional DAL {#functional-dal}

Functional DAL dostarcza **komponowalne funkcje zapytań** z automatycznym wnioskowaniem typów:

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

## Porównanie funkcji {#feature-comparison}

| Funkcja | Repository | Functional DAL |
| -------------------------------- | ----------------------------- | ------------------------------- |
| **Paradygmat** | Obiektowy | Funkcyjny |
| **Poziom abstrakcji** | Wysoki (metody repozytorium) | Niski (funkcje zapytań) |
| **Wnioskowanie typów** | Jawne typy generyczne | Automatyczne na podstawie zapytań |
| **Wtyczki przechwytujące zapytania** | ✅ Natywne | ✅ Natywne (przez createExecutor) |
| **Wtyczki rozszerzające repozytorium** | ✅ Natywne | ❌ Nieobsługiwane |
| **Walidacja** | Wbudowana (Zod, Valibot itp.) | Ręczna |
| **API transakcji** | `repo.transaction()` | `withTransaction()` |
| **Rozmiar pakietu** | ~12 KB | ~7 KB |
| **Krzywa uczenia się** | Umiarkowana | Stroma |
| **Kod szablonowy (boilerplate)** | Więcej | Mniej |
| **Tree-shaking** | Średni | Znakomity |
| **Testowanie** | Mockowanie repozytoriów | Mockowanie funkcji/kontekstu |
| **Wsparcie dla wtyczek** | Pełne | Przez createExecutor |

## Szczegółowe omówienie architektury {#architecture-deep-dive}

Zrozumienie, jak wtyczki współpracują z oboma wzorcami, wymaga przyjrzenia się ich architekturze wewnętrznej.

### Architektura systemu wtyczek {#the-plugin-system-architecture}

System wtyczek Kysera opiera się na dwóch odrębnych mechanizmach:

1. **Przechwytywanie zapytań (Query Interceptors)** (`interceptQuery`) - modyfikują konstruktory zapytań przed wykonaniem
2. **Rozszerzenia repozytorium (Repository Extensions)** (`extendRepository`) - dodają nowe metody do repozytoriów

Oba wzorce obsługują **przechwytywanie zapytań** poprzez `@kysera/executor`. Tylko Repository obsługuje **rozszerzenia repozytorium**.

### Model przechwytywania wtyczek {#plugin-interception-model}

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

### Jak KyseraExecutor umożliwia obsługę wtyczek w DAL {#how-kyseraexecutor-enables-dal-plugins}

Funkcja `createQuery` akceptuje zarówno surową instancję Kysely, jak i `KyseraExecutor`:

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

`toContext` rozpoznaje istniejący obiekt `DbContext` po jego znaczniku `DB_CONTEXT_SYMBOL` i przekazuje go bez zmian; wszystko inne (surowa instancja Kysely lub `KyseraExecutor`) jest opakowywane za pomocą `createContext`.

Gdy przekazujesz `KyseraExecutor` do zapytania DAL:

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

`KyseraExecutor` to obiekt **Proxy**, który przechwytuje wywołania `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) oraz `mergeInto`, aplikując wszystkie hooki `interceptQuery` wtyczek przed zwróceniem konstruktora zapytań.

### Różnica techniczna {#the-technical-difference}

| Aspekt | Repository | DAL z createExecutor | DAL bez createExecutor |
| ------------------------- | ------------------------------------- | --------------------------- | --------------------------- |
| **Budowanie zapytań** | Przez metody repozytorium | Bezpośrednie wywołania `ctx.db.xxx()` | Bezpośrednie wywołania `ctx.db.xxx()` |
| **Punkt przechwytywania** | Proxy KyseraExecutor | Proxy KyseraExecutor | Brak |
| **Przechwytywanie zapytań** | ✅ Obsługiwane | ✅ Obsługiwane | ❌ Niedostępne |
| **Rozszerzenia repozytorium** | ✅ Obsługiwane | ❌ Niedostępne | ❌ Niedostępne |
| **Rozszerzanie metod** | `extendRepository` opakowuje metody CRUD | Nie dotyczy — brak metod do opakowania | Nie dotyczy — brak metod do opakowania |

## System wtyczek {#plugin-system}

### Architektura wtyczek {#plugin-architecture}

Wtyczki Kysera mają dwa mechanizmy integracji:

1. **Przechwytywanie zapytań** (`interceptQuery`) - Działa zarówno z Repository, jak i z DAL (przez `KyseraExecutor`)
2. **Rozszerzenia repozytorium** (`extendRepository`) - Działa wyłącznie ze wzorcem Repository

### Jak działają wtyczki {#how-plugins-work}

Wtyczki definiuje się za pomocą następującego interfejsu:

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

### Zachowanie wtyczek w zależności od wzorca {#plugin-behavior-by-pattern}

| Wtyczka | Repository | DAL z KyseraExecutor | DAL bez KyseraExecutor |
| ----------------------- | ----------------------------------------------------- | --------------------------------- | --------------------------------- |
| **@kysera/soft-delete** | Automatycznie filtruje `deleted_at IS NULL` + metody rozszerzające | Automatycznie filtruje `deleted_at IS NULL` | Konieczne ręczne filtrowanie |
| **@kysera/timestamps** | Automatycznie ustawia `created_at`/`updated_at` | Nie dotyczy (używa `extendRepository`) | Konieczne ręczne ustawianie |
| **@kysera/audit** | Automatycznie rejestruje wszystkie zmiany + metody rozszerzające | Nie dotyczy (używa `extendRepository`) | Konieczne ręczne rejestrowanie |
| **@kysera/rls** | Automatycznie filtruje według tenanta, waliduje dostęp | Automatycznie filtruje według tenanta | Kontekst dostępny, ręczne filtry |

**Kluczowa obserwacja:** Wtyczki korzystające wyłącznie z `interceptQuery` (jak filtrowanie soft-delete i filtrowanie RLS) działają z DAL podczas używania `KyseraExecutor`. Wtyczki opierające się na `extendRepository` (jak metoda `restoreFromAudit()` z wtyczki audit czy automatyczne ustawianie znaczników czasu) działają wyłącznie z Repository.

### Przykład: Soft Delete {#example-soft-delete}

**Repository (automatyczne filtrowanie + metody rozszerzające):**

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

**DAL z createExecutor (tylko automatyczne filtrowanie):**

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

**DAL bez createExecutor (filtrowanie ręczne):**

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

## Zgodność z RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository z RLS {#repository-with-rls}

RLS współpracuje bezproblemowo z Repository (automatyczne filtrowanie + walidacja):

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

### DAL z RLS (przez createExecutor) {#dal-with-rls-via-createexecutor}

Filtrowanie RLS działa automatycznie z `createExecutor`:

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

### DAL bez createExecutor (filtrowanie ręczne) {#dal-without-createexecutor-manual-filtering}

Bez `createExecutor` kontekst RLS jest dostępny, ale filtrowanie odbywa się ręcznie:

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

### Obsługa funkcji RLS {#rls-feature-support}

| Funkcja RLS | Repository | DAL z createExecutor | DAL bez createExecutor |
| ------------------------------- | ---------- | ------------------------ | -------------------------- |
| `rlsContext.runAsync()` | ✅ Tak | ✅ Tak | ✅ Tak |
| `rlsContext.getContextOrNull()` | ✅ Tak | ✅ Tak | ✅ Tak |
| `rlsContext.asSystemAsync()` | ✅ Tak | ✅ Tak | ✅ Tak |
| Automatyczne filtrowanie SELECT | ✅ Tak | ✅ Tak | ❌ Nie |
| Automatyczna walidacja mutacji | ✅ Tak | ❌ Nie (metoda rozszerzająca) | ❌ Nie |
| `repo.withoutRLS()` | ✅ Tak | ❌ Nie (metoda rozszerzająca) | ❌ Nie |
| `repo.canAccess()` | ✅ Tak | ❌ Nie (metoda rozszerzająca) | ❌ Nie |

## Obsługa transakcji {#transaction-handling}

Oba wzorce obsługują transakcje, ale udostępniają inne API:

### Transakcje w Repository {#repository-transactions}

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

### Transakcje w DAL {#dal-transactions}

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

## Łączenie obu wzorców (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Możesz używać obu wzorców w tej samej aplikacji, stosując podejście **CQRS-lite** za pomocą `orm.transaction()`:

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

:::tip{title="Wzorzec CQRS-lite"}
Metoda `orm.transaction()` tworzy obiekt `DbContext`, który współpracuje zarówno z wzorcem Repository, jak i DAL. Oba wzorce współdzielą te same mechanizmy przechwytywania zapytań z wtyczek, co zapewnia spójne zachowanie. Repository dodatkowo zyskuje metody rozszerzające z wtyczek.
:::

:::warning{title="Repozytoria nie dołączają automatycznie do transakcji"}
Repozytoria utworzone za pomocą `orm.createRepository()` pozostają powiązane z bazowym obiektem executor. Wywołanie `userRepo.create()` bezpośrednio wewnątrz `orm.transaction()` wykona się **poza** transakcją — zapis nie zostanie wycofany w razie jej przerwania. Zawsze powiąż repozytorium na nowo za pomocą `repo.withTransaction(trx)` wewnątrz funkcji zwrotnej; tak powiązane repozytorium zachowuje wszystkie wtyczki.
:::

## Kiedy używać każdego ze wzorców {#when-to-use-each-pattern}

### Użyj Repository, gdy: {#use-repository-when}

- Potrzebujesz **metod rozszerzających repozytorium** (`restoreFromAudit()`, automatyczne znaczniki czasu w repozytorium)
- Potrzebujesz **automatycznej walidacji** (Zod, Valibot itp.) przy wszystkich operacjach
- Twój zespół preferuje **wzorce OOP**
- Zależy Ci na **spójnym API** dla wszystkich tabel
- Budujesz **tradycyjną architekturę warstwową**
- Potrzebujesz zarówno mechanizmów przechwytywania zapytań, jak i metod rozszerzających z wtyczek

### Użyj DAL z createExecutor, gdy: {#use-dal-with-createexecutor-when}

- Potrzebujesz **wtyczek przechwytujących zapytania** (filtrowanie soft-delete, filtrowanie RLS)
- Potrzebujesz **złożonych, niestandardowych zapytań** wykraczających poza CRUD
- Preferujesz wzorce **programowania funkcyjnego**
- Zależy Ci na **maksymalnym wnioskowaniu typów** z zapytań
- **Rozmiar pakietu** ma kluczowe znaczenie (7 KB vs 12 KB dla repozytorium)
- Stosujesz **Vertical Slice Architecture**
- Chcesz umieszczać zapytania **bezpośrednio przy kodzie funkcji**
- Nie potrzebujesz metod rozszerzających repozytorium

### Użyj DAL bez createExecutor, gdy: {#use-dal-without-createexecutor-when}

- Nie potrzebujesz żadnych wtyczek
- Chcesz **minimalnego narzutu** i bezpośredniego dostępu do Kysely
- Budujesz proste operacje CRUD
- Funkcjonalność wtyczek można w razie potrzeby zaimplementować ręcznie

### Użyj obu wzorców, gdy: {#use-both-when}

- Używasz Repository do **operacji zapisu** z pełną obsługą wtyczek (tworzenie, aktualizacja, usuwanie)
- Używasz DAL do **złożonych operacji odczytu** (raporty, analityka, agregacje)
- Chcesz współdzielić wtyczki poprzez `createExecutor` między oboma wzorcami
- Różne zespoły mają różne preferencje
- Migrujesz stopniowo z jednego wzorca do drugiego

## Przewodnik migracji {#migration-guide}

### Z Repository na DAL {#from-repository-to-dal}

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

### Z DAL na Repository {#from-dal-to-repository}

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
## Dobre praktyki {#best-practices}

### Dla Repository {#for-repository}

1. **Utrzymuj cienkie repozytoria** - wyłącznie dostęp do danych, bez logiki biznesowej
2. **Stosuj wzorzec fabryki** do wstrzykiwania zależności
3. **Definiuj przejrzyste schematy** dla operacji tworzenia i aktualizacji
4. **Nie sortuj wtyczek ręcznie** - kolejność wykonywania wynika z właściwości `priority` wtyczki (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), a nie z kolejności w tablicy

### Dla DAL {#for-dal}

1. **Twórz funkcje zapytań wielokrotnego użytku** dla typowych operacji
2. **Korzystaj z narzędzi do kompozycji** (`compose`, `parallel`, `chain`)
3. **Twórz funkcje pomocnicze middleware** dla aspektów przekrojowych
4. **Używaj `createTransactionalQuery`** dla operacji wymagających transakcji

### Dla obu podejść {#for-both}

1. **Wybierz jeden wzorzec jako główny**, aby uniknąć niejednoznaczności
2. **Udokumentuj swój wybór** w pliku README projektu
3. **Zachowaj spójność** w obrębie każdego modułu i funkcji
4. **Testuj dokładnie** - oba wzorce wymagają odmiennego podejścia do testowania

## Zobacz także {#see-also}

- [Repository API](/pl/docs/api/repository) - Dokumentacja referencyjna wzorca Repository
- [DAL API](/pl/docs/api/dal) - Dokumentacja referencyjna funkcjonalnego DAL
- [Przegląd wtyczek](/pl/docs/plugins/overview) - Architektura systemu wtyczek
- [Wtyczka RLS](/pl/docs/plugins/rls) - Zabezpieczenia na poziomie wierszy (Row-Level Security)
- [Dobre praktyki](/pl/docs/guides/best-practices) - Wzorce produkcyjne
