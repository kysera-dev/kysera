---
title: "Transazioni"
description: "Gestione completa delle transazioni in Kysera"
slug: "/it/docs/core-concepts/transactions"
locale: "it"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transazioni {#transactions}

Kysera offre **tre pattern di transazione** per diversi casi d'uso, costruiti sopra il livello base **@kysera/executor**. Questo garantisce che i plugin funzionino automaticamente nelle transazioni grazie a una propagazione coerente dei plugin.

## Panoramica dei pattern di transazione {#transaction-patterns-overview}

| Pattern | Pacchetto | Ideale per | Savepoint | Plugin |
|---------|-----------|------------|-----------|--------|
| **DAL `withTransaction`** | `@kysera/dal` | Query funzionali, transazioni annidate | ✅ Sì | ✅ Sì |
| **Repository ORM `transaction()`** | `@kysera/repository` | Repository multipli, flussi complessi | ✅ Sì (tramite DAL) | ✅ Sì |
| **Base Repository `transaction()`** | `@kysera/repository` | Operazioni su singolo repository | ✅ Sì (tramite DAL) | ✅ Sì (tramite DAL) |

:::tip{title="Raccomandazione"}
Usa il **Pattern 1** (DAL `withTransaction`) o il **Pattern 2** (ORM `transaction()`) per la maggior parte dei casi d'uso. Offrono supporto ai savepoint, propagazione dei plugin e una migliore componibilità.
:::

## Pattern 1: DAL `withTransaction` (Consigliato) {#pattern-1-dal-withtransaction-recommended}

**API di transazione principale con supporto ai savepoint e propagazione dei plugin.**

### Quando usarlo {#use-when}

- Quando lavori con query DAL funzionali
- Quando servono transazioni annidate (savepoint automatici)
- Quando servono filtri dei plugin nelle transazioni
- Quando sono richiesti la massima flessibilità e controllo

### Funzionalità {#features}

✅ Gestione automatica dei savepoint per chiamate annidate
✅ Intercettazione dei plugin preservata
✅ Funziona con `KyseraExecutor`
✅ Controllo del livello di isolamento
✅ Rollback in caso di errore con propagazione opzionale

### Esempio di base {#basic-example}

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

### Transazioni annidate con savepoint {#nested-transactions-with-savepoints}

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

### Con livello di isolamento {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Livelli di isolamento disponibili:**
- `read uncommitted`
- `read committed` (predefinito per la maggior parte dei database)
- `repeatable read`
- `serializable`

## Pattern 2: Repository ORM `transaction()` (Consigliato per il pattern Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**API di transazione ad alto livello per lavorare con più repository.**

### Quando usarlo {#use-when-1}

- Quando usi il pattern Repository (`createORM`)
- Quando devi coordinare più repository
- Quando desideri un'API repository pulita (senza passaggio dell'executor)
- Quando hai bisogno dei plugin con i repository

### Funzionalità {#features-1}

✅ Usa internamente `withTransaction` (savepoint + plugin)
✅ API pulita: nessun passaggio dell'executor
✅ Funziona con repository estesi da plugin
✅ Propagazione del contesto type-safe

### Esempio {#example}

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

:::warning{title="I repository non si uniscono automaticamente alle transazioni"}
I repository creati con `orm.createRepository()` restano associati all'executor di base. Chiamare `userRepo.create()` direttamente dentro `orm.transaction()` verrebbe eseguito **fuori** dalla transazione — l'operazione di scrittura non verrebbe annullata con essa. Riassocia sempre con `repo.withTransaction(trx)` all'interno della callback; il repository riassociato mantiene tutti i plugin.
:::

### Pattern CQRS-lite {#cqrs-lite-pattern}

Combina Repository (scritture) con DAL (letture complesse) nella stessa transazione:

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

## Pattern 3: Base Repository `transaction()` (Casi semplici con singolo repository) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**Comoda API di transazione per operazioni su un singolo repository. Delega internamente a `withTransaction` del DAL.**

### Quando usarlo {#use-when-2}

- Operazioni su un singolo repository
- Necessità di un'API semplice e pulita
- Supporto automatico a savepoint e plugin

### Funzionalità {#features-2}

✅ Supporto ai savepoint (tramite delega al DAL)
✅ Propagazione dei plugin (tramite delega al DAL)
✅ Interfaccia callback semplice

:::info{title="Dettaglio implementativo"}
A partire dalla v0.7.3, `BaseRepository.transaction()` delega internamente a `withTransaction()` di `@kysera/dal`, fornendo pieno supporto a savepoint e plugin. La callback riceve un `Transaction<DB>` raw per retrocompatibilità.
:::

### Esempio {#example-1}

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

### Quando usare invece il Pattern 1 o 2 {#when-to-use-pattern-12-instead}

Usa il Pattern 1 (DAL) o il Pattern 2 (ORM) quando devi:

- Coordinare più repository in un'unica transazione
- Accedere al `DbContext` completo con i metadati
- Avere un controllo esplicito sui livelli di isolamento

## Il pattern Executor {#the-executor-pattern}

La chiave del supporto alle transazioni di Kysera è il tipo `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Questo consente alle factory di repository di funzionare sia con normali istanze del database sia con transazioni:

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

## Metodi di transazione dei repository {#repository-transaction-methods}

### Metodo 1: Bundle di repository {#method-1-repository-bundles}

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

### Metodo 2: Pattern ContextAwareRepository {#method-2-contextawarerepository-pattern}

L'approccio più pulito utilizzando la classe astratta `ContextAwareRepository`:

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

**Vantaggi:**
- Nessun parametro `executor` in ogni metodo
- Type-safe: `withExecutor()` restituisce lo stesso tipo
- Proprietà personalizzate preservate

## Transazioni annidate e savepoint {#nested-transactions-and-savepoints}

### Savepoint automatici (Pattern 1 e 2) {#automatic-savepoints-pattern-1--2}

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

### Anche il Pattern 3 supporta i savepoint {#pattern-3-also-supports-savepoints}

`transaction` delega a `withTransaction` del DAL. Associa il repository alla transazione esterna prima di annidare. Chiamare nuovamente `transaction` sul repository originale apre una transazione indipendente. Se una chiamata annidata fallisce, l'eccezione si propaga. Intercetta un errore recuperabile nella callback esterna solo dopo che il rollback del savepoint è andato a buon fine.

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

### Validazione dei savepoint {#savepoint-validation}

- I nomi dei savepoint sono generati come `kysera_sp_<N>`, dove `N` proviene da un contatore monotono globale di processo in `@kysera/dal` — univoco per costruzione tra tutti i livelli di annidamento
- `@kysera/dal` verifica che il contatore sia un intero positivo prima di costruire il nome del savepoint e lancia un errore descrittivo in caso contrario
- Gli errori di rollback vengono registrati con il contesto completo per il debug

### Sintassi dei savepoint specifica per dialetto {#dialect-specific-savepoint-syntax}

Solo MSSQL usa una sintassi diversa — PostgreSQL, MySQL e SQLite ricevono istruzioni identiche:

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

Kysera gestisce automaticamente queste differenze in base al dialetto.

## Comportamento dei plugin nelle transazioni {#plugin-behavior-in-transactions}

### Con `withTransaction` o ORM `transaction()` {#with-withtransaction-or-orm-transaction}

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

### Con Base Repository `transaction()` {#with-base-repository-transaction}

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

## Via di fuga nelle transazioni {#transaction-escape-hatch}

A volte è necessario aggirare l'intercettazione dei plugin all'interno di una transazione:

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

**Quando usare `getRawDb()`:**
- Operazioni amministrative che devono vedere tutti i dati (inclusi quelli eliminati con soft-delete)
- Script di debug e migrazione dei dati
- Query di audit che richiedono piena visibilità sui dati

## Best practice per le transazioni {#transaction-best-practices}

### 1. Mantieni le transazioni brevi {#1-keep-transactions-short}

Riduci al minimo la durata delle transazioni per evitare contesa sui lock:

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

### 2. Non mescolare gli executor {#2-dont-mix-executors}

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

### 3. Gestisci esplicitamente i rollback {#3-handle-rollbacks-explicitly}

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

### 4. Usa i livelli di isolamento in modo appropriato {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Gestisci esplicitamente gli errori annidati {#5-handle-nested-errors-explicitly}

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

### 6. Evita di mescolare i pattern {#6-avoid-mixing-patterns}

Scegli un solo pattern per ogni ambito di transazione:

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

## Gestione del contesto di transazione {#transaction-context-management}

Quando usi i pattern DAL o ORM, il contesto di transazione (`DbContext`) trasporta l'executor del database e lo stato della transazione:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Questo ti permette di:
- Passare lo stato della transazione attraverso query DAL funzionali
- Mantenere l'intercettazione dei plugin tra chiamate annidate

La struttura è fissa e in sola lettura — `DbContext` non contiene metadati personalizzati. Per opzioni dei plugin per singola query usa `withPluginMetadata()` di `@kysera/executor`; per il contesto utente/tenant usa il contesto RLS (`rlsContext` di `@kysera/rls`).

## Gestione degli errori e rollback {#error-handling-and-rollbacks}

### Rollback automatico {#automatic-rollback}

Tutti i pattern di transazione eseguono automaticamente il rollback in caso di errore:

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

### Rollback parziale con savepoint {#partial-rollback-with-savepoints}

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

## Considerazioni specifiche per dialetto {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Supporto completo per tutti i livelli di isolamento
- Eccellente supporto ai savepoint
- L'isolamento `SERIALIZABLE` utilizza SSI (Serializable Snapshot Isolation)
- Gestisce bene l'alta concorrenza

### MySQL {#mysql}

- Motore InnoDB richiesto per le transazioni
- `READ UNCOMMITTED` e `SERIALIZABLE` si comportano diversamente rispetto a PostgreSQL
- Savepoint supportati in InnoDB
- Il motore MyISAM NON supporta le transazioni

### SQLite {#sqlite}

- Supporto limitato ai livelli di isolamento (solo `SERIALIZABLE` e `READ UNCOMMITTED`)
- Savepoint pienamente supportati
- Modello a singolo writer (letture concorrenti, scritture esclusive)
- Valuta la modalità WAL per una migliore concorrenza

### MSSQL (SQL Server) {#mssql-sql-server}

- Supporto completo alle transazioni con tutti i livelli di isolamento
- Usa `SAVE TRANSACTION` invece di `SAVEPOINT`
- Supporta l'isolamento snapshot (simile all'MVCC di PostgreSQL)
- Eccellente supporto per transazioni annidate complesse

## Testing con le transazioni {#testing-with-transactions}

Usa il rollback delle transazioni per test rapidi e isolati:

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

## Quando usare ciascun pattern {#when-to-use-each-pattern}

### Usa DAL `withTransaction` se: {#use-dal-withtransaction-if}

✅ Lavori principalmente con query funzionali
✅ Hai bisogno di controllo sulle transazioni annidate
✅ È richiesta la massima flessibilità
✅ Stai costruendo flussi di transazione personalizzati

### Usa ORM `transaction()` se: {#use-orm-transaction-if}

✅ Usi ampiamente il pattern Repository
✅ Devi coordinare più repository
✅ Vuoi un'API pulita ad alto livello
✅ Ti servono i plugin con i repository

### Usa Base Repository `transaction()` se: {#use-base-repository-transaction-if}

✅ Singolo repository, operazione semplice
✅ Vuoi la propagazione automatica dei plugin (delega internamente al DAL)
✅ Vuoi il supporto ai savepoint (tramite delega al DAL)
✅ Lavoro isolato e autonomo

## Guida alla migrazione {#migration-guide}

### Dal pattern Base Repository al pattern DAL {#from-base-repository-pattern-to-dal-pattern}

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

Questa modifica aggiunge:
- ✅ Supporto ai savepoint per chiamate annidate
- ✅ Propagazione dei plugin
- ✅ Coerenza con i pattern DAL/ORM

### Considerazioni sulle modifiche incompatibili {#breaking-change-considerations}

La modifica della firma da `Transaction<DB>` a `DbContext<DB>` è minima:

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

Aggiungi il prefisso `ctx.db.` ai riferimenti alla transazione — tutto qui!

## Risorse aggiuntive {#additional-resources}

Per esempi implementativi dettagliati, consulta:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Annidate: `packages/testing/test/transaction.test.ts`

Per segnalazioni o discussioni, visita il [repository GitHub di Kysera](https://github.com/kysera-dev/kysera).
