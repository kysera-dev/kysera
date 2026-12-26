---
title: "Zeitstempel"
description: "Plugin zur automatischen Zeitstempelverwaltung für Kysera"
slug: "/de/docs/plugins/timestamps"
locale: "de"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Zeitstempel-Plugin {#timestamps-plugin}

Verwalten Sie `created_at`- und `updated_at`-Zeitstempel für Ihre Entitäten automatisch. Es handelt sich um ein **Plugin auf Repository-Ebene**: Es umschließt Schreibmethoden von Repositories über `extendRepository()` und besitzt keinen Query-Interceptor — Schreibvorgänge, die direkt über den Executor oder über DAL-Abfragen ausgeführt werden, erhalten **keine** Zeitstempel.

## Installation {#installation}

```bash
npm install @kysera/timestamps
```

## Grundlegende Verwendung {#basic-usage}

### Mit dem Repository-Muster {#with-repository-pattern}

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

### Executor- und DAL-Schreibvorgänge erhalten KEINE Zeitstempel {#executor-and-dal-writes-are-not-timestamped}

Das Plugin besitzt keinen `interceptQuery`-Hook — es erweitert ausschließlich Repositories. Ein `INSERT`, das direkt auf dem Executor (oder über eine DAL-Abfrage) ausgeführt wird, wird unverändert durchgereicht:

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

Leiten Sie Schreibvorgänge über ein Repository, um automatische Zeitstempel zu erhalten:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Setzen Sie bei Executor-/DAL-Schreibvorgängen die Spalten selbst oder verlassen Sie sich auf Datenbank-Standardwerte (`DEFAULT CURRENT_TIMESTAMP`).

## Konfiguration {#configuration}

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

### Unterstützung für Primärschlüsselspalten {#primary-key-column-support}

Alle Methoden, die ID-basierte Filterung verwenden, berücksichtigen die Konfigurationsoption `primaryKeyColumn`:

| Methode           | Verwendet `primaryKeyColumn`? | Hinweise                                                             |
| ----------------- | ----------------------------- | -------------------------------------------------------------------- |
| `create()`        | Entfällt                      | Keine ID-basierte Filterung                                          |
| `update()`        | Entfällt                      | Keine ID-basierte Filterung                                          |
| `touch(id)`       | ✅ Ja                         | Verwendet den konfigurierten Primärschlüssel                         |
| `updateMany(ids)` | ✅ Ja                         | Verwendet den konfigurierten Primärschlüssel                         |
| `touchMany(ids)`  | ✅ Ja                         | Verwendet den konfigurierten Primärschlüssel                         |
| `createMany()`    | ✅ Bei MySQL/MSSQL            | Fallback liest eingefügte Zeilen über den Primärschlüssel nach       |

:::tip{title="UUID-Primärschlüssel"}
Konfigurieren Sie für Tabellen mit UUID- oder benutzerdefinierten Primärschlüsseln `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Konfigurationsbeispiele {#configuration-examples}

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

## Hinzugefügte Methoden {#added-methods}

Neben den unten aufgeführten Methoden umschließt das Plugin transparent die Methoden `create()`, `update()`, `bulkCreate()` und `bulkUpdate()` des Basis-Repositories (sofern vorhanden), sodass sowohl Einzelzeilen- als auch Bulk-Schreibvorgänge dieselbe Zeitstempel-Injektion erhalten — ein gesonderter Aufruf ist nicht nötig.

### Datumsbereichsabfragen {#date-range-queries}

| Methode                          | Beschreibung                              |
| -------------------------------- | ----------------------------------------- |
| `findCreatedAfter(date)`         | Datensätze, die nach `date` erstellt wurden |
| `findCreatedBefore(date)`        | Datensätze, die vor `date` erstellt wurden  |
| `findCreatedBetween(start, end)` | Datensätze, die im Zeitraum erstellt wurden |
| `findUpdatedAfter(date)`         | Datensätze, die nach `date` aktualisiert wurden |

### Aktuelle Datensätze {#recent-records}

| Methode                       | Beschreibung                              |
| ----------------------------- | ----------------------------------------- |
| `findRecentlyCreated(limit?)` | Zuletzt erstellt (Standard: 10)           |
| `findRecentlyUpdated(limit?)` | Zuletzt aktualisiert (Standard: 10)       |

### Batch-Operationen {#batch-operations}

| Methode                  | Beschreibung                               | Rückgabe |
| ------------------------ | ------------------------------------------ | -------- |
| `createMany(inputs)`     | Erstellen mit automatischen Zeitstempeln   | `T[]`    |
| `updateMany(ids, input)` | Aktualisieren mit automatischen Zeitstempeln | `T[]`  |
| `touchMany(ids)`         | Nur Zeitstempel aktualisieren              | `void`   |

### Hilfsmethoden {#utilities}

| Methode                             | Beschreibung                      | Rückgabe                                   |
| ----------------------------------- | --------------------------------- | ------------------------------------------ |
| `touch(id)`                         | Aktualisiert nur updated_at       | `void`                                     |
| `createWithoutTimestamps(input)`    | Erstellen unter Umgehung des Plugins | `T`                                     |
| `updateWithoutTimestamp(id, input)` | Aktualisieren unter Umgehung des Plugins | `T`                                |
| `getTimestampColumns()`             | Spaltennamen abrufen              | `{ createdAt: string; updatedAt: string }` |

## Verwendungsbeispiele {#usage-examples}

### Aktuelle Datensätze {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Datumsbereichsabfragen {#date-range-queries-1}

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

### Touch (Erfassung der letzten Aktivität) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Batch-Operationen {#batch-operations-1}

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

### Zeitstempel umgehen {#bypassing-timestamps}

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

## Datenbankkompatibilität {#database-compatibility}

Das Zeitstempel-Plugin berücksichtigt datenbankspezifische Unterschiede bei der Rückgabe von Datensätzen nach `INSERT`-Operationen:

### Unterstützung der RETURNING-Klausel {#returning-clause-support}

| Datenbank  | RETURNING-Unterstützung | Verhalten                                                                   |
| ---------- | ----------------------- | --------------------------------------------------------------------------- |
| PostgreSQL | ✅ Volle Unterstützung  | Einzelnes `INSERT ... RETURNING *`                                          |
| SQLite     | ✅ 3.35+                | Einzelnes `INSERT ... RETURNING *`                                          |
| MySQL      | ❌ Nicht unterstützt    | Zeilenweiser Insert-dann-Fetch-Fallback                                     |
| MSSQL      | ❌ Nicht verwendet      | Zeilenweiser Insert-dann-Fetch-Fallback (das Plugin nutzt keine OUTPUT-Klausel) |

### Funktionsweise des Fallbacks {#how-the-fallback-works}

Bei Dialekten ohne `RETURNING`-Unterstützung (MySQL, MSSQL) fällt `createMany()` darauf zurück, Zeilen **einzeln nacheinander** einzufügen und jede eingefügte Zeile über ihren Primärschlüssel erneut abzurufen:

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

**Auswirkungen auf die Performance:**
- MySQL/MSSQL: `createMany()` setzt 2 Abfragen pro Zeile ab (Insert + Fetch) — 2N Roundtrips für N Zeilen
- PostgreSQL/SQLite: `createMany()` ist ein einzelnes Bulk-INSERT mit `RETURNING`
- Ziehen Sie in Szenarien mit hohem Durchsatz unter MySQL/MSSQL Datenbank-Standardwerte für Zeitstempel in Betracht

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

## Performance {#performance}

Das Zeitstempel-Plugin verursacht nur minimalen Overhead:

| Operation                      | Overhead                                              |
| ------------------------------ | ----------------------------------------------------- |
| create                         | +0,1 ms                                               |
| update                         | +0,1 ms                                               |
| findRecentlyCreated            | +0,2 ms                                               |
| createMany (PostgreSQL/SQLite) | Einzelnes Bulk-INSERT mit RETURNING                   |
| createMany (MySQL/MSSQL)       | 2 Abfragen pro Zeile (Insert + Fetch über Primärschlüssel) |

## Schemavalidierung (optional) {#schema-validation-optional}

Die Konfiguration des Plugins kann über den Subpfad `/schema` mit Zod validiert werden:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Das Hauptpaket `@kysera/timestamps` funktioniert auch ohne installiertes Zod. Importieren Sie nur dann aus `/schema`, wenn Sie eine Laufzeitvalidierung benötigen.
:::

## Best Practices {#best-practices}

### 1. Zeitstempelspalten indizieren {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Für Aktivitätstracking verwenden {#2-use-for-activity-tracking}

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

## Siehe auch {#see-also}

- [@kysera/timestamps API-Referenz](/de/docs/api/timestamps)
- [Leitfaden zum Audit-Plugin](/de/docs/plugins/audit)
