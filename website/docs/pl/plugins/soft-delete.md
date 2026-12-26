---
title: "Miękkie usuwanie"
description: "Wtyczka miękkiego usuwania dla Kysera"
slug: "/pl/docs/plugins/soft-delete"
locale: "pl"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Wtyczka miękkiego usuwania {#soft-delete-plugin}

Oznaczaj rekordy jako usunięte bez trwałego usuwania ich z bazy danych. Filtrowanie miękkiego usuwania działa automatycznie zarówno we wzorcu **Repository**, jak i **DAL** za pośrednictwem ujednoliconej warstwy `@kysera/executor`.

## Instalacja {#installation}

```bash
npm install @kysera/soft-delete
```

## Szybki start {#quick-start}

### Wzorzec Repository {#repository-pattern}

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

### Wzorzec DAL {#dal-pattern}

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

## Konfiguracja {#configuration}

Wszystkie opcje są opcjonalne i mają rozsądne wartości domyślne:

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

### Przykłady konfiguracji {#configuration-examples}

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

## Rozszerzenia repozytoriów {#repository-extensions}

Wtyczka dodaje następujące metody do repozytoriów utworzonych za pomocą `@kysera/repository`:

### Operacje na pojedynczym rekordzie {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Metoda                | Opis                                     | Zwraca              | Wyjątki                                 |
| --------------------- | ---------------------------------------- | ------------------- | --------------------------------------- |
| `softDelete(id)`      | Ustawia deleted_at na bieżący czas (znacznik czasu generowany po stronie klienta, sformatowany pod kątem dialektu — nie SQL-owe `CURRENT_TIMESTAMP`) | Miękko usunięty rekord | `NotFoundError`, jeśli rekord nie istnieje |
| `restore(id)`         | Ustawia deleted_at na NULL               | Przywrócony rekord  | `NotFoundError`, jeśli nie znaleziono, `RecordNotDeletedError`, jeśli nie był usunięty |
| `hardDelete(id)`      | Trwale usuwa rekord (rzeczywiste DELETE) | void                | Nie dotyczy                             |
| `findWithDeleted(id)` | Wyszukuje po ID, uwzględniając rekordy miękko usunięte | Rekord lub null | Nie dotyczy                             |

### Operacje wsadowe {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Metoda                | Opis                                 | Zwraca                        | Wyjątki                                     |
| --------------------- | ------------------------------------ | ----------------------------- | ------------------------------------------- |
| `softDeleteMany(ids)` | Miękko usuwa wiele rekordów          | Tablica miękko usuniętych rekordów | Ostrzega, jeśli nie znaleziono części rekordów (zwraca częściowe wyniki) |
| `restoreMany(ids)`    | Przywraca wiele rekordów             | Tablica przywróconych rekordów | Nie dotyczy                                 |
| `hardDeleteMany(ids)` | Trwale usuwa wiele rekordów          | void                          | Nie dotyczy                                 |

### Metody zapytań {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Metoda                 | Opis                                              | Zwraca                       |
| ---------------------- | ------------------------------------------------- | ---------------------------- |
| `findAll()`            | Zwraca tylko aktywne rekordy (automatyczne filtrowanie) | Tablica nieusuniętych rekordów |
| `findById(id)`         | Zwraca rekord tylko wtedy, gdy nie został usunięty (automatyczne filtrowanie) | Rekord lub null |
| `findAllWithDeleted()` | Zwraca wszystkie rekordy, w tym miękko usunięte   | Tablica wszystkich rekordów  |
| `findDeleted()`        | Zwraca tylko miękko usunięte rekordy              | Tablica usuniętych rekordów  |

## Automatyczne filtrowanie zapytań {#automatic-query-filtering}

Zapytania SELECT automatycznie wykluczają miękko usunięte rekordy zarówno we wzorcu Repository, jak i DAL:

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

### Jak to działa {#how-it-works}

Wtyczka korzysta z przechwytywania zapytań z `@kysera/executor`:

1. `createORM` lub `createExecutor` opakowuje Kysely w executor świadomy wtyczek
2. Executor przechwytuje wywołania `.selectFrom()`, `.updateTable()` i `.deleteFrom()` za pomocą Proxy
3. Podczas budowania zapytania dla każdej wtyczki wywoływana jest funkcja `interceptQuery()`
4. Wtyczka miękkiego usuwania dodaje `WHERE deleted_at IS NULL` do konstruktora zapytań — filtrując wyniki SELECT oraz zawężając zakres wierszy w UPDATE/DELETE
5. Przefiltrowane zapytanie zostaje wykonane

**To działa automatycznie zarówno we wzorcu Repository, jak i DAL.**

Odwołania z aliasami są obsługiwane poprawnie: dla `selectFrom('users as u')`
wtyczka otrzymuje nazwę bazową `users` (dzięki czemu listy dozwolonych/wykluczonych tabel
`tables`/`excludeTables` nadal pasują) i kwalifikuje filtr aliasem
(`WHERE u.deleted_at IS NULL`). Tablicowa forma złączenia krzyżowego
(`selectFrom(['users as u', 'posts'])`) stosuje filtr raz dla każdego pasującego
wpisu tabeli.

Obsługiwane są również wspólne wyrażenia tablicowe (CTE): executor rejestruje
nazwy ciągów znaków przekazane do `with()` / `withRecursive()`, więc nazwa CTE
nigdy nie jest mylona z tabelą z miękkim usuwaniem — `selectFrom('active_users')`
na CTE nie otrzymuje filtra. Samo *ciało* CTE nadal jest budowane przez executor
i jest filtrowane normalnie.

### Zachowanie filtrowania {#filtering-behavior}

| Typ zapytania | Filtrowane? | Uwagi                                |
| ------------- | ----------- | ------------------------------------ |
| SELECT        | ✅ Tak      | Automatyczne `WHERE deleted_at IS NULL` |
| INSERT        | ❌ Nie      | Wstawianie nie podlega filtrowaniu   |
| UPDATE        | ✅ Tak      | Zawężone o `deleted_at IS NULL` — miękko usunięte wiersze są nienaruszalne |
| DELETE        | ✅ Tak      | Zawężone o `deleted_at IS NULL`; nie jest konwertowane na miękkie usuwanie — użyj `softDelete()` |

**Ważne**: Instrukcje DELETE są zawężane do aktywnych wierszy, ale NIE są automatycznie konwertowane na miękkie usunięcia. Jest to celowe rozwiązanie zapewniające prostotę i jednoznaczność. Aby wykonać miękkie usunięcie, użyj metody `softDelete()`.

## Przykłady użycia {#usage-examples}

### Przykłady dla wzorca Repository {#repository-pattern-examples}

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

### Przykłady dla wzorca DAL {#dal-pattern-examples}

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

### Wzorzec łączony (CQRS-lite) {#combined-pattern-cqrs-lite}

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

## Schemat bazy danych {#database-schema}

Upewnij się, że tabele zawierają kolumnę deleted_at:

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

## Obsługa transakcji {#transaction-support}

Powiąż repozytoria z transakcją za pomocą `withTransaction(trx)` przed wprowadzeniem zmian. Samo wywołanie `orm.createRepository` nadal wiąże repozytorium z zewnętrznym executorem.

### Wzorzec Repository {#repository-pattern-1}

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

### Wzorzec DAL {#dal-pattern-1}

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

### Kaskadowe miękkie usuwanie {#cascade-soft-delete}

W przypadku powiązanych encji zaimplementuj kaskadowe miękkie usuwanie ręcznie:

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

**Wtyczki są automatycznie propagowane do transakcji**, dzięki czemu filtrowanie miękkiego usuwania działa poprawnie w obu wzorcach.

## Nadpisywanie na poziomie pojedynczego zapytania {#per-query-override}

Możesz wyłączyć filtr miękkiego usuwania dla wybranych zapytań bez wyłączania
innych wtyczek, tworząc executor o zakresie ograniczonym metadanymi.

### Użycie withPluginMetadata (zalecane) {#using-withpluginmetadata-recommended}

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

Kanał metadanych ma ograniczony zakres: reagują na niego tylko te wtyczki,
które jawnie odczytują dany klucz. Wtyczka miękkiego usuwania pomija swój filtr,
gdy `metadata.includeDeleted === true`; wtyczki bezpieczeństwa, takie jak RLS,
celowo ignorują ten kanał, więc wyłączenie filtra nie może rozszerzyć widoczności
danych między najemcami.

### Dlaczego nie getRawDb? {#why-not-getrawdb}

`getRawDb()` zwraca surową instancję Kysely i omija **wszystkie** mechanizmy
przechwytujące wtyczek — nie tylko miękkie usuwanie. Gdy zainstalowana jest wtyczka
RLS, zamienia to nieszkodliwe zapytanie typu „uwzględnij usunięte wiersze” w wyciek
danych między najemcami. Zarezerwuj `getRawDb()` dla mechanizmów wewnętrznych
faktycznie pozbawionych wtyczek, a do selektywnego wyłączania używaj `withPluginMetadata`.

## Dobre praktyki {#best-practices}

### 1. Projektowanie schematu {#1-schema-design}

Zawsze używaj kolumn `deleted_at` dopuszczających wartość NULL:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Indeksy bazodanowe {#2-database-indexes}

Twórz indeksy częściowe dla aktywnych rekordów (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Dla MySQL i SQLite używaj zwykłych indeksów:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Okresowe czyszczenie {#3-periodic-cleanup}

Trwale usuwaj stare, miękko usunięte rekordy, aby zapobiec rozrostowi tabel:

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

### 4. Operacje kaskadowe {#4-cascade-operations}

Implementuj kaskadowe miękkie usuwanie dla powiązanych encji:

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

### 5. Ograniczenia unikalności {#5-unique-constraints}

Aby wymusić jeden aktywny wiersz na adres e-mail, usuń wszelkie bezwarunkowe ograniczenia unikalności na `email` w ramach zweryfikowanej migracji. `UNIQUE (email, deleted_at)` zezwala na wiele aktywnych wierszy, ponieważ `deleted_at` dopuszcza wartość NULL. Przed przywróceniem usuniętego rekordu obsłuż potencjalny konflikt z nowszym aktywnym wierszem.

PostgreSQL i SQLite obsługują częściowy indeks unikalny.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

W przypadku MySQL zindeksuj generowaną wartość, która ma wartość `NULL` wyłącznie dla usuniętych wierszy. Dopasuj długość i sortowanie (collation) źródłowej kolumny email. Poniższy przykład zakłada, że aktywne wiersze mają niepusty adres e-mail.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Walidacja schematu (opcjonalnie) {#schema-validation-optional}

Wtyczka miękkiego usuwania opcjonalnie obsługuje walidację konfiguracji za pomocą schematu Zod:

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
Główny pakiet `@kysera/soft-delete` działa bez zainstalowanego Zod. Importuj z `/schema` tylko wtedy, gdy potrzebujesz walidacji w czasie wykonywania.
:::

## Architektura {#architecture}

Wtyczka miękkiego usuwania wykorzystuje ujednoliconą warstwę `@kysera/executor`:

### Interfejs wtyczki {#plugin-interface}

Wtyczka implementuje standardowy interfejs `Plugin` z `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Jak to działa {#how-it-works-1}

1. **Przechwytywanie zapytań**: Hook `interceptQuery()` dodaje `WHERE deleted_at IS NULL` do zapytań SELECT oraz zawęża zakres wierszy dla instrukcji UPDATE/DELETE
2. **Rozszerzenia repozytoriów**: Hook `extendRepository()` dodaje metody miękkiego usuwania (softDelete, restore itp.)
3. **Selektywne wyłączanie**: Metody rozszerzeń, które muszą mieć dostęp do miękko usuniętych wierszy (`restore()`, `findDeleted()`, ...), wewnętrznie używają kanału `withPluginMetadata`, zamiast omijać wszystkie wtyczki
4. **Wsparcie między wzorcami**: Działa zarówno ze wzorcem Repository, jak i DAL

Sonda istnienia w `restore()` dodatkowo korzysta z pamięci podręcznej wierszy dla pojedynczej operacji w `@kysera/core` (v0.10+): gdy wtyczka audytu opakowuje to samo wywołanie, jej pobranie starych wartości ma identyczną widoczność, a sonda ponownie wykorzystuje ten sam SELECT zamiast wysyłać drugie zapytanie. Zachowanie pozostaje niezmienione, gdy wtyczka działa samodzielnie.

W PostgreSQL i SQLite `softDelete()` łączy odczyt po aktualizacji w jedną instrukcję `UPDATE ... RETURNING` (v0.10+); MySQL i MSSQL zachowują dwuetapową ścieżkę UPDATE + SELECT. Wyniki i błędy są identyczne we wszystkich dialektach.

### Wzorzec nadpisywania metod {#method-override-pattern}

**WAŻNE**: Samo miękkie usuwanie wykorzystuje wzorzec **nadpisywania metod** — instrukcja `DELETE` nigdy nie jest po cichu konwertowana:

| Operacja               | Zachowanie                                          |
| ---------------------- | --------------------------------------------------- |
| ✅ Zapytania SELECT    | Automatycznie filtrowane (`WHERE deleted_at IS NULL`) |
| ✅ Instrukcje UPDATE   | Zawężone o `deleted_at IS NULL` — miękko usunięte wiersze są nienaruszalne |
| ✅ Instrukcje DELETE   | Zawężone o `deleted_at IS NULL`; NIE są konwertowane na miękkie usunięcia |
| ✅ Metody repozytorium | Rozszerzone o `softDelete()`, `restore()` itp.      |
| ✅ Trwałe usuwanie     | Użyj metody `hardDelete()` do rzeczywistego DELETE  |

**Ten projekt jest zamierzony ze względu na prostotę i jednoznaczność.** Użytkownicy muszą jawnie wywołać `softDelete()` zamiast `delete()`, aby wykonać miękkie usunięcie.

### Charakterystyka wydajnościowa {#performance-characteristics}

- **Narzut SELECT**: Minimalny (dodaje jedną klauzulę WHERE)
- **Operacje wsadowe**: Pojedyncze zapytanie dla wielu rekordów
- **Obsługa indeksów**: Zalecane indeksy częściowe (PostgreSQL)
- **Obsługa transakcji**: Pełna zgodność z ACID
## Zobacz także {#see-also}

- [Przegląd pluginów](/pl/docs/plugins/overview)
- [Przewodnik tworzenia pluginów](/pl/docs/plugins/authoring-guide)
- [Dokumentacja API @kysera/soft-delete](/pl/docs/api/soft-delete)
- [Dokumentacja API @kysera/executor](/pl/docs/api/executor)
- [Dokumentacja API @kysera/dal](/pl/docs/api/dal)
