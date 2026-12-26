---
title: "Panoramica"
description: "Concetti fondamentali e architettura di Kysera"
slug: "/it/docs/core-concepts/overview"
locale: "it"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Panoramica dei concetti fondamentali {#core-concepts-overview}


Kysera è un **toolkit per l'accesso ai dati type-safe** basato su un'architettura a livelli che ti consente di usare solo ciò di cui hai bisogno, mantenendo al contempo la piena type safety e l'affidabilità per la produzione.

:::info{title="Cosa NON è Kysera"}
Kysera **non è un ORM tradizionale**. Non dispone di:

- Mapping delle entità o pattern Active Record
- Unit of Work o Identity Map
- Lazy loading o caricamento automatico delle relazioni
- Gestione nascosta dello stato o tracciamento delle modifiche

Al contrario, Kysera fornisce pattern leggeri (Repository, DAL) e plugin sopra il query builder di Kysely.
:::

## Architettura a livelli {#layered-architecture}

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

I livelli rappresentano gradi di adozione, non dipendenze tra pacchetti — ciascuno è opzionale e i pacchetti infrastrutturali si affiancano allo stack anziché starne all'interno (nessun altro componente dipende da essi). Consulta [Architettura](/it/docs/core-concepts/architecture) per il grafo reale delle dipendenze.

### Livello 0: Base Kysely {#layer-0-kysely-foundation}

Puoi utilizzare Kysely direttamente senza alcun wrapper Kysera:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Livello 1: Utilità core {#layer-1-core-utilities}

Il pacchetto core minimale (~8KB) fornisce le utilità essenziali:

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

### Livello 2: Livello di base - Esecuzione unificata {#layer-2-foundation-layer---unified-execution}

Il pacchetto `@kysera/executor` è il **fondamento** del sistema di plugin di Kysera e fornisce un wrapper attorno a Kysely compatibile con i plugin:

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

**Funzionalità principali:**

- **Intercettazione delle query** - I plugin possono modificare le query prima dell'esecuzione
- **Zero overhead** - Nessun impatto sulle prestazioni quando non sono registrati plugin intercettori
- **Type-safe** - Pieno supporto TypeScript con preservazione dei tipi di Kysely
- **Propagazione delle transazioni** - I plugin funzionano automaticamente all'interno delle transazioni
- **Validazione dei plugin** - Rileva conflitti, dipendenze mancanti e dipendenze circolari

**Perché `@kysera/executor` è il fondamento:**

- **Abilita un sistema di plugin unificato** - I plugin funzionano sia con il pattern Repository che con il pattern DAL
- **Intercettazione delle query** - Filtraggio automatico (soft-delete, RLS) senza modifiche al codice
- **Dipendenze minime** - Un pacchetto mirato da cui dipendono sia `@kysera/dal` che `@kysera/repository`
- **Propagazione delle transazioni** - I plugin funzionano automaticamente nelle transazioni annidate

### Livello 1.5: Infrastruttura (opzionale) {#layer-15-infrastructure-opt-in}

Aggiungi utilità per la produzione da pacchetti separati:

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

### Livello 3: Accesso ai dati {#layer-3-data-access}

Scegli il tuo stile di accesso ai dati:

**Pattern Repository** - CRUD strutturato con validazione e **supporto completo ai plugin**:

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

**DAL funzionale** - Query con tipi inferiti e **supporto agli intercettori di query** tramite `KyseraExecutor`:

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

:::tip{title="Scegliere tra Repository e DAL"}
Entrambi i pattern ora supportano i plugin intercettori di query tramite `@kysera/executor`:

- **Repository**: Intercettori di query + metodi di estensione (ad es. `repo.softDelete()`)
- **DAL con KyseraExecutor**: Solo intercettori di query (filtraggio automatico)
- **DAL senza KyseraExecutor**: Nessun supporto ai plugin (tutto manuale)

Usa **Repository** quando hai bisogno di metodi di estensione e validazione.
Usa **DAL con KyseraExecutor** quando hai bisogno del filtraggio tramite plugin senza l'overhead del repository.
Consulta la [Guida Repository vs DAL](/it/docs/guides/dal-vs-repository) per un confronto dettagliato.
:::

### Livello 4: Plugin {#layer-4-plugins}

Estendi le funzionalità del repository con i plugin:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Concetti chiave {#key-concepts}

### Livello di esecuzione unificato {#unified-execution-layer}

Il pacchetto `@kysera/executor` fornisce `KyseraExecutor`, un wrapper attorno a Kysely compatibile con i plugin:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Questo abilita:

1. **Intercettazione tramite plugin** - Modifica le query prima dell'esecuzione
2. **Propagazione delle transazioni** - I plugin funzionano automaticamente nelle transazioni
3. **Sistema di plugin unificato** - Gli stessi plugin funzionano con i pattern Repository e DAL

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

**Tipi di plugin:**

- **Intercettori di query** (`interceptQuery`) - Funzionano sia con Repository che con DAL
- **Estensioni di repository** (`extendRepository`) - Funzionano solo con Repository

### Pattern Executor (Legacy) {#executor-pattern-legacy}

Il tipo `Executor` consente alle factory di funzionare sia con Kysely che con Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Questo pattern è ora potenziato da `KyseraExecutor`, che lo estende con il supporto ai plugin:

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

### Validazione intelligente {#smart-validation}

Kysera adotta una strategia di validazione intelligente per ottenere prestazioni ottimali:

- **Validazione in ingresso**: Sempre abilitata (valida i dati utente)
- **Validazione in uscita**: Configurabile (sviluppo vs produzione)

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

### Mappatura dei tipi {#type-mapping}

Kysera mantiene la piena type safety attraverso un sistema di tipi a tre livelli:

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

## Prossimi passi {#whats-next}

- [Architettura](/it/docs/core-concepts/architecture) - Approfondimento sull'architettura
- [Pattern Repository](/it/docs/core-concepts/repository-pattern) - Scopri di più sui repository
- [Repository vs DAL](/it/docs/guides/dal-vs-repository) - Scegli il pattern di accesso ai dati più adatto
- [Transazioni](/it/docs/core-concepts/transactions) - Gestione delle transazioni
- [Validazione](/it/docs/core-concepts/validation) - Strategie di validazione
- [Gestione degli errori](/it/docs/core-concepts/error-handling) - Tipi di errore e parsing
