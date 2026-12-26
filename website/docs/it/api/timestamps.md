---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Riferimento API del plugin per i timestamp automatici"
slug: "/it/docs/api/timestamps"
locale: "it"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Plugin di gestione automatica dei timestamp per Kysera — gestisci automaticamente i timestamp `created_at` e `updated_at` sulle tue entità.

## Installazione {#installation}

```bash
npm install @kysera/timestamps
```

## Panoramica {#overview}

| Metrica                       | Valore                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------- |
| **Dimensione del bundle**     | ~4 KB (minificato)                                                                |
| **Dipendenze**                | @kysera/core                                                                      |
| **Peer Dependencies**         | @kysera/executor, kysely >=0.29.0, @kysera/repository (opzionale), zod (opzionale) |

## Esportazioni {#exports}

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

Crea un'istanza del plugin timestamps.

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

### Esempi di configurazione {#configuration-examples}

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

## Metodi del repository {#repository-methods}

Quando un repository viene esteso dal plugin timestamps, vengono aggiunti i seguenti metodi:

### Interfaccia TimestampMethods {#timestampmethods-interface}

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

### Query per intervallo di date {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Trova i record creati dopo una data specifica.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Parametri:**

- `date` - Oggetto Date o stringa ISO

**Esempio:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Trova i record creati prima di una data specifica.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Esempio:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Trova i record creati all'interno di un intervallo di date.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Esempio:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Trova i record aggiornati dopo una data specifica.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Esempio:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Record recenti {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Ottiene i record creati più di recente.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Parametri:**

- `limit` - Numero massimo di record (predefinito: 10)

**Esempio:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Ottiene i record aggiornati più di recente.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Esempio:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Operazioni batch {#batch-operations}

:::info{title="Anche bulkCreate / bulkUpdate sono gestiti"}
Quando il repository di base fornisce `bulkCreate()` e `bulkUpdate()`, il plugin ne esegue l'override — le scritture in blocco ricevono gli stessi timestamp delle operazioni su singola riga, senza alcuna chiamata aggiuntiva necessaria.
:::

#### createMany {#createmany}

Crea più record con timestamp automatici.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Esempio:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Aggiorna più record con `updated_at` automatico. Utilizza la `primaryKeyColumn` configurata per la clausola WHERE.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Restituisce:** Array dei record aggiornati.

**Esempio:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Aggiorna solo i timestamp per più record. Utilizza la `primaryKeyColumn` configurata per la clausola WHERE.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Esempio:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Utilità {#utilities}

#### touch {#touch}

Aggiorna solo il timestamp `updated_at` per un record. Utilizza la `primaryKeyColumn` configurata per la clausola WHERE.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Parametri:**

- `id` - Chiave primaria del record (numerica)

**Restituisce:** void (aggiorna il record sul posto)

**Esempio:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Crea un record aggirando l'impostazione automatica dei timestamp.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Esempio:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Aggiorna un record senza modificare `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Esempio:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Ottiene i nomi delle colonne configurate.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Esempio:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Impostazione automatica dei timestamp {#automatic-timestamp-setting}

### Alla creazione {#on-create}

Il plugin imposta automaticamente `created_at` durante l'inserimento dei record:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### All'aggiornamento {#on-update}

Il plugin imposta automaticamente `updated_at` durante l'aggiornamento dei record:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Come funziona {#how-it-works}

Il plugin non ha **alcun intercettore di query** — funziona interamente tramite l'hook `extendRepository()`. Quando viene creato un repository, il plugin esegue l'override dei relativi metodi di scrittura in modo che i timestamp vengano iniettati nei dati di input prima dell'esecuzione del metodo originale:

- `create()`, `createMany()` e `bulkCreate()` impostano `created_at` (e `updated_at` quando `setUpdatedAtOnInsert` è true)
- `update()`, `updateMany()` e `bulkUpdate()` impostano `updated_at`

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

Poiché il plugin avvolge i metodi del repository anziché intercettare le query, le scritture effettuate direttamente tramite l'executor o il DAL (`executor.insertInto(...)`, query Kysely raw) **non** ricevono i timestamp — solo i metodi del repository li ricevono.

## Utilizzo con il container dei plugin {#usage-with-plugin-container}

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

## Schema del database {#database-schema}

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

## Tipi TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Tipo dello schema del database {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Prestazioni {#performance}

Il plugin timestamps aggiunge un overhead minimo:

| Operazione          | Overhead                                                                        |
| ------------------- | ------------------------------------------------------------------------------- |
| create              | +0.1ms                                                                          |
| update              | +0.1ms                                                                          |
| findRecentlyCreated | +0.2ms                                                                          |
| createMany          | Singola bulk INSERT su PostgreSQL/SQLite; fallback riga per riga su MySQL/MSSQL |

`createMany()` esegue una singola `INSERT ... RETURNING` in blocco su PostgreSQL e SQLite. MySQL e MSSQL non supportano `RETURNING`, quindi viene utilizzato un fallback che inserisce riga per riga e recupera ogni record tramite chiave primaria — due query per record, quindi il costo cresce linearmente con il numero di elementi.

## Supporto per la colonna chiave primaria {#primary-key-column-support}

L'opzione `primaryKeyColumn` viene utilizzata da tutti i metodi basati su ID:

| Metodo            | Rispetta `primaryKeyColumn`?     |
| ----------------- | -------------------------------- |
| `create()`        | N/D                              |
| `update()`        | N/D                              |
| `touch(id)`       | ✅ Sì                            |
| `updateMany(ids)` | ✅ Sì                            |
| `touchMany(ids)`  | ✅ Sì                            |
| `createMany()`    | ✅ Sì (per il fallback MySQL)    |

## Best practice {#best-practices}

### 1. Indicizza le colonne dei timestamp {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Usa per il tracciamento delle attività {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Combina con altri plugin {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Escludi le tabelle di sistema {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Validazione dello schema (opzionale) {#schema-validation-optional}

Il plugin timestamps fornisce schemi Zod opzionali per la validazione della configurazione. Ciò è utile per gli strumenti CLI, il parsing dei file di configurazione e la validazione a runtime.

:::info{title="Esportazione separata"}
Gli schemi vengono esportati da `@kysera/timestamps/schema` per mantenere Zod come dipendenza opzionale. L'esportazione principale `@kysera/timestamps` funziona senza Zod installato.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Schema Zod per validare la configurazione `TimestampsOptions`.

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

### Campi dello schema {#schema-fields}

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

### Inferenza dei tipi {#type-inference}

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

## Vedi anche {#see-also}

- [Guida al plugin Timestamps](/it/docs/plugins/timestamps)
- [@kysera/repository](/it/docs/api/repository)
- [@kysera/soft-delete](/it/docs/api/soft-delete)
