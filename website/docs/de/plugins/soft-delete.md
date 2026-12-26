---
title: "Soft Delete"
description: "Soft-Delete-Plugin für Kysera"
slug: "/de/docs/plugins/soft-delete"
locale: "de"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Soft-Delete-Plugin {#soft-delete-plugin}

Markieren Sie Datensätze als gelöscht, ohne sie dauerhaft aus der Datenbank zu entfernen. Die Soft-Delete-Filterung funktioniert automatisch sowohl mit dem **Repository**- als auch mit dem **DAL**-Pattern über die einheitliche `@kysera/executor`-Schicht.

## Installation {#installation}

```bash
npm install @kysera/soft-delete
```

## Schnelleinstieg {#quick-start}

### Repository-Pattern {#repository-pattern}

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

### DAL-Pattern {#dal-pattern}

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

## Konfiguration {#configuration}

Alle Optionen sind optional und besitzen sinnvolle Standardwerte:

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

### Konfigurationsbeispiele {#configuration-examples}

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

## Repository-Erweiterungen {#repository-extensions}

Das Plugin fügt Repositories, die mit `@kysera/repository` erstellt wurden, die folgenden Methoden hinzu:

### Einzeldatensatz-Operationen {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Methode               | Beschreibung                             | Rückgabewert        | Ausnahmen                               |
| --------------------- | ---------------------------------------- | ------------------- | --------------------------------------- |
| `softDelete(id)`      | Setzt deleted_at auf die aktuelle Zeit (clientseitig generierter, dialektspezifisch formatierter Zeitstempel — kein SQL-`CURRENT_TIMESTAMP`) | Per Soft Delete gelöschter Datensatz | `NotFoundError`, wenn der Datensatz nicht existiert |
| `restore(id)`         | Setzt deleted_at auf NULL                | Wiederhergestellter Datensatz | `NotFoundError`, wenn nicht gefunden, `RecordNotDeletedError`, wenn nicht gelöscht |
| `hardDelete(id)`      | Löscht den Datensatz dauerhaft (echtes DELETE) | void                | Entfällt                                |
| `findWithDeleted(id)` | Sucht nach ID einschließlich per Soft Delete gelöschter Datensätze | Datensatz oder null | Entfällt                                |

### Batch-Operationen {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Methode               | Beschreibung                         | Rückgabewert                  | Ausnahmen                                   |
| --------------------- | ------------------------------------ | ----------------------------- | ------------------------------------------- |
| `softDeleteMany(ids)` | Löscht mehrere Datensätze per Soft Delete | Array der per Soft Delete gelöschten Datensätze | Gibt eine Warnung aus, wenn Datensätze nicht gefunden wurden (gibt Teilergebnisse zurück) |
| `restoreMany(ids)`    | Stellt mehrere Datensätze wieder her | Array der wiederhergestellten Datensätze | Entfällt                                    |
| `hardDeleteMany(ids)` | Löscht mehrere Datensätze dauerhaft  | void                          | Entfällt                                    |

### Abfragemethoden {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Methode                | Beschreibung                                      | Rückgabewert                 |
| ---------------------- | ------------------------------------------------- | ---------------------------- |
| `findAll()`            | Gibt nur aktive Datensätze zurück (automatische Filterung) | Array der nicht gelöschten Datensätze |
| `findById(id)`         | Gibt den Datensatz nur zurück, wenn er nicht gelöscht ist (automatische Filterung) | Datensatz oder null          |
| `findAllWithDeleted()` | Gibt alle Datensätze einschließlich der per Soft Delete gelöschten zurück | Array aller Datensätze       |
| `findDeleted()`        | Gibt nur per Soft Delete gelöschte Datensätze zurück | Array der gelöschten Datensätze |

## Automatische Abfragefilterung {#automatic-query-filtering}

SELECT-Abfragen schließen per Soft Delete gelöschte Datensätze sowohl im Repository- als auch im DAL-Pattern automatisch aus:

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

### Funktionsweise {#how-it-works}

Das Plugin nutzt das Query-Interception-Verfahren von `@kysera/executor`:

1. `createORM` oder `createExecutor` umschließt Kysely mit einem pluginfähigen Executor
2. Der Executor fängt `.selectFrom()`-, `.updateTable()`- und `.deleteFrom()`-Aufrufe mithilfe eines Proxy ab
3. Beim Erstellen einer Abfrage wird `interceptQuery()` für jedes Plugin aufgerufen
4. Das Soft-Delete-Plugin fügt `WHERE deleted_at IS NULL` zum Query Builder hinzu — dadurch werden SELECT-Ergebnisse gefiltert und der Zeilenbereich von UPDATE/DELETE eingegrenzt
5. Die gefilterte Abfrage wird ausgeführt

**Dies funktioniert automatisch sowohl im Repository- als auch im DAL-Pattern.**

Referenzen mit Aliasen werden korrekt verarbeitet: Bei `selectFrom('users as u')`
erhält das Plugin den Basisnamen `users` (sodass die Positiv-/Ausschlusslisten
`tables`/`excludeTables` weiterhin greifen) und qualifiziert den Filter mit dem Alias
(`WHERE u.deleted_at IS NULL`). Die Array-Cross-Join-Form
(`selectFrom(['users as u', 'posts'])`) wendet den Filter einmal pro passendem
Tabelleneintrag an.

Common Table Expressions werden ebenfalls unterstützt: Der Executor registriert die
an `with()` / `withRecursive()` übergebenen String-Namen, sodass ein CTE-Name niemals
mit einer Soft-Delete-Tabelle verwechselt wird — `selectFrom('active_users')` auf
einer CTE erhält keinen Filter. Der *Hauptteil* der CTE wird dennoch über den Executor
erstellt und normal gefiltert.

### Filterverhalten {#filtering-behavior}

| Abfragetyp | Gefiltert? | Hinweise                             |
| ---------- | ---------- | ------------------------------------ |
| SELECT     | ✅ Ja      | Automatisches `WHERE deleted_at IS NULL` |
| INSERT     | ❌ Nein    | Einfügeoperationen sind nicht betroffen |
| UPDATE     | ✅ Ja      | Mit `deleted_at IS NULL` eingegrenzt — per Soft Delete gelöschte Zeilen sind unantastbar |
| DELETE     | ✅ Ja      | Mit `deleted_at IS NULL` eingegrenzt; wird nicht in ein Soft Delete umgewandelt — verwenden Sie `softDelete()` |

**Wichtig**: DELETE-Anweisungen werden auf aktive Zeilen eingegrenzt, aber NICHT automatisch in Soft Deletes umgewandelt. Dies ist aus Gründen der Einfachheit und Explizitheit so vorgesehen. Verwenden Sie die Methode `softDelete()`, um Soft Deletes durchzuführen.

## Anwendungsbeispiele {#usage-examples}

### Beispiele für das Repository-Pattern {#repository-pattern-examples}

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

### Beispiele für das DAL-Pattern {#dal-pattern-examples}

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

### Kombiniertes Pattern (CQRS-lite) {#combined-pattern-cqrs-lite}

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

## Datenbankschema {#database-schema}

Stellen Sie sicher, dass Ihre Tabellen die Spalte deleted_at enthalten:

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

## Transaktionsunterstützung {#transaction-support}

Binden Sie Repositories mit `withTransaction(trx)` an die Transaktion, bevor Sie Änderungen vornehmen. Der alleinige Aufruf von `orm.createRepository` bindet das Repository weiterhin an den äußeren Executor.

### Repository-Pattern {#repository-pattern-1}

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

### DAL-Pattern {#dal-pattern-1}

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

### Kaskadierendes Soft Delete {#cascade-soft-delete}

Implementieren Sie für verknüpfte Entitäten ein kaskadierendes Soft Delete manuell:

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

**Plugins werden automatisch an Transaktionen weitergegeben**, sodass die Soft-Delete-Filterung in beiden Patterns korrekt funktioniert.

## Überschreibung pro Abfrage {#per-query-override}

Sie können Abfragen vom Soft-Delete-Filter ausnehmen, ohne andere Plugins zu
deaktivieren, indem Sie einen auf Metadaten begrenzten Executor ableiten.

### Verwendung von withPluginMetadata (Empfohlen) {#using-withpluginmetadata-recommended}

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

Der Metadatenkanal ist bereichsbezogen: Nur Plugins, die einen Schlüssel explizit
auslesen, reagieren darauf. Das Soft-Delete-Plugin überspringt seinen Filter, wenn
`metadata.includeDeleted === true` gilt; Sicherheits-Plugins wie RLS ignorieren
diesen Kanal bewusst, sodass die Ausnahme die Mandantensichtbarkeit nicht erweitern kann.

### Warum nicht getRawDb? {#why-not-getrawdb}

`getRawDb()` gibt die rohe Kysely-Instanz zurück und umgeht **alle**
Plugin-Interceptoren — nicht nur Soft Delete. Wenn ein RLS-Plugin installiert ist,
macht dies aus einer harmlosen Abfrage zum Einschließen gelöschter Zeilen ein
mandantenübergreifendes Datenleck. Behalten Sie `getRawDb()` für wirklich pluginfreie
Interna vor und verwenden Sie `withPluginMetadata` für gezielte Ausnahmen.

## Best Practices {#best-practices}

### 1. Schemadesign {#1-schema-design}

Verwenden Sie immer nullable `deleted_at`-Spalten:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Datenbankindizes {#2-database-indexes}

Erstellen Sie partielle Indizes für aktive Datensätze (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Verwenden Sie für MySQL und SQLite reguläre Indizes:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Regelmäßige Bereinigung {#3-periodic-cleanup}

Löschen Sie alte, per Soft Delete gelöschte Datensätze endgültig (Hard Delete), um ein Aufblähen der Tabellen zu verhindern:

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

### 4. Kaskadierende Operationen {#4-cascade-operations}

Implementieren Sie kaskadierendes Soft Delete für verknüpfte Entitäten:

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

### 5. Eindeutige Einschränkungen (Unique Constraints) {#5-unique-constraints}

Um genau eine aktive Zeile pro E-Mail-Adresse zu erzwingen, entfernen Sie im Rahmen einer geprüften Migration jede unbedingte Unique-Einschränkung auf `email`. `UNIQUE (email, deleted_at)` lässt mehrere aktive Zeilen zu, da `deleted_at` nullable ist. Behandeln Sie vor dem Wiederherstellen eines gelöschten Datensatzes einen möglichen Konflikt mit einer neueren aktiven Zeile.

PostgreSQL und SQLite unterstützen einen partiellen eindeutigen Index.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Indizieren Sie für MySQL einen generierten Wert, der nur für gelöschte Zeilen `NULL` ist. Passen Sie die Länge und Collation der Quellspalte für die E-Mail-Adresse an. Dieses Beispiel setzt voraus, dass aktive Zeilen eine nicht-null E-Mail-Adresse besitzen.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Schemavalidierung (Optional) {#schema-validation-optional}

Das Soft-Delete-Plugin unterstützt optional die Zod-Schemavalidierung für die Konfiguration:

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
Das Hauptpaket `@kysera/soft-delete` funktioniert auch ohne installiertes Zod. Importieren Sie nur dann aus `/schema`, wenn Sie eine Laufzeitvalidierung benötigen.
:::

## Architektur {#architecture}

Das Soft-Delete-Plugin nutzt die einheitliche `@kysera/executor`-Schicht:

### Plugin-Schnittstelle {#plugin-interface}

Das Plugin implementiert die Standard-`Plugin`-Schnittstelle aus `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Funktionsweise {#how-it-works-1}

1. **Query Interception**: Der Hook `interceptQuery()` fügt `WHERE deleted_at IS NULL` zu SELECT-Abfragen hinzu und grenzt den Zeilenbereich von UPDATE/DELETE-Anweisungen ein
2. **Repository-Erweiterungen**: Der Hook `extendRepository()` fügt Soft-Delete-Methoden (softDelete, restore usw.) hinzu
3. **Bereichsbezogene Ausnahme**: Erweiterungsmethoden, die auf per Soft Delete gelöschte Zeilen zugreifen müssen (`restore()`, `findDeleted()`, ...), nutzen intern den `withPluginMetadata`-Kanal, statt alle Plugins zu umgehen
4. **Pattern-übergreifende Unterstützung**: Funktioniert sowohl mit dem Repository- als auch mit dem DAL-Pattern

Die Existenzprüfung von `restore()` liest zusätzlich über den Per-Operation-Zeilencache von `@kysera/core` (v0.10+): Wenn das Audit-Plugin denselben Aufruf umschließt, hat dessen Abruf der alten Werte dieselbe Sichtbarkeit, und die Prüfung verwendet dieses SELECT wieder, statt ein zweites abzusetzen. Läuft das Plugin allein, bleibt das Verhalten unverändert.

Bei PostgreSQL und SQLite fasst `softDelete()` das anschließende erneute Auslesen in einer einzigen `UPDATE ... RETURNING`-Anweisung zusammen (v0.10+); MySQL und MSSQL behalten den zweistufigen Pfad aus UPDATE + SELECT bei. Ergebnisse und Fehler sind in allen Dialekten identisch.

### Method-Override-Pattern {#method-override-pattern}

**WICHTIG**: Das Soft Delete selbst verwendet das **Method-Override**-Pattern — ein `DELETE` wird niemals stillschweigend umgewandelt:

| Operation             | Verhalten                                           |
| --------------------- | --------------------------------------------------- |
| ✅ SELECT-Abfragen    | Automatisch gefiltert (`WHERE deleted_at IS NULL`)  |
| ✅ UPDATE-Anweisungen | Mit `deleted_at IS NULL` eingegrenzt — per Soft Delete gelöschte Zeilen sind unantastbar |
| ✅ DELETE-Anweisungen | Mit `deleted_at IS NULL` eingegrenzt; NICHT in Soft Deletes umgewandelt |
| ✅ Repository-Methoden | Erweitert um `softDelete()`, `restore()` usw.       |
| ✅ Endgültiges Löschen (Hard Delete) | Verwenden Sie die Methode `hardDelete()` für ein echtes DELETE |

**Dieses Design ist aus Gründen der Einfachheit und Explizitheit beabsichtigt.** Benutzer müssen explizit `softDelete()` statt `delete()` aufrufen, um ein Soft Delete durchzuführen.

### Leistungsmerkmale {#performance-characteristics}

- **SELECT-Overhead**: Minimal (fügt eine WHERE-Klausel hinzu)
- **Batch-Operationen**: Einzelne Abfrage für mehrere Datensätze
- **Index-Unterstützung**: Partielle Indizes empfohlen (PostgreSQL)
- **Transaktionsunterstützung**: Vollständige ACID-Konformität
## Siehe auch {#see-also}

- [Plugin-Übersicht](/de/docs/plugins/overview)
- [Leitfaden zur Plugin-Entwicklung](/de/docs/plugins/authoring-guide)
- [@kysera/soft-delete API-Referenz](/de/docs/api/soft-delete)
- [@kysera/executor API-Referenz](/de/docs/api/executor)
- [@kysera/dal API-Referenz](/de/docs/api/dal)
