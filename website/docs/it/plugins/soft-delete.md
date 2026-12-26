---
title: "Soft Delete"
description: "Plugin di soft delete per Kysera"
slug: "/it/docs/plugins/soft-delete"
locale: "it"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Plugin Soft Delete {#soft-delete-plugin}

Contrassegna i record come eliminati senza rimuoverli definitivamente dal database. Il filtraggio per il soft delete funziona automaticamente sia con il pattern **Repository** sia con il pattern **DAL** attraverso il livello unificato `@kysera/executor`.

## Installazione {#installation}

```bash
npm install @kysera/soft-delete
```

## Avvio rapido {#quick-start}

### Pattern Repository {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### Pattern DAL {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Configurazione {#configuration}

Tutte le opzioni sono facoltative e dispongono di valori predefiniti sensati:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Esempi di configurazione {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Estensioni del Repository {#repository-extensions}

Il plugin aggiunge i seguenti metodi ai repository creati con `@kysera/repository`:

### Operazioni su singolo record {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Metodo                | Descrizione                              | Valore restituito   | Eccezioni                               |
| --------------------- | ---------------------------------------- | ------------------- | --------------------------------------- |
| `softDelete(id)`      | Imposta deleted_at sull'ora corrente (timestamp generato lato client e formattato per il dialetto — non SQL `CURRENT_TIMESTAMP`) | Record eliminato tramite soft delete | `NotFoundError` se il record non esiste |
| `restore(id)`         | Imposta deleted_at a NULL                | Record ripristinato | `NotFoundError` se non trovato, `RecordNotDeletedError` se non è eliminato |
| `hardDelete(id)`      | Elimina definitivamente il record (DELETE reale) | void                | N/A                                     |
| `findWithDeleted(id)` | Cerca per ID includendo i record eliminati tramite soft delete | Record o null       | N/A                                     |

### Operazioni batch {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Metodo                | Descrizione                          | Valore restituito             | Eccezioni                                   |
| --------------------- | ------------------------------------ | ----------------------------- | ------------------------------------------- |
| `softDeleteMany(ids)` | Esegue il soft delete di più record  | Array di record eliminati tramite soft delete | Avvisa se alcuni record non vengono trovati (restituisce risultati parziali) |
| `restoreMany(ids)`    | Ripristina più record                | Array di record ripristinati  | N/A                                         |
| `hardDeleteMany(ids)` | Elimina definitivamente più record   | void                          | N/A                                         |

### Metodi di query {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Metodo                 | Descrizione                                       | Valore restituito            |
| ---------------------- | ------------------------------------------------- | ---------------------------- |
| `findAll()`            | Restituisce solo i record attivi (filtraggio automatico) | Array di record non eliminati |
| `findById(id)`         | Restituisce il record solo se non è eliminato (filtraggio automatico) | Record o null                |
| `findAllWithDeleted()` | Restituisce tutti i record inclusi quelli eliminati tramite soft delete | Array di tutti i record      |
| `findDeleted()`        | Restituisce solo i record eliminati tramite soft delete | Array di record eliminati    |

## Filtraggio automatico delle query {#automatic-query-filtering}

Le query SELECT escludono automaticamente i record eliminati tramite soft delete sia nel pattern Repository sia nel pattern DAL:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Come funziona {#how-it-works}

Il plugin utilizza l'intercettazione delle query di `@kysera/executor`:

1. `createORM` o `createExecutor` avvolge Kysely con un executor consapevole dei plugin
2. L'executor intercetta le chiamate `.selectFrom()`, `.updateTable()` e `.deleteFrom()` tramite un Proxy
3. Quando viene costruita una query, viene invocato `interceptQuery()` per ciascun plugin
4. Il plugin soft-delete aggiunge `WHERE deleted_at IS NULL` al query builder — filtrando i risultati delle SELECT e restringendo l'ambito delle righe per UPDATE/DELETE
5. La query filtrata viene eseguita

**Questo meccanismo funziona automaticamente sia nel pattern Repository sia nel pattern DAL.**

I riferimenti con alias vengono gestiti correttamente: per `selectFrom('users as u')` il
plugin riceve il nome base `users` (così le allowlist `tables`/`excludeTables`
continuano a corrispondere) e qualifica il filtro con l'alias
(`WHERE u.deleted_at IS NULL`). La forma cross-join con array
(`selectFrom(['users as u', 'posts'])`) applica il filtro una volta per ciascuna
voce di tabella corrispondente.

Anche le Common Table Expression sono gestite correttamente: l'executor registra i
nomi stringa passati a `with()` / `withRecursive()`, in modo che il nome di una CTE non venga mai
scambiato per una tabella con soft delete — `selectFrom('active_users')` su una CTE non riceve
alcun filtro. Il *corpo* della CTE viene comunque costruito tramite l'executor e filtrato
normalmente.

### Comportamento del filtraggio {#filtering-behavior}

| Tipo di query | Filtrata? | Note                                 |
| ------------- | --------- | ------------------------------------ |
| SELECT        | ✅ Sì     | Clausola automatica `WHERE deleted_at IS NULL` |
| INSERT        | ❌ No     | Gli inserimenti non vengono interessati |
| UPDATE        | ✅ Sì     | Ristretta con `deleted_at IS NULL` — le righe eliminate tramite soft delete non sono modificabili |
| DELETE        | ✅ Sì     | Ristretta con `deleted_at IS NULL`; non convertita in soft delete — usa `softDelete()` |

**Importante**: le istruzioni DELETE vengono ristrette alle sole righe attive ma NON vengono convertite automaticamente in soft delete. Questa scelta è intenzionale per semplicità ed esplicitezza. Usa il metodo `softDelete()` per eseguire il soft delete.

## Esempi d'uso {#usage-examples}

### Esempi con il pattern Repository {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### Esempi con il pattern DAL {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Pattern combinato (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Schema del database {#database-schema}

Assicurati che le tue tabelle abbiano la colonna deleted_at:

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

## Supporto alle transazioni {#transaction-support}

Associa i repository alla transazione con `withTransaction(trx)` prima di apportare modifiche. Chiamare soltanto `orm.createRepository` mantiene comunque associato il repository all'executor esterno.

### Pattern Repository {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### Pattern DAL {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Soft delete a cascata {#cascade-soft-delete}

Per le entità correlate, implementa manualmente il soft delete a cascata:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**I plugin vengono propagati automaticamente alle transazioni**, quindi il filtraggio per il soft delete funziona correttamente in entrambi i pattern.

## Override per singola query {#per-query-override}

Puoi escludere singole query dal filtro di soft delete senza disabilitare nessun altro
plugin derivando un executor con metadati dedicati.

### Utilizzo di withPluginMetadata (consigliato) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

Il canale dei metadati ha ambito limitato: solo i plugin che leggono esplicitamente una chiave reagiscono
a essa. Il plugin soft-delete salta il proprio filtro quando
`metadata.includeDeleted === true`; i plugin di sicurezza come RLS ignorano deliberatamente
questo canale, quindi l'esclusione non può ampliare la visibilità tra tenant.

### Perché non usare getRawDb? {#why-not-getrawdb}

`getRawDb()` restituisce l'istanza Kysely grezza e aggira **tutti** gli intercettori dei
plugin — non solo il soft-delete. Con un plugin RLS installato, ciò trasforma
un'innocua query di "inclusione delle righe eliminate" in una fuga di dati cross-tenant. Riserva
`getRawDb()` a operazioni interne autenticamente prive di plugin e usa `withPluginMetadata`
per esclusioni mirate.

## Best practice {#best-practices}

### 1. Progettazione dello schema {#1-schema-design}

Usa sempre colonne `deleted_at` nullable:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Indici del database {#2-database-indexes}

Crea indici parziali per i record attivi (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Per MySQL e SQLite, usa indici normali:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Pulizia periodica {#3-periodic-cleanup}

Esegui l'hard delete dei vecchi record eliminati tramite soft delete per evitare il bloat delle tabelle:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Operazioni a cascata {#4-cascade-operations}

Implementa il soft delete a cascata per le entità correlate:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Vincoli di univocità {#5-unique-constraints}

Per garantire una sola riga attiva per email, rimuovi qualsiasi vincolo di univocità incondizionato su `email` nell'ambito di una migrazione verificata. `UNIQUE (email, deleted_at)` consente più righe attive perché `deleted_at` è nullable. Prima di ripristinare un record eliminato, gestisci un eventuale conflitto con una riga attiva più recente.

PostgreSQL e SQLite supportano un indice univoco parziale.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Per MySQL, indicizza un valore generato che sia `NULL` solo per le righe eliminate. Fai corrispondere la lunghezza e la collation della colonna email sorgente. Questo esempio presuppone che le righe attive abbiano un'email non nulla.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Validazione dello schema (opzionale) {#schema-validation-optional}

Il plugin soft-delete supporta facoltativamente la validazione dello schema con Zod per la configurazione:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
Il pacchetto principale `@kysera/soft-delete` funziona senza Zod installato. Importa da `/schema` solo se hai bisogno della validazione a runtime.
:::

## Architettura {#architecture}

Il plugin soft-delete utilizza il livello unificato `@kysera/executor`:

### Interfaccia del plugin {#plugin-interface}

Il plugin implementa l'interfaccia standard `Plugin` di `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Come funziona {#how-it-works-1}

1. **Intercettazione delle query**: l'hook `interceptQuery()` aggiunge `WHERE deleted_at IS NULL` alle query SELECT e restringe l'ambito delle righe delle istruzioni UPDATE/DELETE
2. **Estensioni del Repository**: l'hook `extendRepository()` aggiunge i metodi di soft delete (softDelete, restore, ecc.)
3. **Esclusione mirata**: i metodi di estensione che devono accedere alle righe eliminate tramite soft delete (`restore()`, `findDeleted()`, ...) usano internamente il canale `withPluginMetadata` anziché aggirare tutti i plugin
4. **Supporto cross-pattern**: funziona sia con il pattern Repository sia con il pattern DAL

La verifica di esistenza di `restore()` legge inoltre attraverso la cache per singola operazione delle righe di `@kysera/core` (v0.10+): quando il plugin di audit avvolge la stessa chiamata, il recupero dei valori precedenti ha visibilità identica e la verifica riutilizza quella SELECT invece di eseguirne una seconda. Il comportamento rimane invariato quando il plugin viene eseguito da solo.

Su PostgreSQL e SQLite, `softDelete()` accorpa la rilettura post-aggiornamento in un'unica istruzione `UPDATE ... RETURNING` (v0.10+); MySQL e MSSQL mantengono il percorso in due istruzioni UPDATE + SELECT. I risultati e gli errori sono identici su tutti i dialetti.

### Pattern Method Override {#method-override-pattern}

**IMPORTANTE**: il soft delete stesso utilizza il pattern **Method Override** — una `DELETE` non viene mai convertita silenziosamente:

| Operazione            | Comportamento                                       |
| --------------------- | --------------------------------------------------- |
| ✅ Query SELECT       | Filtrate automaticamente (`WHERE deleted_at IS NULL`) |
| ✅ Istruzioni UPDATE  | Ristrette con `deleted_at IS NULL` — righe eliminate tramite soft delete non modificabili |
| ✅ Istruzioni DELETE  | Ristrette con `deleted_at IS NULL`; NON convertite in soft delete |
| ✅ Metodi Repository  | Estesi con `softDelete()`, `restore()`, ecc.        |
| ✅ Hard delete        | Usa il metodo `hardDelete()` per una DELETE reale   |

**Questo design è intenzionale per semplicità ed esplicitezza.** Gli utenti devono chiamare esplicitamente `softDelete()` anziché `delete()` per eseguire il soft delete.

### Caratteristiche prestazionali {#performance-characteristics}

- **Overhead su SELECT**: minimo (aggiunge una sola clausola WHERE)
- **Operazioni batch**: singola query per più record
- **Supporto agli indici**: indici parziali consigliati (PostgreSQL)
- **Supporto alle transazioni**: piena conformità ACID
## Vedi anche {#see-also}

- [Panoramica dei plugin](/it/docs/plugins/overview)
- [Guida alla creazione di plugin](/it/docs/plugins/authoring-guide)
- [Riferimento API di @kysera/soft-delete](/it/docs/api/soft-delete)
- [Riferimento API di @kysera/executor](/it/docs/api/executor)
- [Riferimento API di @kysera/dal](/it/docs/api/dal)
