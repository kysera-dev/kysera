---
title: "@kysera/dal"
description: "Riferimento API per il Functional Data Access Layer"
slug: "/it/docs/api/dal"
locale: "it"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Functional Data Access Layer per Kysera - Funzioni di query, passaggio del contesto, supporto ai plugin e utilità di composizione.

## Installazione {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Panoramica {#overview}

**Dipendenze:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal` offre un approccio funzionale all'accesso ai database in alternativa ai tradizionali pattern repository. Invece di classi e metodi, si scrivono **funzioni di query** componibili, type-safe e facili da testare.

:::info
Passa un executor Kysera per condividere gli interceptor delle query come i filtri soft-delete e le policy RLS. L'iniezione dei timestamp e l'audit logging sono estensioni dei repository. Le scritture dirette tramite DAL richiedono una gestione dedicata per tali funzionalità.
:::

## Caratteristiche principali {#key-features}

- **Funzioni di query** - Funzioni pure invece di metodi di repository
- **Inferenza dei tipi** - Tipi di ritorno inferiti automaticamente dalle query
- **Passaggio del contesto** - Contesto del database esplicito (nessun container di dependency injection)
- **Supporto ai plugin** - Intercettazione automatica tramite plugin grazie all'integrazione con `@kysera/executor`
- **Supporto alle transazioni** - Gestione di prima classe delle transazioni con propagazione automatica dei plugin
- **Utilità di composizione** - Combina le query con `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Dipendenze essenziali** - Dipendenze runtime solo su `@kysera/core` e `@kysera/executor` (peer: Kysely)
- **Completamente tipizzato** - Supporto completo a TypeScript con strict mode abilitata

## Guida rapida {#quick-start}

### Utilizzo base (senza plugin) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### Con plugin (tramite KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Concetti fondamentali {#core-concepts}

### Funzioni di query {#query-functions}

Le funzioni di query sono i mattoni fondamentali del Functional DAL. Accettano un contesto del database e degli argomenti, restituendo una Promise con il risultato:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Inferenza del tipo di ritorno:** TypeScript inferisce automaticamente il tipo di ritorno dalla query:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Contesto del database {#database-context}

`DbContext` incapsula un'istanza di Kysely, una Transaction o un KyseraExecutor, fornendo metadati sul contesto di esecuzione:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Transazioni {#transactions}

`withTransaction()` mantiene la catena di executor attiva, i metadati dei plugin e lo schema. Un interceptor disabilitato rimane disabilitato. Passa il contesto della callback a ogni query che appartiene alla transazione. Quando lo si combina con un repository, utilizza la [riassociazione della transazione](/it/docs/core-concepts/transactions).

Esegui più query in modo atomico all'interno di una transazione:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Propagazione dei plugin nelle transazioni:** Quando si utilizza `KyseraExecutor`, i plugin vengono propagati automaticamente ai contesti delle transazioni:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Utilità di composizione {#composition-utilities}

### compose {#compose}

Componi due query in sequenza:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Concatena più trasformazioni:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Esegui più query in parallelo:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Esegui in modo condizionale:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Trasforma i risultati sotto forma di array:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Riferimento API {#api-reference}

### Gestione del contesto {#context-management}

#### createContext {#createcontext}

Crea un contesto del database da qualsiasi istanza del database.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Parametri:**

- `db` - Istanza del database (Kysely, Transaction, KyseraExecutor o KyseraTransaction)
- `options` - Oggetto di configurazione opzionale o booleano (booleano per retrocompatibilità con `isTransaction`)

**Restituisce:** `DbContext<DB>` con le seguenti proprietà:

- `db` - L'istanza del database (incapsulata con lo schema, se specificato)
- `isTransaction` - Booleano che indica se il contesto si trova all'interno di una transazione
- `schema` - Lo schema PostgreSQL (se specificato)

**Note:**

- Supporta istanze Kysely grezze e KyseraExecutor con supporto ai plugin
- Quando si usa KyseraExecutor, i plugin vengono preservati automaticamente nel contesto
- Lo stato della transazione viene rilevato tramite la proprietà `isTransaction` sull'istanza del database
- Il contesto è immutabile: qualsiasi modifica restituisce un nuovo contesto
- Quando `schema` è specificato, l'istanza db viene incapsulata con `.withSchema(schema)`

**Integrazione con @kysera/executor:**

Quando passi un `KyseraExecutor` a `createContext()`, gli interceptor dei plugin dell'executor sono automaticamente disponibili per tutte le query che utilizzano il contesto. Questo consente alle query DAL di beneficiare del filtraggio automatico (soft-delete, RLS) senza alcuna configurazione aggiuntiva.

**Esempio:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Funzione di utilità per creare un contesto delimitato da uno schema.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Parametri:**

- `db` - Istanza del database o dell'executor (non transazioni: usa `createContext` per quelle)
- `schema` - Nome dello schema PostgreSQL a cui delimitare tutte le query

**Restituisce:** `DbContext<DB>` con lo schema applicato

**Note:**

- API più semplice rispetto a `createContext` quando è necessario solo lo schema
- Non accetta `Transaction<DB>` o `KyseraTransaction<DB>` (solo a livello principale)
- Internamente chiama `createContext(db, { schema })`

**Casi d'uso:**

1. **Applicazioni multi-tenant (pattern schema-per-tenant):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Separazione dei domini:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Esegui una funzione con un contesto del database.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Crea un contesto senza una transazione. Supporta sia istanze Kysely sia istanze KyseraExecutor.

**Esempio:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Verifica se il contesto si trova all'interno di una transazione.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Esempio:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Normalizza qualsiasi input accettato in un `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Restituisce l'input così com'è se è già un `DbContext` (rilevato tramite `isDbContext()`); altrimenti lo incapsula con `createContext()`. È lo stesso normalizzatore usato internamente dalle utilità di composizione integrate (`compose`, `chain`, `parallel`, ...): utilizzalo quando scrivi i tuoi combinatori personalizzati in modo che accettino indistintamente un contesto o un'istanza grezza del database:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Creazione delle query {#query-creation}

#### createQuery {#createquery}

Crea una funzione di query tipizzata.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Le funzioni di query sono i mattoni fondamentali del Functional DAL. Ricevono un contesto del database e degli argomenti, e restituiscono una Promise. Il tipo del risultato viene inferito automaticamente dalla query. Supporta istanze Kysely grezze e KyseraExecutor con supporto ai plugin.

**Esempio:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Crea una funzione di query che richiede una transazione.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Genera un errore se chiamata al di fuori di un contesto transazionale.

**Esempio:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Esegui una funzione all'interno di una transazione.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Parametri:**

- `db` - Istanza del database (Kysely o KyseraExecutor) oppure un `DbContext` esistente (passa il contesto per preservarne lo schema e abilitare l'annidamento dei savepoint)
- `fn` - Funzione da eseguire all'interno del contesto della transazione
- `options` - Opzioni opzionali della transazione (livello di isolamento, logger, gestione errori di rollback - vedi sotto)

**Restituisce:** `Promise<T>` - Risultato della funzione

**Note:**

- Se il database è un `KyseraExecutor`, i plugin vengono propagati automaticamente al contesto della transazione utilizzando `wrapTransaction()`
- Per istanze Kysely semplici, crea una transazione Kysely standard senza plugin
- La funzione riceve un `DbContext<DB>` con `isTransaction: true`
- Segue la semantica delle transazioni di Kysely (auto-commit in caso di successo, auto-rollback in caso di errore)
- Passare un `DbContext` esistente (ad es. da `createSchemaContext`) ne preserva lo schema nel contesto della transazione

**Transazioni annidate (Savepoint):**

`withTransaction()` supporta l'annidamento. Quando viene chiamata all'interno di una transazione esistente, non apre una nuova transazione di livello principale — crea automaticamente un savepoint invece (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` su MSSQL). In caso di successo il savepoint viene rilasciato; se la funzione annidata lancia un'eccezione, viene eseguito il rollback del solo savepoint e la transazione esterna rimane intatta:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

Non chiamare **mai** `ctx.db.transaction().execute()` all'interno di una transazione per ottenere un savepoint — ciò tenta di avviare una transazione annidata di livello principale, che Kysely 0.29 rifiuta. Usa invece chiamate `withTransaction()` annidate.

**Opzioni della transazione:**

Il parametro `options` consente di specificare il livello di isolamento:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Nota:** L'opzione `isolationLevel` viene passata a Kysely ma potrebbe non essere supportata da tutti i driver di database. Consulta la documentazione del tuo database e del driver per verificare il supporto ai livelli di isolamento.

**Esempio:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Con KyseraExecutor (plugin propagati):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Utilità di composizione {#composition-utilities-1}

#### compose {#compose-1}

Componi due funzioni di query in sequenza. Il risultato della prima query viene passato alla seconda.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Esempio:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Concatena più trasformazioni sul risultato di una query.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

Servono più di 7 trasformazioni? Concatena la query già concatenata: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Esempio:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Esegui più query in parallelo. Tutte le query ricevono gli stessi argomenti e vengono eseguite contemporaneamente.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Esempio:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Esegui una query in modo condizionale.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Esempio:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Applica una trasformazione ai risultati di una query.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Esempio:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Tipi TypeScript {#typescript-types}

### DbContext {#dbcontext}

Contesto di database per le funzioni di query. Supporta sia le istanze Kysely native sia `KyseraExecutor` con supporto ai plugin.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Crea sempre i contesti tramite le API"}
`DbContext` include la proprietà marcatore `[DB_CONTEXT_SYMBOL]: true`. I literal di oggetto costruiti manualmente come `{ db, isTransaction: false }` sono privi del marcatore e non superano `isDbContext()` — le funzioni DAL li tratteranno come istanze di database native (perdendo, tra l'altro, la conservazione dello schema). Crea sempre i contesti con `createContext()`, `createSchemaContext()` o `toContext()`.
:::

**Proprietà Schema:**

Quando `schema` è impostato, tutte le query eseguite tramite `ctx.db` utilizzano lo schema PostgreSQL specificato anziché quello predefinito (tipicamente 'public'). Lo schema viene applicato tramite il metodo `.withSchema()` di Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Firma della funzione di query. Una funzione di query accetta un contesto di database o qualsiasi istanza di database e gli argomenti, restituendo una Promise con il risultato.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Opzioni per l'esecuzione delle transazioni.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Nota:** L'opzione `isolationLevel` si applica solo alle transazioni di primo livello — viene impostata tramite `transactionBuilder.setIsolationLevel()` di Kysely prima dell'avvio della transazione. Viene ignorata per le chiamate annidate (savepoint) e il supporto dei driver varia; consulta la documentazione del tuo database e del driver per il supporto dei livelli di isolamento.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Opzioni di transazione estese con supporto per il logger e gestione degli errori di rollback.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Esempi:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Errore sollevato quando una query transazionale viene eseguita al di fuori di un contesto di transazione.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Estende `DatabaseError` da `@kysera/core` per una gerarchia degli errori coerente — include `code: 'DB_TRANSACTION_FAILED'` e supporta `.toJSON()`.

**Messaggio predefinito:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Quando viene sollevato:** Dalle query create con `createTransactionalQuery()` quando vengono chiamate al di fuori di una transazione.

**Esempio:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Utility per l'inferenza dei tipi {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Tipo di risultato per l'esecuzione parallela delle query.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Nota:** Il tipo ha 3 parametri di tipo: `DB` (schema del database), `TArgs` (argomenti della query) e `T` (oggetto delle query).

### Simboli e utility avanzate {#advanced-symbols-and-utilities}

Per casi d'uso avanzati (testing, rilevamento personalizzato del contesto, debug), il DAL esporta simboli interni:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Simboli esportati:**

- **`DB_CONTEXT_SYMBOL`** - Simbolo utilizzato per identificare gli oggetti `DbContext`. Verifica se un oggetto è un contesto: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Simbolo marcatore impostato sulle istanze di database durante `withTransaction()`. Utilizzato per il rilevamento delle transazioni annidate.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Simbolo che riflette l'ultimo ID di savepoint emesso per un'istanza di database. Il contatore stesso è globale a livello di processo e monotono — i nomi dei savepoint (`kysera_sp_N`) sono univoci nell'intero processo, non numerati `1..n` per transazione. Ciò garantisce nomi privi di collisioni anche quando sono coinvolte istanze derivate (`withSchema()`, re-wrapping dell'executor).

**Type Guard:**

- **`isDbContext<DB>(obj)`** - Type guard che restituisce `true` se `obj` è un oggetto `DbContext` valido

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Simboli interni"}
Questi simboli sono esportati per casi d'uso avanzati, ma sono considerati API interne. Usali solo quando necessario (es. testing, debug, gestione personalizzata del contesto). I valori dei simboli possono cambiare tra una versione e l'altra.
:::

### Tipi dell'executor riesportati {#re-exported-executor-types}

Per comodità, `@kysera/dal` riesporta i tipi da `@kysera/executor`:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Tipi riesportati:**

- **`Plugin`** - Interfaccia dei plugin per creare plugin personalizzati
- **`KyseraExecutor<DB>`** - Tipo wrapper Kysely con supporto ai plugin
- **`KyseraTransaction<DB>`** - Tipo wrapper Transaction con supporto ai plugin
- **`AnyKyseraExecutor<DB>`** - Unione di KyseraExecutor o KyseraTransaction
- **`QueryBuilderContext`** - Contesto passato agli hook `interceptQuery`
- **`ExecutorConfig`** - Configurazione per la creazione dell'executor
- **`KyseraExecutorMarker<DB>`** - Interfaccia marcatore per identificare gli executor
- **`PluginValidationDetails`** - Dettagli per gli errori di validazione dei plugin
- **`PluginValidationErrorType`** - Tipo di errore di validazione del plugin

**Classi riesportate:**

- **`PluginValidationError`** - Errore sollevato quando la validazione del plugin fallisce

:::note{title="Funzioni dell'executor non riesportate"}
Funzioni come `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` e `wrapTransaction()` **non** sono riesportate da `@kysera/dal`. Importale direttamente da `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Funzioni relative allo schema (native del DAL):**

- **`createSchemaContext()`** - Crea un contesto con ambito schema (vedi sopra)
- **`CreateContextOptions`** - Interfaccia delle opzioni con la proprietà `schema`

Consulta la [documentazione di @kysera/executor](/it/docs/api/executor) per tutti i dettagli sui tipi e sulle funzioni dell'executor.

### Conservazione dello schema nelle transazioni {#schema-preservation-in-transactions}

Quando usi `withTransaction()` con un contesto abilitato per lo schema, passa il **contesto stesso** (non `ctx.db`) e lo schema verrà conservato automaticamente:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Come funziona:**

1. `withTransaction()` verifica il suo primo argomento con `isDbContext()` — solo un vero `DbContext` (dotato del marcatore `DB_CONTEXT_SYMBOL`) espone lo `schema` del genitore
2. La transazione viene avvolta con `.withSchema()` utilizzando lo schema del genitore
3. Il contesto risultante ha sia `isTransaction: true` sia `schema` impostato
4. Anche i savepoint annidati conservano lo schema

:::caution{title="Passa il contesto, non ctx.db"}
Se passi `ctx.db` (o un executor nativo) invece del contesto, `isDbContext()` restituisce `false` e `txCtx.schema` sarà `undefined` — la garanzia `txCtx.schema === 'tenant_123'` vale solo quando il `DbContext` stesso viene passato a `withTransaction()`.
:::

## Integrazione dei plugin {#plugin-integration}

:::tip{title="Integrazione con KyseraExecutor"}
**Il DAL si integra perfettamente con `@kysera/executor` per il supporto ai plugin!** Quando passi un `KyseraExecutor` alle query DAL, i plugin intercettori di query come `@kysera/soft-delete` e `@kysera/rls` vengono applicati automaticamente.
:::

### Come funziona il supporto ai plugin {#how-plugin-support-works}

Il DAL si integra con `@kysera/executor` per abilitare il supporto ai plugin. L'integrazione avviene tramite i due meccanismi del sistema di plugin:

1. **`interceptQuery`** - Modifica i query builder (aggiunge clausole WHERE, filtri, policy) - **✅ Pienamente supportato nel DAL tramite KyseraExecutor**
2. **`extendRepository`** - Aggiunge metodi ai repository (softDelete, restore, ecc.) - **⚠️ Solo per i repository (non applicabile al DAL)**

### Utilizzo dei plugin con il DAL {#using-plugins-with-dal}

Per utilizzare i plugin con il DAL, crea un `KyseraExecutor` con i tuoi plugin e passalo alle tue funzioni di query:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**Cosa ottieni con DAL + KyseraExecutor:**

- ✅ **Intercettori di query** (`interceptQuery`) - Filtraggio automatico e policy RLS (il logging di audit è basato su `extendRepository` e non viene applicato nel percorso DAL — vedi la matrice qui sotto)
- ✅ **Propagazione dei plugin nelle transazioni** - I plugin funzionano automaticamente in `withTransaction()`
- ✅ **Sicurezza dei tipi** - Supporto TypeScript completo con conservazione dello schema del database
- ⚠️ **Nessuna estensione del repository** (`extendRepository`) - Metodi di convenienza come `repo.softDelete()` non disponibili

Il DAL ottiene filtraggio e policy automatici, ma non i metodi di convenienza. È ideale per operazioni ad alta intensità di lettura e query complesse in cui si desidera il comportamento dei plugin senza il boilerplate dei repository.

### Matrice di compatibilità dei plugin {#plugin-compatibility-matrix}

| Plugin                | Repository                         | DAL con KyseraExecutor     | DAL senza KyseraExecutor              |
| --------------------- | ---------------------------------- | -------------------------- | ------------------------------------- |
| `@kysera/soft-delete` | Filtraggio automatico + metodi     | Filtraggio automatico ✅   | Filtraggio manuale richiesto          |
| `@kysera/timestamps`  | Timestamp automatici               | N/A (usa extendRepository) | Timestamp manuali richiesti           |
| `@kysera/audit`       | Logging automatico + metodi        | N/A (usa extendRepository) | Logging manuale richiesto             |
| `@kysera/rls`         | Filtraggio automatico + validazione | Filtraggio automatico ✅  | Contesto disponibile, filtraggio manuale |

### Esempi con i plugin {#plugin-examples}

#### Utilizzo base dei plugin {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Transazioni con propagazione dei plugin {#transactions-with-plugin-propagation}

Quando usi `withTransaction()` con un `KyseraExecutor`, i plugin vengono propagati automaticamente al contesto della transazione:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Come viene conservato il contesto della transazione**

Il transaction builder di primo livello viene creato a partire dal database o dal contesto fornito. Un executor Kysera passa i propri intercettori attivi e i metadati alla transazione. Il DAL lo contrassegna come transazionale, conserva lo schema del genitore e lo passa alla callback. Ricostruire la catena dall'elenco completo dei plugin configurati riabiliterebbe gli intercettori disabilitati. Un'istanza Kysely nativa non ha alcuna catena Kysera da ereditare.

### Pattern di integrazione manuale (senza KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Se non utilizzi `KyseraExecutor`, puoi comunque implementare manualmente un comportamento simile a quello dei plugin:

#### Soft Delete nel DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Timestamp nel DAL {#timestamps-in-dal}

Usa `formatTimestampForDb` da `@kysera/core` per stringhe di timestamp corrette per il dialetto (MySQL/MSSQL rifiutano il separatore `T` e il suffisso `Z` dello standard ISO 8601):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### Contesto RLS nel DAL {#rls-context-in-dal}

È possibile accedere al contesto RLS (`rlsContext`) nel DAL, ma è necessario applicare i filtri manualmente:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Creazione di middleware riutilizzabili {#creating-reusable-middleware}

Per ottenere un comportamento coerente simile ai plugin in tutte le query DAL:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Quando usare DAL rispetto a Repository {#when-to-use-dal-vs-repository}

| Scenario                                            | Repository   | DAL con KyseraExecutor | DAL senza KyseraExecutor |
| --------------------------------------------------- | ------------ | ---------------------- | ------------------------ |
| Operazioni CRUD con validazione                     | ✅ Migliore  | ⚠️ Validazione manuale | ⚠️ Validazione manuale   |
| Query personalizzate complesse                      | ⚠️ Limitato  | ✅ Eccellente          | ✅ Eccellente            |
| Transazioni multi-tabella                           | ⚠️ Verboso   | ✅ Migliore            | ✅ Migliore              |
| Vertical Slice Architecture                         | ⚠️ Non ideale | ✅ Ideale              | ✅ Ideale                |
| Massima inferenza dei tipi                          | ⚠️ Media     | ✅ Eccellente          | ✅ Eccellente            |
| Tree-shaking                                        | ⚠️ Media     | ✅ Eccellente          | ✅ Eccellente            |
| Plugin di intercettazione delle query (soft-delete, RLS) | ✅ Nativo | ✅ Nativo              | ❌ Manuale               |
| Plugin di estensione del repository (audit, timestamp) | ✅ Nativo | ❌ Non supportato      | ❌ Non supportato        |
| Multi-tenant con RLS                                | ✅ Nativo    | ✅ Nativo              | ⚠️ Filtraggio manuale    |
| Dimensione del bundle                               | ~12 KB       | ~7 KB                  | ~7 KB                    |

## Combinare DAL e Repository (pattern CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

È possibile utilizzare entrambi i pattern nella stessa applicazione per scopi diversi. Questo approccio è chiamato **pattern CQRS-lite**: Repository per le scritture (Commands), DAL per le letture (Queries).

### Approccio 1: KyseraExecutor condiviso (Consigliato) {#approach-1-shared-kyseraexecutor-recommended}

Usa un singolo `KyseraExecutor` sia per le query DAL che per i pattern Repository. Questo garantisce un comportamento coerente dei plugin:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Approccio 2: Contesto di transazione di createORM (Più semplice) {#approach-2-createorm-transaction-context-simpler}

Usa direttamente il contesto di transazione del repository manager sia per le query Repository che per quelle DAL. Il contesto di transazione è un `DbContext`, che le query DAL possono accettare:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Contesto dei plugin condiviso"}
Entrambi gli approcci garantiscono un comportamento coerente dei plugin tra Repository e DAL:

- **Gli interceptor delle query** (`interceptQuery`) sono condivisi: entrambi i pattern ottengono automaticamente filtri e policy
- **Le estensioni del repository** (`extendRepository`) sono solo per Repository, come i metodi `softDelete()` e `restore()`
- **Contesto di transazione**: i plugin si propagano automaticamente alle query transazionali in entrambi i pattern
  :::

**Vantaggi del pattern CQRS-lite:**

- ✅ **Repository per le scritture** - Validazione, metodi di estensione (softDelete, restore, audit)
- ✅ **DAL per le letture complesse** - Join multi-tabella, aggregazioni, query personalizzate
- ✅ **Filtraggio soft-delete condiviso** - Comportamento coerente in entrambi i pattern
- ✅ **Policy RLS condivise** - Stesse regole di sicurezza per letture e scritture
- ✅ **Transazioni coerenti** - Entrambi i pattern operano senza problemi nella stessa transazione
- ✅ **Composizione type-safe** - Supporto completo di TypeScript tra tutti i pattern

## Esempio completo {#complete-example}

Passa un'istanza Kysely esistente a `createDashboard` una sola volta all'avvio. Per ogni richiesta, fornisci gli ID numerici dell'utente e del tenant dal tuo livello di autenticazione. Entrambe le query utilizzano la stessa transazione ed escludono le righe eliminate. Se l'utente è assente o non appartiene al tenant, la seconda query non viene mai eseguita. Chiama `close` prima di distruggere il pool del database.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## Vedi anche {#see-also}

- [API Executor](/it/docs/api/executor) - Riferimento al sistema di plugin e a KyseraExecutor
- [Guida Repository vs DAL](/it/docs/guides/dal-vs-repository) - Confronto dettagliato e guida alla scelta
- [API Repository](/it/docs/api/repository) - Riferimento al pattern Repository
- [Plugin Soft Delete](/it/docs/plugins/soft-delete) - Documentazione del plugin soft-delete
- [Plugin RLS](/it/docs/plugins/rls) - Documentazione del plugin Row-Level Security
