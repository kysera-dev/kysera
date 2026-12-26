---
title: "Einführung"
description: "Typsichere Repositories, funktionale Abfragen und Plugins für Kysely"
slug: "/de/docs/introduction"
locale: "de"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Verwenden Sie Repositories für validierte Schreibvorgänge und funktionale Abfragen für Lesevorgänge über einen gemeinsamen Kysely-Executor.

## Was ist Kysera? {#what-is-kysera}

Kysera baut auf [Kysely](https://kysely.dev) auf. Sie definieren Tabellentypen und wählen aus, welche Repositories, Abfragen und Plugins Sie verwenden möchten. Kysera überlässt Entity-Tracking, Lazy Loading und Transaktionsgrenzen der Anwendung.

- **Einheitliche Ausführungsschicht** (`@kysera/executor`) - Grundlage für das Abfangen durch Plugins über alle Abfragemuster hinweg
- **Repository-Muster** mit validierungsunabhängigem Design (Zod, Valibot, TypeBox oder nativ)
- **Funktionaler DAL** für typinferierte Abfragen und kontextbasierte Transaktionen
- **Plugin-System** mit gemeinsamen Query-Interceptoren und Repository-spezifischen Erweiterungen für Soft Delete, Audit, Timestamps und RLS
- **Infrastruktur-Hilfsprogramme** (Health-Checks, Retry, Circuit Breaker) als Opt-in-Pakete
- **Keine externen Abhängigkeiten** in den Kernpaketen
- **Vollständiges TypeScript** mit Strict-Mode-Unterstützung
- **Laufzeitübergreifende Kompatibilität** - Node.js >=22.0.0, Bun >=1.0.0, Deno (experimentell)

## Philosophie {#philosophy}

> "Minimal starten, bei Bedarf wachsen, transparent bleiben."

### Kernprinzipien {#core-principles}

1. **Minimaler Kern, alles optional**
   - Der Kern enthält nur wesentliche Hilfsprogramme (~8KB): Fehler, Paginierung, Typen, Logger
   - Infrastruktur (Health, Retry, Shutdown) ist ein separates Opt-in-Paket
   - Das Repository-Muster ist optional
   - Alle Funktionen sind Opt-in-Plugins
   - Tree-shakebare ESM-Architektur

2. **Explizit vor implizit**
   - Jede Operation ist nachvollziehbar
   - Keine versteckte Kontextweitergabe
   - Transaktionsgrenzen sind klar definiert
   - Keine automatischen Verhaltensweisen

3. **Validierungsunabhängiges Design**
   - Verwenden Sie jede beliebige Validierungsbibliothek: Zod, Valibot, TypeBox oder keine
   - `ValidationSchema`-Adapter-Interface für Bibliotheksunabhängigkeit
   - Abwärtskompatibel mit bestehenden Zod-Schemas

4. **Dualer API-Ansatz**
   - **Repository-Muster**: CRUD-Operationen mit Validierung für strukturierten Zugriff
   - **Funktionaler DAL**: Typinferierte Abfragen mit Kontextübergabe für komplexe Operationen

5. **Production-First-Design**
   - Health-Checks über `@kysera/infra` (Opt-in)
   - Unterstützung für Graceful Shutdown
   - Circuit-Breaker- und Retry-Logik
   - Umfassende Fehlerbehandlung

## Paketübersicht {#package-overview}

### Kernpakete {#core-packages}

| Paket                                         | Beschreibung                                         | Größe |
| --------------------------------------------- | ---------------------------------------------------- | ----- |
| [@kysera/core](/de/docs/api/core)             | Fehlerbehandlung, Paginierung, Typen, Logger         | ~8KB  |
| [@kysera/executor](/de/docs/api/executor)     | Einheitliche Ausführungsschicht (Plugin-Grundlage)   | ~9KB  |
| [@kysera/repository](/de/docs/api/repository) | Repository-Muster mit Validierungsadaptern           | ~22KB |
| [@kysera/dal](/de/docs/api/dal)               | Funktionaler Data Access Layer                       | ~4KB  |

### Infrastrukturpakete (Opt-in) {#infrastructure-packages-opt-in}

| Paket                                         | Beschreibung                                          | Größe |
| --------------------------------------------- | ----------------------------------------------------- | ----- |
| [@kysera/dialects](/de/docs/api/dialects)     | Datenbankadapter und Schema-Introspektion             | ~22KB |
| [@kysera/infra](/de/docs/api/infra)           | Health-Checks, Retry, Circuit Breaker, Shutdown       | ~12KB |
| [@kysera/debug](/de/docs/api/debug)           | Query-Logging, Profiling, SQL-Formatierung            | ~5KB  |
| [@kysera/testing](/de/docs/api/testing)       | Test-Hilfsprogramme (Transaktions-Rollback, Factories)| ~6KB  |
| [@kysera/migrations](/de/docs/api/migrations) | Migrationssystem mit Dry-Run-Unterstützung            | ~14KB |

### Plugins {#plugins}

| Paket                                               | Beschreibung                      | Größe |
| --------------------------------------------------- | --------------------------------- | ----- |
| [@kysera/soft-delete](/de/docs/plugins/soft-delete) | Soft-Delete-Plugin                | ~4KB  |
| [@kysera/audit](/de/docs/plugins/audit)             | Audit-Logging-Plugin              | ~11KB |
| [@kysera/timestamps](/de/docs/plugins/timestamps)   | Automatisches Timestamps-Plugin   | ~4KB  |
| [@kysera/rls](/de/docs/plugins/rls)                 | Row-Level-Security-Plugin         | ~53KB |

## Architektur {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Kurzes Beispiel {#quick-example}

### Repository-Muster mit Plugins {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### Funktionaler DAL mit Plugins {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Anforderungen {#requirements}

- **Laufzeitumgebung**: Node.js >=22.0.0, Bun >=1.0.0 oder Deno (experimentell)
- **TypeScript**: ^6.0.3 (empfohlen für beste Typinferenz)
- **Kysely**: >=0.29.0 (Peer-Abhängigkeit)
- **Repository-Validierung** ist optional. Verwenden Sie Zod ^4.3.6, Valibot, TypeBox oder einen benutzerdefinierten Adapter. `@kysera/migrations` erfordert Zod ^4.3.6.
- **Modulsystem**: Nur ESM (kein CommonJS)

## Datenbankunterstützung {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Nächste Schritte {#next-steps}

- [Erste Schritte](/de/docs/getting-started) - Schnelle 5-Minuten-Einrichtungsanleitung
- [Kernkonzepte](/de/docs/core-concepts/overview) - Die Architektur verstehen
- [API-Referenz](/de/docs/api/overview) - Alle Pakete durchsuchen
- [CLI](/de/docs/cli/overview) - Ein Projekt initialisieren und Migrationen ausführen
