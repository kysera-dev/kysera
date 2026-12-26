---
title: "Audyt"
description: "Wtyczka rejestrowania audytu dla Kysera"
slug: "/pl/docs/plugins/audit"
locale: "pl"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Wtyczka audytu {#audit-plugin}

Automatycznie śledź zmiany w bazie danych dzięki kompleksowemu rejestrowaniu audytu. Jest to **wtyczka na poziomie repozytorium**: działa poprzez opakowanie metod mutujących repozytorium za pomocą `extendRepository()` i nie posiada interceptora zapytań — audytowane są wyłącznie mutacje wykonywane przez repozytoria.

## Instalacja {#installation}

```bash
npm install @kysera/audit
```

## Podstawowe użycie {#basic-usage}

### Ze wzorcem repozytorium {#with-repository-pattern}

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

### Bezpośrednie zapisy przez executor NIE są audytowane {#direct-executor-writes-are-not-audited}

Wtyczka nie ma hooka `interceptQuery` — audytowanie odbywa się wyłącznie w wrapperach metod repozytorium. Zapis wykonany bezpośrednio na executorze (lub z poziomu mutacji DAL) wykonuje się normalnie, ale nie tworzy **żadnego wpisu w dzienniku audytu**. Dzieje się to po cichu: nic nie kończy się błędem, po prostu wiersz nigdy nie pojawia się w ścieżce audytu.

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
Jeśli zależy Ci na kompletnej ścieżce audytu, kieruj **każdą mutację** przez repozytorium, a bezpośredniego użycia executora/DAL używaj wyłącznie do odczytów.
:::

## Konfiguracja {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### Przykłady konfiguracji {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## Struktura dziennika audytu {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## Dodane metody {#added-methods}

| Metoda                                | Opis                                                         | Zwraca                   |
| ------------------------------------- | ------------------------------------------------------------ | ------------------------ |
| `getAuditHistory(entityId, options?)` | Pobierz historię zmian dla encji                             | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias dla getAuditHistory                                    | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Pobierz konkretny wpis dziennika audytu (surowy)             | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Odpytaj dzienniki audytu w całej tabeli z filtrami           | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Zmiany dokonane przez użytkownika w tabeli tego repozytorium | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Przywróć encję do poprzedniego stanu                         | `T`                      |

:::info{title="Przetworzone vs surowe"}
Metody historii zwracają `ParsedAuditLogEntry[]`. Akceptują zarówno tekst JSON, jak i obiekty zdekodowane przez sterownik bazy danych. `restoreFromAudit()` odtwarza otagowane daty i wielkie liczby całkowite w obu formatach. `getAuditLog()` zwraca surowy wiersz, z ciągami znaków dla domyślnych kolumn tekstowych lub wartościami specyficznymi dla sterownika w przypadku natywnych kolumn JSON.
:::

## Odpytywanie dzienników audytu {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### Zapytania w skali całej tabeli {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### Śledzenie aktywności użytkowników {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### Typy filtrów {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## Przywracanie z audytu {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

To, co się stanie, zależy od operacji zapisanej we wpisie audytu:

| Operacja we wpisie | Zachowanie przy przywracaniu                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UPDATE`           | Przywraca encję do `old_values` poprzez audytowaną aktualizację. Działa nawet wtedy, gdy wiersz został miękko usunięty po audytowanej zmianie — aktualizacja jest przekierowywana przez executor z zakresem `includeDeleted`. |
| `DELETE`           | Odtwarza encję z `old_values` poprzez audytowane utworzenie.                                                                                                                                              |
| `INSERT`           | Rzuca `AuditRestoreError` — encja już istnieje; nie ma poprzedniego stanu, do którego można by ją przywrócić.                                                                                              |

Przywracanie przebiega przez audytowaną ścieżkę tworzenia/aktualizacji, więc generuje nowy wpis audytu i jest atomowe jak każda inna mutacja.

## Schemat bazy danych {#database-schema}

Podczas `onInit` wtyczka sprawdza `auditTable` (domyślnie `audit_logs`). Istniejące tabele pozostawia bez zmian. Dla brakującej tabeli tworzy generowany klucz główny będący liczbą całkowitą (`GENERATED BY DEFAULT AS IDENTITY` w PostgreSQL, `AUTO_INCREMENT` w MySQL) oraz kolumny `TEXT` dla pól audytu. Nie tworzy żadnych indeksów wtórnych.

W MySQL zainicjuj wtyczkę w bazie danych **przed otwarciem transakcji** albo utwórz tabelę w migracji. Instrukcje DDL w MySQL niejawnie zatwierdzają oczekujące zapisy. Inicjalizacja wewnątrz transakcji odmawia utworzenia brakującej tabeli i akceptuje istniejącą.

Ręczne utworzenie tabeli jest opcjonalne — zrób to, jeśli chcesz użyć typów natywnych dla bazy danych (np. `JSONB` w PostgreSQL) lub gdy schematem powinien zarządzać Twój system migracji:

```sql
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
```

## Obsługa transakcji {#transaction-support}

Dzienniki audytu są świadome transakcji:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomowość poza jawnymi transakcjami {#atomicity-outside-explicit-transactions}

Gdy mutacja działa na **głównym executorze** (brak otwartej transakcji), wtyczka ponownie przekierowuje ją do niejawnej transakcji z ponownym zastosowaniem całego łańcucha wtyczek, dzięki czemu mutacja i jej wpis audytu są zatwierdzane lub wycofywane **razem**.

- **Wewnątrz jawnej transakcji**: wywołujący już kontroluje atomowość — mutacja i wpis audytu są zapisywane w tej samej transakcji.
- **Niejawna transakcja niedostępna** (np. repozytorium nie może zostać odbudowane na transakcji): wtyczka przechodzi w tryb rejestrowania sekwencyjnego typu best-effort — najpierw mutacja, potem wpis audytu.

## Optymalizacja operacji masowych {#bulk-operation-optimization}

:::tip{title="Optymalizacje wydajności (v0.7.3)"}
Wtyczka audytu zawiera istotne optymalizacje wydajności dla operacji wsadowych, osiągając **~100x szybsze** wykonanie dla dużych partii w porównaniu z naiwnymi implementacjami.
:::

Wtyczka audytu optymalizuje operacje masowe, używając wsadowego INSERT dla wszystkich wpisów audytu:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### Porównanie wydajności {#performance-comparison}

| Podejście          | 100 rekordów       | Liczba zapytań         |
| ------------------ | ------------------ | ---------------------- |
| **Stare (N+1)**    | 100 zapytań INSERT | ~102 zapytania         |
| **Nowe (wsadowe)** | 1 wsadowy INSERT   | ~3 zapytania           |
| **Poprawa**        | **~100x szybciej** | **~97% mniej zapytań** |

### Zoptymalizowane metody {#optimized-methods}

Wtyczka audytu opakowuje metody masowe bazowego repozytorium w wsadowe rejestrowanie audytu:

- `bulkCreate(inputs)` - Pojedynczy wsadowy INSERT dla wpisów audytu
- `bulkUpdate(updates)` - Wsadowe pobranie starych wartości, wsadowy INSERT audytu
- `bulkDelete(ids)` - Wsadowa sonda przed usunięciem (przechwytuje też stare wartości), wsadowy INSERT audytu

:::warning{title="createMany / updateMany NIE są audytowane"}
`createMany()` i `updateMany()` są dodawane przez **wtyczkę znaczników czasu** i zapisują bezpośrednio przez executor — nigdy nie przechodzą przez wrappery audytu, więc nie tworzą żadnych wpisów audytu. Aby wykonywać audytowane zapisy masowe, użyj `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Współdzielone pobieranie wierszy z innymi wtyczkami (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

Pobieranie starych wartości dla `update()`, `delete()` i `bulkUpdate()` działa poprzez **pamięć podręczną wierszy na operację** w `@kysera/core` i odczytuje wiersz przez surową bazę danych (z pominięciem przechwytywania przez wtyczki). W połączeniu z `@kysera/rls`, jedna chroniona mutacja wykonuje teraz pojedynczy współdzielony SELECT wstępnego pobierania — przechwytywanie starych wartości przez audyt i sprawdzanie polityki wartości przez RLS ponownie wykorzystują ten sam wiersz — zamiast jednego zapytania SELECT na wtyczkę. Pamięć podręczna jest ograniczona dokładnie do jednego wywołania repozytorium i nigdy nie jest ponownie używana między wywołaniami.

Ponieważ wpisy audytu są zapisywane tylko wtedy, gdy mutacja faktycznie się powiodła (wiersz, który zakończył się powodzeniem, pasował do każdego zawężenia na poziomie SQL — filtrów RLS, predykatu soft-delete — w momencie mutacji), przełączenie pobierania na surową bazę danych nie zmienia tego, które wpisy są zapisywane. W oknach wyścigu check-then-act przechwycone `old_values` są teraz rzeczywistym stanem wiersza sprzed zmiany zamiast `null` przy odfiltrowaniu.

### Pokrycie operacji miękkiego usuwania {#soft-delete-operation-coverage}

Gdy wtyczka miękkiego usuwania rozszerza to samo repozytorium (uruchamia się jako pierwsza — ma wyższy priorytet), wtyczka audytu opakowuje również jej metody:

| Metoda                                   | Audytowane jako |
| ---------------------------------------- | --------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`        |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`        |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`        |

Stare wartości dla tych wpisów są przechwytywane przez executor z zakresem `includeDeleted`, dzięki czemu wiersze ukryte przez filtr miękkiego usuwania (cel przywrócenia lub trwałego usunięcia) nadal mogą zostać odczytane dla wpisu audytu — każda inna wtyczka (RLS, ...) pozostaje aktywna. Dla `softDelete(id)` i `restore(id)` to pobieranie również przechodzi przez pamięć podręczną wierszy na operację: własna sonda istnienia w `restore()` z wtyczki soft-delete ma identyczną widoczność i ponownie ją wykorzystuje (jeden współdzielony SELECT zamiast dwóch).

## Wtyczki specyficzne dla bazy danych {#database-specific-plugins}

Aby zapewnić optymalną kompatybilność, użyj wtyczki audytu specyficznej dla bazy danych:

:::info{title="Automatyczne wykrywanie dialektu"}
Od wersji v0.8.7 `auditPlugin()` automatycznie wykrywa dialekt bazy danych poprzez `detectDialect()` z `@kysera/core` i odpowiednio formatuje znaczniki czasu dla każdej bazy danych. Warianty specyficzne dla dialektu są przestarzałe.
:::

| Baza danych | Wtyczka                      | Uwagi                                                              |
| ----------- | ---------------------------- | ------------------------------------------------------------------ |
| Wszystkie   | `auditPlugin()`              | Automatycznie wykrywa dialekt, poprawnie formatuje znaczniki czasu |
| PostgreSQL  | ~~`auditPluginPostgreSQL()`~~ | **Przestarzałe** — użyj `auditPlugin()`                            |
| MySQL       | ~~`auditPluginMySQL()`~~      | **Przestarzałe** — użyj `auditPlugin()`                            |
| SQLite      | ~~`auditPluginSQLite()`~~     | **Przestarzałe** — użyj `auditPlugin()`                            |

### Zalecane użycie (wszystkie bazy danych) {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### Przestarzałe warianty specyficzne dla bazy danych {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Wszystkie wtyczki specyficzne dla bazy danych korzystają obecnie z tej samej bazowej implementacji z formatowaniem znaczników czasu odpowiednim dla danej bazy. Ogólna funkcja `auditPlugin()` działa również we wszystkich bazach danych. Warianty specyficzne dla bazy danych są udostępniane z myślą o przyszłych optymalizacjach i wyraźnej przejrzystości typów.
:::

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
    userAgent: request.headers['user-agent']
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
```

### 4. Archiwizuj stare dzienniki audytu {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Zobacz także {#see-also}

- [Dokumentacja API @kysera/audit](/pl/docs/api/audit)
- [Przewodnik po wtyczce znaczników czasu](/pl/docs/plugins/timestamps)
