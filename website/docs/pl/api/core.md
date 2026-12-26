---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Dokumentacja API pakietu podstawowych narzędzi"
slug: "/pl/docs/api/core"
locale: "pl"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Minimalistyczne narzędzia podstawowe do operacji na bazie danych z Kysely.

**Wersja:** 0.10.7

## Instalacja {#installation}

```bash
npm install @kysera/core
```

## Przegląd {#overview}

**Zależności:** `@kysera/executor` (zadeklarowany jako zależność runtime, ale używany wyłącznie do importów typów — nie dodaje żadnych ścieżek kodu w czasie wykonania) (peer: kysely >=0.29.0)
**Obsługiwane bazy danych:** PostgreSQL, MySQL, SQLite, MSSQL

## Eksporty {#exports}

```typescript
// Error handling
export * from './errors'
export * from './error-codes'

// Pagination
export * from './pagination'

// Query Helpers
export * from './helpers'

// Types and Logger
export * from './types'
export * from './logger'

// Cursor Security (only the type is re-exported from main entry)
export type { CursorSecurityOptions } from './cursor-crypto'
// Functions available via '@kysera/core/cursor-crypto' subpath import

// Dialect Detection
export * from './dialect-detection'

// Plugin Base Utilities
export * from './plugin-base'

// Version
export * from './version'
```

:::info{title="Moduły przeniesione do osobnych pakietów"}
Następujące moduły zostały przeniesione do dedykowanych pakietów w celu lepszego tree-shakingu i rozdzielenia odpowiedzialności:

- **Narzędzia debugowania** → [`@kysera/debug`](/pl/docs/api/debug)
- **Kontrole kondycji, ponawianie, circuit breaker, zamykanie** → [`@kysera/infra`](/pl/docs/api/infra)
- **Narzędzia testowe** → [`@kysera/testing`](/pl/docs/api/testing)
  :::

## Moduły {#modules}

### [Błędy](/pl/docs/api/core/errors) {#errors}

Parsowanie błędów z wielu baz danych wraz z typowanymi błędami.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Ujednolicony system kodów błędów jest również dostępny do zaimportowania:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Stały obiekt zawierający wszystkie ujednolicone kody błędów (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Typ unii wszystkich ciągów kodów
- `isValidErrorCode(code)` - Strażnik typu (type guard) dla nieznanych ciągów znaków
- `getErrorCategory(code)` - Zwraca prefiks kategorii kodu (np. `'DB'`, `'VALIDATION'`; `'UNKNOWN'` w przypadku braku prefiksu)

### [Paginacja](/pl/docs/api/core/pagination) {#pagination}

Paginacja oparta na przesunięciu (offset) i kursorze z konfigurowalnymi limitami.

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(query, { page: 1, limit: 20 })

// Cursor pagination
const result = await paginateCursor(query, {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20
})
```

**Limity paginacji** (stałe wewnętrzne — egzekwowane automatycznie, nieeksportowane):
- Maksymalny numer strony: 1 000 000
- Maksymalna liczba elementów na stronę: 10 000
- Domyślny limit: 20 elementów
- `limit: 0` jest traktowane jako przypadek szczególny: nie są pobierane żadne wiersze (`data: []`); `paginate()` nadal wykonuje zapytanie COUNT i raportuje `totalPages: 0`
- Te limity zapobiegają nadmiernemu obciążeniu bazy danych i zużyciu pamięci

### Funkcje pomocnicze zapytań {#query-helpers}

Lekkie funkcje narzędziowe dla typowych wzorców zapytań.

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Lightweight offset pagination (without COUNT(*))
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Date range filtering
const posts = await applyDateRange(db.selectFrom('posts').selectAll(), 'created_at', {
  from: new Date('2024-01-01'),
  to: new Date('2024-12-31')
}).execute()

// Combine helpers for paginated date-filtered results
const analytics = await applyOffset(
  applyDateRange(db.selectFrom('events').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: startDate,
    to: endDate
  }),
  { limit: 100, offset: 0 }
).execute()
```

### [Logger](/pl/docs/api/core/logger) {#logger}

Konfigurowalny interfejs logowania.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Bezpieczeństwo kursorów {#cursor-security}

Funkcje kryptograficzne do zabezpieczania kursorów paginacji za pomocą podpisywania HMAC i szyfrowania AES-256-GCM.

:::caution{title="Wymaganie dotyczące długości sekretu"}
Wszystkie funkcje cursor-crypto **rzucają wyjątek**, jeśli sekret ma mniej niż 32 znaki. Wygeneruj silny sekret (np. `openssl rand -hex 32`) i przekaż go w konfiguracji.
:::

```typescript
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'

// Secret must be at least 32 characters (throws otherwise)
const secret = process.env.CURSOR_SECRET! // e.g. 64 hex chars from `openssl rand -hex 32`

// Sign a cursor with HMAC
const signed = signCursor(cursor, secret)

// Verify and extract cursor
const original = verifyCursor(signed, secret)

// Encrypt cursor with AES-256-GCM
const encrypted = encryptCursor(cursor, secret)

// Decrypt cursor
const decrypted = decryptCursor(encrypted, secret)
```

**Eksporty:**
- `signCursor(cursor, secret, algorithm?)` - Podpisuje kursor za pomocą HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` - Weryfikuje i wyodrębnia kursor
- `encryptCursor(cursor, secret)` - Szyfruje kursor algorytmem AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` - Deszyfruje kursor
- `CursorSecurityOptions` - Typ opcji bezpieczeństwa

**CursorSecurityOptions** (akceptowane przez `paginateCursor` za pomocą opcji `security`):

```typescript
interface CursorSecurityOptions {
  /** Secret key for signing/encryption - MUST be at least 32 characters (functions throw otherwise) */
  secret: string
  /** Enable AES-256-GCM encryption in addition to HMAC signing (default: false) */
  encrypt?: boolean
  /** HMAC algorithm for signing (default: 'sha256') */
  algorithm?: 'sha256' | 'sha384' | 'sha512'
}
```

### Wykrywanie dialektu {#dialect-detection}

Automatyczne wykrywanie dialektu bazy danych z instancji Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Eksporty:**
- `detectDialect(executor)` - Wykrywa dialekt bazy danych z instancji Kysely
- `Dialect` - Typ obsługiwanych dialektów

### Wersja {#version}

Informacje o wersji pakietu.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Eksporty:**
- `VERSION` - Stała z bieżącą wersją pakietu

## Typy {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Prawidłowy typ parametru dla funkcji, które powinny akceptować egzekutory obsługujące wtyczki, jak również zwykłe instancje Kysely i transakcje. Używaj go zamiast `Executor<DB>` zawsze, gdy może zostać przekazany `KyseraExecutor` (z `@kysera/executor`):

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Wspólne interfejsy {#common-interfaces}

```typescript
interface Timestamps {
  created_at: Date
  updated_at?: Date
}

interface SoftDelete {
  deleted_at: Date | null
}

interface AuditFields {
  created_by?: number
  updated_by?: number
}
```

### Interfejs Logger {#logger-interface}

```typescript
interface KyseraLogger {
  trace(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
  fatal(message: string, ...args: unknown[]): void
}
```

### Interfejsy funkcji pomocniczych zapytań {#query-helper-interfaces}

```typescript
interface OffsetOptions {
  /** Maximum rows to return (max: 100). No default - omitting it applies no LIMIT */
  limit?: number
  /** Rows to skip (default: 0) */
  offset?: number
  /** Database dialect - lets the SQLite OFFSET workaround be skipped for other databases */
  dialect?: Dialect
}

interface DateRangeOptions {
  /** Start of date range (inclusive) */
  from?: Date
  /** End of date range (inclusive) */
  to?: Date
}
```

## API funkcji pomocniczych zapytań {#query-helpers-api}

### applyOffset {#applyoffset}

Stosuje limit/offset do zapytania bez zliczania łącznej liczby wierszy. Lekka alternatywa dla `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Cechy:**

- Brak zapytania COUNT(\*) (~50% szybciej niż paginate na dużych tabelach)
- Brak domyślnego limitu — pominięcie `limit` pozostawia zapytanie bez limitu; gdy zostanie podany, jest ograniczany do zakresu 1–100 (zapobiega przypadkowym dużym zapytaniom)
- Offset musi być nieujemny
- Zgodność z SQLite: gdy `offset` jest używany bez `limit`, automatycznie dodawany jest duży LIMIT, ponieważ SQLite wymaga LIMIT przy OFFSET. To obejście ma również zastosowanie, gdy dialekt jest nieznany (bezpieczna wartość domyślna) — przekaż `dialect`, aby je pominąć dla znanych baz innych niż SQLite

**Przypadki użycia:** Nieskończone przewijanie, przyciski „Załaduj więcej”, proste listy bez łącznej liczby elementów.

### formatTimestampForDb {#formattimestampfordb}

Formatuje obiekt `Date` jako ciąg znaków znacznika czasu zgodny z bazą danych.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Dane wyjściowe specyficzne dla dialektu:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — te bazy danych odrzucają separator `T` i sufiks `Z` formatu ISO 8601 w kolumnach DATETIME/TIMESTAMP
- `postgres` / `sqlite` (oraz wartość domyślna): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Przykład:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Używaj tej funkcji zamiast `new Date().toISOString()` podczas ręcznego zapisywania znaczników czasu, aby format pozostał poprawny w różnych dialektach.

### applyDateRange {#applydaterange}

Stosuje filtr zakresu dat do zapytania.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Cechy:**

- Obie granice włącznie (`>=` oraz `<=`)
- Obsługuje obiekty Date (konwertuje je na ciąg ISO)
- Zwraca niezmienione zapytanie, jeśli nie podano ani from, ani to

### executeCount {#executecount}

Wykonuje zapytanie zliczające i zwraca wynik liczbowy.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Przykład:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Wykonuje grupowane zapytanie zliczające i zwraca liczby według grup.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Przykład:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Prosta paginacja kursorowa używająca kolumny `id` w porządku rosnącym. Wygodny wrapper wokół `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Przykład:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Podstawowe narzędzia dla wtyczek {#plugin-base-utilities}

Pakiet core dostarcza podstawowe abstrakcje do tworzenia wtyczek Kysera, ograniczając powtarzalny kod i zapewniając spójne zachowanie w całym ekosystemie wtyczek.

### BasePluginOptions {#basepluginoptions}

Wspólne opcje dzielone przez wszystkie wtyczki Kysera.

```typescript
import type { BasePluginOptions, BasePluginOptionsWithPrimaryKey } from '@kysera/core'

// Define plugin-specific options by extending base options
interface MyPluginOptions extends BasePluginOptions {
  customOption: string
  anotherOption?: number
}

// With primary key support
interface AuditPluginOptions extends BasePluginOptionsWithPrimaryKey {
  auditTable?: string
  captureOldValues?: boolean
}
```

**Interfejs BasePluginOptions:**

```typescript
interface BasePluginOptions extends TableFilterConfig {
  /** Logger for plugin operations. @default silentLogger */
  logger?: KyseraLogger
  /** Tables to apply plugin to (whitelist) */
  tables?: string[]
  /** Tables to exclude from plugin processing */
  excludeTables?: string[]
}

interface BasePluginOptionsWithPrimaryKey extends BasePluginOptions {
  /** Primary key column name. @default 'id' */
  primaryKeyColumn?: string
}
```

### createPluginConfig() {#createpluginconfig}

Tworzy rozwiązaną konfigurację wtyczki z zastosowanymi wartościami domyślnymi.

```typescript standalone
import { createPluginConfig, type BasePluginOptionsWithPrimaryKey } from '@kysera/core'
import { softDeletePlugin } from '@kysera/soft-delete'

interface SoftDeleteOptions extends BasePluginOptionsWithPrimaryKey {
  deletedAtColumn?: string
}

function configureSoftDelete(options: SoftDeleteOptions = {}) {
  const config = createPluginConfig('soft-delete', options)
  config.logger.debug('Initializing soft-delete plugin')
  // Keep the resolved table selection and primary key (default: id).
  return softDeletePlugin({ ...options, primaryKeyColumn: config.primaryKeyColumn })
}
```

**Zwraca:**

```typescript
interface ResolvedPluginConfig {
  readonly name: string
  readonly logger: KyseraLogger
  readonly tables: string[] | undefined
  readonly excludeTables: string[]
  readonly primaryKeyColumn: string
}
```

### shouldApplyToTable() {#shouldapplytotable}

Sprawdza, czy wtyczka powinna przetwarzać daną tabelę, uwzględniając konfigurację białej/czarnej listy. Używaj tej funkcji zamiast ręcznego implementowania filtrowania tabel we własnych wtyczkach.

<!-- doc-snippet: skip -->
```typescript
function shouldApplyToTable(tableName: string, config: TableFilterConfig): boolean

interface TableFilterConfig {
  /** Tables to apply to (whitelist). When non-empty, takes precedence over excludeTables */
  tables?: string[]
  /** Tables to exclude (blacklist). Only consulted when no whitelist is set */
  excludeTables?: string[]
}
```

**Zasady:** niepusta biała lista `tables` ma pierwszeństwo (pasują tylko wymienione tabele, `excludeTables` jest ignorowane); w przeciwnym razie niepusta czarna lista `excludeTables` odrzuca wymienione w niej wpisy; gdy żadna nie jest ustawiona (lub tablice są puste), pasuje każda tabela.

**Przykład:**

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { shouldApplyToTable, type TableFilterConfig } from '@kysera/core'

const config: TableFilterConfig = { excludeTables: ['migrations', 'audit_logs'] }

shouldApplyToTable('users', config)      // true
shouldApplyToTable('migrations', config) // false

const logPlugin: Plugin = {
  name: 'query-log',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (shouldApplyToTable(context.table, config)) console.log(context.operation, context.table)
    return qb
  }
}
```

Ponieważ `BasePluginOptions` rozszerza `TableFilterConfig`, obiekt konfiguracji utworzony przez `createPluginConfig()` można przekazać bezpośrednio.

### createPluginMetadata() {#createpluginmetadata}

Tworzy metadane wtyczki z opcjonalnymi wartościami domyślnymi.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Zwraca:**

```typescript
interface PluginMetadata {
  name: string
  version: string
  dependencies?: readonly string[]
  priority?: number
  conflictsWith?: readonly string[]
}
```

### PLUGIN_PRIORITIES {#plugin_priorities}

Zalecane wartości priorytetów dla różnych typów wtyczek. Wyższy priorytet = uruchamia się jako pierwsza.

```typescript standalone
import { PLUGIN_PRIORITIES, type PluginPriority } from '@kysera/core'

const priorities = {
  CONTEXT: 1100,   // Schema routing, request scoping - run before security
  SECURITY: 1000,  // RLS, auth filters - run first among enforcement tiers
  FILTER: 500,     // Soft delete, tenant isolation
  TRANSFORM: 100,  // Timestamps, data transformation
  AUDIT: 50,       // Audit logging, change tracking
  DEFAULT: 0,      // Default priority
  DEBUG: -100      // Query logging, profiling - run last
} satisfies Record<keyof typeof PLUGIN_PRIORITIES, PluginPriority>
```

**Kolejność wykonywania:**

1. **CONTEXT (1100)** - Routing schematów, określanie zakresu żądania (np. `schemaPlugin` z `@kysera/executor`) — uruchamia się przed warstwą bezpieczeństwa, aby wtyczki bezpieczeństwa mogły odczytać rozwiązany kontekst (taki jak `metadata.__resolvedSchema`)
2. **SECURITY (1000)** - RLS, filtry uwierzytelniania
3. **FILTER (500)** - Miękkie usuwanie (soft delete), izolacja najemców
4. **TRANSFORM (100)** - Znaczniki czasu, transformacja danych
5. **AUDIT (50)** - Logowanie audytowe, śledzenie zmian
6. **DEFAULT (0)** - Wtyczki bez jawnie określonego priorytetu
7. **DEBUG (-100)** - Logowanie zapytań, profilowanie

**Przykład:**

```typescript standalone
import { PLUGIN_PRIORITIES, createPluginMetadata } from '@kysera/core'

// Security plugin - runs first
const rlsMetadata = createPluginMetadata('rls', '1.0.0', {
  priority: PLUGIN_PRIORITIES.SECURITY
})

// Audit plugin - runs after transforms
const auditMetadata = createPluginMetadata('audit', '1.0.0', {
  priority: PLUGIN_PRIORITIES.AUDIT
})
```

## Przewodnik migracji {#migration-guide}

Jeśli aktualizujesz ze starszej wersji, w której te narzędzia znajdowały się w `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
