---
title: "Transaktionen"
description: "Umfassendes Transaktionsmanagement in Kysera"
slug: "/de/docs/core-concepts/transactions"
locale: "de"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transaktionen {#transactions}

Kysera bietet **drei Transaktionsmuster** für unterschiedliche Anwendungsfälle, die auf der Basisschicht **@kysera/executor** aufbauen. Dadurch wird sichergestellt, dass Plugins in Transaktionen durch konsistente Plugin-Propagierung automatisch funktionieren.

## Übersicht der Transaktionsmuster {#transaction-patterns-overview}

| Muster | Paket | Am besten geeignet für | Savepoints | Plugins |
|--------|-------|------------------------|------------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Funktionale Abfragen, verschachtelte Transaktionen | ✅ Ja | ✅ Ja |
| **Repository-ORM `transaction()`** | `@kysera/repository` | Mehrere Repositories, komplexe Abläufe | ✅ Ja (über DAL) | ✅ Ja |
| **Base-Repository `transaction()`** | `@kysera/repository` | Operationen auf einem einzelnen Repository | ✅ Ja (über DAL) | ✅ Ja (über DAL) |

:::tip{title="Empfehlung"}
Verwenden Sie für die meisten Anwendungsfälle **Muster 1** (DAL `withTransaction`) oder **Muster 2** (ORM `transaction()`). Sie bieten Savepoint-Unterstützung, Plugin-Propagierung und eine bessere Komponierbarkeit.
:::

## Muster 1: DAL `withTransaction` (Empfohlen) {#pattern-1-dal-withtransaction-recommended}

**Primäre Transaktions-API mit Savepoint-Unterstützung und Plugin-Propagierung.**

### Wann verwenden {#use-when}

- Arbeit mit funktionalen DAL-Abfragen
- Bedarf an verschachtelten Transaktionen (automatische Savepoints)
- Bedarf an Plugin-Filtern innerhalb von Transaktionen
- Maximale Flexibilität und Kontrolle erforderlich

### Funktionen {#features}

✅ Automatische Savepoint-Verwaltung für verschachtelte Aufrufe
✅ Plugin-Interzeption bleibt erhalten
✅ Funktioniert mit `KyseraExecutor`
✅ Steuerung der Isolationsstufe
✅ Fehler-Rollback mit optionaler Propagierung

### Einfaches Beispiel {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Verschachtelte Transaktionen mit Savepoints {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### Mit Isolationsstufe {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Verfügbare Isolationsstufen:**
- `read uncommitted`
- `read committed` (Standard bei den meisten Datenbanken)
- `repeatable read`
- `serializable`

## Muster 2: Repository-ORM `transaction()` (Empfohlen für das Repository-Muster) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**High-Level-Transaktions-API für die Arbeit mit mehreren Repositories.**

### Wann verwenden {#use-when-1}

- Verwendung des Repository-Musters (`createORM`)
- Koordinierung mehrerer Repositories erforderlich
- Wunsch nach einer sauberen Repository-API (ohne Weitergabe von Executors)
- Bedarf an Plugins mit Repositories

### Funktionen {#features-1}

✅ Verwendet intern `withTransaction` (Savepoints + Plugins)
✅ Saubere API – keine Weitergabe von Executors
✅ Funktioniert mit durch Plugins erweiterten Repositories
✅ Typsichere Kontextpropagierung

### Beispiel {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Repositories treten Transaktionen nicht automatisch bei"}
Repositories, die mit `orm.createRepository()` erstellt wurden, bleiben an den Basis-Executor gebunden. Ein direkter Aufruf von `userRepo.create()` innerhalb von `orm.transaction()` würde **außerhalb** der Transaktion ausgeführt werden – der Schreibvorgang würde bei einem Fehler nicht zurückgerollt. Binden Sie das Repository im Callback immer mit `repo.withTransaction(trx)` neu; das neu gebundene Repository behält alle Plugins.
:::

### CQRS-lite-Muster {#cqrs-lite-pattern}

Kombinieren Sie Repositories (Schreibvorgänge) mit DAL (komplexe Lesevorgänge) in derselben Transaktion:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Muster 3: Base-Repository `transaction()` (Einfache Einzel-Repository-Fälle) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**Komfortable Transaktions-API für Operationen auf einem einzelnen Repository. Delegiert intern an `withTransaction` des DAL.**

### Wann verwenden {#use-when-2}

- Operationen auf einem einzelnen Repository
- Bedarf an einer einfachen, sauberen API
- Automatische Savepoint- und Plugin-Unterstützung gewünscht

### Funktionen {#features-2}

✅ Savepoint-Unterstützung (über DAL-Delegation)
✅ Plugin-Propagierung (über DAL-Delegation)
✅ Einfache Callback-Schnittstelle

:::info{title="Implementierungsdetail"}
Seit v0.7.3 delegiert `BaseRepository.transaction()` intern an `withTransaction()` aus `@kysera/dal` und bietet dadurch vollständige Savepoint- und Plugin-Unterstützung. Aus Gründen der Abwärtskompatibilität erhält der Callback eine rohe `Transaction<DB>`.
:::

### Beispiel {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Wann stattdessen Muster 1/2 verwenden {#when-to-use-pattern-12-instead}

Verwenden Sie Muster 1 (DAL) oder Muster 2 (ORM), wenn Sie Folgendes benötigen:

- Koordinierung mehrerer Repositories in einer Transaktion
- Zugriff auf den vollständigen `DbContext` mit Metadaten
- Explizite Steuerung der Isolationsstufen

## Das Executor-Muster {#the-executor-pattern}

Der Schlüssel zur Transaktionsunterstützung von Kysera ist der Typ `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Dadurch können Repository-Factories sowohl mit normalen Datenbankinstanzen als auch mit Transaktionen arbeiten:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Transaktionsmethoden für Repositories {#repository-transaction-methods}

### Methode 1: Repository-Bundles {#method-1-repository-bundles}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Methode 2: ContextAwareRepository-Muster {#method-2-contextawarerepository-pattern}

Der sauberste Ansatz über die abstrakte Klasse `ContextAwareRepository`:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Vorteile:**
- Kein `executor`-Parameter in jeder Methode
- Typsicher: `withExecutor()` gibt denselben Typ zurück
- Benutzerdefinierte Eigenschaften bleiben erhalten

## Verschachtelte Transaktionen und Savepoints {#nested-transactions-and-savepoints}

### Automatische Savepoints (Muster 1 & 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### Muster 3 unterstützt ebenfalls Savepoints {#pattern-3-also-supports-savepoints}

`transaction` delegiert an `withTransaction` des DAL. Binden Sie das Repository vor dem Verschachteln an die äußere Transaktion. Ein erneuter Aufruf von `transaction` auf dem ursprünglichen Repository öffnet eine unabhängige Transaktion. Schlägt ein verschachtelter Aufruf fehl, wird die Exception weitergeleitet. Fangen Sie einen behebbaren Fehler im äußeren Callback erst dann ab, nachdem das Savepoint-Rollback erfolgreich war.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Savepoint-Validierung {#savepoint-validation}

- Savepoint-Namen werden als `kysera_sp_<N>` generiert, wobei `N` aus einem prozessglobalen monotonen Zähler in `@kysera/dal` stammt – konstruktionsbedingt eindeutig über alle Verschachtelungsebenen hinweg
- `@kysera/dal` prüft vor der Erstellung des Savepoint-Namens, ob der Zähler eine positive ganze Zahl ist, und wirft andernfalls einen aussagekräftigen Fehler
- Rollback-Fehler werden für das Debugging mit vollständigem Kontext protokolliert

### Dialektspezifische Savepoint-Syntax {#dialect-specific-savepoint-syntax}

Nur MSSQL verwendet eine abweichende Syntax – PostgreSQL, MySQL und SQLite erhalten identische Anweisungen:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera handhabt diese Unterschiede abhängig vom Dialekt automatisch.

## Plugin-Verhalten in Transaktionen {#plugin-behavior-in-transactions}

### Mit `withTransaction` oder ORM `transaction()` {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Mit Base-Repository `transaction()` {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Transaktions-Escape-Hatch {#transaction-escape-hatch}

Manchmal müssen Sie die Plugin-Interzeption innerhalb einer Transaktion umgehen:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**Wann `getRawDb()` verwenden:**
- Admin-Operationen, die alle Daten sehen müssen (einschließlich Soft-Deleted-Einträgen)
- Debugging- und Datenmigrationsskripte
- Audit-Abfragen, die vollständige Datensichtbarkeit benötigen

## Best Practices für Transaktionen {#transaction-best-practices}

### 1. Transaktionen kurz halten {#1-keep-transactions-short}

Minimieren Sie die Transaktionsdauer, um Sperrkonflikte (Lock Contention) zu vermeiden:

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Executors nicht mischen {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Rollbacks explizit behandeln {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. Isolationsstufen angemessen einsetzen {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Verschachtelte Fehler explizit behandeln {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Mischen von Mustern vermeiden {#6-avoid-mixing-patterns}

Wählen Sie pro Transaktionsbereich ein Muster:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Verwaltung des Transaktionskontexts {#transaction-context-management}

Bei Verwendung von DAL- oder ORM-Mustern enthält der Transaktionskontext (`DbContext`) den Datenbank-Executor und den Transaktionszustand:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Dies ermöglicht Ihnen:
- Transaktionszustand durch funktionale DAL-Abfragen weiterzugeben
- Plugin-Interzeption über verschachtelte Aufrufe hinweg beizubehalten

Die Struktur ist festgelegt und schreibgeschützt (`readonly`) – `DbContext` trägt keine benutzerdefinierten Metadaten. Für Plugin-Optionen pro Abfrage verwenden Sie `withPluginMetadata()` aus `@kysera/executor`; für den Benutzer-/Mandantenkontext verwenden Sie den RLS-Kontext (`rlsContext` aus `@kysera/rls`).

## Fehlerbehandlung und Rollbacks {#error-handling-and-rollbacks}

### Automatisches Rollback {#automatic-rollback}

Alle Transaktionsmuster führen bei Fehlern automatisch ein Rollback durch:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Partielles Rollback mit Savepoints {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Dialektspezifische Hinweise {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Vollständige Unterstützung für alle Isolationsstufen
- Hervorragende Savepoint-Unterstützung
- `SERIALIZABLE`-Isolation nutzt SSI (Serializable Snapshot Isolation)
- Kommt gut mit hoher Parallelität zurecht

### MySQL {#mysql}

- InnoDB-Engine für Transaktionen erforderlich
- `READ UNCOMMITTED` und `SERIALIZABLE` verhalten sich anders als bei PostgreSQL
- Savepoints werden in InnoDB unterstützt
- MyISAM-Engine unterstützt KEINE Transaktionen

### SQLite {#sqlite}

- Eingeschränkte Unterstützung von Isolationsstufen (nur `SERIALIZABLE` und `READ UNCOMMITTED`)
- Savepoints werden vollständig unterstützt
- Single-Writer-Modell (parallele Lesevorgänge, exklusive Schreibvorgänge)
- Für bessere Parallelität den WAL-Modus in Betracht ziehen

### MSSQL (SQL Server) {#mssql-sql-server}

- Vollständige Transaktionsunterstützung mit allen Isolationsstufen
- Verwendet `SAVE TRANSACTION` anstelle von `SAVEPOINT`
- Unterstützt Snapshot-Isolation (ähnlich dem MVCC von PostgreSQL)
- Hervorragende Unterstützung für komplexe verschachtelte Transaktionen

## Testen mit Transaktionen {#testing-with-transactions}

Nutzen Sie Transaktions-Rollbacks für schnelle, isolierte Tests:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Wann welches Muster verwenden {#when-to-use-each-pattern}

### Verwenden Sie DAL `withTransaction`, wenn: {#use-dal-withtransaction-if}

✅ Sie hauptsächlich mit funktionalen Abfragen arbeiten
✅ Sie Kontrolle über verschachtelte Transaktionen benötigen
✅ Maximale Flexibilität erforderlich ist
✅ Sie benutzerdefinierte Transaktions-Workflows erstellen

### Verwenden Sie ORM `transaction()`, wenn: {#use-orm-transaction-if}

✅ Sie das Repository-Muster intensiv nutzen
✅ Sie mehrere Repositories koordinieren
✅ Sie eine saubere High-Level-API wünschen
✅ Sie Plugins mit Repositories benötigen

### Verwenden Sie Base-Repository `transaction()`, wenn: {#use-base-repository-transaction-if}

✅ Ein einzelnes Repository, einfache Operation
✅ Sie automatische Plugin-Propagierung wünschen (delegiert intern an DAL)
✅ Sie Savepoint-Unterstützung wünschen (über DAL-Delegation)
✅ Isolierte, in sich geschlossene Aufgaben vorliegen

## Migrationsleitfaden {#migration-guide}

### Vom Base-Repository-Muster zum DAL-Muster {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Diese Änderung ergänzt:
- ✅ Savepoint-Unterstützung für verschachtelte Aufrufe
- ✅ Plugin-Propagierung
- ✅ Konsistenz mit DAL-/ORM-Mustern

### Hinweise zu Breaking Changes {#breaking-change-considerations}

Die Signaturänderung von `Transaction<DB>` zu `DbContext<DB>` ist minimal:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Fügen Sie einfach das Präfix `ctx.db.` vor Transaktionsreferenzen hinzu – das war's!

## Weitere Ressourcen {#additional-resources}

Ausführliche Implementierungsbeispiele finden Sie unter:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Verschachtelt: `packages/testing/test/transaction.test.ts`

Für Fragen oder Diskussionen besuchen Sie das [Kysera GitHub-Repository](https://github.com/kysera-dev/kysera).
