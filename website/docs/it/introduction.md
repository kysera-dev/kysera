---
title: "Introduzione"
description: "Repository type-safe, query funzionali e plugin per Kysely"
slug: "/it/docs/introduction"
locale: "it"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Usa i repository per le scritture validate e le query funzionali per le letture, condividendo un unico esecutore Kysely.

## Cos'è Kysera? {#what-is-kysera}

Kysera si basa su [Kysely](https://kysely.dev). Definisci i tipi delle tabelle e scegli quali repository, query e plugin utilizzare. Kysera lascia il tracciamento delle entità, il lazy loading e i confini delle transazioni all'applicazione.

- **Livello di esecuzione unificato** (`@kysera/executor`) - Base per l'intercettazione dei plugin su tutti i pattern di query
- **Pattern Repository** con progettazione agnostica rispetto alla validazione (Zod, Valibot, TypeBox o nativa)
- **DAL funzionale** per query con inferenza dei tipi e transazioni basate sul contesto
- **Sistema di plugin** con intercettori di query condivisi ed estensioni specifiche per i repository per soft delete, audit, timestamp e RLS
- **Utility di infrastruttura** (health check, retry, circuit breaker) come pacchetti opzionali (opt-in)
- **Zero dipendenze esterne** nei pacchetti core
- **TypeScript completo** con supporto per la modalità strict
- **Compatibilità cross-runtime** - Node.js >=22.0.0, Bun >=1.0.0, Deno (sperimentale)

## Filosofia {#philosophy}

> "Parti dal minimo, cresci secondo necessità, resta trasparente."

### Principi fondamentali {#core-principles}

1. **Core minimo, tutto opzionale**
   - Il core contiene solo le utility essenziali (~8KB): errori, paginazione, tipi, logger
   - L'infrastruttura (health, retry, shutdown) è un pacchetto opt-in separato
   - Il pattern Repository è opzionale
   - Tutte le funzionalità sono plugin opt-in
   - Architettura ESM compatibile con il tree-shaking

2. **Esplicito invece che implicito**
   - Ogni operazione è tracciabile
   - Nessuna propagazione nascosta del contesto
   - I confini delle transazioni sono chiari
   - Nessun comportamento automatico

3. **Progettazione agnostica rispetto alla validazione**
   - Usa qualsiasi libreria di validazione: Zod, Valibot, TypeBox o nessuna
   - Interfaccia adapter ValidationSchema per l'indipendenza dalla libreria
   - Retrocompatibile con gli schema Zod esistenti

4. **Approccio a doppia API**
   - **Pattern Repository**: operazioni CRUD con validazione per un accesso strutturato
   - **DAL funzionale**: query con inferenza dei tipi e passaggio del contesto per operazioni complesse

5. **Progettazione orientata alla produzione**
   - Health check tramite @kysera/infra (opt-in)
   - Supporto per il graceful shutdown
   - Logica di circuit breaker e retry
   - Gestione completa degli errori

## Panoramica dei pacchetti {#package-overview}

### Pacchetti core {#core-packages}

| Pacchetto                                     | Descrizione                                           | Dimensione |
| --------------------------------------------- | ----------------------------------------------------- | ---------- |
| [@kysera/core](/it/docs/api/core)             | Gestione degli errori, paginazione, tipi, logger      | ~8KB       |
| [@kysera/executor](/it/docs/api/executor)     | Livello di esecuzione unificato (base per i plugin)   | ~9KB       |
| [@kysera/repository](/it/docs/api/repository) | Pattern Repository con adapter di validazione         | ~22KB      |
| [@kysera/dal](/it/docs/api/dal)               | Data Access Layer funzionale                          | ~4KB       |

### Pacchetti di infrastruttura (Opt-in) {#infrastructure-packages-opt-in}

| Pacchetto                                     | Descrizione                                            | Dimensione |
| --------------------------------------------- | ------------------------------------------------------ | ---------- |
| [@kysera/dialects](/it/docs/api/dialects)     | Adapter di database e introspezione dello schema       | ~22KB      |
| [@kysera/infra](/it/docs/api/infra)           | Health check, retry, circuit breaker, shutdown         | ~12KB      |
| [@kysera/debug](/it/docs/api/debug)           | Logging delle query, profilazione, formattazione SQL   | ~5KB       |
| [@kysera/testing](/it/docs/api/testing)       | Utility di test (rollback delle transazioni, factory)  | ~6KB       |
| [@kysera/migrations](/it/docs/api/migrations) | Sistema di migrazioni con supporto dry-run             | ~14KB      |

### Plugin {#plugins}

| Pacchetto                                           | Descrizione                     | Dimensione |
| --------------------------------------------------- | ------------------------------- | ---------- |
| [@kysera/soft-delete](/it/docs/plugins/soft-delete) | Plugin di soft delete           | ~4KB       |
| [@kysera/audit](/it/docs/plugins/audit)             | Plugin di audit logging         | ~11KB      |
| [@kysera/timestamps](/it/docs/plugins/timestamps)   | Plugin per timestamp automatici | ~4KB       |
| [@kysera/rls](/it/docs/plugins/rls)                 | Plugin per Row-Level Security   | ~53KB      |

## Architettura {#architecture}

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

## Esempio rapido {#quick-example}

### Pattern Repository con plugin {#repository-pattern-with-plugins}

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

### DAL funzionale con plugin {#functional-dal-with-plugins}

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

## Requisiti {#requirements}

- **Runtime**: Node.js >=22.0.0, Bun >=1.0.0 o Deno (sperimentale)
- **TypeScript**: ^6.0.3 (consigliato per la migliore inferenza dei tipi)
- **Kysely**: >=0.29.0 (peer dependency)
- La **validazione dei repository** è opzionale. Usa Zod ^4.3.6, Valibot, TypeBox o un adapter personalizzato. `@kysera/migrations` richiede Zod ^4.3.6.
- **Sistema di moduli**: solo ESM (nessun supporto CommonJS)

## Database supportati {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Prossimi passi {#next-steps}

- [Guida introduttiva](/it/docs/getting-started) - Guida rapida alla configurazione in 5 minuti
- [Concetti fondamentali](/it/docs/core-concepts/overview) - Comprendi l'architettura
- [Riferimento API](/it/docs/api/overview) - Esplora tutti i pacchetti
- [CLI](/it/docs/cli/overview) - Inizializza un progetto ed esegui le migrazioni
