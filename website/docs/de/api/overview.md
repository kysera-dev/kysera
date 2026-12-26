---
title: "API-Übersicht"
description: "API-Referenzübersicht für alle Kysera-Pakete"
slug: "/de/docs/api/overview"
locale: "de"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# API-Referenz {#api-reference}

Vollständige API-Dokumentation für alle Kysera-Pakete.

:::info{title="Was ist Kysera?"}
Kysera ist ein **typsicheres Data-Access-Toolkit** auf Basis von Kysely und kein klassisches ORM. Es bietet kombinierbare Patterns (Repository, DAL) sowie Plugins für gängige Datenbankfunktionen und bewahrt dabei Kyselys leichtgewichtige Philosophie und volle SQL-Kontrolle.
:::

:::tip{title="Einheitliche Ausführungsschicht"}
Kysera bietet nun eine **einheitliche Ausführungsschicht (Unified Execution Layer)** auf Basis von `@kysera/executor`. Dieses Basispaket ermöglicht es Plugins, durch Query-Interception nahtlos sowohl mit dem Repository- als auch mit dem DAL-Pattern zusammenzuarbeiten. [Mehr über die Architektur erfahren](#architecture-overview).
:::

## Architekturübersicht {#architecture-overview}

Kysera folgt einer geschichteten Architektur mit `@kysera/executor` als Fundament:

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

**Zentrale Konzepte:**

- **@kysera/executor** umschließt Kysely-Instanzen und erweitert sie um Plugin-Interception-Funktionen
- **Query-Interceptors** (z. B. Soft-Delete-Filter, RLS-Richtlinien) greifen sowohl im Repository- als auch im DAL-Code bei unterstützten Builder-Aufrufen über den Executor. Siehe [Einschränkungen der Interception](/de/docs/api/executor#limitations).
- **Repository-Erweiterungen** stellen Methoden wie `repo.softDelete()` und `repo.restore()` bereit und umschließen Schreiboperationen im Repository für Zeitstempel und Audit-Logging.

## Paketübersicht {#package-index}

### Kernpakete {#core-packages}

| Paket | Beschreibung | Bundle-Größe |
| ------------------------------------------ | -------------------------------------------------------- | ------------ |
| [@kysera/core](/de/docs/api/core)             | Kern-Hilfsfunktionen – Fehler, Paginierung, Logger, Typen | ~8 KB        |
| [@kysera/executor](/de/docs/api/executor)     | **Basis**: Einheitliche Ausführungsschicht für Plugins   | ~8 KB        |
| [@kysera/repository](/de/docs/api/repository) | Repository-Pattern mit Validierung                       | ~22 KB       |
| [@kysera/dal](/de/docs/api/dal)               | Funktionaler Data Access Layer                           | ~4 KB        |

### Infrastrukturpakete {#infrastructure-packages}

| Paket | Beschreibung | Bundle-Größe |
| ------------------------------------------ | --------------------------------------------------------------------- | ------------ |
| [@kysera/infra](/de/docs/api/infra)           | Health-Checks, Retry, Circuit Breaker, Shutdown                       | ~12 KB       |
| [@kysera/dialects](/de/docs/api/dialects)     | Dialektspezifische Hilfsfunktionen – PostgreSQL, MySQL, SQLite, MSSQL | ~22 KB       |
| [@kysera/debug](/de/docs/api/debug)           | Query-Logging, Profiling, SQL-Formatierung                            | ~5 KB        |
| [@kysera/testing](/de/docs/api/testing)       | Hilfsfunktionen und Factories für Tests                               | ~6 KB        |
| [@kysera/migrations](/de/docs/api/migrations) | Datenbank-Migrationssystem                                            | ~12 KB       |

### Plugin-Pakete {#plugin-packages}

| Paket | Beschreibung | Bundle-Größe |
| -------------------------------------------- | ----------------------------------------- | ------------ |
| [@kysera/soft-delete](/de/docs/api/soft-delete) | Soft-Delete-Funktionalität                | ~4 KB        |
| [@kysera/timestamps](/de/docs/api/timestamps)   | Automatische Zeitstempel-Verwaltung       | ~4 KB        |
| [@kysera/audit](/de/docs/api/audit)             | Umfassendes Audit-Logging                 | ~12 KB       |
| [@kysera/rls](/de/docs/api/rls)                 | Row-Level Security für Mandantenfähigkeit | ~53 KB       |

## @kysera/core {#kyseracore}

Kern-Hilfsfunktionen einschließlich Fehlerbehandlung, Paginierung und Logging.

| Modul | Beschreibung |
| --------------------------------------- | -------------------------------------- |
| [Errors](/de/docs/api/core/errors)         | Datenbankübergreifendes Fehler-Parsing |
| [Pagination](/de/docs/api/core/pagination) | Offset- und Cursor-Paginierung         |
| [Logger](/de/docs/api/core/logger)         | Konfigurierbare Logging-Schnittstelle  |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Paketabhängigkeiten {#package-dependencies}

Das Verständnis der Abhängigkeitshierarchie hilft bei der Auswahl der passenden Pakete. Durchgezogene Pfeile stehen für Laufzeitabhängigkeiten; gestrichelte Pfeile für Peer-Dependencies oder reine Typ-Imports:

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

Alle vier Plugin-Pakete hängen zur Laufzeit von `@kysera/core` ab und deklarieren `@kysera/executor` als erforderliche Peer-Dependency für das `Plugin`-Interface; `@kysera/audit`, `@kysera/rls` und `@kysera/timestamps` deklarieren zusätzlich `@kysera/repository` als Peer-Dependency für ihre Repository-Erweiterungen. In der Infrastrukturschicht hängt jedes Paket von `@kysera/core` ab, und `@kysera/testing` deklariert darüber hinaus `@kysera/executor` und `better-sqlite3` als Peer-Dependencies.

:::note
`@kysera/core` führt `@kysera/executor` in seinen npm-`dependencies` auf, importiert daraus jedoch ausschließlich Typen — es wird kein Executor-Laufzeitcode in Core-Bundles aufgenommen.
:::

**Plugin-Fähigkeiten:**

| Plugin-Funktion | Funktioniert mit Repository | Funktioniert mit DAL |
| ------------------------------------------ | --------------------------- | ------------------------- |
| Query-Interceptors (`interceptQuery`)      | ✅ Ja                       | ✅ Ja (über den Executor) |
| Repository-Erweiterungen (`extendRepository`) | ✅ Ja                       | ❌ Nein                   |

**Beispiele:**

- `@kysera/soft-delete`: Automatische Filterung funktioniert in beiden; die Methode `repo.softDelete()` nur im Repository
- `@kysera/rls`: RLS-Richtlinien funktionieren in beiden; Validierungsmethoden nur im Repository
- `@kysera/timestamps`: Nur im Repository (keine Query-Interception erforderlich)
- `@kysera/audit`: Nur im Repository (keine Query-Interception erforderlich)

## @kysera/executor {#kyseraexecutor}

**Basispaket** – Einheitliche Ausführungsschicht für Plugins, die den Einsatz von Plugins sowohl mit dem Repository- als auch mit dem DAL-Pattern ermöglicht. [Vollständige Dokumentation →](/de/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Kernkonzept:** Umschließt Kysely-Instanzen mit Plugin-Interception und ermöglicht so automatische Query-Modifikationen (Filterung, Richtlinien) vor der Ausführung bei voller Typsicherheit.

**Wichtige Funktionen:**

- Kein Overhead, wenn keine Interceptor-Plugins registriert sind
- Automatische Plugin-Validierung (Konflikte, Abhängigkeiten, zirkuläre Abhängigkeiten)
- Transaktionsweitergabe – Plugins funktionieren automatisch innerhalb von Transaktionen
- Auflösung von Plugin-Prioritäten und -Abhängigkeiten
- `getRawDb()` zum gezielten Umgehen von Interceptors bei Bedarf

**Kurzbeispiel:**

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

Typsichere Implementierung des Repository-Patterns mit vollständiger Plugin-Unterstützung. [Vollständige Dokumentation →](/de/docs/api/repository)

| Modul | Beschreibung |
| --------------------------------------------- | ----------------------------- |
| [Factory](/de/docs/api/repository/factory)       | Repository-Factory-Funktionen |
| [Validation](/de/docs/api/repository/validation) | Validierungs-Hilfsfunktionen  |
| [Types](/de/docs/api/repository/types)           | Typdefinitionen               |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Plugin-Integration:** Verwendet intern `@kysera/executor` und unterstützt sowohl Query-Interceptors (`interceptQuery`) als auch Repository-Erweiterungen (`extendRepository`).

## @kysera/dal {#kyseradal}

Funktionaler Data Access Layer für kombinierbare Abfragen mit Unterstützung für Query-Interceptors über `KyseraExecutor`. [Vollständige Dokumentation →](/de/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Plugin-Integration:** Arbeitet mit `@kysera/executor` zusammen, um Query-Interceptor-Plugins (Soft-Delete, RLS usw.) zu unterstützen. Plugins für Repository-Erweiterungen stehen im DAL nicht zur Verfügung.

## @kysera/dialects {#kyseradialects}

Dialektspezifische Hilfsfunktionen für PostgreSQL, MySQL, SQLite und MSSQL. [Vollständige Dokumentation →](/de/docs/api/dialects)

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

**Kernkonzept:** Bietet eine einheitliche Adapter-Schnittstelle für dialektspezifische Operationen und ermöglicht portablen Code über PostgreSQL, MySQL, SQLite und MSSQL hinweg.

**Wichtige Funktionen:**

- Einheitliche Adapter-Schnittstelle für alle unterstützten Dialekte
- Parsen und Erstellen von Verbindungs-URLs
- Datenbank-Introspektion (tableExists, getTableColumns, getTables)
- Fehlererkennung (Unique-, Foreign-Key- und Not-Null-Constraints)
- Dialektspezifische SQL-Helfer (escapeIdentifier, getCurrentTimestamp, formatDate)
- Test-Hilfsfunktionen (truncateAllTables, getDatabaseSize)

**Kurzbeispiel:**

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

Infrastruktur-Hilfsfunktionen für Produktionsanwendungen.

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

Debug- und Profiling-Hilfsfunktionen.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Test-Hilfsfunktionen für Kysera-Anwendungen.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Datenbank-Migrationssystem.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Plugin-Pakete {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Datensätze als gelöscht markieren, ohne sie physisch zu entfernen.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Automatische Zeitstempel-Verwaltung.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Umfassendes Audit-Logging.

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

Row-Level Security für mandantenfähige Anwendungen.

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

## Kurzreferenz {#quick-reference}

### Repository erstellen {#creating-a-repository}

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

Reine Zod-Schemas erfüllen nicht das von `schemas` erwartete `ValidationSchema`-Interface — umschließen Sie sie mit `zodAdapter()` (oder `valibotAdapter()` / `typeboxAdapter()` für andere Validatoren).

### Plugins verwenden (einheitlicher Ansatz) {#using-plugins-unified-approach}

Mit dem Unified Execution Layer erstellen Sie einen Executor mit Plugins, die sowohl mit Repository als auch mit DAL zusammenarbeiten:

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

**Wichtige Punkte:**

- **Query-Interceptor-Plugins** (Soft-Delete, RLS) → Zum Executor hinzufügen
- **Repository-Erweiterungs-Plugins** (Timestamps, Audit) → Zu `createORM` (Plugin-Container) hinzufügen
- Beide Patterns teilen sich dieselben Query-Interceptors für ein konsistentes Verhalten
- `createORM` ist ein Plugin-Container/Repository-Manager und kein klassisches ORM

### Fehlerbehandlung {#error-handling}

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

### Health-Checks {#health-checks}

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

### Paginierung {#pagination}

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

### Transaktionen mit Plugins {#transactions-with-plugins}

Verwenden Sie das Transaktions-Handle für jeden Schreibvorgang und den Callback-Kontext für jeden DAL-Lesevorgang.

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

## Versionskompatibilität {#version-compatibility}

| Paket | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Alle 13 Bibliotheken | `>=0.29.0` Peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` Laufzeitabhängigkeit | `>=22.18.0` | `>=1.0` |

Der Workspace verwendet Kysely 0.29.10. Zod `^4.3.6` wird von `@kysera/migrations` benötigt und ist für `@kysera/repository` optional. Siehe [Node.js, Bun und Deno](/de/docs/guides/runtimes) für die Testmatrix der Treiber und Laufzeitumgebungen.
## Datenbankunterstützung {#database-support}

Die Tabelle fasst die Datenbankfunktionen zusammen. Die Unterstützung einzelner Hilfsfunktionen variiert. Insbesondere erfordern die [Upsert-Hilfsfunktionen des Repositorys](/de/docs/api/repository#upsert-helpers) ein explizites `ON CONFLICT`-Ziel, und das Repository übersetzt `RETURNING` nicht in `OUTPUT` für SQL Server.

| Funktion                   | PostgreSQL   | MySQL         | SQLite       | MSSQL        |
| -------------------------- | ------------ | ------------- | ------------ | ------------ |
| RETURNING-Klausel          | Nativ        | Emuliert      | Nativ        | OUTPUT       |
| JSONB-Spalten              | Nativ        | JSON-Typ      | TEXT         | NVARCHAR     |
| Partielle Indizes          | Unterstützt  | Eingeschränkt | Unterstützt  | Gefiltert    |
| Sicherheit auf Zeilenebene | Nativ + App  | App-Ebene     | App-Ebene    | App-Ebene    |
| Boolean-Typ                | true/false   | 1/0           | 1/0          | BIT (1/0)    |
| Paginierung                | LIMIT/OFFSET | LIMIT/OFFSET  | LIMIT/OFFSET | OFFSET/FETCH |
