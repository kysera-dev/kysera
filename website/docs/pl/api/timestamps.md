---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Dokumentacja API wtyczki automatycznych znaczników czasu"
slug: "/pl/docs/api/timestamps"
locale: "pl"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Wtyczka do automatycznego zarządzania znacznikami czasu dla Kysera — automatycznie zarządza znacznikami czasu `created_at` i `updated_at` w Twoich encjach.

## Instalacja {#installation}

```bash
npm install @kysera/timestamps
```

## Przegląd {#overview}

| Metryka | Wartość |
| ------- | ------- |
| **Rozmiar pakietu** | ~4 KB (zminifikowany) |
| **Zależności** | @kysera/core |
| **Zależności równorzędne (Peer Dependencies)** | @kysera/executor, kysely >=0.29.0, @kysera/repository (opcjonalnie), zod (opcjonalnie) |

## Eksporty {#exports}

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

Tworzy instancję wtyczki znaczników czasu.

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

### Przykłady konfiguracji {#configuration-examples}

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

## Metody repozytorium {#repository-methods}

Gdy repozytorium zostanie rozszerzone o wtyczkę znaczników czasu, dodawane są następujące metody:

### Interfejs TimestampMethods {#timestampmethods-interface}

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

### Zapytania o zakres dat {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Wyszukuje rekordy utworzone po określonej dacie.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Parametry:**

- `date` — obiekt Date lub ciąg znaków ISO

**Przykład:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Wyszukuje rekordy utworzone przed określoną datą.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Przykład:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Wyszukuje rekordy utworzone w określonym zakresie dat.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Przykład:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Wyszukuje rekordy zaktualizowane po określonej dacie.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Przykład:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Ostatnie rekordy {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Pobiera ostatnio utworzone rekordy.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Parametry:**

- `limit` — maksymalna liczba rekordów (domyślnie: 10)

**Przykład:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Pobiera ostatnio zaktualizowane rekordy.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Przykład:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Operacje wsadowe {#batch-operations}

:::info{title="Metody bulkCreate / bulkUpdate również są opakowane"}
Gdy bazowe repozytorium udostępnia metody `bulkCreate()` i `bulkUpdate()`, wtyczka nadpisuje również je — zapisy wsadowe otrzymują takie same znaczniki czasu jak operacje na pojedynczych wierszach, bez konieczności dodatkowego wywołania.
:::

#### createMany {#createmany}

Tworzy wiele rekordów z automatycznymi znacznikami czasu.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Przykład:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Aktualizuje wiele rekordów z automatycznym ustawieniem updated_at. Używa skonfigurowanej kolumny `primaryKeyColumn` w klauzuli WHERE.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Zwraca:** Tablicę zaktualizowanych rekordów.

**Przykład:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Aktualizuje wyłącznie znaczniki czasu dla wielu rekordów. Używa skonfigurowanej kolumny `primaryKeyColumn` w klauzuli WHERE.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Przykład:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Narzędzia pomocnicze {#utilities}

#### touch {#touch}

Aktualizuje wyłącznie znacznik czasu `updated_at` dla rekordu. Używa skonfigurowanej kolumny `primaryKeyColumn` w klauzuli WHERE.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Parametry:**

- `id` — klucz główny rekordu (numeryczny)

**Zwraca:** void (aktualizuje rekord w miejscu)

**Przykład:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Tworzy rekord z pominięciem automatycznego ustawiania znaczników czasu.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Przykład:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Aktualizuje rekord bez zmiany `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Przykład:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Pobiera skonfigurowane nazwy kolumn.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Przykład:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Automatyczne ustawianie znaczników czasu {#automatic-timestamp-setting}

### Przy tworzeniu {#on-create}

Wtyczka automatycznie ustawia `created_at` podczas wstawiania rekordów:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Przy aktualizacji {#on-update}

Wtyczka automatycznie ustawia `updated_at` podczas aktualizowania rekordów:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Jak to działa {#how-it-works}

Wtyczka nie posiada **żadnego interceptora zapytań** — działa w całości poprzez hook `extendRepository()`. Podczas tworzenia repozytorium wtyczka nadpisuje jego metody zapisu tak, aby znaczniki czasu były wstrzykiwane do danych wejściowych przed uruchomieniem oryginalnej metody:

- `create()`, `createMany()` oraz `bulkCreate()` ustawiają `created_at` (oraz `updated_at`, gdy `setUpdatedAtOnInsert` ma wartość true)
- `update()`, `updateMany()` oraz `bulkUpdate()` ustawiają `updated_at`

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

Ponieważ wtyczka opakowuje metody repozytorium zamiast przechwytywać zapytania, zapisy wykonywane bezpośrednio przez executor lub DAL (`executor.insertInto(...)`, surowe zapytania Kysely) **nie** otrzymują znaczników czasu — dotyczy to wyłącznie metod repozytorium.

## Użycie z kontenerem wtyczek {#usage-with-plugin-container}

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

## Typy TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Typ schematu bazy danych {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Wydajność {#performance}

Wtyczka znaczników czasu dodaje minimalny narzut:

| Operacja | Narzut |
| -------- | ------ |
| create | +0.1ms |
| update | +0.1ms |
| findRecentlyCreated | +0.2ms |
| createMany | Pojedynczy wsadowy INSERT w PostgreSQL/SQLite; tryb awaryjny wiersz po wierszu w MySQL/MSSQL |

`createMany()` wykonuje jedno wsadowe zapytanie `INSERT ... RETURNING` w PostgreSQL i SQLite. MySQL oraz MSSQL nie obsługują `RETURNING`, dlatego wtyczka przełącza się na wstawianie wiersz po wierszu i pobieranie każdego rekordu z powrotem po kluczu głównym — są to dwa zapytania na rekord, więc koszt rośnie liniowo wraz z liczbą rekordów.

## Obsługa kolumny klucza głównego {#primary-key-column-support}

Opcja `primaryKeyColumn` jest używana przez wszystkie metody bazujące na identyfikatorze:

| Metoda | Uwzględnia `primaryKeyColumn`? |
| ------ | ------------------------------ |
| `create()` | Nie dotyczy |
| `update()` | Nie dotyczy |
| `touch(id)` | ✅ Tak |
| `updateMany(ids)` | ✅ Tak |
| `touchMany(ids)` | ✅ Tak |
| `createMany()` | ✅ Tak (dla trybu awaryjnego MySQL) |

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

### 4. Wykluczaj tabele systemowe {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Walidacja schematu (opcjonalnie) {#schema-validation-optional}

Wtyczka znaczników czasu udostępnia opcjonalne schematy Zod do walidacji konfiguracji. Jest to przydatne w narzędziach CLI, podczas parsowania plików konfiguracyjnych oraz przy walidacji w czasie wykonywania.

:::info{title="Osobny eksport"}
Schematy są eksportowane z `@kysera/timestamps/schema`, aby Zod pozostał opcjonalną zależnością. Główny eksport `@kysera/timestamps` działa bez zainstalowanego pakietu Zod.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Schemat Zod do walidacji konfiguracji `TimestampsOptions`.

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

### Pola schematu {#schema-fields}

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

### Wnioskowanie typów {#type-inference}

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

## Zobacz także {#see-also}

- [Przewodnik po wtyczce Timestamps](/pl/docs/plugins/timestamps)
- [@kysera/repository](/pl/docs/api/repository)
- [@kysera/soft-delete](/pl/docs/api/soft-delete)
