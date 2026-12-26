---
title: "Przewodnik migracji v0.6 → v0.7"
description: "Aktualizacja Kysera z wersji v0.6 do v0.7"
slug: "/pl/docs/guides/migration-v07"
locale: "pl"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Przewodnik migracji: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Ten przewodnik opisuje migrację z Kysera v0.6 do v0.7, w której wprowadzono **ujednoliconą warstwę wykonywania** — istotne usprawnienie architektoniczne umożliwiające płynne działanie wtyczek zarówno ze wzorcem Repository, jak i DAL.

## Przegląd {#overview}

**Wersja 0.7** to duże wydanie, które wprowadza:

- **@kysera/executor** — nowy pakiet bazowy do wykonywania zapytań z obsługą wtyczek
- **Ujednolicony system wtyczek** — wtyczki działają teraz zarówno ze wzorcem Repository, jak i DAL
- **Obsługa MSSQL (SQL Server)** — pełne wsparcie dla Microsoft SQL Server
- **Paginacja świadoma dialektu** — paginacja zoptymalizowana pod kątem każdego dialektu bazy danych
- **Ulepszona architektura wtyczek** — wyższa wydajność i większa elastyczność

:::tip{title="Brak zmian niekompatybilnych wstecz dla większości użytkowników"}
Jeśli korzystasz z Repository lub DAL bez wtyczek, **nie są wymagane żadne zmiany w kodzie**. API w wersji v0.7 jest kompatybilne wstecz. Ten przewodnik koncentruje się na użytkownikach, którzy chcą wykorzystać nowe możliwości wtyczek.
:::

## Co nowego w wersji v0.7 {#whats-new-in-v07}

### 1. Ujednolicona warstwa wykonywania (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

Największą zmianą w wersji v0.7 jest wprowadzenie `@kysera/executor` — nowego pakietu bazowego umieszczonego pomiędzy Kysely a Twoją warstwą dostępu do danych:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

W wersji v0.6 każdy wzorzec komunikował się bezpośrednio z Kysely, więc logika wtyczek znajdowała się (i kończyła) wewnątrz Repository. W wersji v0.7 oba wzorce współdzielą jeden executor, który stosuje to samo przechwytywanie zapytań przez wtyczki do każdego zapytania niezależnie od tego, który wzorzec je wywołał.

**Kluczowe korzyści:**

- **Jeden system wtyczek** — pisz wtyczki raz, używaj zarówno w Repository, jak i w DAL
- **Zerowy narzut** — brak spadku wydajności, gdy wtyczki nie są aktywne
- **Bezpieczeństwo typów** — pełna obsługa TypeScript z zachowaniem typów Kysely
- **Propagacja transakcji** — wtyczki działają automatycznie wewnątrz transakcji

### 2. Usprawnienia systemu wtyczek {#2-plugin-system-improvements}

**Architektura wtyczek w v0.6:**
- Przechwytywanie zapytań działało wyłącznie ze wzorcem Repository
- Wzorzec DAL nie obsługiwał wtyczek
- Każdy wzorzec miał własny mechanizm ładowania wtyczek

**Architektura wtyczek w v0.7:**
- `createExecutor` zapewnia ujednolicone przechwytywanie zapytań przez wtyczki
- Zarówno Repository, jak i DAL mogą korzystać z wtyczek przechwytujących zapytania
- Repository dodatkowo obsługuje wtyczki rozszerzające (restore(), softDelete() itd.)
- Spójne działanie wtyczek we wszystkich wzorcach

### 3. Obsługa MSSQL (SQL Server) {#3-mssql-sql-server-support}

Dodano pełną obsługę Microsoft SQL Server:

- Paginacja specyficzna dla MSSQL z użyciem `OFFSET/FETCH NEXT`
- Paginacja kursorowa z optymalizacją przy użyciu klauzuli `TOP`
- Poprawne wykrywanie dialektu i generowanie SQL
- Wszystkie funkcje paginacji akceptują opcjonalny parametr `dialect: 'mssql'`

### 4. Paginacja świadoma dialektu {#4-dialect-aware-pagination}

Funkcje paginacji są teraz zoptymalizowane pod kątem każdej bazy danych:

| Baza danych | Paginacja offsetowa   | Paginacja kursorowa        |
| ----------- | --------------------- | -------------------------- |
| PostgreSQL  | `LIMIT/OFFSET`        | Standardowe klauzule WHERE |
| MySQL       | `LIMIT/OFFSET`        | Standardowe klauzule WHERE |
| SQLite      | `LIMIT/OFFSET`        | Standardowe klauzule WHERE |
| MSSQL       | `OFFSET/FETCH NEXT`   | Klauzula `TOP`             |

## Zmiany niekompatybilne wstecz {#breaking-changes}

:::warning{title="Zmiany niekompatybilne wstecz"}
Choć wersja v0.7 jest w większości kompatybilna wstecz, należy zwrócić uwagę na kilka zmian powodujących niezgodność.
:::

### 1. Zależności pakietów {#1-package-dependencies}

Pakiet `@kysera/executor` jest teraz podstawą systemu wtyczek:

- `@kysera/repository` i `@kysera/dal` zawierają go jako **zwykłą zależność (dependency)** — instaluje się automatycznie wraz z nimi
- Pakiety wtyczek (`@kysera/soft-delete`, `@kysera/rls` itd.) deklarują go jako **zależność równorzędną (peer dependency)**

**Wymagane działanie:** Dodaj `@kysera/executor` jawnie tylko wtedy, gdy importujesz z niego bezpośrednio (np. `createExecutor`) lub gdy Twój menedżer pakietów nie instaluje automatycznie zależności peer dependencies:

```bash
pnpm add @kysera/executor
```

### 2. Zmiany w architekturze wtyczek {#2-plugin-architecture-changes}

**v0.6:** Wtyczki były przekazywane bezpośrednio do `createORM()` lub fabryk repozytoriów.

**v0.7:** Wtyczki są najpierw ładowane za pomocą `createExecutor()`, a następnie executor jest przekazywany do `createORM()`.

**Przed (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Po (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="Uproszczone API"}
W rzeczywistości w wersji v0.7 funkcja `createORM()` dla wygody nadal akceptuje wtyczki! Oba podejścia działają:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Użyj **Podejścia 2**, jeśli korzystasz jednocześnie ze wzorców Repository i DAL ze współdzielonymi wtyczkami.
:::

### 3. Obsługa wtyczek w DAL {#3-dal-plugin-support}

**v0.6:** Zapytania DAL nie miały **żadnej obsługi wtyczek**. Całe filtrowanie odbywało się ręcznie.

**v0.7:** Zapytania DAL obsługują wtyczki poprzez `createExecutor()`.

**Przed (v0.6) — ręczne filtrowanie:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Po (v0.7) — automatyczne filtrowanie:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. Paginacja w MSSQL wymaga ORDER BY {#4-mssql-pagination-requires-order-by}

Składnia `OFFSET/FETCH NEXT` w MSSQL **wymaga** klauzuli `ORDER BY`:

**Przed (v0.6) — mogło działać bez ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Po (v0.7) — MSSQL wymaga ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Określanie dialektu"}
Parametr `dialect` **nie** jest wykrywany automatycznie — funkcje `paginate` i `paginateCursor` generują standardowy SQL `LIMIT/OFFSET`, chyba że jawnie go przekażesz. PostgreSQL, MySQL i SQLite działają bez niego; w przypadku MSSQL musisz przekazać `dialect: 'mssql'`. Aby ustalić dialekt w czasie wykonywania, użyj `detectDialect(db)` z `@kysera/core`.
:::

## Kroki migracji {#migration-steps}

### Krok 1: Zaktualizuj zależności {#step-1-update-dependencies}

Zaktualizuj wszystkie pakiety Kysera do wersji v0.7.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Nowość w v0.7:**
- `@kysera/executor` jest teraz wymagany podczas korzystania z wtyczek

### Krok 2: Zaktualizuj importy {#step-2-update-imports}

W przypadku podstawowego użycia nie trzeba zmieniać importów. Jeśli korzystasz z wtyczek, warto zaimportować `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Krok 3: Zaktualizuj wzorzec Repository (jeśli używasz wtyczek) {#step-3-update-repository-pattern-if-using-plugins}

Jeśli używasz wzorca Repository z wtyczkami:

**Przed (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Po (v0.7) — opcja 1 (kompatybilna wstecz):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Po (v0.7) — opcja 2 (zalecana dla DAL + Repository):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Dlaczego opcja 2?** Jeśli używasz jednocześnie wzorców Repository i DAL, opcja 2 pozwala **współdzielić ten sam executor i wtyczki** w obu wzorcach.

### Krok 4: Zaktualizuj wzorzec DAL (NOWA obsługa wtyczek) {#step-4-update-dal-pattern-new-plugin-support}

Wzorzec DAL obsługuje teraz wtyczki poprzez `createExecutor`:

**Przed (v0.6) — bez wtyczek:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Po (v0.7) — z wtyczkami:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Transakcje również działają:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Krok 5: Zaktualizuj paginację dla MSSQL (jeśli dotyczy) {#step-5-update-pagination-for-mssql-if-applicable}

Jeśli używasz MSSQL, upewnij się, że wszystkie zapytania z paginacją offsetową zawierają klauzulę `ORDER BY`:

**Przed (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Po (v0.7) — MSSQL wymaga ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Paginacja kursorowa (zoptymalizowana pod kątem MSSQL):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Krok 6: Zaktualizuj testy {#step-6-update-tests}

Jeśli testujesz kod z wtyczkami, zaktualizuj konfigurację testów:

**Przed (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Po (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Zwalnianie zasobów"}
Zawsze wywołuj `destroyExecutor(executor)` w testach lub podczas zamykania aplikacji, aby wyczyścić zasoby wtyczek (połączenia, timery itp.). Metoda `executor.destroy()` niszczy wyłącznie bazową instancję Kysely — **nie** uruchamia hooków `onDestroy` wtyczek.
:::

## Nowe funkcje w wersji v0.7 {#new-features-in-v07}

### 1. Wzorzec CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Możesz teraz używać jednocześnie wzorców Repository i DAL w tej samej aplikacji ze **współdzielonymi wtyczkami**:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Korzyści:**
- Repository do operacji zapisu (z metodami rozszerzającymi takimi jak `softDelete()`, `restore()`)
- DAL do złożonych odczytów (lepsze wnioskowanie typów, mniejszy narzut)
- Współdzielone wtyczki w obu wzorcach
- Jedna transakcja obejmująca oba wzorce

### 2. Konfiguracja executora {#2-executor-configuration}

Konfiguruj zachowanie wtyczek w czasie wykonywania:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Hooki cyklu życia wtyczek {#3-plugin-lifecycle-hooks}

Wtyczki obsługują teraz hooki cyklu życia `onInit` i `onDestroy`:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Walidacja wtyczek {#4-plugin-validation}

Automatyczna walidacja wtyczek wykrywa konflikty i brakujące zależności:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Sprawdzenia walidacyjne:**
- Zduplikowane nazwy wtyczek
- Brakujące zależności
- Kolidujące wtyczki
- Zależności cykliczne

### 5. Surowy dostęp do bazy danych {#5-raw-database-access}

Pomiń przechwytywanie przez wtyczki, gdy zajdzie taka potrzeba:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Przypadki użycia:**
- Operacje administracyjne wymagające pełnego dostępu do bazy danych
- Wewnętrzne zapytania wtyczek (unikanie podwójnego filtrowania)
- Zapytania krytyczne pod względem wydajności

### 6. Testowanie na wielu bazach danych {#6-multi-database-testing}

Podczas sprawdzania migracji względem bieżącej kopii roboczej Kysera uruchom zestaw testów dla wielu baz danych na tymczasowych usługach. Polecenie główne deleguje wykonanie do `xec test-docker`. Docker Compose dostarcza PostgreSQL i MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Jeśli środowisko CI udostępnia już dedykowane usługi testowe, skonfiguruj hosty i porty, poczekaj na ich gotowość i uruchom zestaw testów bezpośrednio.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Informacje o wycofywaniu funkcji {#deprecation-notices}

### 1. Bezpośrednia instancja Kysely z wtyczkami (łagodne wycofanie) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Co zostało wycofane:**
Przekazywanie surowych instancji Kysely do Repository lub DAL podczas korzystania z wtyczek.

**Obecne zachowanie (v0.7):**
Nadal działa, ale wtyczki nie będą przechwytywać zapytań w DAL.

**Zalecane podejście:**
Użyj `createExecutor()`, aby uzyskać obsługę wtyczek:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Harmonogram:**
- v0.7: Łagodne wycofanie (ostrzeżenie w dokumentacji)
- v0.8: Ostrzeżenie o wycofaniu w konsoli
- v1.0: Executor może stać się wymagany dla wtyczek

### 2. Funkcje pomocnicze w @kysera/dialects (łagodne wycofanie) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Co zostało wycofane:**
Funkcje pomocnicze takie jak `tableExists(db, table, dialect)`.

**Zalecane podejście:**
Użyj wzorca adaptera:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Harmonogram:**
- v0.7: Łagodne wycofanie (zalecenie w dokumentacji)
- Przyszłe wersje: Mogą zostać usunięte na rzecz wzorca adaptera

## Rozwiązywanie problemów {#troubleshooting}

### Problem: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Przyczyna:** Brakująca zależność równorzędna (peer dependency).

**Rozwiązanie:** Zainstaluj `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Problem: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Przyczyna:** Składnia `OFFSET/FETCH NEXT` w MSSQL wymaga klauzuli ORDER BY.

**Rozwiązanie:** Dodaj `.orderBy()` do zapytania:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Problem: Wtyczki nie działają w zapytaniach DAL {#issue-plugins-not-applying-in-dal-queries}

**Przyczyna:** Przekazywanie surowej instancji Kysely zamiast executora.

**Rozwiązanie:** Utwórz executor i przekaż go do zapytań DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Problem: Wyciek pamięci w testach {#issue-memory-leak-in-tests}

**Przyczyna:** Brak zniszczenia executora po testach.

**Rozwiązanie:** Wywołaj `destroyExecutor(executor)` podczas czyszczenia po testach:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Problem: Błędy typów po aktualizacji {#issue-type-errors-after-upgrade}

**Przyczyna:** Nieaktualne definicje typów.

**Rozwiązanie:** Wyczyść pamięć podręczną i zbuduj projekt ponownie:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Kwestie wydajności {#performance-considerations}

### Zerowy narzut przy braku wtyczek {#zero-overhead-when-no-plugins}

Executor ma **zerowy narzut**, gdy nie zarejestrowano żadnych wtyczek lub gdy wtyczki nie używają interceptorów:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Narzut przechwytywania przez wtyczki {#plugin-interception-overhead}

Wyniki benchmarków (względem czystego Kysely):

| Scenariusz                   | Narzut   |
| ---------------------------- | -------- |
| Czyste Kysely                | 1.0x     |
| Executor bez wtyczek         | ~1.0x    |
| Executor z 1 wtyczką         | ~1.1x    |
| Executor z 3 wtyczkami       | ~1.2x    |
| Executor z 5 wtyczkami       | ~1.3x    |

**Optymalizacja:** Używaj konkretnych wtyczek tylko tam, gdzie są potrzebne, zamiast rejestrować je globalnie.

### Wydajność transakcji {#transaction-performance}

Transakcje dziedziczą wtyczki przy minimalnym narzucie:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Aktualizacje testowania {#testing-updates}

### Testowanie na wielu bazach danych {#multi-database-testing}

Aby w aktualnie pobranym repozytorium Kysera uwzględnić eksperymentalny SQL Server obok PostgreSQL i MySQL, użyj tej samej [konfiguracji Docker](/pl/docs/guides/multi-database#docker-setup) z flagą `--mssql`. Xec odpowiada za uruchomienie, wykonanie testów i czyszczenie środowiska.

```bash
pnpm test:docker --mssql
```

### Narzędzia testowe {#test-utilities}

Nowe narzędzia testowe w wersji v0.7:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Następne kroki {#next-steps}

Po migracji do wersji v0.7:

1. **Przeczytaj dokumentację Executora:** [Dokumentacja API](/pl/docs/api/executor)
2. **Poznaj możliwości wtyczek:** [Przegląd wtyczek](/pl/docs/plugins/overview)
3. **Zapoznaj się z dobrymi praktykami:** [Przewodnik po dobrych praktykach](/pl/docs/guides/best-practices)
4. **Wypróbuj wzorzec CQRS-lite:** [Przewodnik Repository vs DAL](/pl/docs/guides/dal-vs-repository)
5. **Sprawdź obsługę MSSQL:** [API dialektów](/pl/docs/api/dialects)

## Uzyskiwanie pomocy {#getting-help}

Jeśli napotkasz problemy podczas migracji:

- **Dokumentacja:** Sprawdź [Dokumentację API](/pl/docs/api/overview)
- **GitHub Issues:** [Zgłoś błąd lub zadaj pytanie](https://github.com/kysera-dev/kysera/issues)

## Zobacz też {#see-also}

- [Executor API](/pl/docs/api/executor) - Pełna dokumentacja executora
- [Repository API](/pl/docs/api/repository) - Dokumentacja wzorca Repository
- [DAL API](/pl/docs/api/dal) - Dokumentacja funkcyjnego DAL
- [Dobre praktyki](/pl/docs/guides/best-practices) - Wzorce produkcyjne
- [Repository vs DAL](/pl/docs/guides/dal-vs-repository) - Porównanie wzorców
- [Przewodnik po paginacji](/pl/docs/guides/pagination) - Obsługa paginacji w MSSQL
- [Dialects API](/pl/docs/api/dialects) - Obsługa wielu baz danych
