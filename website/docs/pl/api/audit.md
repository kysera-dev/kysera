---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Dokumentacja API wtyczki rejestrowania audytu"
slug: "/pl/docs/api/audit"
locale: "pl"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Wtyczka rejestrowania audytu dla Kysera – automatycznie śledź wszystkie zmiany w bazie danych dzięki kompleksowym logom audytu.

## Instalacja {#installation}

```bash
npm install @kysera/audit
```

## Przegląd {#overview}

| Metryka | Wartość |
| --------------------- | --------------------------------------------------------------------------------- |
| **Rozmiar paczki** | ~8 KB (zminifikowany) |
| **Zależności** | @kysera/core |
| **Zależności równorzędne (peer)** | @kysera/executor, kysely >=0.29.0, @kysera/repository (opcjonalnie), zod (opcjonalnie) |

## Eksporty {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| Eksport | Przeznaczenie |
| --- | --- |
| `AuditTimestamp` | Znacznik czasu audytu może być typu Date lub string |

## auditPlugin {#auditplugin}

Tworzy instancję wtyczki rejestrującej audyt.

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Przykłady konfiguracji {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## Metody repozytorium {#repository-methods}

Gdy repozytorium jest rozszerzane przez wtyczkę audytu, dodawane są następujące metody:

### Interfejs AuditRepositoryExtensions {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

Pobiera historię zmian dla konkretnej encji.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parametry:**

- `entityId` - Klucz główny encji
- `options.limit` - Maksymalna liczba wpisów
- `options.offset` - Liczba wpisów do pominięcia

**Zwraca:** Tablicę sparsowanych wpisów dziennika audytu, od najnowszych. Pola `old_values`, `new_values` oraz `metadata` akceptują tekst JSON lub obiekty zdekodowane przez sterownik.

**Przykład:**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

Alias dla `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Pobiera konkretny wpis dziennika audytu.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Parametry:**

- `auditId` - ID wpisu dziennika audytu

**Zwraca:** Wpis dziennika audytu lub null

**Przykład:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Pobiera wszystkie logi audytu dla tabeli z opcjonalnymi filtrami.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Parametry:**

- `filters` - Opcjonalne filtry zapytania

**Zwraca:** Tablicę sparsowanych wpisów dziennika audytu pasujących do filtrów

**Przykład:**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

Pobiera wszystkie zmiany dokonane przez konkretnego użytkownika w tej tabeli.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parametry:**

- `userId` - ID użytkownika, którego zmiany mają zostać pobrane (string)
- `options.limit` - Maksymalna liczba wpisów
- `options.offset` - Liczba wpisów do pominięcia

**Zwraca:** Tablicę sparsowanych wpisów dziennika audytu dla użytkownika

**Przykład:**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

Przywraca encję do poprzedniego stanu na podstawie wpisu dziennika audytu.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Parametry:**

- `auditId` - ID wpisu dziennika audytu, z którego ma nastąpić przywrócenie

**Zwraca:** Przywróconą encję

**Zachowanie według typu operacji:**

- Wpisy `UPDATE` — encja jest aktualizowana z powrotem do wartości `old_values` z wpisu, cofając zmianę. Działa to nawet wtedy, gdy wiersz został usunięty miękko (soft delete) po audytowanej aktualizacji. Przywrócenie przebiega przez audytowaną metodę `update()`, więc zapisywany jest dla niego nowy wpis audytu.
- Wpisy `DELETE` — encja jest odtwarzana na podstawie `old_values` za pomocą audytowanej metody `create()`, co rejestruje nowy wpis INSERT.
- Wpisy `INSERT` — nie mogą zostać przywrócone (encja już istnieje); zgłasza błąd `AuditRestoreError`.

**Zgłaszane błędy:**

- `NotFoundError` — nie istnieje wpis dziennika audytu o podanym ID
- `AuditMissingValuesError` — wpis nie zawiera `old_values` (lub nie można ich sparsować)
- `AuditRestoreError` — wpisy INSERT, brakujący klucz główny w `old_values` lub repozytorium bez wymaganej metody `create`/`update`

Wszystkie trzy klasy błędów są eksportowane z `@kysera/core`.

**Przykład:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Struktura wpisów dziennika audytu.

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

`operation` ma typ zwykłego `string` (nie ma eksportowanego typu `AuditOperation`); wtyczka zapisuje konwencjonalne wartości `'INSERT'`, `'UPDATE'` oraz `'DELETE'`.

## AuditFilters {#auditfilters}

Filtry do odpytywania dzienników audytu.

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

Metody zapytań (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) zwracają `ParsedAuditLogEntry[]`, gdzie `old_values`, `new_values` i `metadata` są obiektami lub `null`, niezależnie od tego, czy sterownik zwrócił tekst JSON, czy zdekodowane obiekty.

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**Uwaga** — `getAuditLog(auditId)` zwraca surowy wiersz. Typ `AuditLogEntry` opisuje domyślne kolumny tekstowe. Sterowniki mogą zwracać obiekty dla natywnych kolumn JSON. Używaj metod historii, aby uzyskać spójne, sparsowane wartości.

### Serializacja typów BigInt i Date {#bigint-and-date-serialization}

`old_values` i `new_values` są przechowywane jako JSON. Wartości, których JSON nie potrafi reprezentować natywnie, są zapisywane w formie otagowanej i w sposób przezroczysty odtwarzane przez `restoreFromAudit()`:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Podczas przywracania otagowane daty wracają jako obiekty `Date`, a otagowane liczby bigint jako wartości `bigint` — zamiast degradować się do ciągów znaków (Date) lub zgłaszać błąd podczas serializacji (BigInt).

## Automatyczne rejestrowanie audytu {#automatic-audit-logging}

Wtyczka automatycznie rejestruje zmiany dla operacji INSERT, UPDATE oraz DELETE:

### Przy operacji INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### Przy operacji UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### Przy operacji DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Jak to działa {#how-it-works}

Wtyczka **nie ma interceptora zapytań** — działa w całości przez punkt rozszerzenia `extendRepository()`. Podczas tworzenia repozytorium wtyczka opakowuje jego metody mutujące (`create`, `update`, `delete`, ich warianty wsadowe oraz metody miękkiego usuwania, jeśli są obecne), tak aby każde wywołanie przechwytywało stare/nowe wartości i zapisywało wpis audytu:

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

Ponieważ wtyczka opakowuje metody repozytorium zamiast przechwytywać zapytania, mutacje wykonywane bezpośrednio przez executor lub warstwę DAL (`executor.updateTable(...)`, surowe zapytania Kysely) **nie** są audytowane — audytowane są wyłącznie metody repozytorium.

## Użycie z kontenerem wtyczek {#usage-with-plugin-container}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

## Wtyczki specyficzne dla bazy danych (przestarzałe) {#database-specific-plugins-deprecated}

:::warning{title="Przestarzałe"}
Od wersji v0.8.7 `auditPlugin()` automatycznie wykrywa dialekt i poprawnie formatuje znaczniki czasu. Używaj `auditPlugin()` dla wszystkich baz danych. `auditPluginPostgreSQL`, `auditPluginMySQL` oraz `auditPluginSQLite` to cienkie aliasy, które po prostu wywołują `auditPlugin()` — nie zawierają własnego zachowania specyficznego dla dialektu.
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## Schemat bazy danych {#database-schema}

:::info{title="Automatyczne tworzenie tabeli"}
Podczas `onInit` wtyczka sprawdza `auditTable` (domyślnie `audit_logs`). Istniejące tabele pozostawia bez zmian. Jeśli tabeli nie ma, tworzy generowany klucz główny typu integer (`GENERATED BY DEFAULT AS IDENTITY` w PostgreSQL, `AUTO_INCREMENT` w MySQL) oraz kolumny `TEXT` dla pól audytu. Nie tworzy żadnych indeksów wtórnych.

W bazie MySQL zainicjalizuj wtyczkę w bazie danych **przed otwarciem transakcji** albo utwórz tabelę w migracji. Instrukcje DDL w MySQL niejawnie zatwierdzają oczekujące zapisy. Inicjalizacja wewnątrz transakcji odmawia utworzenia brakującej tabeli i akceptuje istniejącą.
:::

Użyj jednego z tych opcjonalnych schematów migracji, aby uzyskać natywne kolumny JSON lub indeksy. Wybierz inną nazwę `auditTable`, jeśli Twoja aplikacja ma już inny schemat `audit_logs`.

```sql
-- PostgreSQL
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## Obsługa transakcji {#transaction-support}

Logi audytu są świadome transakcji:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomowe wpisy audytu (v0.9) {#atomic-audit-entries-v09}

Od wersji v0.9 mutacje na **głównym executorze** (poza jakąkolwiek transakcją) są ponownie kierowane przez niejawną transakcję, dzięki czemu mutacja i jej wpis audytu są zatwierdzane lub wycofywane razem. Jeśli repozytorium nie może zostać powiązane z transakcją (np. niestandardowe kształty repozytorium bez `withTransaction`), wtyczka przechodzi do zapisów sekwencyjnych typu best-effort — mutacja jest zatwierdzana jako pierwsza, a wpis audytu zapisywany jest później. Wewnątrz jawnej transakcji oba zapisy po prostu do niej dołączają, a atomowość kontroluje wywołujący.

## Optymalizacja operacji wsadowych {#bulk-operation-optimization}

Wtyczka audytu optymalizuje operacje wsadowe:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## Typy TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Pakiet nie eksportuje typu `AuditRepository` — zamiast tego połącz interfejs `AuditRepositoryExtensions<T>` z typem swojego repozytorium:

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## Dobre praktyki {#best-practices}

### 1. Wyklucz tabelę audytu z audytowania {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Dołączaj kontekst żądania {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent'],
    requestId: request.id
  })
})
```

### 3. Partycjonuj duże tabele audytu {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
```

### 4. Archiwizuj stare logi audytu {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Stosuj indeksy dla częstych zapytań {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Kwestie wydajnościowe {#performance-considerations}

### Zarządzanie pamięcią {#memory-management}

- Stare i nowe wartości są przechwytywane dla każdej operacji
- Użyj `captureOldValues: false`, jeśli nie są potrzebne
- Użyj `captureNewValues: false`, jeśli nie są potrzebne

### Optymalizacja zapytań {#query-optimization}

- Operacje wsadowe używają pojedynczych zapytań dla starych wartości
- Wpisy audytu są wstawiane wsadowo
- Indeksy na `(table_name, entity_id)` są kluczowe

### Przyrost zajętości miejsca {#storage-growth}

- Logi audytu rosną wraz z każdą zmianą
- Zaplanuj archiwizację lub partycjonowanie
- Rozważ polityki TTL dla starych wpisów

## Łączenie z innymi wtyczkami {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### Pokrycie miękkiego usuwania (soft delete) {#soft-delete-coverage}

Gdy obok wtyczki audytu zainstalowana jest wtyczka miękkiego usuwania (soft delete), jej metody również są audytowane:

- `softDelete()` i `restore()` (oraz `softDeleteMany()` / `restoreMany()`) są rejestrowane jako wpisy `UPDATE` — są to przejścia stanu w kolumnie `deleted_at`
- `hardDelete()` i `hardDeleteMany()` są rejestrowane jako wpisy `DELETE`
- Stare wartości są pobierane przez executor z zakresem `includeDeleted`, więc wpisy są kompletne nawet wtedy, gdy docelowy wiersz jest już miękko usunięty (np. `restore()` lub `hardDelete()` niewidocznego wiersza)

## Walidacja schematu (opcjonalna) {#schema-validation-optional}

Wtyczka audytu udostępnia opcjonalne schematy Zod do walidacji konfiguracji. Jest to przydatne w narzędziach CLI, przy parsowaniu plików konfiguracyjnych oraz w walidacji w czasie wykonywania.

:::info{title="Osobny eksport"}
Schematy są eksportowane z `@kysera/audit/schema`, aby zachować Zod jako opcjonalną zależność. Główny eksport `@kysera/audit` działa bez zainstalowanego pakietu Zod.
:::

### AuditOptionsSchema {#auditoptionsschema}

Schemat Zod do walidacji konfiguracji `AuditOptions`.

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Pola schematu {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### Wnioskowanie typów {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## Zobacz także {#see-also}

- [Przewodnik po wtyczce audytu](/pl/docs/plugins/audit)
- [@kysera/repository](/pl/docs/api/repository)
- [@kysera/soft-delete](/pl/docs/api/soft-delete)
