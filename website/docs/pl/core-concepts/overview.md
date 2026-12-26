---
title: "Przegląd"
description: "Kluczowe koncepcje i architektura Kysera"
slug: "/pl/docs/core-concepts/overview"
locale: "pl"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Przegląd kluczowych koncepcji {#core-concepts-overview}


Kysera to **bezpieczny typowo zestaw narzędzi dostępu do danych** zbudowany na architekturze warstwowej, która pozwala używać dokładnie tego, czego potrzebujesz, zachowując pełne bezpieczeństwo typów i gotowość produkcyjną.

:::info{title="Czym Kysera NIE jest"}
Kysera **nie jest tradycyjnym ORM-em**. Nie zawiera:

- Mapowania encji ani wzorca Active Record
- Unit of Work ani Identity Map
- Leniwego ładowania (lazy loading) ani automatycznego ładowania relacji
- Ukrytego zarządzania stanem ani śledzenia zmian

Zamiast tego Kysera zapewnia lekkie wzorce (Repository, DAL) oraz wtyczki zbudowane na konstruktorze zapytań Kysely.
:::

## Architektura warstwowa {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

Warstwy to poziomy adopcji, a nie zależności między pakietami — każda z nich jest opcjonalna, a pakiety infrastrukturalne znajdują się obok stosu, a nie wewnątrz niego (nic innego od nich nie zależy). Zobacz [Architektura](/pl/docs/core-concepts/architecture), aby poznać rzeczywisty graf zależności.

### Warstwa 0: Fundament Kysely {#layer-0-kysely-foundation}

Możesz używać Kysely bezpośrednio bez żadnej nakładki Kysera:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Warstwa 1: Podstawowe narzędzia {#layer-1-core-utilities}

Minimalny pakiet rdzenia (~8KB) dostarcza niezbędne narzędzia:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Warstwa 2: Warstwa bazowa — ujednolicone wykonywanie {#layer-2-foundation-layer---unified-execution}

Pakiet `@kysera/executor` stanowi **fundament** systemu wtyczek Kysera, zapewniając obsługującą wtyczki nakładkę na Kysely:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Kluczowe funkcje:**

- **Przechwytywanie zapytań (Query Interception)** — wtyczki mogą modyfikować zapytania przed ich wykonaniem
- **Zerowy narzut** — brak spadku wydajności, gdy nie zarejestrowano żadnych wtyczek przechwytujących
- **Bezpieczeństwo typów** — pełne wsparcie TypeScript z zachowaniem typów Kysely
- **Propagacja transakcji** — wtyczki automatycznie działają wewnątrz transakcji
- **Walidacja wtyczek** — wykrywa konflikty, brakujące zależności i zależności cykliczne

**Dlaczego `@kysera/executor` jest fundamentem:**

- **Umożliwia jednolity system wtyczek** — wtyczki działają zarówno ze wzorcem Repository, jak i DAL
- **Przechwytywanie zapytań** — automatyczne filtrowanie (soft-delete, RLS) bez zmian w kodzie
- **Minimalne zależności** — wyspecjalizowany pakiet, od którego zależą zarówno `@kysera/dal`, jak i `@kysera/repository`
- **Propagacja transakcji** — wtyczki działają automatycznie w zagnieżdżonych transakcjach

### Warstwa 1.5: Infrastruktura (opcjonalna) {#layer-15-infrastructure-opt-in}

Dodaj narzędzia produkcyjne z osobnych pakietów:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Warstwa 3: Dostęp do danych {#layer-3-data-access}

Wybierz swój styl dostępu do danych:

**Wzorzec Repository** — ustrukturyzowany CRUD z walidacją i **pełnym wsparciem wtyczek**:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Funkcyjny DAL** — zapytania z wnioskowaniem typów oraz **wsparciem interceptorów zapytań** przez `KyseraExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Wybór między Repository a DAL"}
Oba wzorce obsługują obecnie wtyczki przechwytujące zapytania za pośrednictwem `@kysera/executor`:

- **Repository**: interceptory zapytań + metody rozszerzające (np. `repo.softDelete()`)
- **DAL z KyseraExecutor**: wyłącznie interceptory zapytań (automatyczne filtrowanie)
- **DAL bez KyseraExecutor**: brak wsparcia wtyczek (wszystko ręcznie)

Użyj **Repository**, gdy potrzebujesz metod rozszerzających i walidacji.
Użyj **DAL z KyseraExecutor**, gdy potrzebujesz filtrowania przez wtyczki bez narzutu repozytorium.
Zobacz [Przewodnik Repository vs DAL](/pl/docs/guides/dal-vs-repository), aby zapoznać się ze szczegółowym porównaniem.
:::

### Warstwa 4: Wtyczki {#layer-4-plugins}

Rozszerzaj funkcjonalność repozytorium za pomocą wtyczek:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Kluczowe koncepcje {#key-concepts}

### Ujednolicona warstwa wykonywania {#unified-execution-layer}

Pakiet `@kysera/executor` udostępnia `KyseraExecutor`, nakładkę na Kysely świadomą wtyczek:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Umożliwia to:

1. **Przechwytywanie przez wtyczki** — modyfikowanie zapytań przed wykonaniem
2. **Propagację transakcji** — wtyczki automatycznie działają w transakcjach
3. **Jednolity system wtyczek** — te same wtyczki działają ze wzorcami Repository i DAL

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Typy wtyczek:**

- **Interceptory zapytań** (`interceptQuery`) — działają zarówno z Repository, jak i DAL
- **Rozszerzenia repozytorium** (`extendRepository`) — działają wyłącznie z Repository

### Wzorzec Executor (starszy) {#executor-pattern-legacy}

Typ `Executor` pozwala fabrykom współpracować zarówno z Kysely, jak i Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Wzorzec ten jest obecnie rozszerzony przez `KyseraExecutor`, który wzbogaca go o obsługę wtyczek:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Inteligentna walidacja {#smart-validation}

Kysera stosuje inteligentną strategię walidacji dla optymalnej wydajności:

- **Walidacja danych wejściowych**: zawsze włączona (waliduje dane użytkownika)
- **Walidacja danych wyjściowych**: konfigurowalna (środowisko deweloperskie vs produkcyjne)

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Mapowanie typów {#type-mapping}

Kysera zachowuje pełne bezpieczeństwo typów dzięki trójwarstwowemu systemowi typów:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Co dalej {#whats-next}

- [Architektura](/pl/docs/core-concepts/architecture) — szczegółowe omówienie architektury
- [Wzorzec Repository](/pl/docs/core-concepts/repository-pattern) — dowiedz się więcej o repozytoriach
- [Repository vs DAL](/pl/docs/guides/dal-vs-repository) — wybierz odpowiedni wzorzec dostępu do danych
- [Transakcje](/pl/docs/core-concepts/transactions) — obsługa transakcji
- [Walidacja](/pl/docs/core-concepts/validation) — strategie walidacji
- [Obsługa błędów](/pl/docs/core-concepts/error-handling) — typy błędów i ich parsowanie
