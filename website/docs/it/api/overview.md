---
title: "Panoramica delle API"
description: "Panoramica del riferimento API per tutti i pacchetti Kysera"
slug: "/it/docs/api/overview"
locale: "it"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Riferimento API {#api-reference}

Documentazione API completa per tutti i pacchetti Kysera.

:::info{title="Cos'è Kysera?"}
Kysera è un **toolkit type-safe per l'accesso ai dati** basato su Kysely, non un ORM tradizionale. Offre pattern componibili (Repository, DAL) e plugin per le funzionalità più comuni dei database, mantenendo al contempo la filosofia leggera di Kysely e il pieno controllo su SQL.
:::

:::tip{title="Livello di esecuzione unificato"}
Kysera include ora un **Unified Execution Layer** basato su `@kysera/executor`. Questo pacchetto fondamentale consente ai plugin di funzionare senza problemi sia con il pattern Repository sia con il pattern DAL tramite l'intercettazione delle query. [Scopri di più sull'architettura](#architecture-overview).
:::

## Panoramica dell'architettura {#architecture-overview}

Kysera segue un'architettura a livelli con `@kysera/executor` come base:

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

**Concetti chiave:**

- **@kysera/executor** incapsula le istanze di Kysely aggiungendo funzionalità di intercettazione tramite plugin
- Gli **intercettori di query** (ad es. filtri di soft delete, policy RLS) si applicano alle chiamate supportate dei builder attraverso l'executor sia nel codice Repository che in quello DAL. Vedi i [limiti di intercettazione](/it/docs/api/executor#limitations).
- Le **estensioni per Repository** forniscono metodi come `repo.softDelete()` e `repo.restore()` e incapsulano le operazioni di scrittura del repository per la gestione dei timestamp e l'audit logging.

## Indice dei pacchetti {#package-index}

### Pacchetti Core {#core-packages}

| Pacchetto                                     | Descrizione                                                       | Dimensione bundle |
| --------------------------------------------- | ----------------------------------------------------------------- | ----------------- |
| [@kysera/core](/it/docs/api/core)             | Utilità core: errori, paginazione, logger, tipi                   | ~8 KB             |
| [@kysera/executor](/it/docs/api/executor)     | **Fondamenta**: livello di esecuzione unificato dei plugin        | ~8 KB             |
| [@kysera/repository](/it/docs/api/repository) | Pattern Repository con validazione                                | ~22 KB            |
| [@kysera/dal](/it/docs/api/dal)               | Data Access Layer funzionale                                      | ~4 KB             |

### Pacchetti infrastrutturali {#infrastructure-packages}

| Pacchetto                                     | Descrizione                                                       | Dimensione bundle |
| --------------------------------------------- | ----------------------------------------------------------------- | ----------------- |
| [@kysera/infra](/it/docs/api/infra)           | Health check, retry, circuit breaker, arresto controllato         | ~12 KB            |
| [@kysera/dialects](/it/docs/api/dialects)     | Utilità specifiche per dialetto - PostgreSQL, MySQL, SQLite, MSSQL | ~22 KB           |
| [@kysera/debug](/it/docs/api/debug)           | Logging delle query, profilazione, formattazione SQL              | ~5 KB             |
| [@kysera/testing](/it/docs/api/testing)       | Utilità di testing e factory                                      | ~6 KB             |
| [@kysera/migrations](/it/docs/api/migrations) | Sistema di migrazione del database                                | ~12 KB            |

### Pacchetti Plugin {#plugin-packages}

| Pacchetto                                       | Descrizione                           | Dimensione bundle |
| ----------------------------------------------- | ------------------------------------- | ----------------- |
| [@kysera/soft-delete](/it/docs/api/soft-delete) | Funzionalità di soft delete           | ~4 KB             |
| [@kysera/timestamps](/it/docs/api/timestamps)   | Gestione automatica dei timestamp     | ~4 KB             |
| [@kysera/audit](/it/docs/api/audit)             | Audit logging completo                | ~12 KB            |
| [@kysera/rls](/it/docs/api/rls)                 | Row-Level Security per multi-tenancy  | ~53 KB            |

## @kysera/core {#kyseracore}

Utilità di base tra cui gestione degli errori, paginazione e logging.

| Modulo                                     | Descrizione                          |
| ------------------------------------------ | ------------------------------------ |
| [Errori](/it/docs/api/core/errors)         | Parsing degli errori multi-database  |
| [Paginazione](/it/docs/api/core/pagination)| Paginazione con offset e cursore     |
| [Logger](/it/docs/api/core/logger)         | Interfaccia di logging configurabile |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Dipendenze dei pacchetti {#package-dependencies}

Comprendere la gerarchia delle dipendenze aiuta a scegliere i pacchetti giusti. Le frecce continue indicano dipendenze di runtime; le frecce tratteggiate indicano peer dependency o importazioni di soli tipi:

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

Tutti e quattro i pacchetti plugin dipendono da `@kysera/core` a runtime e dichiarano `@kysera/executor` come peer dependency richiesta per l'interfaccia `Plugin`; `@kysera/audit`, `@kysera/rls` e `@kysera/timestamps` dichiarano inoltre `@kysera/repository` come peer dependency per le proprie estensioni del repository. Nel livello infrastrutturale, ogni pacchetto dipende da `@kysera/core` e `@kysera/testing` dichiara inoltre `@kysera/executor` e `better-sqlite3` come peer dependency.

:::note
`@kysera/core` elenca `@kysera/executor` nelle sue `dependencies` npm, ma ne importa soltanto i tipi — nessun codice di runtime dell'executor viene incluso nei bundle core.
:::

**Capacità dei plugin:**

| Funzionalità del plugin                        | Funziona con Repository | Funziona con DAL         |
| ---------------------------------------------- | ----------------------- | ------------------------ |
| Intercettori di query (`interceptQuery`)       | ✅ Sì                   | ✅ Sì (tramite executor) |
| Estensioni del repository (`extendRepository`) | ✅ Sì                   | ❌ No                    |

**Esempi:**

- `@kysera/soft-delete`: il filtraggio automatico funziona in entrambi; il metodo `repo.softDelete()` solo in Repository
- `@kysera/rls`: le policy RLS funzionano in entrambi; i metodi di validazione solo in Repository
- `@kysera/timestamps`: solo Repository (non richiede intercettazione delle query)
- `@kysera/audit`: solo Repository (non richiede intercettazione delle query)

## @kysera/executor {#kyseraexecutor}

**Pacchetto fondamentale** - Livello di esecuzione unificato dei plugin che consente ai plugin di funzionare sia con il pattern Repository sia con il pattern DAL. [Documentazione completa →](/it/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Concetto chiave:** incapsula le istanze di Kysely con l'intercettazione tramite plugin, consentendo la modifica automatica delle query (filtraggio, policy) prima dell'esecuzione pur mantenendo una completa type safety.

**Caratteristiche principali:**

- Zero overhead quando non sono registrati plugin intercettori
- Validazione automatica dei plugin (conflitti, dipendenze, dipendenze circolari)
- Propagazione delle transazioni: i plugin funzionano automaticamente nelle transazioni
- Gestione delle priorità dei plugin e risoluzione delle dipendenze
- `getRawDb()` per aggirare gli intercettori quando necessario

**Esempio rapido:**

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

Implementazione type-safe del pattern Repository con supporto completo per i plugin. [Documentazione completa →](/it/docs/api/repository)

| Modulo                                           | Descrizione                     |
| ------------------------------------------------ | ------------------------------- |
| [Factory](/it/docs/api/repository/factory)       | Funzioni factory per repository |
| [Validazione](/it/docs/api/repository/validation)| Utilità di validazione          |
| [Tipi](/it/docs/api/repository/types)            | Definizioni dei tipi            |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Integrazione dei plugin:** utilizza `@kysera/executor` internamente, supportando sia gli intercettori di query (`interceptQuery`) sia le estensioni del repository (`extendRepository`).

## @kysera/dal {#kyseradal}

Data Access Layer funzionale per query componibili con supporto agli intercettori di query tramite `KyseraExecutor`. [Documentazione completa →](/it/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Integrazione dei plugin:** collabora con `@kysera/executor` per supportare i plugin intercettori di query (soft-delete, RLS, ecc.). I plugin di estensione del repository non sono disponibili nel DAL.

## @kysera/dialects {#kyseradialects}

Utilità specifiche per dialetto per PostgreSQL, MySQL, SQLite e MSSQL. [Documentazione completa →](/it/docs/api/dialects)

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

**Concetto chiave:** fornisce un'interfaccia adapter unificata per operazioni specifiche di ciascun dialetto, consentendo di scrivere codice portabile che funziona su PostgreSQL, MySQL, SQLite e MSSQL.

**Caratteristiche principali:**

- Interfaccia adapter unificata per tutti i dialetti supportati
- Parsing e costruzione degli URL di connessione
- Introspezione del database (tableExists, getTableColumns, getTables)
- Rilevamento degli errori (vincoli unique, foreign key, not-null)
- Helper SQL specifici per dialetto (escapeIdentifier, getCurrentTimestamp, formatDate)
- Utilità di testing (truncateAllTables, getDatabaseSize)

**Esempio rapido:**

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

Utilità infrastrutturali per applicazioni in produzione.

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

Utilità di debug e profilazione.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Utilità di testing per applicazioni Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Sistema di migrazione del database.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Pacchetti Plugin {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Contrassegna i record come eliminati senza rimuoverli.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Gestione automatica dei timestamp.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Audit logging completo.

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

Row-Level Security per applicazioni multi-tenant.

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

## Riferimento rapido {#quick-reference}

### Creazione di un Repository {#creating-a-repository}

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

Gli schemi Zod grezzi non soddisfano l'interfaccia `ValidationSchema` attesa da `schemas`: incapsulali con `zodAdapter()` (oppure `valibotAdapter()` / `typeboxAdapter()` per altri validatori).

### Uso dei plugin (approccio unificato) {#using-plugins-unified-approach}

Con il livello di esecuzione unificato, puoi creare un executor con plugin compatibili sia con Repository che con DAL:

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

**Punti chiave:**

- **Plugin intercettori di query** (soft-delete, RLS) → Aggiungili all'executor
- **Plugin di estensione del repository** (timestamps, audit) → Aggiungili a `createORM` (contenitore dei plugin)
- Entrambi i pattern condividono gli stessi intercettori di query per un comportamento coerente
- `createORM` è un contenitore di plugin / gestore di repository, non un ORM tradizionale

### Gestione degli errori {#error-handling}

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

### Health check {#health-checks}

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

### Paginazione {#pagination}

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

### Transazioni con i plugin {#transactions-with-plugins}

Usa l'handle della transazione per ogni scrittura e il contesto della callback per ogni lettura DAL.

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

## Compatibilità delle versioni {#version-compatibility}

| Pacchetto | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Tutte e 13 le librerie | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` dipendenza runtime | `>=22.18.0` | `>=1.0` |

Il workspace utilizza Kysely 0.29.10. Zod `^4.3.6` è richiesto da `@kysera/migrations` ed è opzionale per `@kysera/repository`. Consulta [Node.js, Bun e Deno](/it/docs/guides/runtimes) per la matrice di test dei driver e dei runtime.
## Supporto database {#database-support}

La tabella riepiloga le funzionalità dei database. Il supporto dei singoli helper varia. In particolare, gli [helper di upsert del repository](/it/docs/api/repository#upsert-helpers) richiedono un target `ON CONFLICT` esplicito e il repository non traduce `RETURNING` in `OUTPUT` di SQL Server.

| Funzionalità                | PostgreSQL   | MySQL            | SQLite           | MSSQL            |
| --------------------------- | ------------ | ---------------- | ---------------- | ---------------- |
| Clausola RETURNING          | Nativa       | Emulata          | Nativa           | OUTPUT           |
| Colonne JSONB               | Nativo       | Tipo JSON        | TEXT             | NVARCHAR         |
| Indici parziali             | Supportati   | Limitati         | Supportati       | Filtrati         |
| Sicurezza a livello di riga | Nativa + App | A livello di app | A livello di app | A livello di app |
| Tipo booleano               | true/false   | 1/0              | 1/0              | BIT (1/0)        |
| Paginazione                 | LIMIT/OFFSET | LIMIT/OFFSET     | LIMIT/OFFSET     | OFFSET/FETCH     |
