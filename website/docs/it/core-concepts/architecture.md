---
title: "Architettura"
description: "Comprendere il design architetturale e i pattern di Kysera"
slug: "/it/docs/core-concepts/architecture"
locale: "it"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Architettura {#architecture}


Kysera segue un'architettura modulare a livelli progettata per flessibilità, sicurezza dei tipi e idoneità alla produzione. L'architettura si basa su tre livelli principali: **Core Utilities** → **Executor (Fondamenta)** → **Pattern di accesso ai dati (DAL/Repository)**.

## Principi di progettazione {#design-principles}

### 1. Core minimale, tutto opzionale {#1-minimal-core-optional-everything}

Il pacchetto core è intenzionalmente minimale (~8KB):

- Gestione degli errori e codici di errore
- Helper per la paginazione (basata su offset e su cursore)
- Definizioni dei tipi (`Executor`, `Timestamps`, ecc.)
- Interfaccia di logger

Le utility di infrastruttura (health, retry, debug, testing) sono pacchetti separati opzionali:

- `@kysera/infra` - Controlli di integrità, retry, circuit breaker, arresto controllato
- `@kysera/debug` - Logging delle query, profiling, formattazione SQL
- `@kysera/testing` - Utility di test (rollback delle transazioni, factory)

Tutto il resto (pattern repository, plugin) è opzionale e compatibile con il tree-shaking.

### 2. Dipendenze esterne minime {#2-minimal-external-dependencies}

I pacchetti core hanno dipendenze di runtime minime:

- `@kysera/executor` ha zero dipendenze di runtime (solo `kysely` come peer dependency)
- `@kysera/core` elenca `@kysera/executor` come dipendenza ma ne importa solo i tipi
- Tutti gli altri pacchetti core dipendono esclusivamente da pacchetti interni di Kysera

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

Questo garantisce:

- Superficie di sicurezza minima
- Nessun appesantimento da dipendenze transitive
- Pieno controllo sull'esecuzione del codice
- Esportazioni compatibili con il tree-shaking

### 3. Architettura solo ESM {#3-esm-only-architecture}

Kysera è esclusivamente ESM per gli ambienti moderni:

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

Vantaggi:

- Caricamento dei moduli più rapido
- Tree-shaking migliore
- Compatibile con Deno e Bun
- Nessun overhead CommonJS

### 4. Modalità strict di TypeScript {#4-typescript-strict-mode}

Tutti i pacchetti utilizzano la configurazione TypeScript più rigorosa:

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

## Architettura a 3 livelli {#3-layer-architecture}

L'architettura moderna presenta **@kysera/executor** come livello di base:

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

Il percorso continuo è il percorso della query: la tua applicazione chiama una query di repository o DAL, l'executor applica i plugin registrati al query builder e l'SQL finale viene eseguito tramite Kysely sul database. Dettagli compressi dal diagramma:

- I **plugin** vengono registrati sull'executor una sola volta (`createExecutor(db, [...])`) e da quel momento intercettano ogni query, indipendentemente dal pattern di accesso ai dati che l'ha emessa.
- **@kysera/executor** pesa ~8KB con zero dipendenze di runtime; il suo tipo `KyseraExecutor` estende `Kysely<DB>`, quindi può essere usato ovunque sia attesa un'istanza Kysely.
- I **pacchetti di utility** si collocano accanto allo stack, non dentro il percorso della query: `@kysera/core` (~8KB) è una dipendenza di runtime dei pacchetti di pattern e plugin, mentre `@kysera/infra`, `@kysera/debug` e `@kysera/testing` sono opzionali e nessun altro pacchetto dipende da essi.

### Flusso delle dipendenze {#dependency-flow}

Le frecce puntano da un pacchetto verso ciò da cui dipende:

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

Due archi meritano una nota: `@kysera/core` elenca `@kysera/executor` come dipendenza ma ne importa solo i tipi, quindi nessun codice dell'executor finisce nei bundle di core. Inoltre, `@kysera/audit`, `@kysera/rls` e `@kysera/timestamps` dichiarano anche `@kysera/repository` come peer dependency per le loro estensioni dei repository — `@kysera/soft-delete` non ne ha bisogno.

## Pattern Repository Factory {#repository-factory-pattern}

Il pattern factory consente una dependency injection pulita:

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

## Architettura dei plugin {#plugin-architecture}

I plugin estendono le funzionalità attraverso il livello di base `@kysera/executor`:

### Flusso dei plugin attraverso l'Executor {#plugin-flow-through-executor}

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

### 1. Intercettori di query (Funzionano sia con Repository sia con DAL) {#1-query-interceptors-work-with-both-repository--dal}

Modificano le query prima dell'esecuzione attraverso l'executor:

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

### 2. Estensioni dei repository (Funzionano solo con Repository) {#2-repository-extensions-work-with-repository-only}

Aggiungono nuovi metodi ai repository:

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

## Caratteristiche delle prestazioni {#performance-characteristics}

| Pacchetto          | Dimensione  | Overhead                  | Dipendenze   |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | ~8KB        | Minimo                    | executor     |
| @kysera/executor   | ~8KB        | &lt;0.1ms (senza intercettori)  | 0            |
|                    |             | &lt;0.2ms (con intercettori)    | (kysely peer)|
| @kysera/repository | ~22KB       | &lt;0.3ms per query          | executor, dal, core|
| @kysera/dal        | ~4KB        | &lt;0.2ms per query          | executor, core|
| @kysera/infra      | ~12KB       | &lt;0.2ms per query          | core         |
| @kysera/debug      | ~5KB        | &lt;0.1ms per query          | core         |
| @kysera/testing    | ~6KB        | Solo sviluppo             | core         |
| Plugin             | 4-12KB ciascuno | &lt;0.1ms per query      | executor, core|

### Benchmark {#benchmarks}

- Paginazione a cursore: 72K query/secondo
- Plugin di debug: 18K query/secondo con gestione della memoria
- Codifica del cursore: 4-5M operazioni/secondo
