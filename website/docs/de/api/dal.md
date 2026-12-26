---
title: "@kysera/dal"
description: "API-Referenz für den funktionalen Data Access Layer"
slug: "/de/docs/api/dal"
locale: "de"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Funktionaler Data Access Layer für Kysera – Query-Funktionen, Kontextübergabe, Plugin-Unterstützung und Kompositions-Hilfsfunktionen.

## Installation {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Überblick {#overview}

**Abhängigkeiten:** `@kysera/core`, `@kysera/executor` (Peer: kysely >=0.29.0)

`@kysera/dal` bietet einen funktionalen Ansatz für den Datenbankzugriff als Alternative zu traditionellen Repository-Mustern. Anstelle von Klassen und Methoden schreiben Sie **Query-Funktionen**, die komponierbar, typsicher und einfach zu testen sind.

:::info
Übergeben Sie einen Kysera-Executor, um Query-Interceptoren wie Soft-Delete-Filter und RLS-Richtlinien gemeinsam zu nutzen. Zeitstempel-Injektion und Audit-Logging sind Repository-Erweiterungen. Direkte DAL-Schreibvorgänge erfordern eine eigene Behandlung für diese Funktionen.
:::

## Hauptfunktionen {#key-features}

- **Query-Funktionen** – Reine Funktionen statt Repository-Methoden
- **Typinferenz** – Rückgabetypen werden automatisch aus Queries abgeleitet
- **Kontextübergabe** – Expliziter Datenbankkontext (keine Dependency-Injection-Container)
- **Plugin-Unterstützung** – Automatische Query-Interzeption durch Integration von `@kysera/executor`
- **Transaktionsunterstützung** – Erstklassige Transaktionsbehandlung mit automatischer Plugin-Weitergabe
- **Kompositions-Hilfsfunktionen** – Queries kombinieren mit `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Schlanke Abhängigkeiten** – Laufzeitabhängigkeiten ausschließlich zu `@kysera/core` und `@kysera/executor` (Peer: Kysely)
- **Vollständig typisiert** – Vollständige TypeScript-Unterstützung mit aktiviertem Strict Mode

## Schnellstart {#quick-start}

### Grundlegende Verwendung (ohne Plugins) {#basic-usage-without-plugins}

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

### Mit Plugins (über KyseraExecutor) {#with-plugins-via-kyseraexecutor}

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

## Kernkonzepte {#core-concepts}

### Query-Funktionen {#query-functions}

Query-Funktionen sind die Bausteine des funktionalen DAL. Sie nehmen einen Datenbankkontext und Argumente entgegen und geben ein Promise mit dem Ergebnis zurück:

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

**Rückgabetyp-Inferenz:** TypeScript leitet den Rückgabetyp automatisch aus Ihrer Query ab:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Datenbankkontext {#database-context}

Der `DbContext` umschließt entweder eine Kysely-Instanz, eine Transaction oder einen KyseraExecutor und stellt Metadaten über den Ausführungskontext bereit:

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

### Transaktionen {#transactions}

`withTransaction()` behält die aktive Executor-Kette, Plugin-Metadaten und das Schema bei. Ein deaktivierter Interceptor bleibt deaktiviert. Übergeben Sie den Callback-Kontext an jede Query, die zur Transaktion gehört. Wenn Sie ein Repository einbinden, verwenden Sie [Transaktions-Rebinding](/de/docs/core-concepts/transactions).

Führen Sie mehrere Queries atomar innerhalb einer Transaktion aus:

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

**Plugin-Weitergabe in Transaktionen:** Bei Verwendung von `KyseraExecutor` werden Plugins automatisch an Transaktionskontexte weitergegeben:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Kompositions-Hilfsfunktionen {#composition-utilities}

### compose {#compose}

Zwei Queries sequenziell verknüpfen:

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

Mehrere Transformationen verketten:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Mehrere Queries nebenläufig ausführen:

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

Bedingt ausführen:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Array-Ergebnisse transformieren:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## API-Referenz {#api-reference}

### Kontextverwaltung {#context-management}

#### createContext {#createcontext}

Erstellt einen Datenbankkontext aus einer beliebigen Datenbankinstanz.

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

**Parameter:**

- `db` – Datenbankinstanz (Kysely, Transaction, KyseraExecutor oder KyseraTransaction)
- `options` – Optionales Konfigurationsobjekt oder Boolean (Boolean zur Abwärtskompatibilität mit `isTransaction`)

**Rückgabewert:** `DbContext<DB>` mit den folgenden Eigenschaften:

- `db` – Die Datenbankinstanz (mit Schema umschlossen, falls angegeben)
- `isTransaction` – Boolean, der angibt, ob der Kontext innerhalb einer Transaktion liegt
- `schema` – Das PostgreSQL-Schema (falls angegeben)

**Hinweise:**

- Unterstützt rohe Kysely-Instanzen sowie den Plugin-fähigen KyseraExecutor
- Bei Verwendung von KyseraExecutor bleiben Plugins automatisch im Kontext erhalten
- Der Transaktionsstatus wird über die Eigenschaft `isTransaction` der Datenbankinstanz erkannt
- Der Kontext ist unveränderlich – jede Änderung gibt einen neuen Kontext zurück
- Wenn `schema` angegeben ist, wird die db-Instanz mit `.withSchema(schema)` umschlossen

**Integration mit @kysera/executor:**

Wenn Sie einen `KyseraExecutor` an `createContext()` übergeben, stehen die Plugin-Interceptoren des Executors automatisch allen Queries zur Verfügung, die diesen Kontext verwenden. So profitieren DAL-Queries ohne zusätzliche Konfiguration von automatischer Filterung (Soft-Delete, RLS).

**Beispiel:**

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

Komfortfunktion zum Erstellen eines Schema-gebundenen Kontexts.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Parameter:**

- `db` – Datenbank- oder Executor-Instanz (keine Transaktionen – verwenden Sie dafür `createContext`)
- `schema` – PostgreSQL-Schemaname, auf den alle Queries beschränkt werden

**Rückgabewert:** `DbContext<DB>` mit angewendetem Schema

**Hinweise:**

- Einfachere API als `createContext`, wenn nur ein Schema benötigt wird
- Akzeptiert keine `Transaction<DB>` oder `KyseraTransaction<DB>` (nur Top-Level)
- Ruft intern `createContext(db, { schema })` auf

**Anwendungsfälle:**

1. **Mandantenfähige Anwendungen (Schema-pro-Mandant-Muster):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Domänentrennung:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Führt eine Funktion mit einem Datenbankkontext aus.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Erstellt einen Kontext ohne Transaktion. Unterstützt sowohl Kysely- als auch KyseraExecutor-Instanzen.

**Beispiel:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Prüft, ob sich ein Kontext innerhalb einer Transaktion befindet.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Beispiel:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Normalisiert jede akzeptierte Eingabe zu einem `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Gibt die Eingabe unverändert zurück, wenn sie bereits ein `DbContext` ist (erkannt über `isDbContext()`); andernfalls wird sie mit `createContext()` umschlossen. Dies ist derselbe Normalizer, den die integrierten Kompositions-Hilfsfunktionen (`compose`, `chain`, `parallel`, ...) intern verwenden – greifen Sie darauf zurück, wenn Sie eigene Kombinatoren schreiben, damit diese einen Kontext oder eine rohe Datenbankinstanz austauschbar akzeptieren:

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

### Query-Erstellung {#query-creation}

#### createQuery {#createquery}

Erstellt eine typisierte Query-Funktion.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Query-Funktionen sind die zentralen Bausteine des funktionalen DAL. Sie erhalten einen Datenbankkontext sowie Argumente und geben ein Promise zurück. Der Ergebnistyp wird automatisch aus der Query abgeleitet. Unterstützt rohe Kysely-Instanzen und den Plugin-fähigen KyseraExecutor.

**Beispiel:**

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

Erstellt eine Query-Funktion, die eine Transaktion erfordert.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Wirft einen Fehler, wenn sie außerhalb eines Transaktionskontexts aufgerufen wird.

**Beispiel:**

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

Führt eine Funktion innerhalb einer Transaktion aus.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Parameter:**

- `db` – Datenbankinstanz (Kysely oder KyseraExecutor) oder ein bestehender `DbContext` (übergeben Sie den Kontext, um dessen Schema beizubehalten und Savepoint-Verschachtelung zu ermöglichen)
- `fn` – Funktion, die innerhalb des Transaktionskontexts ausgeführt wird
- `options` – Optionale Transaktionsoptionen (Isolationsstufe, Logger, Rollback-Fehlerbehandlung – siehe unten)

**Rückgabewert:** `Promise<T>` – Ergebnis der Funktion

**Hinweise:**

- Wenn die Datenbank ein `KyseraExecutor` ist, werden Plugins mithilfe von `wrapTransaction()` automatisch an den Transaktionskontext weitergegeben
- Bei einfachen Kysely-Instanzen wird eine Standard-Kysely-Transaktion ohne Plugins erstellt
- Die Funktion erhält einen `DbContext<DB>` mit `isTransaction: true`
- Folgt der Transaktionssemantik von Kysely (Auto-Commit bei Erfolg, Auto-Rollback bei Fehler)
- Die Übergabe eines bestehenden `DbContext` (z. B. aus `createSchemaContext`) behält dessen Schema im Transaktionskontext bei

**Verschachtelte Transaktionen (Savepoints):**

`withTransaction()` unterstützt Verschachtelung. Bei Aufruf innerhalb einer bestehenden Transaktion wird keine neue Top-Level-Transaktion geöffnet – stattdessen wird automatisch ein Savepoint erstellt (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` unter MSSQL). Bei Erfolg wird der Savepoint freigegeben; wirft die verschachtelte Funktion einen Fehler, wird nur der Savepoint zurückgerollt und die äußere Transaktion bleibt intakt:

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

Rufen Sie innerhalb einer Transaktion **nicht** `ctx.db.transaction().execute()` auf, um einen Savepoint zu erhalten – das versucht eine verschachtelte Top-Level-Transaktion zu starten, was Kysely 0.29 ablehnt. Verwenden Sie stattdessen verschachtelte `withTransaction()`-Aufrufe.

**Transaktionsoptionen:**

Der Parameter `options` ermöglicht die Angabe der Isolationsstufe:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Hinweis:** Die Option `isolationLevel` wird an Kysely weitergegeben, wird aber möglicherweise nicht von allen Datenbanktreibern unterstützt. Prüfen Sie die Dokumentation Ihrer Datenbank und Ihres Treibers zur Unterstützung von Isolationsstufen.

**Beispiel:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Mit KyseraExecutor (Plugins weitergegeben):**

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

### Kompositions-Hilfsfunktionen {#composition-utilities-1}

#### compose {#compose-1}

Verknüpft zwei Query-Funktionen sequenziell. Das Ergebnis der ersten Query wird an die zweite übergeben.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Beispiel:**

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

Verkettet mehrere Operationen auf einem Query-Ergebnis.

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

Benötigen Sie mehr als 7 Transformationen? Verketten Sie die verkettete Query: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Beispiel:**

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

Führt mehrere Queries parallel aus. Alle Queries erhalten dieselben Argumente und werden nebenläufig ausgeführt.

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

**Beispiel:**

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

Führt eine Query bedingt aus.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Beispiel:**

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

Transformiert Query-Ergebnisse durch Mapping.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Beispiel:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## TypeScript-Typen {#typescript-types}

### DbContext {#dbcontext}

Datenbankkontext für Abfragefunktionen. Unterstützt sowohl rohe Kysely-Instanzen als auch den plugin-fähigen KyseraExecutor.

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

:::caution{title="Kontexte immer über die API erstellen"}
`DbContext` enthält die Markierungseigenschaft `[DB_CONTEXT_SYMBOL]: true`. Manuell erstellte Objektliterale wie `{ db, isTransaction: false }` besitzen diese Markierung nicht und scheitern bei `isDbContext()` — DAL-Funktionen behandeln sie als rohe Datenbankinstanzen (wodurch unter anderem die Schema-Erhaltung verloren geht). Erstellen Sie Kontexte immer mit `createContext()`, `createSchemaContext()` oder `toContext()`.
:::

**Schema-Eigenschaft:**

Wenn `schema` gesetzt ist, verwenden alle über `ctx.db` ausgeführten Abfragen das angegebene PostgreSQL-Schema anstelle des Standardschemas (typischerweise 'public'). Das Schema wird über die Kysely-Methode `.withSchema()` angewendet.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Signatur einer Abfragefunktion. Eine Abfragefunktion akzeptiert einen Datenbankkontext oder eine beliebige Datenbankinstanz sowie Argumente und gibt ein Promise mit dem Ergebnis zurück.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Optionen für die Ausführung von Transaktionen.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Hinweis:** Die Option `isolationLevel` gilt nur für Top-Level-Transaktionen — sie wird über `transactionBuilder.setIsolationLevel()` von Kysely gesetzt, bevor die Transaktion startet. Bei verschachtelten (Savepoint-)Aufrufen wird sie ignoriert, und die Treiberunterstützung variiert; prüfen Sie die Dokumentation Ihrer Datenbank und Ihres Treibers zur Unterstützung von Isolationsstufen.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Erweiterte Transaktionsoptionen mit Logger-Unterstützung und Fehlerbehandlung beim Rollback.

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

**Beispiele:**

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

Fehler, der ausgelöst wird, wenn eine transaktionale Abfrage außerhalb eines Transaktionskontexts ausgeführt wird.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Erweitert `DatabaseError` aus `@kysera/core` für eine konsistente Fehlerhierarchie — er trägt `code: 'DB_TRANSACTION_FAILED'` und unterstützt `.toJSON()`.

**Standardnachricht:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Wann ausgelöst:** Durch Abfragen, die mit `createTransactionalQuery()` erstellt wurden, wenn sie außerhalb einer Transaktion aufgerufen werden.

**Beispiel:**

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

### Hilfsmittel zur Typinferenz {#type-inference-utilities}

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

Ergebnistyp für die parallele Abfrageausführung.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Hinweis:** Der Typ hat 3 Typparameter: `DB` (Datenbankschema), `TArgs` (Abfrageargumente) und `T` (Abfrageobjekt).

### Erweiterte Symbole und Hilfsfunktionen {#advanced-symbols-and-utilities}

Für fortgeschrittene Anwendungsfälle (Tests, benutzerdefinierte Kontexterkennung, Debugging) exportiert DAL interne Symbole:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Exportierte Symbole:**

- **`DB_CONTEXT_SYMBOL`** - Symbol zur Identifizierung von `DbContext`-Objekten. Prüfen Sie, ob ein Objekt ein Kontext ist: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Symbol-Markierung, die während `withTransaction()` auf Datenbankinstanzen gesetzt wird. Wird zur Erkennung verschachtelter Transaktionen verwendet.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Symbol, das die zuletzt für eine Datenbankinstanz vergebene Savepoint-ID widerspiegelt. Der Zähler selbst ist prozessweit global und monoton — Savepoint-Namen (`kysera_sp_N`) sind über den gesamten Prozess eindeutig und nicht pro Transaktion von `1..n` nummeriert. Dies garantiert kollisionsfreie Namen, selbst wenn abgeleitete Instanzen (`withSchema()`, Executor-Re-Wraps) beteiligt sind.

**Type Guard:**

- **`isDbContext<DB>(obj)`** - Type Guard, der `true` zurückgibt, wenn `obj` ein gültiges `DbContext`-Objekt ist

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

:::caution{title="Interne Symbole"}
Diese Symbole werden für fortgeschrittene Anwendungsfälle exportiert, gelten jedoch als interne API. Verwenden Sie sie nur bei Bedarf (z. B. für Tests, Debugging oder benutzerdefinierte Kontextverwaltung). Die Symbolwerte können sich zwischen Versionen ändern.
:::

### Re-exportierte Executor-Typen {#re-exported-executor-types}

Der Einfachheit halber re-exportiert `@kysera/dal` Typen aus `@kysera/executor`:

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

**Re-exportierte Typen:**

- **`Plugin`** - Plugin-Interface zum Erstellen benutzerdefinierter Plugins
- **`KyseraExecutor<DB>`** - Plugin-fähiger Kysely-Wrapper-Typ
- **`KyseraTransaction<DB>`** - Plugin-fähiger Transaction-Wrapper-Typ
- **`AnyKyseraExecutor<DB>`** - Union aus KyseraExecutor oder KyseraTransaction
- **`QueryBuilderContext`** - Kontext, der an `interceptQuery`-Hooks übergeben wird
- **`ExecutorConfig`** - Konfiguration für die Executor-Erstellung
- **`KyseraExecutorMarker<DB>`** - Marker-Interface zur Identifizierung von Executors
- **`PluginValidationDetails`** - Details für Plugin-Validierungsfehler
- **`PluginValidationErrorType`** - Typ des Plugin-Validierungsfehlers

**Re-exportierte Klassen:**

- **`PluginValidationError`** - Fehler, der ausgelöst wird, wenn die Plugin-Validierung fehlschlägt

:::note{title="Executor-Funktionen werden nicht re-exportiert"}
Funktionen wie `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` und `wrapTransaction()` werden **nicht** aus `@kysera/dal` re-exportiert. Importieren Sie sie direkt aus `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Schema-bezogene Funktionen (DAL-nativ):**

- **`createSchemaContext()`** - Erstellt einen auf ein Schema begrenzten Kontext (siehe oben)
- **`CreateContextOptions`** - Options-Interface mit der Eigenschaft `schema`

Weitere Details zu Executor-Typen und -Funktionen finden Sie in der [Dokumentation zu @kysera/executor](/de/docs/api/executor).

### Schema-Erhaltung in Transaktionen {#schema-preservation-in-transactions}

Wenn Sie `withTransaction()` mit einem schemafähigen Kontext verwenden, übergeben Sie den **Kontext selbst** (nicht `ctx.db`), sodass das Schema automatisch erhalten bleibt:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**So funktioniert es:**

1. `withTransaction()` prüft das erste Argument mit `isDbContext()` — nur ein echter `DbContext` (der die Markierung `DB_CONTEXT_SYMBOL` trägt) stellt das `schema` des übergeordneten Kontexts bereit
2. Die Transaktion wird mit `.withSchema()` unter Verwendung des übergeordneten Schemas umschlossen
3. Der resultierende Kontext hat sowohl `isTransaction: true` als auch `schema` gesetzt
4. Verschachtelte Savepoints bewahren das Schema ebenfalls

:::caution{title="Den Kontext übergeben, nicht ctx.db"}
Wenn Sie `ctx.db` (oder einen rohen Executor) anstelle des Kontexts übergeben, gibt `isDbContext()` `false` zurück und `txCtx.schema` wird `undefined` sein — die Garantie `txCtx.schema === 'tenant_123'` gilt nur, wenn der `DbContext` selbst an `withTransaction()` übergeben wird.
:::

## Plugin-Integration {#plugin-integration}

:::tip{title="KyseraExecutor-Integration"}
**DAL integriert sich nahtlos in `@kysera/executor` zur Plugin-Unterstützung!** Wenn Sie einen `KyseraExecutor` an DAL-Abfragen übergeben, werden Query-Interceptor-Plugins wie `@kysera/soft-delete` und `@kysera/rls` automatisch angewendet.
:::

### Funktionsweise der Plugin-Unterstützung {#how-plugin-support-works}

DAL integriert sich in `@kysera/executor`, um Plugin-Unterstützung zu ermöglichen. Die Integration arbeitet über die beiden Mechanismen des Plugin-Systems:

1. **`interceptQuery`** - Modifiziert Query Builder (fügt WHERE-Klauseln, Filter, Richtlinien hinzu) - **✅ Vollständig in DAL über KyseraExecutor unterstützt**
2. **`extendRepository`** - Fügt Repositories Methoden hinzu (softDelete, restore usw.) - **⚠️ Nur für Repositories (nicht auf DAL anwendbar)**

### Plugins mit DAL verwenden {#using-plugins-with-dal}

Um Plugins mit DAL zu verwenden, erstellen Sie einen `KyseraExecutor` mit Ihren Plugins und übergeben ihn an Ihre Abfragefunktionen:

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

**Was Sie mit DAL + KyseraExecutor erhalten:**

- ✅ **Query-Interceptoren** (`interceptQuery`) - Automatische Filterung und RLS-Richtlinien (Audit-Logging basiert auf `extendRepository` und wird auf dem DAL-Pfad nicht angewendet — siehe Matrix unten)
- ✅ **Plugin-Weitergabe in Transaktionen** - Plugins funktionieren automatisch in `withTransaction()`
- ✅ **Typsicherheit** - Vollständige TypeScript-Unterstützung bei erhaltenem Datenbankschema
- ⚠️ **Keine Repository-Erweiterungen** (`extendRepository`) - Komfortmethoden wie `repo.softDelete()` sind nicht verfügbar

DAL erhält automatische Filterung und Richtlinien, jedoch nicht die Komfortmethoden. Dies ist ideal für leseintensive Operationen und komplexe Abfragen, bei denen Sie Plugin-Verhalten ohne Repository-Boilerplate wünschen.

### Plugin-Kompatibilitätsmatrix {#plugin-compatibility-matrix}

| Plugin                | Repository                              | DAL mit KyseraExecutor       | DAL ohne KyseraExecutor               |
| --------------------- | --------------------------------------- | ---------------------------- | ------------------------------------- |
| `@kysera/soft-delete` | Automatische Filterung + Methoden       | Automatische Filterung ✅    | Manuelle Filterung erforderlich       |
| `@kysera/timestamps`  | Automatische Zeitstempel                | N/A (nutzt extendRepository) | Manuelle Zeitstempel erforderlich     |
| `@kysera/audit`       | Automatische Protokollierung + Methoden | N/A (nutzt extendRepository) | Manuelle Protokollierung erforderlich |
| `@kysera/rls`         | Automatische Filterung + Validierung    | Automatische Filterung ✅    | Kontext verfügbar, manuelle Filterung |

### Plugin-Beispiele {#plugin-examples}

#### Grundlegende Plugin-Verwendung {#basic-plugin-usage}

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

#### Transaktionen mit Plugin-Weitergabe {#transactions-with-plugin-propagation}

Wenn Sie `withTransaction()` mit einem `KyseraExecutor` verwenden, werden Plugins automatisch an den Transaktionskontext weitergegeben:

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

**Wie der Transaktionskontext erhalten bleibt**

Der Top-Level-Transaktions-Builder wird aus der bereitgestellten Datenbank oder dem Kontext erstellt. Ein Kysera-Executor gibt seine aktiven Interceptoren und Metadaten an die Transaktion weiter. DAL markiert sie als transaktional, behält das übergeordnete Schema bei und übergibt es an den Callback. Eine Rekonstruktion der Kette aus der vollständigen konfigurierten Plugin-Liste würde deaktivierte Interceptoren wieder aktivieren. Eine rohe Kysely-Instanz hat keine Kysera-Kette zum Vererben.

### Manuelle Integrationsmuster (ohne KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Wenn Sie keinen `KyseraExecutor` verwenden, können Sie Plugin-ähnliches Verhalten dennoch manuell implementieren:

#### Soft Delete in DAL {#soft-delete-in-dal}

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

#### Zeitstempel in DAL {#timestamps-in-dal}

Verwenden Sie `formatTimestampForDb` aus `@kysera/core` für dialektgerechte Zeitstempel-Strings (MySQL/MSSQL lehnen das `T`-Trennzeichen und das `Z`-Suffix von ISO 8601 ab):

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

#### RLS-Kontext in DAL {#rls-context-in-dal}

Auf den RLS-Kontext (`rlsContext`) kann in DAL zugegriffen werden, Sie müssen Filter jedoch manuell anwenden:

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

### Wiederverwendbare Middleware erstellen {#creating-reusable-middleware}

Für konsistentes Plugin-ähnliches Verhalten über DAL-Abfragen hinweg:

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
## Wann DAL vs. Repository verwenden {#when-to-use-dal-vs-repository}

| Szenario                                         | Repository    | DAL mit KyseraExecutor  | DAL ohne KyseraExecutor    |
| ------------------------------------------------ | ------------- | ----------------------- | -------------------------- |
| CRUD-Operationen mit Validierung                 | ✅ Besser     | ⚠️ Manuelle Validierung | ⚠️ Manuelle Validierung    |
| Komplexe benutzerdefinierte Abfragen             | ⚠️ Eingeschränkt | ✅ Hervorragend       | ✅ Hervorragend            |
| Tabellenübergreifende Transaktionen              | ⚠️ Umständlich | ✅ Besser              | ✅ Besser                  |
| Vertical-Slice-Architektur                       | ⚠️ Nicht ideal | ✅ Ideal               | ✅ Ideal                   |
| Maximale Typinferenz                             | ⚠️ Mittel     | ✅ Hervorragend         | ✅ Hervorragend            |
| Tree-Shaking                                     | ⚠️ Mittel     | ✅ Hervorragend         | ✅ Hervorragend            |
| Query-Interceptor-Plugins (Soft-Delete, RLS)     | ✅ Nativ      | ✅ Nativ                | ❌ Manuell                 |
| Repository-Erweiterungs-Plugins (Audit, Zeitstempel) | ✅ Nativ   | ❌ Nicht unterstützt    | ❌ Nicht unterstützt       |
| Multi-Tenancy mit RLS                            | ✅ Nativ      | ✅ Nativ                | ⚠️ Manuelle Filterung      |
| Bundle-Größe                                     | ~12 KB        | ~7 KB                   | ~7 KB                      |

## Kombination von DAL und Repository (CQRS-lite-Muster) {#combining-dal-and-repository-cqrs-lite-pattern}

Sie können beide Muster in derselben Anwendung für unterschiedliche Zwecke verwenden. Dies wird als **CQRS-lite-Muster** bezeichnet: Repository für Schreibvorgänge (Commands), DAL für Lesevorgänge (Queries).

### Ansatz 1: Gemeinsamer KyseraExecutor (Empfohlen) {#approach-1-shared-kyseraexecutor-recommended}

Verwenden Sie einen einzelnen `KyseraExecutor` sowohl für DAL-Abfragen als auch für Repository-Muster. Dies stellt ein konsistentes Plugin-Verhalten sicher:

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

### Ansatz 2: createORM-Transaktionskontext (Einfacher) {#approach-2-createorm-transaction-context-simpler}

Verwenden Sie den Transaktionskontext des Repository-Managers direkt sowohl für Repository- als auch für DAL-Abfragen. Der Transaktionskontext ist ein `DbContext`, den DAL-Abfragen akzeptieren können:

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

:::tip{title="Gemeinsamer Plugin-Kontext"}
Beide Ansätze gewährleisten ein konsistentes Plugin-Verhalten über Repository und DAL hinweg:

- **Query-Interceptoren** (`interceptQuery`) werden geteilt – beide Muster erhalten automatische Filterung und Richtlinien
- **Repository-Erweiterungen** (`extendRepository`) sind nur für das Repository verfügbar – Methoden wie `softDelete()` und `restore()`
- **Transaktionskontext** – Plugins werden in beiden Mustern automatisch auf transaktionale Abfragen übertragen
  :::

**Vorteile des CQRS-lite-Musters:**

- ✅ **Repository für Schreibvorgänge** – Validierung, Erweiterungsmethoden (softDelete, restore, Audit)
- ✅ **DAL für komplexe Lesevorgänge** – Tabellenübergreifende Joins, Aggregationen, benutzerdefinierte Abfragen
- ✅ **Gemeinsame Soft-Delete-Filterung** – Konsistentes Verhalten über beide Muster hinweg
- ✅ **Gemeinsame RLS-Richtlinien** – Dieselben Sicherheitsregeln für Lese- und Schreibvorgänge
- ✅ **Konsistente Transaktionen** – Beide Muster arbeiten nahtlos in derselben Transaktion zusammen
- ✅ **Typsichere Komposition** – Vollständige TypeScript-Unterstützung über alle Muster hinweg

## Vollständiges Beispiel {#complete-example}

Übergeben Sie einmalig beim Start eine bestehende Kysely-Instanz an `createDashboard`. Geben Sie bei jeder Anfrage die numerischen Benutzer- und Mandanten-IDs aus Ihrer Authentifizierungsschicht an. Beide Abfragen verwenden dieselbe Transaktion und schließen gelöschte Zeilen aus. Wenn der Benutzer fehlt oder nicht zum Mandanten gehört, wird die zweite Abfrage gar nicht erst ausgeführt. Rufen Sie `close` auf, bevor Sie den Datenbank-Pool zerstören.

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

## Siehe auch {#see-also}

- [Executor API](/de/docs/api/executor) – Referenz zum Plugin-System und zu KyseraExecutor
- [Leitfaden: Repository vs. DAL](/de/docs/guides/dal-vs-repository) – Detaillierter Vergleich und Entscheidungshilfe
- [Repository API](/de/docs/api/repository) – Referenz zum Repository-Muster
- [Soft-Delete-Plugin](/de/docs/plugins/soft-delete) – Dokumentation des Soft-Delete-Plugins
- [RLS-Plugin](/de/docs/plugins/rls) – Dokumentation des Row-Level-Security-Plugins
