---
title: "Timestamps"
description: "Plugin di gestione automatica dei timestamp per Kysera"
slug: "/it/docs/plugins/timestamps"
locale: "it"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Plugin Timestamps {#timestamps-plugin}

Gestisci automaticamente i timestamp `created_at` e `updated_at` sulle tue entità. Si tratta di un **plugin a livello di repository**: funziona wrappando i metodi di scrittura del repository tramite `extendRepository()` e non dispone di un interceptor delle query — le scritture eseguite direttamente sull'executor o tramite query DAL **non** ricevono i timestamp.

## Installazione {#installation}

```bash
npm install @kysera/timestamps
```

## Utilizzo di base {#basic-usage}

### Con il pattern Repository {#with-repository-pattern}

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

### Le scritture su Executor e DAL NON ricevono i timestamp {#executor-and-dal-writes-are-not-timestamped}

Il plugin non dispone di alcun hook `interceptQuery`: estende esclusivamente i repository. Un inserimento eseguito direttamente sull'executor (o tramite una query DAL) viene eseguito senza modifiche:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Indirizza le scritture attraverso un repository per ottenere i timestamp automatici:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Per le scritture su executor/DAL, imposta manualmente le colonne oppure affidati ai valori predefiniti del database (`DEFAULT CURRENT_TIMESTAMP`).

## Configurazione {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Supporto alla colonna chiave primaria {#primary-key-column-support}

Tutti i metodi che utilizzano filtri basati su ID rispettano l'opzione di configurazione `primaryKeyColumn`:

| Metodo            | Usa `primaryKeyColumn`? | Note                                                |
| ----------------- | ----------------------- | --------------------------------------------------- |
| `create()`        | N/A                     | Nessun filtro basato su ID                          |
| `update()`        | N/A                     | Nessun filtro basato su ID                          |
| `touch(id)`       | ✅ Sì                   | Usa la chiave primaria configurata                  |
| `updateMany(ids)` | ✅ Sì                   | Usa la chiave primaria configurata                  |
| `touchMany(ids)`  | ✅ Sì                   | Usa la chiave primaria configurata                  |
| `createMany()`    | ✅ Su MySQL/MSSQL       | Il fallback recupera le righe inserite per chiave primaria |

:::tip{title="Chiavi primarie UUID"}
Per le tabelle con UUID o chiavi primarie personalizzate, configura `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Esempi di configurazione {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Metodi aggiunti {#added-methods}

Oltre ai metodi seguenti, il plugin wrappa in modo trasparente i metodi `create()`, `update()`, `bulkCreate()` e `bulkUpdate()` del repository di base (quando presenti), così le scritture su singola riga e in blocco ricevono tutte la stessa iniezione di timestamp, senza necessità di chiamate separate.

### Query per intervallo di date {#date-range-queries}

| Metodo                           | Descrizione                      |
| -------------------------------- | -------------------------------- |
| `findCreatedAfter(date)`         | Record creati dopo la data       |
| `findCreatedBefore(date)`        | Record creati prima della data   |
| `findCreatedBetween(start, end)` | Record creati nell'intervallo    |
| `findUpdatedAfter(date)`         | Record aggiornati dopo la data   |

### Record recenti {#recent-records}

| Metodo                        | Descrizione                                   |
| ----------------------------- | --------------------------------------------- |
| `findRecentlyCreated(limit?)` | Creati più di recente (predefinito: 10)       |
| `findRecentlyUpdated(limit?)` | Aggiornati più di recente (predefinito: 10)   |

### Operazioni batch {#batch-operations}

| Metodo                   | Descrizione                             | Restituisce |
| ------------------------ | --------------------------------------- | ----------- |
| `createMany(inputs)`     | Crea con timestamp automatici           | `T[]`       |
| `updateMany(ids, input)` | Aggiorna con timestamp automatici       | `T[]`       |
| `touchMany(ids)`         | Aggiorna solo i timestamp               | `void`      |

### Utilità {#utilities}

| Metodo                              | Descrizione                        | Restituisce                                |
| ----------------------------------- | ---------------------------------- | ------------------------------------------ |
| `touch(id)`                         | Aggiorna solo `updated_at`         | `void`                                     |
| `createWithoutTimestamps(input)`    | Crea bypassando il plugin          | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Aggiorna bypassando il plugin      | `T`                                        |
| `getTimestampColumns()`             | Ottiene i nomi delle colonne       | `{ createdAt: string; updatedAt: string }` |

## Esempi d'uso {#usage-examples}

### Record recenti {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Query per intervallo di date {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (tracciamento ultima attività) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Operazioni batch {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Esclusione dei timestamp {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Compatibilità con i database {#database-compatibility}

Il plugin timestamps gestisce le differenze specifiche tra i database nel modo in cui i record vengono restituiti dopo le operazioni di INSERT:

### Supporto alla clausola RETURNING {#returning-clause-support}

| Database   | Supporto RETURNING | Comportamento                                                            |
| ---------- | ------------------ | ------------------------------------------------------------------------ |
| PostgreSQL | ✅ Supporto completo | Singola query `INSERT ... RETURNING *`                                 |
| SQLite     | ✅ 3.35+           | Singola query `INSERT ... RETURNING *`                                   |
| MySQL      | ❌ Non supportato  | Fallback con inserimento e recupero per singola riga                     |
| MSSQL      | ❌ Non utilizzato  | Fallback con inserimento e recupero per singola riga (il plugin non usa la clausola OUTPUT) |

### Come funziona il fallback {#how-the-fallback-works}

Sui dialetti senza supporto a `RETURNING` (MySQL, MSSQL), `createMany()` ricorre all'inserimento delle righe **una alla volta** e al recupero di ciascuna riga inserita tramite chiave primaria:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Implicazioni sulle prestazioni:**
- MySQL/MSSQL: `createMany()` esegue 2 query per riga (insert + fetch) — 2N round trip per N righe
- PostgreSQL/SQLite: `createMany()` è un singolo INSERT bulk con `RETURNING`
- Valuta l'uso di valori predefiniti del database per i timestamp in scenari MySQL/MSSQL ad alto throughput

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

## Prestazioni {#performance}

Il plugin timestamps introduce un overhead minimo:

| Operazione                       | Overhead                                              |
| -------------------------------- | ----------------------------------------------------- |
| create                           | +0.1ms                                                |
| update                           | +0.1ms                                                |
| findRecentlyCreated              | +0.2ms                                                |
| createMany (PostgreSQL/SQLite)   | Singolo INSERT bulk con RETURNING                     |
| createMany (MySQL/MSSQL)         | 2 query per riga (insert + fetch per chiave primaria) |

## Validazione dello schema (opzionale) {#schema-validation-optional}

La configurazione del plugin può essere validata con Zod tramite il sottopercorso `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Il pacchetto principale `@kysera/timestamps` funziona anche senza Zod installato. Importa da `/schema` solo se ti serve la validazione a runtime.
:::

## Best practice {#best-practices}

### 1. Indicizza le colonne timestamp {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Usa il plugin per tracciare l'attività {#2-use-for-activity-tracking}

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

## Vedi anche {#see-also}

- [Riferimento API @kysera/timestamps](/it/docs/api/timestamps)
- [Guida al plugin Audit](/it/docs/plugins/audit)
