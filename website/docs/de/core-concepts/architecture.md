---
title: "Architektur"
description: "Überblick über das Architekturdesign und die Muster von Kysera"
slug: "/de/docs/core-concepts/architecture"
locale: "de"
canonicalId: "core-concepts/architecture"
canonicalSha256: "3d5871bae9a0d3dc"
---

# Architektur {#architecture}


Kysera folgt einer modularen, geschichteten Architektur, die auf Flexibilität, Typsicherheit und Produktionsreife ausgelegt ist. Die Architektur basiert auf drei Kernschichten: **Core Utilities** → **Executor (Fundament)** → **Datenzugriffsmuster (DAL/Repository)**.

## Designprinzipien {#design-principles}

### 1. Minimaler Kern, alles andere optional {#1-minimal-core-optional-everything}

Das Core-Paket ist bewusst minimal gehalten (~8KB):

- Fehlerbehandlung und Fehlercodes
- Paginierungs-Helfer (Offset- und Cursor-basiert)
- Typdefinitionen (Executor, Timestamps usw.)
- Logger-Schnittstelle

Infrastruktur-Hilfsprogramme (Health, Retry, Debug, Testing) sind separate Opt-in-Pakete:

- `@kysera/infra` - Health-Checks, Retry, Circuit Breaker, Shutdown
- `@kysera/debug` - Query-Logging, Profiling, SQL-Formatierung
- `@kysera/testing` - Test-Hilfsprogramme (Transaktions-Rollback, Factories)

Alles Weitere (Repository-Muster, Plugins) ist optional und Tree-Shakeable.

### 2. Minimale externe Abhängigkeiten {#2-minimal-external-dependencies}

Core-Pakete haben minimale Laufzeitabhängigkeiten:

- `@kysera/executor` hat null Laufzeitabhängigkeiten (nur `kysely` als Peer Dependency)
- `@kysera/core` führt `@kysera/executor` als Abhängigkeit auf, importiert daraus jedoch nur Typen
- Alle anderen Core-Pakete hängen ausschließlich von internen Kysera-Paketen ab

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

Dies gewährleistet:

- Minimale Angriffsfläche
- Keinen Ballast durch transitive Abhängigkeiten
- Volle Kontrolle über die Codeausführung
- Tree-Shakeable Exporte

### 3. Reine ESM-Architektur {#3-esm-only-architecture}

Kysera setzt für moderne Umgebungen ausschließlich auf ESM:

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

Vorteile:

- Schnellere Modulladung
- Besseres Tree-Shaking
- Kompatibel mit Deno und Bun
- Kein CommonJS-Overhead

### 4. TypeScript Strict Mode {#4-typescript-strict-mode}

Alle Pakete verwenden die strengste TypeScript-Konfiguration:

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

## 3-Schichten-Architektur {#3-layer-architecture}

Die moderne Architektur nutzt **@kysera/executor** als Fundamentschicht:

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

Der durchgezogene Pfad ist der Abfragepfad: Ihre Anwendung ruft eine Repository- oder DAL-Abfrage auf, der Executor wendet registrierte Plugins auf den Query-Builder an, und das resultierende SQL läuft über Kysely gegen die Datenbank. Details, die das Diagramm zusammenfasst:

- **Plugins** registrieren sich einmalig beim Executor (`createExecutor(db, [...])`) und fangen ab diesem Zeitpunkt jede Abfrage ab, unabhängig davon, welches Datenzugriffsmuster sie ausgelöst hat.
- **@kysera/executor** ist ~8KB groß und hat null Laufzeitabhängigkeiten; sein Typ `KyseraExecutor` erweitert `Kysely<DB>`, sodass er überall dort eingesetzt werden kann, wo eine Kysely-Instanz erwartet wird.
- **Utility-Pakete** stehen neben dem Stack, nicht im Abfragepfad: `@kysera/core` (~8KB) ist eine Laufzeitabhängigkeit der Muster- und Plugin-Pakete, während `@kysera/infra`, `@kysera/debug` und `@kysera/testing` opt-in sind und von keinem anderen Paket als Abhängigkeit genutzt werden.

### Abhängigkeitsfluss {#dependency-flow}

Pfeile zeigen von einem Paket auf das Paket, von dem es abhängt:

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

Zwei Kanten verdienen eine Anmerkung: `@kysera/core` führt `@kysera/executor` als Abhängigkeit auf, importiert aber nur Typen daraus, sodass kein Executor-Code in Core-Bundles landet. Außerdem deklarieren `@kysera/audit`, `@kysera/rls` und `@kysera/timestamps` zusätzlich `@kysera/repository` als Peer Dependency für ihre Repository-Erweiterungen — `@kysera/soft-delete` benötigt dies nicht.

## Repository-Factory-Muster {#repository-factory-pattern}

Das Factory-Muster ermöglicht eine saubere Dependency Injection:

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

## Plugin-Architektur {#plugin-architecture}

Plugins erweitern die Funktionalität über die Fundamentschicht `@kysera/executor`:

### Plugin-Fluss durch den Executor {#plugin-flow-through-executor}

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

### 1. Query-Interceptoren (Funktioniert mit Repository & DAL) {#1-query-interceptors-work-with-both-repository--dal}

Abfragen vor der Ausführung über den Executor modifizieren:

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

### 2. Repository-Erweiterungen (Funktioniert nur mit Repository) {#2-repository-extensions-work-with-repository-only}

Neue Methoden zu Repositories hinzufügen:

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

## Leistungsmerkmale {#performance-characteristics}

| Paket              | Größe       | Overhead                  | Abhängigkeiten |
| ------------------ | ----------- | ------------------------- | ------------ |
| @kysera/core       | ~8KB        | Minimal                   | executor     |
| @kysera/executor   | ~8KB        | &lt;0.1ms (ohne Interceptoren)  | 0            |
|                    |             | &lt;0.2ms (mit Interceptoren)   | (kysely peer)|
| @kysera/repository | ~22KB       | &lt;0.3ms pro Abfrage          | executor, dal, core|
| @kysera/dal        | ~4KB        | &lt;0.2ms pro Abfrage          | executor, core|
| @kysera/infra      | ~12KB       | &lt;0.2ms pro Abfrage          | core         |
| @kysera/debug      | ~5KB        | &lt;0.1ms pro Abfrage          | core         |
| @kysera/testing    | ~6KB        | Nur Dev                  | core         |
| Plugins            | je 4-12KB   | &lt;0.1ms pro Abfrage          | executor, core|

### Benchmarks {#benchmarks}

- Cursor-Paginierung: 72K Abfragen/Sekunde
- Debug-Plugin: 18K Abfragen/Sekunde mit Speicherverwaltung
- Cursor-Kodierung: 4-5M Operationen/Sekunde
