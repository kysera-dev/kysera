---
title: "Przegląd API"
description: "Przegląd dokumentacji API dla wszystkich pakietów Kysera"
slug: "/pl/docs/api/overview"
locale: "pl"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Dokumentacja API {#api-reference}

Kompletna dokumentacja API dla wszystkich pakietów Kysera.

:::info{title="Czym jest Kysera?"}
Kysera to **bezpieczny typowo zestaw narzędzi dostępu do danych** zbudowany na bazie Kysely, a nie tradycyjny ORM. Zapewnia komponowalne wzorce (Repository, DAL) oraz wtyczki do popularnych funkcji bazodanowych, zachowując jednocześnie lekką filozofię Kysely i pełną kontrolę nad SQL.
:::

:::tip{title="Ujednolicona warstwa wykonywania"}
Kysera oferuje teraz **Ujednoliconą warstwę wykonywania** opartą na pakiecie `@kysera/executor`. Ten pakiet bazowy umożliwia płynne działanie wtyczek zarówno ze wzorcem Repository, jak i DAL poprzez przechwytywanie zapytań. [Dowiedz się więcej o architekturze](#architecture-overview).
:::

## Przegląd architektury {#architecture-overview}

Kysera opiera się na architekturze warstwowej, której fundamentem jest `@kysera/executor`:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Kluczowe koncepcje:**

- **@kysera/executor** opakowuje instancje Kysely, dodając obsługę przechwytywania przez wtyczki
- **Przechwytywacze zapytań** (np. filtry miękkiego usuwania, polityki RLS) mają zastosowanie do obsługiwanych wywołań buildera poprzez executor zarówno w kodzie Repository, jak i DAL. Zobacz [ograniczenia przechwytywania](/pl/docs/api/executor#limitations).
- **Rozszerzenia repozytorium** dostarczają metody takie jak `repo.softDelete()` i `repo.restore()` oraz opakowują operacje zapisu w repozytorium na potrzeby znaczników czasu i rejestrowania audytu.

## Indeks pakietów {#package-index}

### Pakiety podstawowe {#core-packages}

| Pakiet                                     | Opis                                                     | Rozmiar bundla |
| ------------------------------------------ | -------------------------------------------------------- | -------------- |
| [@kysera/core](/pl/docs/api/core)             | Podstawowe narzędzia — błędy, paginacja, logger, typy    | ~8 KB          |
| [@kysera/executor](/pl/docs/api/executor)     | **Fundament**: Ujednolicona warstwa wykonywania wtyczek  | ~8 KB          |
| [@kysera/repository](/pl/docs/api/repository) | Wzorzec Repository z walidacją                           | ~22 KB         |
| [@kysera/dal](/pl/docs/api/dal)               | Funkcyjna warstwa dostępu do danych (DAL)                | ~4 KB          |

### Pakiety infrastrukturalne {#infrastructure-packages}

| Pakiet                                        | Opis                                                                            | Rozmiar bundla |
| --------------------------------------------- | ------------------------------------------------------------------------------- | -------------- |
| [@kysera/infra](/pl/docs/api/infra)           | Kontrole kondycji, ponawianie prób, circuit breaker, zamykanie aplikacji       | ~12 KB         |
| [@kysera/dialects](/pl/docs/api/dialects)     | Narzędzia specyficzne dla dialektów — PostgreSQL, MySQL, SQLite, MSSQL          | ~22 KB         |
| [@kysera/debug](/pl/docs/api/debug)           | Logowanie zapytań, profilowanie, formatowanie SQL                               | ~5 KB          |
| [@kysera/testing](/pl/docs/api/testing)       | Narzędzia testowe i fabryki                                                     | ~6 KB          |
| [@kysera/migrations](/pl/docs/api/migrations) | System migracji bazy danych                                                     | ~12 KB         |

### Pakiety wtyczek {#plugin-packages}

| Pakiet                                           | Opis                                             | Rozmiar bundla |
| ------------------------------------------------ | ------------------------------------------------ | -------------- |
| [@kysera/soft-delete](/pl/docs/api/soft-delete) | Funkcjonalność miękkiego usuwania                | ~4 KB          |
| [@kysera/timestamps](/pl/docs/api/timestamps)   | Automatyczne zarządzanie znacznikami czasu       | ~4 KB          |
| [@kysera/audit](/pl/docs/api/audit)             | Kompleksowe rejestrowanie audytu                 | ~12 KB         |
| [@kysera/rls](/pl/docs/api/rls)                 | Row-Level Security dla architektury multi-tenancy | ~53 KB         |

## @kysera/core {#kyseracore}

Podstawowe narzędzia obejmujące obsługę błędów, paginację i logowanie.

| Moduł                                       | Opis                                   |
| ------------------------------------------- | -------------------------------------- |
| [Błędy](/pl/docs/api/core/errors)         | Parsowanie błędów dla wielu baz danych |
| [Paginacja](/pl/docs/api/core/pagination) | Paginacja offsetowa i kursorowa        |
| [Logger](/pl/docs/api/core/logger)        | Konfigurowalny interfejs logowania     |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Zależności pakietów {#package-dependencies}

Zrozumienie hierarchii zależności pomaga w doborze odpowiednich pakietów. Ciągłe strzałki oznaczają zależności uruchomieniowe (runtime), a przerywane — zależności równorzędne (peer dependencies) lub importy samych typów:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Wszystkie cztery pakiety wtyczek zależą w czasie wykonywania od `@kysera/core` i deklarują `@kysera/executor` jako wymaganą zależność równorzędną (peer dependency) dla interfejsu `Plugin`; pakiety `@kysera/audit`, `@kysera/rls` oraz `@kysera/timestamps` deklarują również `@kysera/repository` jako zależność równorzędną dla swoich rozszerzeń repozytorium. W warstwie infrastruktury każdy pakiet zależy od `@kysera/core`, a `@kysera/testing` dodatkowo deklaruje `@kysera/executor` i `better-sqlite3` jako zależności równorzędne.

:::note
Pakiet `@kysera/core` wymienia `@kysera/executor` w swoim polu `dependencies` w npm, ale importuje z niego wyłącznie typy — do paczek wynikowych core nie trafia żaden kod uruchomieniowy executora.
:::

**Możliwości wtyczek:**

| Funkcja wtyczki                               | Działa z Repository | Działa z DAL          |
| --------------------------------------------- | ------------------- | --------------------- |
| Przechwytywacze zapytań (`interceptQuery`)    | ✅ Tak              | ✅ Tak (przez executor) |
| Rozszerzenia repozytorium (`extendRepository`) | ✅ Tak              | ❌ Nie                |

**Przykłady:**

- `@kysera/soft-delete`: Automatyczne filtrowanie działa w obu przypadkach; metoda `repo.softDelete()` tylko w Repository
- `@kysera/rls`: Polityki RLS działają w obu przypadkach; metody walidacji tylko w Repository
- `@kysera/timestamps`: Tylko Repository (nie wymaga przechwytywania zapytań)
- `@kysera/audit`: Tylko Repository (nie wymaga przechwytywania zapytań)

## @kysera/executor {#kyseraexecutor}

**Pakiet bazowy** — Ujednolicona warstwa wykonywania wtyczek umożliwiająca ich działanie zarówno ze wzorcem Repository, jak i DAL. [Pełna dokumentacja →](/pl/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Kluczowa koncepcja:** Opakowuje instancje Kysely z obsługą przechwytywania przez wtyczki, pozwalając na automatyczną modyfikację zapytań (filtrowanie, polityki) przed wykonaniem przy zachowaniu pełnego bezpieczeństwa typów.

**Kluczowe funkcje:**

- Zerowy narzut, gdy nie zarejestrowano żadnych wtyczek przechwytujących
- Automatyczna walidacja wtyczek (konflikty, zależności, zależności cykliczne)
- Propagacja transakcji — wtyczki działają automatycznie w ramach transakcji
- Priorytety wtyczek i rozwiązywanie zależności
- `getRawDb()` do omijania przechwytywaczy w razie potrzeby

**Szybki przykład:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Bezpieczna typowo implementacja wzorca Repository z pełną obsługą wtyczek. [Pełna dokumentacja →](/pl/docs/api/repository)

| Moduł                                            | Opis                            |
| ------------------------------------------------ | ------------------------------- |
| [Factory](/pl/docs/api/repository/factory)       | Funkcje fabrykujące repozytoriów |
| [Validation](/pl/docs/api/repository/validation) | Narzędzia do walidacji          |
| [Types](/pl/docs/api/repository/types)           | Definicje typów                 |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Integracja z wtyczkami:** Wewnętrznie używa `@kysera/executor`, obsługując zarówno przechwytywacze zapytań (`interceptQuery`), jak i rozszerzenia repozytorium (`extendRepository`).

## @kysera/dal {#kyseradal}

Funkcyjna warstwa dostępu do danych (Functional Data Access Layer) do tworzenia komponowalnych zapytań z obsługą przechwytywaczy zapytań przez `KyseraExecutor`. [Pełna dokumentacja →](/pl/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Integracja z wtyczkami:** Współpracuje z `@kysera/executor`, obsługując wtyczki przechwytujące zapytania (soft-delete, RLS itp.). Wtyczki rozszerzające repozytorium nie są dostępne w warstwie DAL.

## @kysera/dialects {#kyseradialects}

Narzędzia specyficzne dla dialektów PostgreSQL, MySQL, SQLite i MSSQL. [Pełna dokumentacja →](/pl/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Kluczowa koncepcja:** Udostępnia ujednolicony interfejs adaptera dla operacji specyficznych dla danego dialektu, co pozwala pisać przenośny kod działający w PostgreSQL, MySQL, SQLite i MSSQL.

**Kluczowe funkcje:**

- Ujednolicony interfejs adaptera dla wszystkich obsługiwanych dialektów
- Parsowanie i budowanie adresów URL połączeń
- Introspekcja bazy danych (tableExists, getTableColumns, getTables)
- Wykrywanie błędów (ograniczenia unique, foreign key, not-null)
- Pomocnicze funkcje SQL specyficzne dla dialektów (escapeIdentifier, getCurrentTimestamp, formatDate)
- Narzędzia testowe (truncateAllTables, getDatabaseSize)

**Szybki przykład:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Narzędzia infrastrukturalne dla aplikacji produkcyjnych.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Narzędzia do debugowania i profilowania.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Narzędzia testowe dla aplikacji Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

System migracji bazy danych.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Pakiety wtyczek {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Oznaczanie rekordów jako usuniętych bez fizycznego ich usuwania.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Automatyczne zarządzanie znacznikami czasu.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Kompleksowe rejestrowanie audytu.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Row-Level Security dla aplikacji multi-tenant.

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
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Podręczny przewodnik {#quick-reference}

### Tworzenie repozytorium {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Surowe schematy Zod nie spełniają interfejsu `ValidationSchema` oczekiwanego przez `schemas` — opakuj je za pomocą `zodAdapter()` (lub `valibotAdapter()` / `typeboxAdapter()` dla innych walidatorów).

### Używanie wtyczek (ujednolicone podejście) {#using-plugins-unified-approach}

Dzięki ujednoliconej warstwie wykonywania możesz utworzyć executor z wtyczkami działającymi zarówno w Repository, jak i w DAL:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Kluczowe uwagi:**

- **Wtyczki przechwytujące zapytania** (soft-delete, RLS) → Dodaj do executora
- **Wtyczki rozszerzające repozytorium** (timestamps, audit) → Dodaj do `createORM` (kontener wtyczek)
- Oba wzorce współdzielą te same przechwytywacze zapytań, zapewniając spójne zachowanie
- `createORM` jest kontenerem wtyczek / menedżerem repozytoriów, a nie tradycyjnym ORM

### Obsługa błędów {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Kontrole kondycji (Health Checks) {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Paginacja {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Transakcje z wtyczkami {#transactions-with-plugins}

Używaj uchwytu transakcji przy każdym zapisie oraz kontekstu wywołania zwrotnego przy każdym odczycie DAL.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Zgodność wersji {#version-compatibility}

| Pakiet | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Wszystkie 13 bibliotek | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` zależność uruchomieniowa | `>=22.18.0` | `>=1.0` |

Przestrzeń robocza korzysta z Kysely 0.29.10. Zod `^4.3.6` jest wymagany przez `@kysera/migrations` i opcjonalny dla `@kysera/repository`. Zobacz [Node.js, Bun i Deno](/pl/docs/guides/runtimes), aby poznać macierz testową sterowników i środowisk uruchomieniowych.
## Obsługa baz danych {#database-support}

Tabela podsumowuje funkcje baz danych. Obsługa w poszczególnych funkcjach pomocniczych może się różnić. W szczególności [funkcje pomocnicze upsert w repozytorium](/pl/docs/api/repository#upsert-helpers) wymagają jawnego podania celu `ON CONFLICT`, a repozytorium nie tłumaczy `RETURNING` na `OUTPUT` w SQL Server.

| Funkcja                           | PostgreSQL                  | MySQL                | SQLite               | MSSQL                |
| --------------------------------- | --------------------------- | -------------------- | -------------------- | -------------------- |
| Klauzula RETURNING                | Natywna                     | Emulowana            | Natywna              | OUTPUT               |
| Kolumny JSONB                     | Natywne                     | Typ JSON             | TEXT                 | NVARCHAR             |
| Indeksy częściowe                 | Obsługiwane                 | Ograniczone          | Obsługiwane          | Filtrowane           |
| Bezpieczeństwo na poziomie wierszy | Natywne + po stronie aplikacji | Po stronie aplikacji | Po stronie aplikacji | Po stronie aplikacji |
| Typ logiczny                      | true/false                  | 1/0                  | 1/0                  | BIT (1/0)            |
| Paginacja                         | LIMIT/OFFSET                | LIMIT/OFFSET         | LIMIT/OFFSET         | OFFSET/FETCH         |
