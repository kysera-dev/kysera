---
title: "Risoluzione dei problemi e FAQ"
description: "Problemi comuni, soluzioni e domande frequenti su Kysera"
slug: "/it/docs/guides/troubleshooting"
locale: "it"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Risoluzione dei problemi e FAQ {#troubleshooting-faq}

Questa guida illustra i problemi più comuni che potresti incontrare utilizzando Kysera e fornisce soluzioni e workaround.

## Risoluzione dei problemi {#troubleshooting}

### Errori comuni {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Causa:** Microsoft SQL Server richiede una clausola `ORDER BY` quando si utilizza la paginazione con offset.

**Soluzione:** Includi sempre `.orderBy()` prima di chiamare i metodi di paginazione:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Quando utilizzi gli helper di paginazione:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Errori "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Causa:** Il cursore proviene da una query diversa oppure è stato corrotto o alterato.

**Soluzione:** Assicurati che il cursore corrisponda alle colonne specificate in `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Importante:** I cursori sono specifici per ciascuna query e non possono essere riutilizzati tra query diverse o con ordinamenti di colonne differenti.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Causa:** Dipendenza mancante. Il pacchetto executor è necessario per il funzionamento dei plugin.

**Soluzione:** Installa il pacchetto executor:

```bash
pnpm add @kysera/executor
```

Assicurati che tutti i pacchetti siano aggiornati:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Il plugin non intercetta le query {#plugin-not-intercepting-queries}

**Causa:** Stai usando un'istanza raw di Kysely invece dell'executor.

**Soluzione:** Crea e utilizza un executor con i tuoi plugin:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Per il pattern Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Per il pattern DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Errori di tipo con codice specifico per dialetto {#type-errors-with-dialect-specific-code}

**Causa:** La gestione dei valori booleani e dei tipi di dati differisce tra un database e l'altro.

**Soluzione:** Usa valori specifici per il dialetto oppure apposite utility:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Timeout di connessione con MSSQL {#connection-timeout-with-mssql}

**Causa:** Il database non esiste, la stringa di connessione non è corretta oppure ci sono problemi di rete.

**Soluzione:** Verifica la configurazione di Tedious e assicurati che il database esista:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Crea il database se non esiste:

```sql
CREATE DATABASE kysera_test;
```

---

### Problemi di prestazioni {#performance-issues}

#### Paginazione con offset lenta su dataset di grandi dimensioni {#slow-offset-pagination-on-large-datasets}

**Problema:** La paginazione con offset diventa più lenta man mano che l'offset aumenta, perché il database deve scansionare e scartare le righe precedenti.

**Soluzione:** Usa la paginazione basata su cursore per dataset di grandi dimensioni:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Benchmark:** La paginazione con cursore mantiene tempi di query di circa 1-2ms indipendentemente dalla posizione, mentre la paginazione con offset può degradare oltre 100ms con offset elevati.

---

#### Problemi di memoria con set di risultati di grandi dimensioni {#memory-issues-with-large-result-sets}

**Problema:** Caricare migliaia di righe in memoria provoca errori di esaurimento della memoria (out-of-memory).

**Soluzione:** Usa lo streaming nativo di Kysely oppure limita la dimensione delle pagine:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Nota:** Kysera non fornisce un'utility separata `executeStream`. Usa direttamente il metodo integrato `.stream()` di Kysely per eseguire lo streaming di dataset di grandi dimensioni.

---

#### Query lente con i plugin {#slow-queries-with-plugins}

**Problema:** Più plugin concatenati insieme rallentano le query.

**Soluzione:** L'ordine di esecuzione dei plugin è determinato da `priority` (i valori più alti vengono eseguiti per primi: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — l'ordine dell'array passato non influisce. Ottimizza in questo modo:

1. Usa indici di database sulle colonne filtrate dai plugin
2. Esegui il profiling con `withDebug` di `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## FAQ {#faq}

### Domande generali {#general-questions}

#### D: Posso usare Kysera senza l'executor? {#q-can-i-use-kysera-without-the-executor}

**R:** Sì, ma i plugin non intercetteranno le query. Le utility di base (paginazione, parsing degli errori, logging) funzionano con Kysely raw:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Per la funzionalità completa dei plugin (soft-delete, RLS, audit, ecc.), usa `createExecutor()`.

---

#### D: Quali database sono supportati? {#q-which-databases-are-supported}

**R:** Kysera supporta tutti i database supportati da Kysely:

| Database           | Testato | Note                               |
| ------------------ | ------- | ---------------------------------- |
| PostgreSQL         | ✅      | Target principale di sviluppo      |
| MySQL              | ✅      | Supporto completo                  |
| SQLite             | ✅      | I valori booleani usano 1/0        |
| MSSQL (SQL Server) | ✅      | Richiede ORDER BY per OFFSET       |
| PlanetScale        | ⚠️      | Compatibile con MySQL              |
| CockroachDB        | ⚠️      | Compatibile con PostgreSQL         |
| Oracle             | ❓      | Non testato, dovrebbe funzionare tramite Kysely |

---

#### D: Come gestisco i diversi tipi booleani tra i database? {#q-how-do-i-handle-different-boolean-types-across-databases}

**R:** Usa valori specifici per il dialetto oppure crea utility di astrazione:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### D: Posso usare più plugin insieme? {#q-can-i-use-multiple-plugins-together}

**R:** Sì, passa un array a `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Nota che `timestampsPlugin` e `auditPlugin` funzionano solo tramite `extendRepository` — non hanno alcun effetto sulle query dirette dell'executor o del DAL. Per ottenere timestamp automatici e audit logging, usa `createORM()` e repository creati con `orm.createRepository()`.

L'ordine nell'array non conta: l'ordine di esecuzione viene risolto in base alla proprietà `priority` di ciascun plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### D: Come eseguo i test su più database? {#q-how-do-i-run-tests-against-multiple-databases}

Esegui questi comandi nella root del repository Kysera con un engine Docker
e Compose locali. L'anteprima elenca i passaggi senza contattare Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Lo script `test:docker` invoca `xec test-docker`. Avvia un progetto
usa e getta con PostgreSQL e MySQL, attende che siano pronti, esegue la suite
serializzata ed effettua la pulizia finale. L'opzione `--mssql` aggiunge SQL Server in via sperimentale.
Consulta [configurazione Docker](/it/docs/guides/multi-database#docker-setup) per i dettagli.

Per servizi di test dedicati già esistenti, imposta prima i relativi host e porte.
Usa `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`
per selezionare PostgreSQL e disabilitare il rilevamento degli altri servizi di rete.
Un flag non impostato può attivare un probe sulle porte locali.

In una suite applicativa separata, usa flag di opt-in espliciti per ciascun
servizio.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### D: Qual è la dimensione massima della pagina? {#q-whats-the-maximum-page-size}

**R:** Il massimo è **10.000 elementi per pagina**. Limiti superiori vengono troncati internamente — il tetto è privato al modulo, quindi non può essere importato né configurato:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Perché questo limite?**

- Previene problemi accidentali di memoria
- Protegge il database da query troppo onerose
- Incoraggia la paginazione con cursore per dataset di grandi dimensioni

**Per aggirarlo (non consigliato):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Domande su Repository e DAL {#repository--dal-questions}

#### D: Dovrei usare Repository o DAL? {#q-should-i-use-repository-or-dal}

**R:** Usali entrambi insieme (pattern CQRS-lite):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Usa Repository quando:**
- Operazioni CRUD
- È necessaria la validazione con Zod
- Mutazioni type-safe
- Lavori con singole entità

**Usa DAL quando:**
- Join complessi
- Aggregazioni
- Query personalizzate
- Operazioni di sola lettura

---

#### D: Come condivido i plugin tra Repository e DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**R:** L'executor consente la condivisione dei plugin:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### D: Posso disabilitare i plugin per query specifiche? {#q-can-i-disable-plugins-for-specific-queries}

**R:** Sì — aggira tutti i plugin usando l'istanza raw di Kysely, oppure disattiva il comportamento di un singolo plugin tramite metadati per query:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

In alternativa, usa i metadati per query del plugin — soft-delete salta il proprio filtro quando `includeDeleted` è impostato:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Domande sui plugin {#plugin-questions}

#### D: Come creo plugin personalizzati? {#q-how-do-i-create-custom-plugins}

**R:** Implementa l'interfaccia `Plugin` da `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

I plugin di Kysera intercettano i **query builder** (`interceptQuery`), non gli AST delle query. Un hook `transformQuery` appartiene all'API `KyselyPlugin` propria di Kysely — se hai bisogno di trasformazioni a livello di AST, scrivi un plugin Kysely e collegalo con `db.withPlugin()`.

Consulta i plugin esistenti per degli esempi:
- `@kysera/soft-delete` - Semplice iniezione della clausola WHERE
- `@kysera/rls` - Filtraggio basato sul tenant
- `@kysera/audit` - Metodi di estensione del repository (audit logging + ripristino)

---

#### D: I plugin funzionano con le transazioni? {#q-do-plugins-work-with-transactions}

**R:** Sì, i plugin vengono preservati nelle transazioni:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Per Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Risorse aggiuntive {#additional-resources}

- [Concetti fondamentali](/it/docs/core-concepts/overview)
- [Guida alla paginazione](/it/docs/guides/pagination)
- [Guida alla gestione degli errori](/it/docs/core-concepts/error-handling)
- [Sviluppo di plugin](/it/docs/plugins/authoring-guide)
- [Issue su GitHub](https://github.com/kysera-dev/kysera/issues)

---

**Hai ancora problemi?** [Apri una issue su GitHub](https://github.com/kysera-dev/kysera/issues/new) indicando:
- Versione di Kysera (`@kysera/core`, `@kysera/executor`, ecc.)
- Tipo e versione del database
- Codice minimo di riproduzione
- Messaggi di errore e stack trace
