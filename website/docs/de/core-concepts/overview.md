---
title: "Übersicht"
description: "Kernkonzepte und Architektur von Kysera"
slug: "/de/docs/core-concepts/overview"
locale: "de"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Übersicht der Kernkonzepte {#core-concepts-overview}


Kysera ist ein **typsicheres Data-Access-Toolkit** auf Basis einer Schichtenarchitektur, mit der Sie genau das verwenden können, was Sie benötigen – bei voller Typsicherheit und Produktionsreife.

:::info{title="Was Kysera NICHT ist"}
Kysera ist **kein klassisches ORM**. Es bietet kein:

- Entity-Mapping oder Active-Record-Pattern
- Unit of Work oder Identity Map
- Lazy Loading oder automatisches Nachladen von Beziehungen
- Verstecktes State-Management oder Change-Tracking

Stattdessen bietet Kysera leichtgewichtige Patterns (Repository, DAL) und Plugins auf Basis des Query-Builders von Kysely.
:::

## Schichtenarchitektur {#layered-architecture}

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

Die Schichten stellen Übernahmestufen dar, keine Paketabhängigkeiten – jede Schicht ist optional, und die Infrastrukturpakete stehen neben dem Stack statt darin (nichts anderes hängt von ihnen ab). Den tatsächlichen Abhängigkeitsgraphen finden Sie unter [Architektur](/de/docs/core-concepts/architecture).

### Schicht 0: Kysely-Fundament {#layer-0-kysely-foundation}

Sie können Kysely direkt und ohne jeden Kysera-Wrapper verwenden:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Schicht 1: Core-Utilities {#layer-1-core-utilities}

Das minimale Core-Paket (~8KB) stellt grundlegende Hilfsfunktionen bereit:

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

### Schicht 2: Basisschicht – Einheitliche Ausführung {#layer-2-foundation-layer---unified-execution}

Das Paket `@kysera/executor` bildet das **Fundament** für das Plugin-System von Kysera und stellt einen Plugin-fähigen Wrapper um Kysely bereit:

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

**Zentrale Funktionen:**

- **Query-Interception** - Plugins können Abfragen vor der Ausführung modifizieren
- **Zero Overhead** - Keine Leistungseinbußen, wenn keine Interceptor-Plugins registriert sind
- **Typsicher** - Volle TypeScript-Unterstützung bei Erhalt der Kysely-Typen
- **Transaktionsweitergabe** - Plugins funktionieren automatisch innerhalb von Transaktionen
- **Plugin-Validierung** - Erkennt Konflikte, fehlende Abhängigkeiten und zirkuläre Abhängigkeiten

**Warum `@kysera/executor` das Fundament ist:**

- **Ermöglicht ein einheitliches Plugin-System** - Plugins funktionieren sowohl mit dem Repository- als auch mit dem DAL-Pattern
- **Query-Interception** - Automatische Filterung (Soft-Delete, RLS) ohne Codeänderungen
- **Minimale Abhängigkeiten** - Fokussiertes Paket, von dem sowohl `@kysera/dal` als auch `@kysera/repository` abhängen
- **Transaktionsweitergabe** - Plugins funktionieren automatisch in verschachtelten Transaktionen

### Schicht 1.5: Infrastruktur (Opt-in) {#layer-15-infrastructure-opt-in}

Fügen Sie Produktionshilfsprogramme aus separaten Paketen hinzu:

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

### Schicht 3: Datenzugriff {#layer-3-data-access}

Wählen Sie Ihren Datenzugriffsstil:

**Repository-Pattern** - Strukturiertes CRUD mit Validierung und **voller Plugin-Unterstützung**:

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

**Funktionales DAL** - Typinferierte Abfragen mit **Query-Interceptor-Unterstützung** über `KyseraExecutor`:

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

:::tip{title="Entscheidung zwischen Repository und DAL"}
Beide Patterns unterstützen nun Query-Interceptor-Plugins über `@kysera/executor`:

- **Repository**: Query-Interceptoren + Erweiterungsmethoden (z. B. `repo.softDelete()`)
- **DAL mit KyseraExecutor**: Nur Query-Interceptoren (automatische Filterung)
- **DAL ohne KyseraExecutor**: Keine Plugin-Unterstützung (alles manuell)

Verwenden Sie **Repository**, wenn Sie Erweiterungsmethoden und Validierung benötigen.
Verwenden Sie **DAL mit KyseraExecutor**, wenn Sie Plugin-Filterung ohne Repository-Overhead benötigen.
Einen detaillierten Vergleich finden Sie im [Leitfaden Repository vs. DAL](/de/docs/guides/dal-vs-repository).
:::

### Schicht 4: Plugins {#layer-4-plugins}

Erweitern Sie die Repository-Funktionalität mit Plugins:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Zentrale Konzepte {#key-concepts}

### Einheitliche Ausführungsschicht {#unified-execution-layer}

Das Paket `@kysera/executor` stellt `KyseraExecutor` bereit, einen Plugin-fähigen Wrapper um Kysely:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Dies ermöglicht:

1. **Plugin-Interception** - Abfragen vor der Ausführung modifizieren
2. **Transaktionsweitergabe** - Plugins funktionieren automatisch in Transaktionen
3. **Einheitliches Plugin-System** - Dieselben Plugins funktionieren mit dem Repository- und DAL-Pattern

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

**Plugin-Typen:**

- **Query-Interceptoren** (`interceptQuery`) - Funktionieren sowohl mit Repository als auch mit DAL
- **Repository-Erweiterungen** (`extendRepository`) - Funktionieren nur mit Repository

### Executor-Pattern (Legacy) {#executor-pattern-legacy}

Der Typ `Executor` ermöglicht es Factories, sowohl mit Kysely als auch mit Transaction zusammenzuarbeiten:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Dieses Pattern wird nun durch `KyseraExecutor` erweitert, das es um Plugin-Unterstützung ergänzt:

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

### Intelligente Validierung {#smart-validation}

Kysera verwendet eine intelligente Validierungsstrategie für optimale Leistung:

- **Eingabevalidierung**: Immer aktiviert (validiert Benutzerdaten)
- **Ausgabevalidierung**: Konfigurierbar (Entwicklung vs. Produktion)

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

### Typ-Mapping {#type-mapping}

Kysera wahrt volle Typsicherheit durch ein dreischichtiges Typsystem:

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

## Nächste Schritte {#whats-next}

- [Architektur](/de/docs/core-concepts/architecture) - Tiefgehender Einblick in die Architektur
- [Repository-Pattern](/de/docs/core-concepts/repository-pattern) - Mehr über Repositories erfahren
- [Repository vs. DAL](/de/docs/guides/dal-vs-repository) - Das richtige Datenzugriffs-Pattern wählen
- [Transaktionen](/de/docs/core-concepts/transactions) - Handhabung von Transaktionen
- [Validierung](/de/docs/core-concepts/validation) - Validierungsstrategien
- [Fehlerbehandlung](/de/docs/core-concepts/error-handling) - Fehlertypen und Parsing
