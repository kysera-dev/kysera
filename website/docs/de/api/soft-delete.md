---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "API-Referenz für das Soft-Delete-Plugin"
slug: "/de/docs/api/soft-delete"
locale: "de"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Soft-Delete-Plugin für Kysera – Datensätze als gelöscht markieren, ohne sie dauerhaft aus der Datenbank zu entfernen.

## Installation {#installation}

```bash
npm install @kysera/soft-delete
```

## Überblick {#overview}

| Kennzahl               | Wert                                               |
| ---------------------- | -------------------------------------------------- |
| **Bundle-Größe**       | ~4 KB (minifiziert)                                |
| **Abhängigkeiten**     | @kysera/core                                       |
| **Peer-Abhängigkeiten** | @kysera/executor, kysely >=0.29.0, zod (optional) |

## Exporte {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Separater Export"}
`SoftDeleteOptionsSchema` und `SoftDeleteOptionsSchemaType` werden **nicht** aus dem Paket-Root exportiert. Importiere sie aus `@kysera/soft-delete/schema` – so bleibt Zod eine optionale Abhängigkeit.
:::

## Architektur {#architecture}

Das Soft-Delete-Plugin nutzt den **Unified Execution Layer** (`@kysera/executor`), um sowohl mit dem **Repository**- als auch mit dem **DAL**-Pattern zu funktionieren:

- **Plugin-Interface**: Implementiert das Standard-Interface `Plugin` aus `@kysera/executor`
- **Query-Interception**: Verwendet den Hook `interceptQuery()`, um per Soft-Delete gelöschte Datensätze aus SELECT-Abfragen herauszufiltern und den Zeilenbereich von UPDATE-/DELETE-Anweisungen einzugrenzen
- **Repository-Erweiterungen**: Verwendet den Hook `extendRepository()`, um Repositories um Soft-Delete-Methoden zu erweitern
- **Bereichsbezogenes Opt-Out**: Nutzt den Kanal `withPluginMetadata()` des Executors, wenn eine Abfrage per Soft-Delete gelöschte Zeilen sehen muss, während alle anderen Plugins aktiv bleiben

### Funktionsweise {#how-it-works}

1. Der Executor umschließt Kysely mit einem Proxy, der Aufrufe von `.selectFrom()`, `.updateTable()` und `.deleteFrom()` abfängt
2. Beim Erstellen einer Abfrage wird `interceptQuery()` des Plugins aufgerufen
3. Das Plugin fügt dem Query-Builder `WHERE deleted_at IS NULL` hinzu – dadurch werden SELECT-Ergebnisse gefiltert und der Zeilenbereich von UPDATE/DELETE eingegrenzt
4. Die gefilterte Abfrage wird ausgeführt
5. Dies funktioniert automatisch **sowohl im Repository- als auch im DAL-Pattern**

## softDeletePlugin {#softdeleteplugin}

Erstellt eine Instanz des Soft-Delete-Plugins.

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

### Konfigurationsbeispiele {#configuration-examples}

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

## Repository-Pattern {#repository-pattern}

Bei Verwendung mit `@kysera/repository` erweitert das Plugin Repositories um zusätzliche Methoden.

### Einrichtung mit Repository {#setup-with-repository}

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

### SoftDeleteMethods-Interface {#softdeletemethods-interface}

Repositories werden um diese Methoden erweitert:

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

Löscht einen Datensatz per Soft-Delete, indem der Zeitstempel `deleted_at` gesetzt wird.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Parameter:**

- `id` - Primärschlüssel des Datensatzes

**Rückgabewert:** Der per Soft-Delete gelöschte Datensatz mit gesetztem `deleted_at`

**Wirft:** `NotFoundError`, falls der Datensatz nicht existiert

**Beispiel:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Stellt einen per Soft-Delete gelöschten Datensatz wieder her, indem der Zeitstempel `deleted_at` geleert wird.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Parameter:**

- `id` - Primärschlüssel des Datensatzes

**Rückgabewert:** Der wiederhergestellte Datensatz mit `deleted_at` gleich null

**Wirft:**

- `NotFoundError`, falls der Datensatz nicht existiert
- `RecordNotDeletedError`, falls der Datensatz existiert, aber nicht per Soft-Delete gelöscht wurde
- `SoftDeleteError`, falls der Datensatz während der Wiederherstellung verschwindet (Race Condition)

Alle drei Fehlerklassen werden aus `@kysera/core` exportiert.

**Beispiel:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Löscht einen Datensatz dauerhaft aus der Datenbank (umgeht Soft-Delete).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Parameter:**

- `id` - Primärschlüssel des Datensatzes

**Beispiel:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Sucht einen Datensatz anhand seiner ID, einschließlich per Soft-Delete gelöschter Datensätze.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Parameter:**

- `id` - Primärschlüssel des Datensatzes

**Rückgabewert:** Der Datensatz oder `null`, falls nicht gefunden

**Beispiel:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Findet alle Datensätze, einschließlich der per Soft-Delete gelöschten.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Rückgabewert:** Array aller Datensätze einschließlich der per Soft-Delete gelöschten

**Beispiel:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Findet ausschließlich per Soft-Delete gelöschte Datensätze.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Rückgabewert:** Array ausschließlich per Soft-Delete gelöschter Datensätze

**Beispiel:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Löscht mehrere Datensätze per Soft-Delete in einer einzigen Abfrage (Bulk-Operation).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Parameter:**

- `ids` - Array von Primärschlüsseln

**Rückgabewert:** Array der per Soft-Delete gelöschten Datensätze

**Hinweis:** Werden einige IDs nicht gefunden, wird eine Warnung protokolliert und es werden Teilergebnisse zurückgegeben. Die Operation wirft bei fehlenden Datensätzen keinen Fehler -- Aufrufer können die Länge des zurückgegebenen Arrays prüfen, um fehlende Datensätze zu erkennen.

**Beispiel:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Stellt mehrere per Soft-Delete gelöschte Datensätze in einer einzigen Abfrage wieder her (Bulk-Operation).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Parameter:**

- `ids` - Array von Primärschlüsseln

**Rückgabewert:** Array der wiederhergestellten Datensätze

**Beispiel:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Löscht mehrere Datensätze dauerhaft in einer einzigen Abfrage (Bulk-Operation).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Parameter:**

- `ids` - Array von Primärschlüsseln

**Beispiel:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## DAL-Pattern {#dal-pattern}

Das Plugin arbeitet über den Unified Execution Layer nahtlos mit `@kysera/dal` zusammen.

### Einrichtung mit DAL {#setup-with-dal}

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

### Transaktionsunterstützung (DAL) {#transaction-support-dal}

Plugins werden automatisch an Transaktionen weitergegeben:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Filter umgehen (DAL) {#bypassing-filters-dal}

Um per Soft-Delete gelöschte Zeilen in DAL-Abfragen einzubeziehen, leite mit `withPluginMetadata()` einen metadatengebundenen Executor ab – nur der Soft-Delete-Filter wird abgeschaltet, während jedes andere Plugin (RLS, Zeitstempel, ...) aktiv bleibt:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="getRawDb() hierfür vermeiden"}
`getRawDb()` umgeht **alle** Plugin-Interceptoren, nicht nur Soft-Delete. Wenn ein RLS-Plugin installiert ist, entfernt es auch die Mandantenfilterung – ein mandantenübergreifendes Datenleck. Verwende `withPluginMetadata()` für bereichsbezogene Opt-Outs.
:::

## CQRS-lite-Pattern {#cqrs-lite-pattern}

Kombiniere Repository (Schreibvorgänge) und DAL (Lesevorgänge) mit gemeinsam genutzten Plugins:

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

## Automatische Query-Filterung {#automatic-query-filtering}

Das Plugin filtert per Soft-Delete gelöschte Datensätze automatisch aus SELECT-Abfragen heraus:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Query-Interception-Implementierung {#query-interception-implementation}

Das Plugin verwendet `interceptQuery()` aus dem `Plugin`-Interface von `@kysera/executor`:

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

**Funktionsweise:**

1. `createExecutor` umschließt Kysely mit einem Proxy
2. Wenn `.selectFrom()`, `.updateTable()` oder `.deleteFrom()` aufgerufen wird, wird der Hook `interceptQuery()` des Plugins ausgelöst
3. Der Filter `WHERE deleted_at IS NULL` wird auf den Query-Builder angewendet – dadurch werden SELECT-Ergebnisse gefiltert und der Zeilenbereich von UPDATE/DELETE eingegrenzt
4. Die geänderte Abfrage wird ausgeführt
5. Funktioniert automatisch **sowohl im Repository- als auch im DAL-Pattern**

## Method-Override-Pattern {#method-override-pattern}

**WICHTIG**: Soft-Delete selbst folgt dem **Method-Override-Pattern** – ein `DELETE` wird niemals stillschweigend umgewandelt:

- ✅ **SELECT-Abfragen** werden automatisch gefiltert, um per Soft-Delete gelöschte Datensätze auszuschließen
- ✅ **UPDATE-/DELETE-Anweisungen** werden mit `deleted_at IS NULL` eingegrenzt (per Soft-Delete gelöschte Zeilen sind unantastbar)
- ❌ **DELETE-Operationen** werden NICHT automatisch in Soft-Deletes umgewandelt
- ✅ Verwende explizit die Methode `softDelete()` anstelle von `delete()`
- ✅ Verwende die Methode `hardDelete()`, um Soft-Delete zu umgehen und ein echtes DELETE auszuführen

Dieses Design ist bewusst auf Einfachheit und Explizitheit ausgelegt.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Transaktionsunterstützung {#transaction-support}

Soft-Delete-Operationen wahren ACID-Eigenschaften und funktionieren korrekt mit Transaktionen.

### Transaktionen im Repository-Pattern {#repository-pattern-transactions}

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

### Transaktionen im DAL-Pattern {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Cascade-Soft-Delete-Pattern {#cascade-soft-delete-pattern}

Implementiere für verknüpfte Entitäten Cascade-Soft-Delete manuell:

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

## withPluginMetadata() – Bereichsbezogenes Opt-Out {#withpluginmetadata---scoped-opt-out}

Erweiterungsmethoden, die auf per Soft-Delete gelöschte Zeilen zugreifen müssen (`restore()`, `findAllWithDeleted()`, `findDeleted()`, ...), leiten mit `withPluginMetadata()` aus `@kysera/executor` einen metadatengebundenen Executor ab. Nur der Soft-Delete-Filter reagiert auf die Metadaten; jedes andere Plugin bleibt aktiv:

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

:::warning{title="Warum nicht getRawDb()?"}
Der frühere Ausweg über `getRawDb()` umging **alle** Plugins – in Kombination mit RLS legte `findAllWithDeleted()` Zeilen anderer Mandanten offen. `getRawDb()` bleibt für wirklich pluginfreie Interna verfügbar, aber bereichsbezogene Opt-Outs sollten `withPluginMetadata()` verwenden.
:::

## Datenbankschema {#database-schema}

Stelle sicher, dass deine Tabellen die Spalte `deleted_at` enthalten:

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

## TypeScript-Typen {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Der zweite Parameter ist dein Basis-Repository-Typ – das Ergebnis kombiniert dessen Methoden mit `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Datenbankschema-Typ {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Plugin-Typ {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Performance-Überlegungen {#performance-considerations}

### Batch-Operationen {#batch-operations}

Batch-Operationen nutzen effiziente Einzelabfragen:

| Datensätze | Schleifenzeit | Batch-Zeit | Beschleunigung |
| ---------- | ------------- | ---------- | -------------- |
| 10         | 200ms         | 15ms       | 13x            |
| 100        | 2000ms        | 20ms       | 100x           |
| 1000       | 20000ms       | 50ms       | 400x           |

### Partieller Index (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Query-Performance {#query-performance}

Der Soft-Delete-Filter verursacht nur minimalen Overhead:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Best Practices {#best-practices}

### 1. Nullable deleted_at verwenden {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Cascade Delete behandeln {#2-handle-cascade-delete}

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

### 3. Alte Datensätze bereinigen {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Mit anderen Plugins kombinieren {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Explizite Methoden verwenden {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Fehlerbehandlung {#error-handling}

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

## Vollständige Beispiele {#complete-examples}

### Beispiel für das Repository-Pattern {#repository-pattern-example}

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

### Beispiel für das DAL-Pattern {#dal-pattern-example}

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

### Beispiel für CQRS-lite {#cqrs-lite-example}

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

## Siehe auch {#see-also}

- [Leitfaden zum Soft-Delete-Plugin](/de/docs/plugins/soft-delete)
- [@kysera/executor](/de/docs/api/executor) - Unified Execution Layer
- [@kysera/repository](/de/docs/api/repository) - Repository-Pattern
- [@kysera/dal](/de/docs/api/dal) - Data Access Layer
- [@kysera/audit](/de/docs/api/audit) - Audit-Logging
