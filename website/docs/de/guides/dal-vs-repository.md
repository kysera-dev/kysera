---
title: "Repository vs. DAL"
description: "Entscheidung zwischen dem Repository-Pattern und der funktionalen DAL"
slug: "/de/docs/guides/dal-vs-repository"
locale: "de"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository vs. funktionale DAL {#repository-vs-functional-dal}

Kysera bietet zwei Ansätze für den Datenzugriff: das **Repository-Pattern** (`@kysera/repository`) und die **funktionale DAL** (`@kysera/dal`). Dieser Leitfaden hilft dir dabei, den passenden Ansatz für dein Projekt zu wählen.

## Schnelle Entscheidungshilfe {#quick-decision-guide}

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

## Architekturvergleich {#architecture-comparison}

### Repository-Pattern {#repository-pattern}

Das Repository-Pattern bietet eine **objektorientierte** Datenzugriffs-Abstraktion über Datenbanktabellen:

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

### Funktionale DAL {#functional-dal}

Die funktionale DAL bietet **komponierbare Abfragefunktionen** mit automatischer Typinferenz:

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

## Funktionsvergleich {#feature-comparison}

| Merkmal | Repository | Funktionale DAL |
| -------------------------------- | ----------------------------- | ------------------------------- |
| **Paradigma** | Objektorientiert | Funktional |
| **Abstraktionsebene** | Hoch (Repository-Methoden) | Niedrig (Abfragefunktionen) |
| **Typinferenz** | Explizite Generics | Automatisch aus Abfragen |
| **Query-Interceptor-Plugins** | ✅ Nativ | ✅ Nativ (über createExecutor) |
| **Repository-Erweiterungs-Plugins** | ✅ Nativ | ❌ Nicht unterstützt |
| **Validierung** | Integriert (Zod, Valibot usw.) | Manuell |
| **Transaktions-API** | `repo.transaction()` | `withTransaction()` |
| **Bundle-Größe** | ~12 KB | ~7 KB |
| **Lernkurve** | Moderat | Steil |
| **Boilerplate** | Mehr | Weniger |
| **Tree-Shaking** | Mittel | Hervorragend |
| **Testen** | Repositories mocken | Funktionen/Kontext mocken |
| **Plugin-Unterstützung** | Vollständig | Über createExecutor |

## Architektur im Detail {#architecture-deep-dive}

Um zu verstehen, wie Plugins mit beiden Patterns zusammenarbeiten, lohnt sich ein Blick auf die interne Architektur.

### Die Architektur des Plugin-Systems {#the-plugin-system-architecture}

Das Plugin-System von Kysera basiert auf zwei unterschiedlichen Mechanismen:

1. **Query-Interceptoren** (`interceptQuery`) - passen Query-Builder vor der Ausführung an
2. **Repository-Erweiterungen** (`extendRepository`) - fügen Repositories neue Methoden hinzu

Beide Patterns unterstützen **Query-Interceptoren** über `@kysera/executor`. Nur das Repository-Pattern unterstützt **Repository-Erweiterungen**.

### Plugin-Interception-Modell {#plugin-interception-model}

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

### Wie KyseraExecutor DAL-Plugins ermöglicht {#how-kyseraexecutor-enables-dal-plugins}

Die Funktion `createQuery` akzeptiert entweder eine reine Kysely-Instanz oder einen `KyseraExecutor`:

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

`toContext` erkennt einen vorhandenen `DbContext` anhand seines `DB_CONTEXT_SYMBOL`-Markers und reicht ihn unverändert durch; alles andere (reines Kysely oder `KyseraExecutor`) wird mit `createContext` umschlossen.

Wenn du einen `KyseraExecutor` an eine DAL-Abfrage übergibst:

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

Der `KyseraExecutor` ist ein **Proxy**, der Aufrufe von `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) und `mergeInto` abfängt und alle `interceptQuery`-Hooks der Plugins anwendet, bevor der Query-Builder zurückgegeben wird.

### Der technische Unterschied {#the-technical-difference}

| Aspekt | Repository | DAL mit createExecutor | DAL ohne createExecutor |
| ------------------------- | ------------------------------------- | --------------------------- | --------------------------- |
| **Abfrageerstellung** | Über Repository-Methoden | Direkte `ctx.db.xxx()`-Aufrufe | Direkte `ctx.db.xxx()`-Aufrufe |
| **Interception-Punkt** | KyseraExecutor-Proxy | KyseraExecutor-Proxy | Keiner |
| **Query-Interceptoren** | ✅ Unterstützt | ✅ Unterstützt | ❌ Nicht verfügbar |
| **Repository-Erweiterungen** | ✅ Unterstützt | ❌ Nicht verfügbar | ❌ Nicht verfügbar |
| **Methodenerweiterung** | `extendRepository` umschließt CRUD-Methoden | Entfällt - keine Methoden zum Umschließen | Entfällt - keine Methoden zum Umschließen |

## Plugin-System {#plugin-system}

### Plugin-Architektur {#plugin-architecture}

Kysera-Plugins verfügen über zwei Integrationsmechanismen:

1. **Query-Interceptoren** (`interceptQuery`) - funktionieren sowohl mit Repository als auch mit DAL (über `KyseraExecutor`)
2. **Repository-Erweiterungen** (`extendRepository`) - funktionieren nur mit dem Repository-Pattern

### Wie Plugins funktionieren {#how-plugins-work}

Plugins werden über das folgende Interface definiert:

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

### Plugin-Verhalten nach Pattern {#plugin-behavior-by-pattern}

| Plugin | Repository | DAL mit KyseraExecutor | DAL ohne KyseraExecutor |
| ----------------------- | ----------------------------------------------------- | --------------------------------- | --------------------------------- |
| **@kysera/soft-delete** | Filtert automatisch `deleted_at IS NULL` + Erweiterungsmethoden | Filtert automatisch `deleted_at IS NULL` | Manuelle Filterung erforderlich |
| **@kysera/timestamps** | Setzt automatisch `created_at`/`updated_at` | Entfällt (nutzt `extendRepository`) | Manuelles Setzen erforderlich |
| **@kysera/audit** | Protokolliert automatisch alle Änderungen + Erweiterungsmethoden | Entfällt (nutzt `extendRepository`) | Manuelle Protokollierung erforderlich |
| **@kysera/rls** | Filtert automatisch nach Mandant, validiert Zugriff | Filtert automatisch nach Mandant | Kontext verfügbar, manuelle Filter |

**Wichtige Erkenntnis:** Plugins, die ausschließlich `interceptQuery` verwenden (wie Soft-Delete-Filterung und RLS-Filterung), funktionieren auch mit der DAL, sofern `KyseraExecutor` eingesetzt wird. Plugins, die auf `extendRepository` basieren (wie die Methode `restoreFromAudit()` von Audit oder das automatische Setzen von Zeitstempeln), funktionieren nur mit Repository.

### Beispiel: Soft Delete {#example-soft-delete}

**Repository (automatische Filterung + Erweiterungsmethoden):**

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

**DAL mit createExecutor (nur automatische Filterung):**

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

**DAL ohne createExecutor (manuelle Filterung):**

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

## Kompatibilität mit RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository mit RLS {#repository-with-rls}

RLS funktioniert nahtlos mit Repository (automatische Filterung + Validierung):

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

### DAL mit RLS (über createExecutor) {#dal-with-rls-via-createexecutor}

Die RLS-Filterung funktioniert automatisch mit `createExecutor`:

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

### DAL ohne createExecutor (manuelle Filterung) {#dal-without-createexecutor-manual-filtering}

Ohne `createExecutor` steht der RLS-Kontext zwar zur Verfügung, die Filterung muss jedoch manuell erfolgen:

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

### Unterstützung von RLS-Funktionen {#rls-feature-support}

| RLS-Funktion | Repository | DAL mit createExecutor | DAL ohne createExecutor |
| ------------------------------- | ---------- | ------------------------ | -------------------------- |
| `rlsContext.runAsync()` | ✅ Ja | ✅ Ja | ✅ Ja |
| `rlsContext.getContextOrNull()` | ✅ Ja | ✅ Ja | ✅ Ja |
| `rlsContext.asSystemAsync()` | ✅ Ja | ✅ Ja | ✅ Ja |
| Automatische SELECT-Filterung | ✅ Ja | ✅ Ja | ❌ Nein |
| Automatische Mutationsvalidierung | ✅ Ja | ❌ Nein (Erweiterungsmethode) | ❌ Nein |
| `repo.withoutRLS()` | ✅ Ja | ❌ Nein (Erweiterungsmethode) | ❌ Nein |
| `repo.canAccess()` | ✅ Ja | ❌ Nein (Erweiterungsmethode) | ❌ Nein |

## Transaktionsbehandlung {#transaction-handling}

Beide Patterns unterstützen Transaktionen, jedoch mit unterschiedlichen APIs:

### Repository-Transaktionen {#repository-transactions}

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

### DAL-Transaktionen {#dal-transactions}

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

## Kombination beider Patterns (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Du kannst beide Patterns in derselben Anwendung mit dem **CQRS-lite**-Pattern über `orm.transaction()` kombinieren:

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

:::tip{title="CQRS-lite-Pattern"}
Die Methode `orm.transaction()` erstellt einen `DbContext`, der sowohl mit dem Repository- als auch mit dem DAL-Pattern funktioniert. Beide teilen sich dieselben Plugin-Interceptoren, was ein konsistentes Verhalten sicherstellt. Repository erhält zusätzlich die Erweiterungsmethoden der Plugins.
:::

:::warning{title="Repositories treten Transaktionen nicht automatisch bei"}
Mit `orm.createRepository()` erstellte Repositories bleiben an den Basis-Executor gebunden. Ein direkter Aufruf von `userRepo.create()` innerhalb von `orm.transaction()` würde **außerhalb** der Transaktion ausgeführt werden – der Schreibvorgang würde bei einem Fehler nicht zurückgerollt. Binde das Repository innerhalb des Callbacks immer mit `repo.withTransaction(trx)` neu; das neu gebundene Repository behält alle Plugins.
:::

## Wann welches Pattern verwenden {#when-to-use-each-pattern}

### Wann du Repository verwenden solltest: {#use-repository-when}

- Du **Repository-Erweiterungsmethoden** benötigst (`restoreFromAudit()`, automatische Repository-Zeitstempel)
- Du eine **automatische Validierung** (Zod, Valibot usw.) für alle Operationen brauchst
- Dein Team **OOP-Patterns** bevorzugt
- Du eine **konsistente API** über alle Tabellen hinweg möchtest
- Du eine **klassische Schichtenarchitektur** aufbaust
- Du sowohl Query-Interceptoren ALS AUCH Erweiterungsmethoden von Plugins benötigst

### Wann du DAL mit createExecutor verwenden solltest: {#use-dal-with-createexecutor-when}

- Du **Query-Interceptor-Plugins** benötigst (Soft-Delete-Filterung, RLS-Filterung)
- Du **komplexe, benutzerdefinierte Abfragen** jenseits von CRUD benötigst
- Du Patterns der **funktionalen Programmierung** bevorzugst
- Du **maximale Typinferenz** direkt aus deinen Abfragen möchtest
- Die **Bundle-Größe** entscheidend ist (7 KB gegenüber 12 KB beim Repository)
- Du eine **Vertical Slice Architecture** einsetzt
- Du Abfragen **direkt beim Feature-Code** (Colocation) platzieren möchtest
- Du keine Repository-Erweiterungsmethoden benötigst

### Wann du DAL ohne createExecutor verwenden solltest: {#use-dal-without-createexecutor-when}

- Du keine Plugins benötigst
- Du **minimalen Overhead** und direkten Kysely-Zugriff wünschst
- Du einfache CRUD-Operationen umsetzt
- Plugin-Funktionalität bei Bedarf manuell implementiert werden kann

### Wann du beides kombinieren solltest: {#use-both-when}

- Repository für **Schreiboperationen** mit voller Plugin-Unterstützung (Create, Update, Delete)
- DAL für **komplexe Leseoperationen** (Berichte, Analysen, Aggregationen)
- Du Plugins über `createExecutor` patternübergreifend gemeinsam nutzen möchtest
- Verschiedene Teams unterschiedliche Präferenzen haben
- Du schrittweise von einem Pattern zum anderen migrierst

## Migrationsleitfaden {#migration-guide}

### Von Repository zu DAL {#from-repository-to-dal}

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

### Von DAL zu Repository {#from-dal-to-repository}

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
## Bewährte Praktiken {#best-practices}

### Für Repository {#for-repository}

1. **Halten Sie Repositories schlank** - nur Datenzugriff, keine Geschäftslogik
2. **Verwenden Sie das Factory-Pattern** für Dependency Injection
3. **Definieren Sie klare Schemas** für Create-/Update-Operationen
4. **Sortieren Sie Plugins nicht manuell** - die Ausführungsreihenfolge ergibt sich aus der `priority` des Plugins (RLS 1000 → Soft-Delete 500 → Timestamps 100 → Audit 50), nicht aus der Array-Reihenfolge

### Für DAL {#for-dal}

1. **Erstellen Sie wiederverwendbare Query-Funktionen** für häufige Operationen
2. **Verwenden Sie Kompositions-Hilfsfunktionen** (`compose`, `parallel`, `chain`)
3. **Erstellen Sie Middleware-Helper** für Querschnittsaufgaben
4. **Verwenden Sie `createTransactionalQuery`** für Operationen, die Transaktionen erfordern

### Für beide {#for-both}

1. **Wählen Sie ein Muster als primäres Muster**, um Verwirrung zu vermeiden
2. **Dokumentieren Sie Ihre Entscheidung** in der Projekt-README
3. **Bleiben Sie konsistent** innerhalb jedes Moduls bzw. Features
4. **Testen Sie gründlich** - beide Muster erfordern unterschiedliche Testansätze

## Siehe auch {#see-also}

- [Repository-API](/de/docs/api/repository) - Referenz zum Repository-Pattern
- [DAL-API](/de/docs/api/dal) - Referenz zum funktionalen DAL
- [Plugin-Übersicht](/de/docs/plugins/overview) - Architektur des Plugin-Systems
- [RLS-Plugin](/de/docs/plugins/rls) - Row-Level Security
- [Bewährte Praktiken](/de/docs/guides/best-practices) - Muster für den Produktiveinsatz
