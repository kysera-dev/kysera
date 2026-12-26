---
title: "Znaczniki czasu"
description: "Wtyczka automatycznego zarządzania znacznikami czasu dla Kysera"
slug: "/pl/docs/plugins/timestamps"
locale: "pl"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Wtyczka znaczników czasu {#timestamps-plugin}

Automatycznie zarządzaj znacznikami czasu `created_at` i `updated_at` w swoich encjach. Jest to **wtyczka na poziomie repozytorium**: działa poprzez opakowanie metod zapisu repozytorium za pomocą `extendRepository()` i nie posiada interceptora zapytań — zapisy wykonywane bezpośrednio na executorze lub za pośrednictwem zapytań DAL **nie** otrzymują automatycznie znaczników czasu.

## Instalacja {#installation}

```bash
npm install @kysera/timestamps
```

## Podstawowe użycie {#basic-usage}

### Ze wzorcem repozytorium {#with-repository-pattern}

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

### Zapisy przez Executor i DAL NIE otrzymują znaczników czasu {#executor-and-dal-writes-are-not-timestamped}

Wtyczka nie ma hooka `interceptQuery` — rozszerza wyłącznie repozytoria. Operacja insert wywołana bezpośrednio na executorze (lub z zapytania DAL) przechodzi bez zmian:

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

Kieruj zapisy przez repozytorium, aby uzyskać automatyczne znaczniki czasu:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

W przypadku zapisów przez executor/DAL ustawiaj kolumny samodzielnie lub polegaj na wartościach domyślnych bazy danych (`DEFAULT CURRENT_TIMESTAMP`).

## Konfiguracja {#configuration}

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

### Obsługa kolumny klucza głównego {#primary-key-column-support}

Wszystkie metody wykorzystujące filtrowanie po ID uwzględniają opcję konfiguracji `primaryKeyColumn`:

| Metoda            | Używa `primaryKeyColumn`? | Uwagi                                              |
| ----------------- | ------------------------- | -------------------------------------------------- |
| `create()`        | Nie dotyczy               | Brak filtrowania po ID                             |
| `update()`        | Nie dotyczy               | Brak filtrowania po ID                             |
| `touch(id)`       | ✅ Tak                    | Używa skonfigurowanego klucza głównego             |
| `updateMany(ids)` | ✅ Tak                    | Używa skonfigurowanego klucza głównego             |
| `touchMany(ids)`  | ✅ Tak                    | Używa skonfigurowanego klucza głównego             |
| `createMany()`    | ✅ W MySQL/MSSQL          | Mechanizm zapasowy pobiera wstawione wiersze po kluczu głównym |

:::tip{title="Klucze główne UUID"}
W przypadku tabel z UUID lub niestandardowymi kluczami głównymi skonfiguruj `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Przykłady konfiguracji {#configuration-examples}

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

## Dodane metody {#added-methods}

Oprócz poniższych metod wtyczka w sposób przezroczysty opakowuje metody bazowego repozytorium `create()`, `update()`, `bulkCreate()` oraz `bulkUpdate()` (gdy są dostępne), dzięki czemu zarówno zapisy pojedynczych wierszy, jak i operacje zbiorcze otrzymują takie samo wstrzykiwanie znaczników czasu — bez potrzeby osobnego wywołania.

### Zapytania o zakres dat {#date-range-queries}

| Metoda                           | Opis                                |
| -------------------------------- | ----------------------------------- |
| `findCreatedAfter(date)`         | Rekordy utworzone po dacie          |
| `findCreatedBefore(date)`        | Rekordy utworzone przed datą        |
| `findCreatedBetween(start, end)` | Rekordy utworzone w zakresie        |
| `findUpdatedAfter(date)`         | Rekordy zaktualizowane po dacie     |

### Ostatnie rekordy {#recent-records}

| Metoda                        | Opis                                       |
| ----------------------------- | ------------------------------------------ |
| `findRecentlyCreated(limit?)` | Ostatnio utworzone (domyślnie: 10)         |
| `findRecentlyUpdated(limit?)` | Ostatnio zaktualizowane (domyślnie: 10)    |

### Operacje wsadowe {#batch-operations}

| Metoda                   | Opis                                          | Zwraca |
| ------------------------ | --------------------------------------------- | ------ |
| `createMany(inputs)`     | Tworzy rekordy z automatycznymi znacznikami czasu | `T[]`  |
| `updateMany(ids, input)` | Aktualizuje rekordy z automatycznymi znacznikami czasu | `T[]`  |
| `touchMany(ids)`         | Aktualizuje wyłącznie znaczniki czasu         | `void` |

### Narzędzia pomocnicze {#utilities}

| Metoda                              | Opis                             | Zwraca                                     |
| ----------------------------------- | -------------------------------- | ------------------------------------------ |
| `touch(id)`                         | Aktualizuje wyłącznie updated_at | `void`                                     |
| `createWithoutTimestamps(input)`    | Tworzy z pominięciem wtyczki     | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Aktualizuje z pominięciem wtyczki | `T`                                        |
| `getTimestampColumns()`             | Pobiera nazwy kolumn             | `{ createdAt: string; updatedAt: string }` |

## Przykłady użycia {#usage-examples}

### Ostatnie rekordy {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Zapytania o zakres dat {#date-range-queries-1}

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

### Touch (śledzenie ostatniej aktywności) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Operacje wsadowe {#batch-operations-1}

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

### Pomijanie znaczników czasu {#bypassing-timestamps}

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

## Zgodność z bazami danych {#database-compatibility}

Wtyczka znaczników czasu obsługuje różnice między bazami danych w sposobie zwracania rekordów po operacjach INSERT:

### Obsługa klauzuli RETURNING {#returning-clause-support}

| Baza danych | Obsługa RETURNING | Zachowanie                                                                |
| ----------- | ----------------- | ------------------------------------------------------------------------- |
| PostgreSQL  | ✅ Pełna obsługa  | Pojedyncze `INSERT ... RETURNING *`                                       |
| SQLite      | ✅ 3.35+          | Pojedyncze `INSERT ... RETURNING *`                                       |
| MySQL       | ❌ Brak obsługi   | Mechanizm zapasowy: wstawienie i pobranie wiersz po wierszu               |
| MSSQL       | ❌ Nieużywana     | Mechanizm zapasowy: wstawienie i pobranie wiersz po wierszu (wtyczka nie używa klauzuli OUTPUT) |

### Jak działa mechanizm zapasowy {#how-the-fallback-works}

W dialektach bez obsługi `RETURNING` (MySQL, MSSQL) metoda `createMany()` przechodzi na wstawianie wierszy **pojedynczo** i pobieranie każdego wstawionego wiersza po kluczu głównym:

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

**Wpływ na wydajność:**
- MySQL/MSSQL: `createMany()` wykonuje 2 zapytania na wiersz (insert + fetch) — 2N zapytań sieciowych dla N wierszy
- PostgreSQL/SQLite: `createMany()` to pojedynczy zbiorczy INSERT z `RETURNING`
- W scenariuszach o dużej przepustowości na MySQL/MSSQL rozważ użycie wartości domyślnych bazy danych dla znaczników czasu

## Schemat bazy danych {#database-schema}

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

## Wydajność {#performance}

Wtyczka znaczników czasu wprowadza minimalny narzut:

| Operacja                       | Narzut                                                      |
| ------------------------------ | ----------------------------------------------------------- |
| create                         | +0.1ms                                                      |
| update                         | +0.1ms                                                      |
| findRecentlyCreated            | +0.2ms                                                      |
| createMany (PostgreSQL/SQLite) | Pojedynczy zbiorczy INSERT z RETURNING                      |
| createMany (MySQL/MSSQL)       | 2 zapytania na wiersz (wstawienie + pobranie po kluczu głównym) |

## Walidacja schematu (opcjonalna) {#schema-validation-optional}

Konfigurację wtyczki można zwalidować za pomocą Zod poprzez podścieżkę `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
Główny pakiet `@kysera/timestamps` działa bez zainstalowanego Zod. Importuj z `/schema` tylko wtedy, gdy potrzebujesz walidacji w czasie wykonywania.
:::

## Dobre praktyki {#best-practices}

### 1. Indeksuj kolumny znaczników czasu {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Używaj do śledzenia aktywności {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Łącz z innymi wtyczkami {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## Zobacz także {#see-also}

- [Dokumentacja API @kysera/timestamps](/pl/docs/api/timestamps)
- [Przewodnik po wtyczce Audit](/pl/docs/plugins/audit)
