---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Riferimento API del plugin soft delete"
slug: "/it/docs/api/soft-delete"
locale: "it"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Plugin di soft delete per Kysera - Contrassegna i record come eliminati senza rimuoverli permanentemente dal database.

## Installazione {#installation}

```bash
npm install @kysera/soft-delete
```

## Panoramica {#overview}

| Metrica                  | Valore                                             |
| ------------------------ | -------------------------------------------------- |
| **Dimensione bundle**    | ~4 KB (minificato)                                 |
| **Dipendenze**           | @kysera/core                                       |
| **Peer Dependencies**    | @kysera/executor, kysely >=0.29.0, zod (opzionale) |

## Esportazioni {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Esportazione separata"}
`SoftDeleteOptionsSchema` e `SoftDeleteOptionsSchemaType` **non** vengono esportati dalla root del pacchetto. Importali da `@kysera/soft-delete/schema` — questo mantiene Zod come dipendenza opzionale.
:::

## Architettura {#architecture}

Il plugin soft-delete utilizza l'**Unified Execution Layer** (`@kysera/executor`) per funzionare sia con il pattern **Repository** sia con il pattern **DAL**:

- **Interfaccia Plugin**: implementa l'interfaccia standard `Plugin` di `@kysera/executor`
- **Intercettazione delle query**: usa l'hook `interceptQuery()` per filtrare i record eliminati logicamente dalle query SELECT e restringere l'ambito delle righe per le istruzioni UPDATE/DELETE
- **Estensioni dei repository**: usa l'hook `extendRepository()` per aggiungere i metodi di soft delete ai repository
- **Esclusione mirata (Scoped Opt-Out)**: usa il canale `withPluginMetadata()` dell'executor quando una query deve vedere le righe eliminate logicamente, mantenendo attivi tutti gli altri plugin

### Come funziona {#how-it-works}

1. L'executor avvolge Kysely con un Proxy che intercetta le chiamate `.selectFrom()`, `.updateTable()` e `.deleteFrom()`
2. Quando viene costruita una query, viene invocato `interceptQuery()` del plugin
3. Il plugin aggiunge `WHERE deleted_at IS NULL` al query builder — filtrando i risultati SELECT e restringendo l'ambito delle righe di UPDATE/DELETE
4. La query filtrata viene eseguita
5. Questo funziona automaticamente **sia nel pattern Repository sia nel pattern DAL**

## softDeletePlugin {#softdeleteplugin}

Crea un'istanza del plugin soft delete.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Esempi di configurazione {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Pattern Repository {#repository-pattern}

Quando viene utilizzato con `@kysera/repository`, il plugin estende i repository con metodi aggiuntivi.

### Configurazione con Repository {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### Interfaccia SoftDeleteMethods {#softdeletemethods-interface}

I repository vengono estesi con questi metodi:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

Esegue il soft delete di un record impostando il timestamp `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Parametri:**

- `id` - Chiave primaria del record

**Valore restituito:** Il record eliminato logicamente con `deleted_at` impostato

**Eccezioni:** `NotFoundError` se il record non esiste

**Esempio:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Ripristina un record eliminato logicamente azzerando il timestamp `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Parametri:**

- `id` - Chiave primaria del record

**Valore restituito:** Il record ripristinato con `deleted_at` impostato a null

**Eccezioni:**

- `NotFoundError` se il record non esiste
- `RecordNotDeletedError` se il record esiste ma non è stato eliminato logicamente
- `SoftDeleteError` se il record scompare durante il ripristino (race condition)

Tutte e tre le classi di errore sono esportate da `@kysera/core`.

**Esempio:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Elimina permanentemente un record dal database (aggira il soft delete).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Parametri:**

- `id` - Chiave primaria del record

**Esempio:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Trova un record per ID includendo i record eliminati logicamente.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Parametri:**

- `id` - Chiave primaria del record

**Valore restituito:** Il record oppure `null` se non trovato

**Esempio:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Trova tutti i record includendo quelli eliminati logicamente.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Valore restituito:** Array di tutti i record inclusi quelli eliminati logicamente

**Esempio:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Trova solo i record eliminati logicamente.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Valore restituito:** Array dei soli record eliminati logicamente

**Esempio:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Esegue il soft delete di più record in una singola query (operazione bulk).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Parametri:**

- `ids` - Array di chiavi primarie

**Valore restituito:** Array dei record eliminati logicamente

**Nota:** Se alcuni ID non vengono trovati, viene registrato un avviso e vengono restituiti risultati parziali. L'operazione non solleva eccezioni per i record mancanti -- i chiamanti possono controllare la lunghezza dell'array restituito per rilevare eventuali record mancanti.

**Esempio:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Ripristina più record eliminati logicamente in una singola query (operazione bulk).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Parametri:**

- `ids` - Array di chiavi primarie

**Valore restituito:** Array dei record ripristinati

**Esempio:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Elimina permanentemente più record in una singola query (operazione bulk).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Parametri:**

- `ids` - Array di chiavi primarie

**Esempio:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Pattern DAL {#dal-pattern}

Il plugin funziona senza problemi con `@kysera/dal` attraverso il layer unificato dell'executor.

### Configurazione con DAL {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Supporto alle transazioni (DAL) {#transaction-support-dal}

I plugin vengono propagati automaticamente alle transazioni:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Aggirare i filtri (DAL) {#bypassing-filters-dal}

Per includere le righe eliminate logicamente nelle query DAL, deriva un executor
con ambito sui metadati tramite `withPluginMetadata()` — viene disattivato solo il filtro soft-delete, mentre
tutti gli altri plugin (RLS, timestamp, ...) restano attivi:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Evita getRawDb() per questo"}
`getRawDb()` aggira **tutti** gli interceptor dei plugin, non solo il soft-delete. Con
un plugin RLS installato rimuove anche il filtraggio dei tenant — causando una fuga di dati
cross-tenant. Usa `withPluginMetadata()` per esclusioni mirate.
:::

## Pattern CQRS-lite {#cqrs-lite-pattern}

Combina Repository (scritture) e DAL (letture) con plugin condivisi:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Filtraggio automatico delle query {#automatic-query-filtering}

Il plugin esclude automaticamente i record eliminati logicamente dalle query SELECT:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Implementazione dell'intercettazione delle query {#query-interception-implementation}

Il plugin utilizza `interceptQuery()` dall'interfaccia Plugin di `@kysera/executor`:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Come funziona:**

1. `createExecutor` avvolge Kysely con un Proxy
2. Quando vengono chiamati `.selectFrom()`, `.updateTable()` o `.deleteFrom()`, viene invocato l'hook `interceptQuery()` del plugin
3. Il filtro `WHERE deleted_at IS NULL` viene applicato al query builder — filtrando i risultati SELECT e restringendo l'ambito delle righe per UPDATE/DELETE
4. La query modificata viene eseguita
5. Funziona automaticamente **sia nel pattern Repository sia nel pattern DAL**

## Pattern Method Override {#method-override-pattern}

**IMPORTANTE**: Il soft delete stesso usa il pattern **Method Override** — un'istruzione `DELETE` non viene mai convertita silenziosamente:

- ✅ **Le query SELECT** vengono filtrate automaticamente per escludere i record eliminati logicamente
- ✅ **Le istruzioni UPDATE/DELETE** vengono ristrette con `deleted_at IS NULL` (le righe eliminate logicamente non sono modificabili)
- ❌ **Le operazioni DELETE** NON vengono convertite automaticamente in soft delete
- ✅ Usa esplicitamente il metodo `softDelete()` invece di `delete()`
- ✅ Usa il metodo `hardDelete()` per aggirare il soft delete ed eseguire una vera DELETE

Questa scelta progettuale è intenzionale per garantire semplicità ed esplicitezza.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Supporto alle transazioni {#transaction-support}

Le operazioni di soft delete rispettano le proprietà ACID e funzionano correttamente con le transazioni.

### Transazioni nel pattern Repository {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### Transazioni nel pattern DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Pattern di soft delete a cascata {#cascade-soft-delete-pattern}

Per le entità correlate, implementa manualmente il soft delete a cascata:

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - Esclusione mirata {#withpluginmetadata---scoped-opt-out}

I metodi di estensione che devono accedere alle righe eliminate logicamente (`restore()`,
`findAllWithDeleted()`, `findDeleted()`, ...) derivano un executor con ambito sui metadati
tramite `withPluginMetadata()` da `@kysera/executor`. Solo il filtro soft-delete
reagisce ai metadati; tutti gli altri plugin restano attivi:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="Perché non getRawDb()?"}
La precedente scappatoia `getRawDb()` aggirava **tutti** i plugin — in combinazione con RLS,
`findAllWithDeleted()` esponeva le righe di altri tenant. `getRawDb()` rimane
disponibile per operazioni interne realmente prive di plugin, ma le esclusioni mirate dovrebbero usare
`withPluginMetadata()`.
:::

## Schema del database {#database-schema}

Assicurati che le tue tabelle abbiano la colonna `deleted_at`:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Tipi TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Il secondo parametro è il tipo del tuo repository di base — il risultato combina i suoi metodi con `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Tipo dello schema del database {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Tipo del plugin {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Considerazioni sulle prestazioni {#performance-considerations}

### Operazioni batch {#batch-operations}

Le operazioni batch utilizzano singole query efficienti:

| Record  | Tempo in ciclo | Tempo batch | Accelerazione |
| ------- | -------------- | ----------- | ------------- |
| 10      | 200ms          | 15ms        | 13x           |
| 100     | 2000ms         | 20ms        | 100x          |
| 1000    | 20000ms        | 50ms        | 400x          |

### Indice parziale (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Prestazioni delle query {#query-performance}

Il filtro soft-delete aggiunge un overhead minimo:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Best practice {#best-practices}

### 1. Usa deleted_at nullable {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Gestisci l'eliminazione a cascata {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Pulisci i vecchi record {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Combina con altri plugin {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Usa metodi espliciti {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Gestione degli errori {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Esempi completi {#complete-examples}

### Esempio con pattern Repository {#repository-pattern-example}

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

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### Esempio con pattern DAL {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### Esempio CQRS-lite {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Vedi anche {#see-also}

- [Guida al plugin Soft Delete](/it/docs/plugins/soft-delete)
- [@kysera/executor](/it/docs/api/executor) - Unified Execution Layer
- [@kysera/repository](/it/docs/api/repository) - Pattern Repository
- [@kysera/dal](/it/docs/api/dal) - Data Access Layer
- [@kysera/audit](/it/docs/api/audit) - Audit Logging
