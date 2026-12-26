---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Dokumentacja API wtyczki miękkiego usuwania"
slug: "/pl/docs/api/soft-delete"
locale: "pl"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Wtyczka miękkiego usuwania (soft delete) dla Kysera — oznaczaj rekordy jako usunięte bez trwałego usuwania ich z bazy danych.

## Instalacja {#installation}

```bash
npm install @kysera/soft-delete
```

## Przegląd {#overview}

| Metryka                   | Wartość                                            |
| ------------------------- | -------------------------------------------------- |
| **Rozmiar pakietu**       | ~4 KB (zminifikowany)                              |
| **Zależności**            | @kysera/core                                       |
| **Zależności peer**       | @kysera/executor, kysely >=0.29.0, zod (opcjonalnie) |

## Eksporty {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Osobny eksport"}
`SoftDeleteOptionsSchema` oraz `SoftDeleteOptionsSchemaType` **nie** są eksportowane z głównego punktu wejścia pakietu. Importuj je z `@kysera/soft-delete/schema` — dzięki temu Zod pozostaje zależnością opcjonalną.
:::

## Architektura {#architecture}

Wtyczka soft-delete wykorzystuje **Unified Execution Layer** (`@kysera/executor`), aby działać zarówno ze wzorcem **Repository**, jak i **DAL**:

- **Interfejs wtyczki**: Implementuje standardowy interfejs `Plugin` z `@kysera/executor`
- **Przechwytywanie zapytań**: Wykorzystuje hook `interceptQuery()` do odfiltrowywania rekordów usuniętych miękko z zapytań SELECT oraz zawężania zakresu wierszy w instrukcjach UPDATE/DELETE
- **Rozszerzenia repozytorium**: Wykorzystuje hook `extendRepository()` do dodawania metod miękkiego usuwania do repozytoriów
- **Wyłączenie o zawężonym zakresie**: Wykorzystuje kanał `withPluginMetadata()` z executora, gdy zapytanie musi widzieć wiersze usunięte miękko, pozostawiając wszystkie pozostałe wtyczki aktywne

### Jak to działa {#how-it-works}

1. Executor opakowuje Kysely w Proxy, które przechwytuje wywołania `.selectFrom()`, `.updateTable()` oraz `.deleteFrom()`
2. Podczas budowania zapytania wywoływany jest hook `interceptQuery()` wtyczki
3. Wtyczka dodaje `WHERE deleted_at IS NULL` do konstruktora zapytań — filtrując wyniki SELECT i zawężając zakres wierszy dla UPDATE/DELETE
4. Przefiltrowane zapytanie jest wykonywane
5. Działa to automatycznie **zarówno we wzorcu Repository, jak i DAL**

## softDeletePlugin {#softdeleteplugin}

Tworzy instancję wtyczki miękkiego usuwania.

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

### Przykłady konfiguracji {#configuration-examples}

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

## Wzorzec Repository {#repository-pattern}

W połączeniu z `@kysera/repository` wtyczka rozszerza repozytoria o dodatkowe metody.

### Konfiguracja z Repository {#setup-with-repository}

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

### Interfejs SoftDeleteMethods {#softdeletemethods-interface}

Repozytoria są rozszerzane o następujące metody:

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

Miękko usuwa rekord, ustawiając znacznik czasu `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Parametry:**

- `id` - Klucz główny rekordu

**Zwraca:** Rekord usunięty miękko z ustawioną wartością `deleted_at`

**Rzuca:** `NotFoundError`, jeśli rekord nie istnieje

**Przykład:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Przywraca rekord usunięty miękko poprzez wyczyszczenie znacznika czasu `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Parametry:**

- `id` - Klucz główny rekordu

**Zwraca:** Przywrócony rekord z `deleted_at` ustawionym na null

**Rzuca:**

- `NotFoundError`, jeśli rekord nie istnieje
- `RecordNotDeletedError`, jeśli rekord istnieje, ale nie jest usunięty miękko
- `SoftDeleteError`, jeśli rekord zniknie w trakcie przywracania (warunek wyścigu)

Wszystkie trzy klasy błędów są eksportowane z `@kysera/core`.

**Przykład:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Trwale usuwa rekord z bazy danych (omija miękkie usuwanie).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Parametry:**

- `id` - Klucz główny rekordu

**Przykład:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Wyszukuje rekord po ID, uwzględniając rekordy usunięte miękko.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Parametry:**

- `id` - Klucz główny rekordu

**Zwraca:** Rekord lub `null`, jeśli nie znaleziono

**Przykład:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Wyszukuje wszystkie rekordy, w tym te usunięte miękko.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Zwraca:** Tablica wszystkich rekordów, w tym usuniętych miękko

**Przykład:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Wyszukuje wyłącznie rekordy usunięte miękko.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Zwraca:** Tablica zawierająca wyłącznie rekordy usunięte miękko

**Przykład:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Miękko usuwa wiele rekordów w jednym zapytaniu (operacja wsadowa).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Parametry:**

- `ids` - Tablica kluczy głównych

**Zwraca:** Tablica rekordów usuniętych miękko

**Uwaga:** Jeśli część identyfikatorów nie zostanie znaleziona, rejestrowane jest ostrzeżenie i zwracane są częściowe wyniki. Operacja nie rzuca wyjątku dla brakujących rekordów — wywołujący może sprawdzić długość zwróconej tablicy, aby wykryć brakujące rekordy.

**Przykład:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Przywraca wiele rekordów usuniętych miękko w jednym zapytaniu (operacja wsadowa).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Parametry:**

- `ids` - Tablica kluczy głównych

**Zwraca:** Tablica przywróconych rekordów

**Przykład:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Trwale usuwa wiele rekordów w jednym zapytaniu (operacja wsadowa).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Parametry:**

- `ids` - Tablica kluczy głównych

**Przykład:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Wzorzec DAL {#dal-pattern}

Wtyczka współpracuje bezproblemowo z `@kysera/dal` poprzez ujednoliconą warstwę executora.

### Konfiguracja z DAL {#setup-with-dal}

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

### Obsługa transakcji (DAL) {#transaction-support-dal}

Wtyczki są automatycznie propagowane do transakcji:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Omijanie filtrów (DAL) {#bypassing-filters-dal}

Aby uwzględnić wiersze usunięte miękko w zapytaniach DAL, utwórz executora z zakresem metadanych
za pomocą `withPluginMetadata()` — wyłączany jest wtedy tylko filtr soft-delete, a
każda inna wtyczka (RLS, znaczniki czasu, ...) pozostaje aktywna:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Unikaj getRawDb() w tym celu"}
`getRawDb()` omija **wszystkie** interceptory wtyczek, nie tylko soft-delete. Gdy
zainstalowana jest wtyczka RLS, usuwa również filtrowanie po najemcy — co prowadzi do wycieku danych między najemcami. Do wyłączeń o zawężonym zakresie używaj `withPluginMetadata()`.
:::

## Wzorzec CQRS-lite {#cqrs-lite-pattern}

Połącz Repository (zapisy) oraz DAL (odczyty) ze wspólnymi wtyczkami:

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

## Automatyczne filtrowanie zapytań {#automatic-query-filtering}

Wtyczka automatycznie odfiltrowuje rekordy usunięte miękko z zapytań SELECT:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Implementacja przechwytywania zapytań {#query-interception-implementation}

Wtyczka używa `interceptQuery()` z interfejsu Plugin pakietu `@kysera/executor`:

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

**Jak to działa:**

1. `createExecutor` opakowuje Kysely w Proxy
2. Po wywołaniu `.selectFrom()`, `.updateTable()` lub `.deleteFrom()` uruchamiany jest hook `interceptQuery()` wtyczki
3. Do konstruktora zapytań stosowany jest filtr `WHERE deleted_at IS NULL` — filtrujący wyniki SELECT i zawężający zakres wierszy dla UPDATE/DELETE
4. Zmodyfikowane zapytanie jest wykonywane
5. Działa automatycznie **zarówno we wzorcu Repository, jak i DAL**

## Wzorzec nadpisywania metod {#method-override-pattern}

**WAŻNE**: Samo miękkie usuwanie wykorzystuje wzorzec **Method Override** — operacja `DELETE` nigdy nie jest po cichu konwertowana:

- ✅ **Zapytania SELECT** są automatycznie filtrowane, aby wykluczyć rekordy usunięte miękko
- ✅ **Instrukcje UPDATE/DELETE** są zawężane przez `deleted_at IS NULL` (wiersze usunięte miękko są nietykalne)
- ❌ **Operacje DELETE** NIE są automatycznie konwertowane na miękkie usuwanie
- ✅ Używaj jawnie metody `softDelete()` zamiast `delete()`
- ✅ Używaj metody `hardDelete()`, aby ominąć miękkie usuwanie i wykonać prawdziwe DELETE

Takie rozwiązanie jest celowe dla zachowania prostoty i jawności.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Obsługa transakcji {#transaction-support}

Operacje miękkiego usuwania respektują właściwości ACID i działają poprawnie z transakcjami.

### Transakcje we wzorcu Repository {#repository-pattern-transactions}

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

### Transakcje we wzorcu DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Wzorzec kaskadowego miękkiego usuwania {#cascade-soft-delete-pattern}

Dla powiązanych encji zaimplementuj kaskadowe miękkie usuwanie ręcznie:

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

## withPluginMetadata() - wyłączenie o zawężonym zakresie {#withpluginmetadata---scoped-opt-out}

Metody rozszerzeń, które muszą sięgać do wierszy usuniętych miękko (`restore()`,
`findAllWithDeleted()`, `findDeleted()`, ...), tworzą executora z zakresem metadanych
za pomocą `withPluginMetadata()` z `@kysera/executor`. Na te metadane reaguje wyłącznie filtr soft-delete;
każda inna wtyczka pozostaje aktywna:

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

:::warning{title="Dlaczego nie getRawDb()?"}
Poprzednia ścieżka ucieczki przez `getRawDb()` omijała **wszystkie** wtyczki — w połączeniu z RLS
`findAllWithDeleted()` powodowało wyciek wierszy innych najemców. `getRawDb()` pozostaje
dostępne dla mechanizmów wewnętrznych faktycznie pozbawionych wtyczek, ale do wyłączeń o zawężonym zakresie należy używać `withPluginMetadata()`.
:::

## Schemat bazy danych {#database-schema}

Upewnij się, że Twoje tabele mają kolumnę `deleted_at`:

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

## Typy TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

Drugi parametr to Twój bazowy typ repozytorium — wynik łączy jego metody z `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Typ schematu bazy danych {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Typ wtyczki {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Kwestie wydajnościowe {#performance-considerations}

### Operacje wsadowe {#batch-operations}

Operacje wsadowe wykorzystują wydajne pojedyncze zapytania:

| Rekordy | Czas w pętli | Czas wsadowy | Przyspieszenie |
| ------- | ------------ | ------------ | -------------- |
| 10      | 200ms        | 15ms         | 13x            |
| 100     | 2000ms       | 20ms         | 100x           |
| 1000    | 20000ms      | 50ms         | 400x           |

### Indeks częściowy (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Wydajność zapytań {#query-performance}

Filtr soft-delete wprowadza minimalny narzut:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Dobre praktyki {#best-practices}

### 1. Używaj kolumny deleted_at dopuszczającej null {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Obsługuj usuwanie kaskadowe {#2-handle-cascade-delete}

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

### 3. Czyść stare rekordy {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Łącz z innymi wtyczkami {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Używaj jawnych metod {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Obsługa błędów {#error-handling}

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

## Kompletne przykłady {#complete-examples}

### Przykład wzorca Repository {#repository-pattern-example}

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

### Przykład wzorca DAL {#dal-pattern-example}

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

### Przykład CQRS-lite {#cqrs-lite-example}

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

## Zobacz także {#see-also}

- [Przewodnik po wtyczce Soft Delete](/pl/docs/plugins/soft-delete)
- [@kysera/executor](/pl/docs/api/executor) - Unified Execution Layer
- [@kysera/repository](/pl/docs/api/repository) - Wzorzec Repository
- [@kysera/dal](/pl/docs/api/dal) - Data Access Layer
- [@kysera/audit](/pl/docs/api/audit) - Rejestrowanie audytu
