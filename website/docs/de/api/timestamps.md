---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "API-Referenz des Plugins für automatische Zeitstempel"
slug: "/de/docs/api/timestamps"
locale: "de"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Plugin zur automatischen Zeitstempelverwaltung für Kysera – verwaltet automatisch die Zeitstempel `created_at` und `updated_at` für Ihre Entitäten.

## Installation {#installation}

```bash
npm install @kysera/timestamps
```

## Überblick {#overview}

| Kennzahl               | Wert                                                                              |
| ---------------------- | --------------------------------------------------------------------------------- |
| **Bundle-Größe**       | ~4 KB (minifiziert)                                                               |
| **Abhängigkeiten**     | @kysera/core                                                                      |
| **Peer-Abhängigkeiten**| @kysera/executor, kysely >=0.29.0, @kysera/repository (optional), zod (optional)  |

## Exporte {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Erstellt eine Instanz des Timestamps-Plugins.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Konfigurationsbeispiele {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Repository-Methoden {#repository-methods}

Wenn ein Repository durch das Timestamps-Plugin erweitert wird, werden die folgenden Methoden hinzugefügt:

### TimestampMethods-Interface {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Datumsbereichsabfragen {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Findet Datensätze, die nach einem bestimmten Datum erstellt wurden.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Parameter:**

- `date` – `Date`-Objekt oder ISO-String

**Beispiel:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Findet Datensätze, die vor einem bestimmten Datum erstellt wurden.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Beispiel:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Findet Datensätze, die innerhalb eines Datumsbereichs erstellt wurden.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Beispiel:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Findet Datensätze, die nach einem bestimmten Datum aktualisiert wurden.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Beispiel:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Aktuelle Datensätze {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Ruft die zuletzt erstellten Datensätze ab.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Parameter:**

- `limit` – Maximale Anzahl an Datensätzen (Standard: 10)

**Beispiel:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Ruft die zuletzt aktualisierten Datensätze ab.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Beispiel:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Batch-Operationen {#batch-operations}

:::info{title="bulkCreate / bulkUpdate werden ebenfalls umschlossen"}
Wenn das Basis-Repository `bulkCreate()` und `bulkUpdate()` bereitstellt, überschreibt das Plugin diese ebenfalls – Bulk-Schreibvorgänge erhalten dieselben Zeitstempel wie Einzelzeilen-Operationen, ohne dass ein zusätzlicher Aufruf erforderlich ist.
:::

#### createMany {#createmany}

Erstellt mehrere Datensätze mit automatischen Zeitstempeln.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Beispiel:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Aktualisiert mehrere Datensätze mit automatischem `updated_at`. Verwendet die konfigurierte `primaryKeyColumn` für die WHERE-Klausel.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Rückgabewert:** Array der aktualisierten Datensätze.

**Beispiel:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Aktualisiert nur die Zeitstempel für mehrere Datensätze. Verwendet die configured bzw. konfigurierte `primaryKeyColumn` für die WHERE-Klausel.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Beispiel:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Hilfsmethoden {#utilities}

#### touch {#touch}

Aktualisiert nur den Zeitstempel `updated_at` für einen Datensatz. Verwendet die konfigurierte `primaryKeyColumn` für die WHERE-Klausel.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Parameter:**

- `id` – Primärschlüssel des Datensatzes (numerisch)

**Rückgabewert:** `void` (aktualisiert den Datensatz direkt in der Datenbank)

**Beispiel:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Erstellt einen Datensatz unter Umgehung der automatischen Zeitstempelsetzung.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Beispiel:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Aktualisiert einen Datensatz, ohne `updated_at` zu ändern.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Beispiel:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Gibt die konfigurierten Spaltennamen zurück.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Beispiel:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Automatisches Setzen von Zeitstempeln {#automatic-timestamp-setting}

### Beim Erstellen {#on-create}

Das Plugin setzt `created_at` beim Einfügen von Datensätzen automatisch:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Beim Aktualisieren {#on-update}

Das Plugin setzt `updated_at` beim Aktualisieren von Datensätzen automatisch:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Funktionsweise {#how-it-works}

Das Plugin hat **keinen Query-Interceptor** – es arbeitet vollständig über den Hook `extendRepository()`. Wenn ein Repository erstellt wird, überschreibt das Plugin dessen Schreibmethoden, sodass Zeitstempel in die Eingabedaten eingefügt werden, bevor die ursprüngliche Methode ausgeführt wird:

- `create()`, `createMany()` und `bulkCreate()` setzen `created_at` (sowie `updated_at`, wenn `setUpdatedAtOnInsert` auf `true` steht)
- `update()`, `updateMany()` und `bulkUpdate()` setzen `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Da das Plugin Repository-Methoden umschließt, anstatt Abfragen abzufangen, erhalten Schreibvorgänge direkt über den Executor oder DAL (`executor.insertInto(...)`, rohe Kysely-Abfragen) **keine** Zeitstempel – dies gilt ausschließlich für Repository-Methoden.

## Verwendung mit dem Plugin-Container {#usage-with-plugin-container}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

## Datenbankschema {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## TypeScript-Typen {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Datenbankschema-Typ {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Performance {#performance}

Das Timestamps-Plugin verursacht nur minimalen Overhead:

| Operation           | Overhead                                                                     |
| ------------------- | ---------------------------------------------------------------------------- |
| create              | +0,1 ms                                                                      |
| update              | +0,1 ms                                                                      |
| findRecentlyCreated | +0,2 ms                                                                      |
| createMany          | Einzelnes Bulk-INSERT bei PostgreSQL/SQLite; zeilenweiser Fallback bei MySQL/MSSQL |

`createMany()` führt bei PostgreSQL und SQLite ein einzelnes Bulk-`INSERT ... RETURNING` aus. MySQL und MSSQL unterstützen `RETURNING` nicht, weshalb auf ein zeilenweises Einfügen mit anschließendem Abrufen jedes Datensatzes über den Primärschlüssel zurückgegriffen wird – zwei Abfragen pro Datensatz, sodass die Kosten linear mit der Anzahl steigen.

## Unterstützung für Primärschlüsselspalten {#primary-key-column-support}

Die Option `primaryKeyColumn` wird von allen ID-basierten Methoden verwendet:

| Methode           | Berücksichtigt `primaryKeyColumn`? |
| ----------------- | ---------------------------------- |
| `create()`        | N/A                                |
| `update()`        | N/A                                |
| `touch(id)`       | ✅ Ja                              |
| `updateMany(ids)` | ✅ Ja                              |
| `touchMany(ids)`  | ✅ Ja                              |
| `createMany()`    | ✅ Ja (für MySQL-Fallback)         |

## Best Practices {#best-practices}

### 1. Zeitstempelspalten indizieren {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Für Aktivitätsverfolgung nutzen {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Mit anderen Plugins kombinieren {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Systemtabellen ausschließen {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Schema-Validierung (optional) {#schema-validation-optional}

Das Timestamps-Plugin bietet optionale Zod-Schemas zur Konfigurationsvalidierung. Dies ist nützlich für CLI-Tools, das Parsen von Konfigurationsdateien und die Validierung zur Laufzeit.

:::info{title="Separater Export"}
Schemas werden über `@kysera/timestamps/schema` exportiert, damit Zod eine optionale Abhängigkeit bleibt. Der Hauptexport `@kysera/timestamps` funktioniert auch ohne installiertes Zod.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Zod-Schema zur Validierung der `TimestampsOptions`-Konfiguration.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Schema-Felder {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Typinferenz {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## Siehe auch {#see-also}

- [Leitfaden zum Timestamps-Plugin](/de/docs/plugins/timestamps)
- [@kysera/repository](/de/docs/api/repository)
- [@kysera/soft-delete](/de/docs/api/soft-delete)
