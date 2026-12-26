---
title: "Guida alla migrazione v0.6 → v0.7"
description: "Aggiornamento da Kysera v0.6 a v0.7"
slug: "/it/docs/guides/migration-v07"
locale: "it"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Guida alla migrazione: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Questa guida illustra la migrazione da Kysera v0.6 a v0.7, che introduce lo **Unified Execution Layer** (livello di esecuzione unificato), un importante miglioramento architetturale che consente ai plugin di funzionare senza problemi sia con il pattern Repository sia con il pattern DAL.

## Panoramica {#overview}

La **versione 0.7** è una release principale che introduce:

- **@kysera/executor** - Nuovo pacchetto fondamentale per l'esecuzione di query con supporto ai plugin
- **Sistema di plugin unificato** - I plugin ora funzionano sia con il pattern Repository sia con il pattern DAL
- **Supporto MSSQL (SQL Server)** - Supporto completo per Microsoft SQL Server
- **Paginazione basata sul dialetto** - Paginazione ottimizzata per ciascun dialetto di database
- **Architettura dei plugin migliorata** - Prestazioni e flessibilità superiori

:::tip{title="Nessuna breaking change per la maggior parte degli utenti"}
Se utilizzi Repository o DAL senza plugin, **non è necessaria alcuna modifica al codice**. L'API della v0.7 è retrocompatibile. Questa guida è rivolta agli utenti che desiderano sfruttare le nuove funzionalità dei plugin.
:::

## Novità nella v0.7 {#whats-new-in-v07}

### 1. Livello di esecuzione unificato (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

La novità più importante della v0.7 è l'introduzione di `@kysera/executor`, un nuovo pacchetto fondamentale che si colloca tra Kysely e il tuo livello di accesso ai dati:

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

Nella v0.6 ciascun pattern comunicava direttamente con Kysely, quindi il comportamento dei plugin risiedeva (e si fermava) all'interno di Repository. Nella v0.7 entrambi i pattern condividono un unico executor, che applica la stessa intercettazione dei plugin a ogni query indipendentemente dal pattern che l'ha emessa.

**Vantaggi principali:**

- **Sistema di plugin unico** - Scrivi i plugin una sola volta e usali sia con Repository sia con DAL
- **Zero overhead** - Nessun impatto sulle prestazioni quando i plugin non sono attivi
- **Type safety** - Supporto TypeScript completo con mantenimento dei tipi Kysely
- **Propagazione delle transazioni** - I plugin funzionano automaticamente nelle transazioni

### 2. Miglioramenti al sistema di plugin {#2-plugin-system-improvements}

**Architettura dei plugin nella v0.6:**
- Gli interceptor delle query funzionavano solo con il pattern Repository
- DAL non aveva alcun supporto per i plugin
- Ciascun pattern aveva il proprio meccanismo di caricamento dei plugin

**Architettura dei plugin nella v0.7:**
- `createExecutor` fornisce un'intercettazione unificata dei plugin
- Sia Repository sia DAL possono utilizzare plugin di intercettazione delle query
- Repository supporta inoltre plugin di estensione (restore(), softDelete(), ecc.)
- Comportamento coerente dei plugin in tutti i pattern

### 3. Supporto MSSQL (SQL Server) {#3-mssql-sql-server-support}

È stato aggiunto il supporto completo per Microsoft SQL Server:

- Paginazione specifica per MSSQL tramite `OFFSET/FETCH NEXT`
- Paginazione a cursore con ottimizzazione della clausola `TOP`
- Rilevamento del dialetto e generazione SQL appropriati
- Tutte le funzioni di paginazione accettano il parametro opzionale `dialect: 'mssql'`

### 4. Paginazione basata sul dialetto {#4-dialect-aware-pagination}

Le funzioni di paginazione sono ora ottimizzate per ogni database:

| Database   | Paginazione con offset | Paginazione a cursore      |
| ---------- | ---------------------- | -------------------------- |
| PostgreSQL | `LIMIT/OFFSET`         | Clausole WHERE standard    |
| MySQL      | `LIMIT/OFFSET`         | Clausole WHERE standard    |
| SQLite     | `LIMIT/OFFSET`         | Clausole WHERE standard    |
| MSSQL      | `OFFSET/FETCH NEXT`    | Clausola `TOP`             |

## Modifiche incompatibili {#breaking-changes}

:::warning{title="Modifiche incompatibili"}
Sebbene la v0.7 sia per lo più retrocompatibile, ci sono alcune modifiche incompatibili di cui tenere conto.
:::

### 1. Dipendenze dei pacchetti {#1-package-dependencies}

`@kysera/executor` è ora la base del sistema di plugin:

- `@kysera/repository` e `@kysera/dal` lo includono come **dipendenza regolare** — viene installato automaticamente insieme a essi
- I pacchetti dei plugin (`@kysera/soft-delete`, `@kysera/rls`, ecc.) lo dichiarano come **peer dependency**

**Azione richiesta:** aggiungi esplicitamente `@kysera/executor` solo se importi direttamente da esso (ad es. `createExecutor`), oppure se il tuo package manager non installa automaticamente le peer dependency:

```bash
pnpm add @kysera/executor
```

### 2. Modifiche all'architettura dei plugin {#2-plugin-architecture-changes}

**v0.6:** i plugin venivano passati direttamente a `createORM()` o alle factory dei repository.

**v0.7:** i plugin vengono prima caricati tramite `createExecutor()`, quindi l'executor viene passato a `createORM()`.

**Prima (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Dopo (v0.7):**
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

:::tip{title="API semplificata"}
In realtà, nella v0.7 `createORM()` accetta ancora i plugin per comodità! Entrambi gli approcci funzionano:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Usa l'**Approccio 2** se utilizzi sia il pattern Repository sia il pattern DAL con plugin condivisi.
:::

### 3. Supporto ai plugin nel DAL {#3-dal-plugin-support}

**v0.6:** le query DAL non avevano **alcun supporto per i plugin**. Tutto il filtraggio era manuale.

**v0.7:** le query DAL supportano i plugin tramite `createExecutor()`.

**Prima (v0.6) - Filtraggio manuale:**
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

**Dopo (v0.7) - Filtraggio automatico:**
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

### 4. La paginazione MSSQL richiede ORDER BY {#4-mssql-pagination-requires-order-by}

La sintassi `OFFSET/FETCH NEXT` di MSSQL **richiede** una clausola `ORDER BY`:

**Prima (v0.6) - Poteva funzionare senza ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Dopo (v0.7) - MSSQL richiede ORDER BY:**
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

:::tip{title="Specificare il dialetto"}
Il parametro `dialect` **non** viene rilevato automaticamente — `paginate` e `paginateCursor` generano SQL standard `LIMIT/OFFSET` a meno che non lo si passi esplicitamente. PostgreSQL, MySQL e SQLite funzionano senza; su MSSQL devi passare `dialect: 'mssql'`. Per ricavarlo a runtime, usa `detectDialect(db)` da `@kysera/core`.
:::

## Passaggi di migrazione {#migration-steps}

### Passaggio 1: Aggiorna le dipendenze {#step-1-update-dependencies}

Aggiorna tutti i pacchetti Kysera alla versione v0.7.x:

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

**Novità nella v0.7:**
- `@kysera/executor` è ora necessario se utilizzi i plugin

### Passaggio 2: Aggiorna gli import {#step-2-update-imports}

Per l'uso base non è necessaria alcuna modifica agli import. Se utilizzi i plugin, potrebbe essere necessario importare `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Passaggio 3: Aggiorna il pattern Repository (se usi i plugin) {#step-3-update-repository-pattern-if-using-plugins}

Se utilizzi il pattern Repository con i plugin:

**Prima (v0.6):**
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

**Dopo (v0.7) - Opzione 1 (Retrocompatibile):**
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

**Dopo (v0.7) - Opzione 2 (Consigliata per DAL + Repository):**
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

**Perché l'Opzione 2?** Se utilizzi sia il pattern Repository sia il pattern DAL, l'Opzione 2 ti consente di **condividere lo stesso executor e gli stessi plugin** tra entrambi i pattern.

### Passaggio 4: Aggiorna il pattern DAL (NUOVO supporto ai plugin) {#step-4-update-dal-pattern-new-plugin-support}

Il pattern DAL ora supporta i plugin tramite `createExecutor`:

**Prima (v0.6) - Senza plugin:**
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

**Dopo (v0.7) - Con plugin:**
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

**Funzionano anche le transazioni:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Passaggio 5: Aggiorna la paginazione per MSSQL (se applicabile) {#step-5-update-pagination-for-mssql-if-applicable}

Se utilizzi MSSQL, assicurati che tutte le query di paginazione con offset includano una clausola `ORDER BY`:

**Prima (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Dopo (v0.7) - MSSQL richiede ORDER BY:**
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

**Paginazione a cursore (ottimizzata per MSSQL):**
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

### Passaggio 6: Aggiorna i test {#step-6-update-tests}

Se esegui test con i plugin, aggiorna la configurazione dei test:

**Prima (v0.6):**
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

**Dopo (v0.7):**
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

:::tip{title="Pulizia delle risorse"}
Chiama sempre `destroyExecutor(executor)` nei test o durante l'arresto dell'applicazione per liberare le risorse dei plugin (connessioni, timer, ecc.). `executor.destroy()` distrugge solo l'istanza Kysely sottostante — **non** esegue gli hook `onDestroy` dei plugin.
:::

## Nuove funzionalità nella v0.7 {#new-features-in-v07}

### 1. Pattern CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Ora puoi utilizzare sia il pattern Repository sia il pattern DAL nella stessa applicazione con **plugin condivisi**:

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

**Vantaggi:**
- Repository per le scritture (con metodi di estensione come `softDelete()`, `restore()`)
- DAL per le letture complesse (migliore inferenza dei tipi, overhead inferiore)
- Plugin condivisi tra entrambi i pattern
- Singola transazione che abbraccia entrambi i pattern

### 2. Configurazione dell'executor {#2-executor-configuration}

Configura il comportamento dei plugin a runtime:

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

### 3. Hook del ciclo di vita dei plugin {#3-plugin-lifecycle-hooks}

I plugin ora supportano gli hook del ciclo di vita `onInit` e `onDestroy`:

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

### 4. Validazione dei plugin {#4-plugin-validation}

La validazione automatica dei plugin rileva conflitti e dipendenze mancanti:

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

**Controlli di validazione:**
- Nomi di plugin duplicati
- Dipendenze mancanti
- Plugin in conflitto
- Dipendenze circolari

### 5. Accesso diretto al database {#5-raw-database-access}

Aggira gli interceptor dei plugin quando necessario:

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

**Casi d'uso:**
- Operazioni di amministrazione che richiedono l'accesso completo al database
- Query interne dei plugin (per evitare un doppio filtraggio)
- Query critiche per le prestazioni

### 6. Test multi-database {#6-multi-database-testing}

Quando verifichi una migrazione rispetto al checkout corrente di Kysera, esegui la
suite multi-database su servizi temporanei. Il comando principale delega a
`xec test-docker`. Docker Compose fornisce PostgreSQL e MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Se la CI predispone già servizi di test dedicati, configura host e
porte, attendi che siano pronti ed esegui la suite direttamente.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Avvisi di deprecazione {#deprecation-notices}

### 1. Istanza Kysely diretta con i plugin (Deprecazione lieve) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Cosa è deprecato:**
Passare istanze Kysely grezze a Repository o DAL quando si utilizzano i plugin.

**Comportamento attuale (v0.7):**
Funziona ancora, ma i plugin non intercetteranno le query nel DAL.

**Approccio consigliato:**
Usa `createExecutor()` per il supporto ai plugin:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Tempistiche:**
- v0.7: Deprecazione lieve (avviso nella documentazione)
- v0.8: Avviso di deprecazione nella console
- v1.0: Potrebbe richiedere l'executor per i plugin

### 2. Funzioni helper in @kysera/dialects (Deprecazione lieve) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Cosa è deprecato:**
Funzioni helper come `tableExists(db, table, dialect)`.

**Approccio consigliato:**
Usa il pattern adapter:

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

**Tempistiche:**
- v0.7: Deprecazione lieve (raccomandazione nella documentazione)
- Versioni future: Potrebbero essere rimosse a favore del pattern adapter

## Risoluzione dei problemi {#troubleshooting}

### Problema: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Causa:** peer dependency mancante.

**Soluzione:** installa `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Problema: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Causa:** la sintassi `OFFSET/FETCH NEXT` di MSSQL richiede una clausola ORDER BY.

**Soluzione:** aggiungi `.orderBy()` alla tua query:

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

### Problema: I plugin non vengono applicati alle query DAL {#issue-plugins-not-applying-in-dal-queries}

**Causa:** passaggio di un'istanza Kysely grezza anziché dell'executor.

**Soluzione:** crea un executor e passalo alle query DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Problema: Memory leak nei test {#issue-memory-leak-in-tests}

**Causa:** mancata distruzione dell'executor al termine dei test.

**Soluzione:** chiama `destroyExecutor(executor)` nella fase di pulizia:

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

### Problema: Errori di tipo dopo l'aggiornamento {#issue-type-errors-after-upgrade}

**Causa:** definizioni di tipo obsolete.

**Soluzione:** svuota le cache e ricompila:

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
## Considerazioni sulle prestazioni {#performance-considerations}

### Zero overhead senza plugin {#zero-overhead-when-no-plugins}

L'executor ha **zero overhead** quando non sono registrati plugin o quando i plugin non utilizzano interceptor:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Overhead dell'intercettazione dei plugin {#plugin-interception-overhead}

Risultati dei benchmark (rispetto a Kysely puro):

| Scenario                     | Overhead |
| ---------------------------- | -------- |
| Kysely puro                  | 1.0x     |
| Executor senza plugin        | ~1.0x    |
| Executor con 1 plugin        | ~1.1x    |
| Executor con 3 plugin        | ~1.2x    |
| Executor con 5 plugin        | ~1.3x    |

**Ottimizzazione:** Usa plugin specifici solo dove necessario, non globalmente.

### Prestazioni delle transazioni {#transaction-performance}

Le transazioni ereditano i plugin con un overhead minimo:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Aggiornamenti sui test {#testing-updates}

### Test multi-database {#multi-database-testing}

Per includere SQL Server sperimentale insieme a PostgreSQL e MySQL
nell'attuale checkout di Kysera, utilizza la stessa [configurazione Docker](/it/docs/guides/multi-database#docker-setup)
con `--mssql`. Xec gestisce avvio, esecuzione dei test e pulizia.

```bash
pnpm test:docker --mssql
```

### Utility di test {#test-utilities}

Nuove utility di test nella v0.7:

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

## Prossimi passi {#next-steps}

Dopo la migrazione alla v0.7:

1. **Leggi la documentazione dell'executor:** [Riferimento API](/it/docs/api/executor)
2. **Esplora le funzionalità dei plugin:** [Panoramica sui plugin](/it/docs/plugins/overview)
3. **Consulta le best practice:** [Guida alle best practice](/it/docs/guides/best-practices)
4. **Prova il pattern CQRS-lite:** [Guida Repository vs DAL](/it/docs/guides/dal-vs-repository)
5. **Verifica il supporto MSSQL:** [API dei dialetti](/it/docs/api/dialects)

## Ottenere supporto {#getting-help}

Se riscontri problemi durante la migrazione:

- **Documentazione:** Consulta il [Riferimento API](/it/docs/api/overview)
- **GitHub Issues:** [Segnala un bug o fai una domanda](https://github.com/kysera-dev/kysera/issues)

## Vedi anche {#see-also}

- [API dell'executor](/it/docs/api/executor) - Riferimento completo dell'executor
- [API del Repository](/it/docs/api/repository) - Riferimento per il pattern Repository
- [API del DAL](/it/docs/api/dal) - Riferimento per il DAL funzionale
- [Best practice](/it/docs/guides/best-practices) - Pattern per la produzione
- [Repository vs DAL](/it/docs/guides/dal-vs-repository) - Confronto tra i pattern
- [Guida alla paginazione](/it/docs/guides/pagination) - Supporto alla paginazione MSSQL
- [API dei dialetti](/it/docs/api/dialects) - Supporto multi-database
