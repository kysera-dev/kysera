---
title: "Architektura"
description: "Zrozumienie projektu architektonicznego i wzorców Kysera"
slug: "/pl/docs/core-concepts/architecture"
locale: "pl"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Architektura {#architecture}


Kysera opiera się na modularnej, warstwowej architekturze zaprojektowanej z myślą o elastyczności, bezpieczeństwie typów i gotowości produkcyjnej. Architektura składa się z trzech głównych warstw: **Core Utilities** → **Executor (Fundament)** → **Data Access Patterns (DAL/Repository)**.

## Zasady projektowania {#design-principles}

### 1. Minimalny rdzeń, reszta opcjonalna {#1-minimal-core-optional-everything}

Pakiet core jest celowo minimalny (~8KB):

- Obsługa błędów i kody błędów
- Pomocniki paginacji (opartej na offset oraz kursorowej)
- Definicje typów (Executor, Timestamps itd.)
- Interfejs loggera

Narzędzia infrastrukturalne (health, retry, debug, testing) są osobnymi pakietami opt-in:

- `@kysera/infra` - Health checks, retry, circuit breaker, shutdown
- `@kysera/debug` - Logowanie zapytań, profilowanie, formatowanie SQL
- `@kysera/testing` - Narzędzia testowe (rollback transakcji, fabryki)

Wszystko inne (wzorzec repozytorium, wtyczki) jest opcjonalne i wspiera tree-shaking.

### 2. Minimalne zależności zewnętrzne {#2-minimal-external-dependencies}

Pakiety rdzeniowe mają minimalne zależności uruchomieniowe:

- `@kysera/executor` ma zero zależności uruchomieniowych (wyłącznie `kysely` jako peer dependency)
- `@kysera/core` wymienia `@kysera/executor` jako zależność, ale importuje z niego wyłącznie typy
- Wszystkie pozostałe pakiety rdzeniowe zależą wyłącznie od wewnętrznych pakietów Kysera

```json
{
  "dependencies": {
    "@kysera/executor": "workspace:*"
  },
  "peerDependencies": {
    "kysely": ">=0.29.0"
  }
}
```

Zapewnia to:

- Minimalną powierzchnię ataku
- Brak narzutu ze strony zależności przechodnich
- Pełną kontrolę nad wykonywaniem kodu
- Eksporty przyjazne dla tree-shakingu

### 3. Architektura wyłącznie ESM {#3-esm-only-architecture}

Kysera jest w pełni oparty na ESM dla nowoczesnych środowisk:

```json
{
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

Korzyści:

- Szybsze ładowanie modułów
- Lepszy tree-shaking
- Kompatybilność z Deno i Bun
- Brak narzutu CommonJS

### 4. Tryb ścisły TypeScript {#4-typescript-strict-mode}

Wszystkie pakiety korzystają z najbardziej rygorystycznej konfiguracji TypeScript:

```json
{
  "compilerOptions": {
    "strict": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true
  }
}
```

## Architektura 3-warstwowa {#3-layer-architecture}

Współczesna architektura wykorzystuje **@kysera/executor** jako warstwę bazową:

```mermaid
flowchart TB
    app(["User Application"])

    subgraph patterns["Layer 3 · Data access patterns — choose your style"]
        repo["@kysera/repository<br/>CRUD · validation · plugin extensions"]
        dal["@kysera/dal<br/>functional queries · type inference"]
    end

    subgraph plugins["Plugin layer"]
        direction LR
        sd["soft-delete"]
        au["audit"]
        ts["timestamps"]
        rlsp["rls"]
    end

    executor["Layer 2 · Foundation — @kysera/executor<br/>query interception · transaction propagation · plugin validation"]

    subgraph support["Layers 1 and 1.5 · Utility packages"]
        core["@kysera/core<br/>errors · pagination · types · logger"]
        infra["@kysera/infra<br/>health · retry"]
        dbg["@kysera/debug<br/>logging · profiling"]
        tst["@kysera/testing<br/>factories · isolation"]
    end

    kysely["Layer 0 · Kysely<br/>type-safe SQL query builder"]

    subgraph drivers["Database drivers"]
        direction LR
        pg["PostgreSQL"]
        my["MySQL"]
        sq["SQLite"]
        ms["MSSQL"]
    end

    app --> patterns
    patterns --> executor
    plugins -. "register · intercept every query" .-> executor
    patterns -. "uses" .-> core
    executor --> kysely
    kysely --> drivers
```

Ciągła ścieżka to ścieżka zapytania: aplikacja wywołuje zapytanie repozytorium lub DAL, executor aplikuje zarejestrowane wtyczki do buildera zapytania, a finalny SQL trafia przez Kysely do bazy danych. Szczegóły, które diagram upraszcza:

- **Wtyczki** rejestruje się w executorze raz (`createExecutor(db, [...])`) i od tego momentu przechwytują każde zapytanie, niezależnie od tego, który wzorzec dostępu do danych je wywołał.
- **@kysera/executor** zajmuje ~8KB przy zerowej liczbie zależności uruchomieniowych; jego typ `KyseraExecutor` rozszerza `Kysely<DB>`, dzięki czemu można go użyć wszędzie tam, gdzie oczekiwana jest instancja Kysely.
- **Pakiety narzędziowe** znajdują się obok stosu, a nie wewnątrz ścieżki zapytania: `@kysera/core` (~8KB) jest zależnością uruchomieniową pakietów wzorców i wtyczek, natomiast `@kysera/infra`, `@kysera/debug` oraz `@kysera/testing` są opcjonalne i nic innego od nich nie zależy.

### Przepływ zależności {#dependency-flow}

Strzałki wskazują od pakietu do tego, od czego on zależy:

```mermaid
flowchart TD
    repository["@kysera/repository"]
    dal["@kysera/dal"]
    plugins["Plugins<br/>soft-delete · audit · rls · timestamps"]
    core["@kysera/core"]
    executor["@kysera/executor<br/>0 runtime deps · kysely as peer"]

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    plugins --> core
    plugins -. "required peer" .-> executor
    core -. "type-only import" .-> executor
```

Dwie krawędzie zasługują na uwagę: `@kysera/core` wymienia `@kysera/executor` jako zależność, ale importuje z niego wyłącznie typy, dzięki czemu w bundlach core nie ląduje żaden kod executora. Ponadto `@kysera/audit`, `@kysera/rls` oraz `@kysera/timestamps` deklarują dodatkowo `@kysera/repository` jako peer dependency na potrzeby swoich rozszerzeń repozytorium — `@kysera/soft-delete` go nie potrzebuje.

## Wzorzec fabryki repozytorium {#repository-factory-pattern}

Wzorzec fabryki umożliwia czyste wstrzykiwanie zależności:

```typescript standalone
import { createSimpleRepository, type Executor } from '@kysera/repository'
import type { Generated, Selectable } from 'kysely'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: Generated<number> }
  posts: { id: number; user_id: number; title: string }
}
type User = Selectable<Database['users']>

// Factory function - creates repository with injected executor
function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()
      return row ?? null
    },
    async create(input: CreateUserInput): Promise<User> {
      return executor.insertInto('users').values(input).returningAll().executeTakeFirstOrThrow()
    }
  }
}

// Factory of factories - creates all repositories
function createRepositories(executor: Executor<Database>) {
  return {
    users: createUserRepository(executor),
    posts: createSimpleRepository<Database, 'posts', Database['posts']>(executor, 'posts', row => row)
  } as const
}
```

## Architektura wtyczek {#plugin-architecture}

Wtyczki rozszerzają funkcjonalność poprzez warstwę bazową `@kysera/executor`:

### Przepływ wtyczek przez executor {#plugin-flow-through-executor}

```mermaid
flowchart TB
    subgraph setup["Setup — runs once"]
        create["createExecutor(db, [softDeletePlugin(), rlsPlugin()])"]
        validate["Plugin validation<br/>conflicts · dependencies · circular deps"]
        ready["KyseraExecutor created"]
        create --> validate --> ready
    end

    subgraph perquery["Every query"]
        runq["executor.selectFrom('users').execute()"]
        intercept["Query interception<br/>plugins modify the builder"]
        sql["Final query<br/>WHERE deleted_at IS NULL AND tenant_id = ?"]
        runq --> intercept --> sql
    end

    ready --> runq
    sql --> db[(Database)]
```

### 1. Interceptory zapytań (działają zarówno z Repository, jak i DAL) {#1-query-interceptors-work-with-both-repository--dal}

Modyfikuj zapytania przed wykonaniem za pośrednictwem executora:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      // Qualify with the alias when the table reference has one
      // ('users as u' exposes only 'u' as correlation name)
      return qb.where(`${context.alias ?? context.table}.deleted_at`, 'is', null)
    }
    return qb
  }
}

// Automatic application through executor
const executor = await createExecutor(db, [softDeletePlugin()])
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL
```

### 2. Rozszerzenia repozytorium (działają tylko z Repository) {#2-repository-extensions-work-with-repository-only}

Dodawaj nowe metody do repozytoriów:

<!-- doc-snippet: skip -->
```typescript
// Plugin definition
{
  name: 'soft-delete',
  version: '1.0.0',
  extendRepository(repo) {
    return {
      ...repo,
      async softDelete(id: number) {
        return repo.executor
          .updateTable(repo.tableName)
          .set({ deleted_at: new Date() })
          .where('id', '=', id)
          .execute()
      },
      async restore(id: number) { /* ... */ }
    }
  }
}

// Usage
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Extension method
```

## Charakterystyka wydajności {#performance-characteristics}

| Pakiet             | Rozmiar     | Narzut                    | Zależności   |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | ~8KB        | Minimalny                 | executor     |
| @kysera/executor   | ~8KB        | &lt;0.1ms (bez interceptorów) | 0         |
|                    |             | &lt;0.2ms (z interceptorami)  | (kysely peer)|
| @kysera/repository | ~22KB       | &lt;0.3ms na zapytanie    | executor, dal, core|
| @kysera/dal        | ~4KB        | &lt;0.2ms na zapytanie    | executor, core|
| @kysera/infra      | ~12KB       | &lt;0.2ms na zapytanie    | core         |
| @kysera/debug      | ~5KB        | &lt;0.1ms na zapytanie    | core         |
| @kysera/testing    | ~6KB        | Tylko deweloperskie       | core         |
| Wtyczki            | 4-12KB każda| &lt;0.1ms na zapytanie    | executor, core|

### Benchmarki {#benchmarks}

- Paginacja kursorowa: 72 tys. zapytań/sekundę
- Wtyczka debug: 18 tys. zapytań/sekundę z zarządzaniem pamięcią
- Kodowanie kursorów: 4–5 mln operacji/sekundę
