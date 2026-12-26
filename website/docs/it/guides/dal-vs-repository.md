---
title: "Repository vs DAL"
description: "Scegliere tra il pattern Repository e il DAL funzionale"
slug: "/it/docs/guides/dal-vs-repository"
locale: "it"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository vs DAL funzionale {#repository-vs-functional-dal}

Kysera offre due approcci per l'accesso ai dati: il **pattern Repository** (`@kysera/repository`) e il **DAL funzionale** (`@kysera/dal`). Questa guida ti aiuta a scegliere l'approccio più adatto al tuo progetto.

## Guida rapida alla scelta {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## Confronto architetturale {#architecture-comparison}

### Pattern Repository {#repository-pattern}

Il pattern Repository fornisce un'astrazione **orientata agli oggetti** per l'accesso ai dati sulle tabelle del database:

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### DAL funzionale {#functional-dal}

Il DAL funzionale fornisce **funzioni di query componibili** con inferenza automatica dei tipi:

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## Confronto delle funzionalità {#feature-comparison}

| Funzionalità                        | Repository                     | DAL funzionale                     |
| ----------------------------------- | ------------------------------ | ---------------------------------- |
| **Paradigma**                       | Orientato agli oggetti         | Funzionale                         |
| **Livello di astrazione**           | Alto (metodi del Repository)   | Basso (funzioni di query)          |
| **Inferenza dei tipi**              | Generics espliciti             | Automatica dalle query             |
| **Plugin di intercettazione query** | ✅ Nativo                      | ✅ Nativo (tramite createExecutor) |
| **Plugin di estensione Repository** | ✅ Nativo                      | ❌ Non supportato                  |
| **Validazione**                     | Integrata (Zod, Valibot, ecc.) | Manuale                            |
| **API delle transazioni**           | `repo.transaction()`           | `withTransaction()`                |
| **Dimensione del bundle**           | ~12 KB                         | ~7 KB                              |
| **Curva di apprendimento**          | Moderata                       | Ripida                             |
| **Boilerplate**                     | Maggiore                       | Minore                             |
| **Tree-Shaking**                    | Medio                          | Eccellente                         |
| **Testing**                         | Mock dei repository            | Mock di funzioni/contesto          |
| **Supporto ai plugin**              | Completo                       | Tramite createExecutor             |

## Approfondimento sull'architettura {#architecture-deep-dive}

Per capire come funzionano i plugin con entrambi i pattern è necessario esaminarne l'architettura interna.

### L'architettura del sistema di plugin {#the-plugin-system-architecture}

Il sistema di plugin di Kysera dispone di due meccanismi distinti:

1. **Query Interceptor** (`interceptQuery`) - Modificano i query builder prima dell'esecuzione
2. **Estensioni del Repository** (`extendRepository`) - Aggiungono nuovi metodi ai repository

Entrambi i pattern supportano i **query interceptor** tramite `@kysera/executor`. Solo Repository supporta le **estensioni del repository**.

### Modello di intercettazione dei plugin {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### Come KyseraExecutor abilita i plugin nel DAL {#how-kyseraexecutor-enables-dal-plugins}

La funzione `createQuery` accetta sia un'istanza Kysely pura sia `KyseraExecutor`:

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` riconosce un `DbContext` esistente tramite il suo marcatore `DB_CONTEXT_SYMBOL` e lo passa invariato; qualsiasi altro valore (Kysely puro o `KyseraExecutor`) viene incapsulato con `createContext`.

Quando passi un `KyseraExecutor` a una query DAL:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

Il `KyseraExecutor` è un **Proxy** che intercetta le chiamate a `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) e `mergeInto`, applicando tutti gli hook `interceptQuery` dei plugin prima di restituire il query builder.

### La differenza tecnica {#the-technical-difference}

| Aspetto                       | Repository                              | DAL con createExecutor           | DAL senza createExecutor         |
| ----------------------------- | --------------------------------------- | -------------------------------- | -------------------------------- |
| **Costruzione delle query**   | Tramite i metodi del repository         | Chiamate dirette `ctx.db.xxx()`  | Chiamate dirette `ctx.db.xxx()`  |
| **Punto di intercettazione**  | Proxy KyseraExecutor                    | Proxy KyseraExecutor             | Nessuno                          |
| **Query Interceptor**         | ✅ Supportati                           | ✅ Supportati                    | ❌ Non disponibili               |
| **Estensioni del Repository** | ✅ Supportate                           | ❌ Non disponibili               | ❌ Non disponibili               |
| **Estensione dei metodi**     | `extendRepository` avvolge i metodi CRUD | N/D - nessun metodo da avvolgere | N/D - nessun metodo da avvolgere |

## Sistema di plugin {#plugin-system}

### Architettura dei plugin {#plugin-architecture}

I plugin di Kysera dispongono di due meccanismi di integrazione:

1. **Query Interceptor** (`interceptQuery`) - Funzionano sia con Repository sia con DAL (tramite `KyseraExecutor`)
2. **Estensioni del Repository** (`extendRepository`) - Funzionano solo con il pattern Repository

### Come funzionano i plugin {#how-plugins-work}

I plugin sono definiti con la seguente interfaccia:

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Comportamento dei plugin per pattern {#plugin-behavior-by-pattern}

| Plugin                  | Repository                                                         | DAL con KyseraExecutor                      | DAL senza KyseraExecutor             |
| ----------------------- | ------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------ |
| **@kysera/soft-delete** | Filtra automaticamente `deleted_at IS NULL` + metodi di estensione | Filtra automaticamente `deleted_at IS NULL` | Filtraggio manuale necessario        |
| **@kysera/timestamps**  | Imposta automaticamente `created_at`/`updated_at`                  | N/D (usa `extendRepository`)                | Impostazione manuale necessaria      |
| **@kysera/audit**       | Registra automaticamente tutte le modifiche + metodi di estensione | N/D (usa `extendRepository`)                | Registrazione manuale necessaria     |
| **@kysera/rls**         | Filtra automaticamente per tenant, valida l'accesso                | Filtra automaticamente per tenant           | Contesto disponibile, filtri manuali |

**Concetto chiave:** I plugin che utilizzano solo `interceptQuery` (come il filtraggio soft-delete e il filtraggio RLS) funzionano con il DAL quando si usa `KyseraExecutor`. I plugin che si basano su `extendRepository` (come il metodo `restoreFromAudit()` di audit o l'impostazione automatica dei timestamp) funzionano solo con Repository.

### Esempio: Soft Delete {#example-soft-delete}

**Repository (filtraggio automatico + metodi di estensione):**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**DAL con createExecutor (solo filtraggio automatico):**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**DAL senza createExecutor (filtraggio manuale):**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## Compatibilità RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository con RLS {#repository-with-rls}

RLS funziona perfettamente con Repository (filtraggio automatico + validazione):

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
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL con RLS (tramite createExecutor) {#dal-with-rls-via-createexecutor}

Il filtraggio RLS funziona automaticamente con `createExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### DAL senza createExecutor (filtraggio manuale) {#dal-without-createexecutor-manual-filtering}

Senza `createExecutor`, il contesto RLS è disponibile ma il filtraggio è manuale:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### Supporto alle funzionalità RLS {#rls-feature-support}

| Funzionalità RLS                 | Repository | DAL con createExecutor       | DAL senza createExecutor |
| -------------------------------- | ---------- | ---------------------------- | ------------------------ |
| `rlsContext.runAsync()`          | ✅ Sì      | ✅ Sì                        | ✅ Sì                    |
| `rlsContext.getContextOrNull()`  | ✅ Sì      | ✅ Sì                        | ✅ Sì                    |
| `rlsContext.asSystemAsync()`     | ✅ Sì      | ✅ Sì                        | ✅ Sì                    |
| Filtraggio SELECT automatico     | ✅ Sì      | ✅ Sì                        | ❌ No                    |
| Validazione mutazioni automatica | ✅ Sì      | ❌ No (metodo di estensione) | ❌ No                    |
| `repo.withoutRLS()`              | ✅ Sì      | ❌ No (metodo di estensione) | ❌ No                    |
| `repo.canAccess()`               | ✅ Sì      | ❌ No (metodo di estensione) | ❌ No                    |

## Gestione delle transazioni {#transaction-handling}

Entrambi i pattern supportano le transazioni, ma con API diverse:

### Transazioni nel Repository {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### Transazioni nel DAL {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Combinazione di entrambi i pattern (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Puoi utilizzare entrambi i pattern nella stessa applicazione con il pattern **CQRS-lite** tramite `orm.transaction()`:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Pattern CQRS-lite"}
Il metodo `orm.transaction()` crea un `DbContext` che funziona sia con il pattern Repository sia con il pattern DAL. Entrambi condividono gli stessi interceptor dei plugin, garantendo un comportamento coerente. Repository ottiene in aggiunta i metodi di estensione dai plugin.
:::

:::warning{title="I repository non partecipano automaticamente alle transazioni"}
I repository creati con `orm.createRepository()` restano associati all'executor di base. Chiamare `userRepo.create()` direttamente all'interno di `orm.transaction()` verrebbe eseguito **al di fuori** della transazione: la scrittura non verrebbe annullata con essa. Associa sempre nuovamente il repository con `repo.withTransaction(trx)` all'interno della callback; il repository riassociato mantiene tutti i plugin.
:::

## Quando usare ciascun pattern {#when-to-use-each-pattern}

### Usa Repository quando: {#use-repository-when}

- Hai bisogno di **metodi di estensione del repository** (`restoreFromAudit()`, timestamp automatici del repository)
- Hai bisogno di **validazione automatica** (Zod, Valibot, ecc.) su tutte le operazioni
- Il tuo team preferisce **pattern OOP**
- Desideri un'**API coerente** su tutte le tabelle
- Stai costruendo una **architettura a livelli tradizionale**
- Hai bisogno sia dei query interceptor SIA dei metodi di estensione dei plugin

### Usa DAL con createExecutor quando: {#use-dal-with-createexecutor-when}

- Hai bisogno di **plugin query interceptor** (filtraggio soft-delete, filtraggio RLS)
- Hai bisogno di **query complesse e personalizzate** oltre al semplice CRUD
- Preferisci i pattern di **programmazione funzionale**
- Vuoi la **massima inferenza dei tipi** dalle query
- La **dimensione del bundle** è critica (7 KB contro 12 KB per il repository)
- Stai utilizzando una **Vertical Slice Architecture**
- Vuoi mantenere le query **collocate** insieme al codice della funzionalità
- Non hai bisogno dei metodi di estensione del repository

### Usa DAL senza createExecutor quando: {#use-dal-without-createexecutor-when}

- Non hai bisogno di alcun plugin
- Desideri un **overhead minimo** e accesso diretto a Kysely
- Stai realizzando semplici operazioni CRUD
- Le funzionalità dei plugin possono essere implementate manualmente quando necessario

### Usa entrambi quando: {#use-both-when}

- Repository per le **operazioni di scrittura** con pieno supporto ai plugin (creazione, aggiornamento, eliminazione)
- DAL per le **operazioni di lettura complesse** (report, analisi, aggregazioni)
- Vuoi condividere i plugin tramite `createExecutor` tra entrambi i pattern
- Team diversi hanno preferenze diverse
- Stai migrando gradualmente da un pattern all'altro

## Guida alla migrazione {#migration-guide}

### Da Repository a DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### Da DAL a Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## Best practice {#best-practices}

### Per Repository {#for-repository}

1. **Mantieni i repository snelli** - solo accesso ai dati, nessuna logica di business
2. **Usa il pattern factory** per la dependency injection
3. **Definisci schemi chiari** per le operazioni di creazione/aggiornamento
4. **Non ordinare i plugin manualmente** - l'ordine di esecuzione deriva dalla `priority` del plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), non dall'ordine nell'array

### Per DAL {#for-dal}

1. **Crea funzioni di query riutilizzabili** per le operazioni comuni
2. **Usa le utility di composizione** (`compose`, `parallel`, `chain`)
3. **Crea helper middleware** per le funzionalità trasversali
4. **Usa `createTransactionalQuery`** per le operazioni che richiedono transazioni

### Per entrambi {#for-both}

1. **Scegli un pattern come principale** per evitare confusione
2. **Documenta la tua scelta** nel README del progetto
3. **Mantieni la coerenza** all'interno di ciascun modulo/funzionalità
4. **Esegui test approfonditi** - entrambi i pattern hanno approcci di testing differenti

## Vedi anche {#see-also}

- [API Repository](/it/docs/api/repository) - Riferimento al pattern Repository
- [API DAL](/it/docs/api/dal) - Riferimento al DAL funzionale
- [Panoramica dei plugin](/it/docs/plugins/overview) - Architettura del sistema di plugin
- [Plugin RLS](/it/docs/plugins/rls) - Row-Level Security
- [Best practice](/it/docs/guides/best-practices) - Pattern per la produzione
