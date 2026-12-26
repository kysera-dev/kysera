---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "API-Referenz für das Kernhilfsfunktionen-Paket"
slug: "/de/docs/api/core"
locale: "de"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Minimale Kernhilfsfunktionen für Datenbankoperationen mit Kysely.

**Version:** 0.10.7

## Installation {#installation}

```bash
npm install @kysera/core
```

## Überblick {#overview}

**Abhängigkeiten:** `@kysera/executor` (als Runtime-Abhängigkeit deklariert, wird jedoch nur für Typimporte verwendet – fügt keine Runtime-Codepfade hinzu) (Peer: `kysely >=0.29.0`)
**Datenbankunterstützung:** PostgreSQL, MySQL, SQLite, MSSQL

## Exporte {#exports}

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

:::info{title="In separate Pakete ausgelagerte Module"}
Die folgenden Module wurden für besseres Tree-Shaking und eine klarere Trennung der Zuständigkeiten in eigene Pakete verschoben:

- **Debug-Hilfsfunktionen** → [`@kysera/debug`](/de/docs/api/debug)
- **Health-Checks, Retry, Circuit Breaker, Shutdown** → [`@kysera/infra`](/de/docs/api/infra)
- **Testing-Hilfsfunktionen** → [`@kysera/testing`](/de/docs/api/testing)
  :::

## Module {#modules}

### [Fehler](/de/docs/api/core/errors) {#errors}

Datenbankübergreifendes Error-Parsing mit typisierten Fehlern.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Das einheitliche Fehlercode-System kann ebenfalls importiert werden:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` – Const-Objekt mit allen einheitlichen Fehlercodes (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` – Union-Typ aller Code-Strings
- `isValidErrorCode(code)` – Type-Guard für unbekannte Strings
- `getErrorCategory(code)` – Gibt das Kategorie-Präfix des Codes zurück (z. B. `'DB'`, `'VALIDATION'`; `'UNKNOWN'`, falls kein Präfix vorhanden ist)

### [Paginierung](/de/docs/api/core/pagination) {#pagination}

Offset- und Cursor-basierte Paginierung mit konfigurierbaren Grenzwerten.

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

**Paginierungsgrenzen** (interne Konstanten – werden automatisch durchgesetzt und nicht exportiert):
- Maximale Seitennummer: 1.000.000
- Maximale Einträge pro Seite: 10.000
- Standardlimit: 20 Einträge
- `limit: 0` wird als Sonderfall berücksichtigt: Es werden keine Zeilen abgerufen (`data: []`); `paginate()` führt dennoch die COUNT-Abfrage aus und gibt `totalPages: 0` zurück
- Diese Grenzen verhindern übermäßige Datenbanklast und zu hohen Speicherverbrauch

### Query-Helper {#query-helpers}

Leichtgewichtige Hilfsfunktionen für häufige Abfragemuster.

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

### [Logger](/de/docs/api/core/logger) {#logger}

Konfigurierbare Logging-Schnittstelle.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Cursor-Sicherheit {#cursor-security}

Kryptografische Funktionen zur Absicherung von Paginierungs-Cursorn mittels HMAC-Signierung und AES-256-GCM-Verschlüsselung.

:::caution{title="Anforderung an die Länge des Secrets"}
Alle Cursor-Kryptofunktionen **werfen einen Fehler**, wenn das Secret kürzer als 32 Zeichen ist. Erzeugen Sie ein starkes Secret (z. B. `openssl rand -hex 32`) und stellen Sie es über die Konfiguration bereit.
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

**Exporte:**
- `signCursor(cursor, secret, algorithm?)` – Cursor mit HMAC signieren
- `verifyCursor(signedCursor, secret, algorithm?)` – Signatur prüfen und Cursor extrahieren
- `encryptCursor(cursor, secret)` – Cursor mit AES-256-GCM verschlüsseln
- `decryptCursor(encryptedCursor, secret)` – Cursor entschlüsseln
- `CursorSecurityOptions` – Typ für die Sicherheitsoptionen

**CursorSecurityOptions** (wird von `paginateCursor` über die Option `security` akzeptiert):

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

### Dialekterkennung {#dialect-detection}

Automatische Erkennung des Datenbankdialekts anhand von Kysely-Instanzen.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Exporte:**
- `detectDialect(executor)` – Datenbankdialekt aus einer Kysely-Instanz erkennen
- `Dialect` – Typ für unterstützte Dialekte

### Version {#version}

Informationen zur Paketversion.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Exporte:**
- `VERSION` – Konstante mit der aktuellen Paketversion

## Typen {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Der korrekte Parametertyp für Funktionen, die sowohl Plugin-fähige Executoren als auch einfache Kysely-Instanzen und Transaktionen akzeptieren sollen. Verwenden Sie ihn anstelle von `Executor<DB>`, wann immer ein `KyseraExecutor` (aus `@kysera/executor`) übergeben werden kann:

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Gemeinsame Schnittstellen {#common-interfaces}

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

### Logger-Schnittstelle {#logger-interface}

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

### Query-Helper-Schnittstellen {#query-helper-interfaces}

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

## Query-Helper-API {#query-helpers-api}

### applyOffset {#applyoffset}

Wendet Limit/Offset ohne Zählung der Gesamtanzahl auf eine Abfrage an. Leichtgewichtige Alternative zu `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Funktionen:**

- Keine COUNT(\*)-Abfrage (~50 % schneller als `paginate` bei großen Tabellen)
- Kein Standardlimit – wird `limit` weggelassen, bleibt die Abfrage unbegrenzt; wird ein Wert angegeben, wird er auf 1–100 begrenzt (verhindert versehentlich zu große Abfragen)
- Offset darf nicht negativ sein
- SQLite-kompatibel: Wird `offset` ohne `limit` verwendet, wird automatisch ein großes LIMIT hinzugefügt, da SQLite bei OFFSET ein LIMIT erfordert. Dieser Workaround greift auch bei unbekanntem Dialekt (sicherer Standardwert) – übergeben Sie `dialect`, um ihn bei bekannten Nicht-SQLite-Datenbanken zu überspringen

**Anwendungsfälle:** Infinite Scroll, „Mehr laden“-Schaltflächen, einfache Listen ohne Gesamtanzahl.

### formatTimestampForDb {#formattimestampfordb}

Formatiert ein `Date`-Objekt als datenbankkompatiblen Zeitstempel-String.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Dialektspezifische Ausgabe:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` – diese Datenbanken lehnen das `T`-Trennzeichen und das `Z`-Suffix von ISO 8601 in DATETIME/TIMESTAMP-Spalten ab
- `postgres` / `sqlite` (und Standard): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Beispiel:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Verwenden Sie diese Funktion beim manuellen Schreiben von Zeitstempeln anstelle von `new Date().toISOString()`, damit das Format über alle Dialekte hinweg korrekt bleibt.

### applyDateRange {#applydaterange}

Wendet einen Datumsbereichsfilter auf eine Abfrage an.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Funktionen:**

- Beide Grenzen inklusiv (`>=` und `<=`)
- Verarbeitet `Date`-Objekte (konvertiert in einen ISO-String)
- Gibt die unveränderte Abfrage zurück, wenn weder `from` noch `to` angegeben wurde

### executeCount {#executecount}

Führt eine Count-Abfrage aus und gibt das numerische Ergebnis zurück.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Beispiel:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Führt eine gruppierte Count-Abfrage aus und gibt die Anzahlen pro Gruppe zurück.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Beispiel:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Einfache Cursor-basierte Paginierung, die die Spalte `id` in aufsteigender Reihenfolge verwendet. Ein komfortabler Wrapper um `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Beispiel:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Basis-Hilfsfunktionen für Plugins {#plugin-base-utilities}

Core stellt Basisabstraktionen zur Erstellung von Kysera-Plugins bereit, reduziert Boilerplate-Code und sorgt für ein konsistentes Verhalten im gesamten Plugin-Ökosystem.

### BasePluginOptions {#basepluginoptions}

Gemeinsame Optionen, die von allen Kysera-Plugins geteilt werden.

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

**BasePluginOptions-Schnittstelle:**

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

Erstellt eine aufgelöste Plugin-Konfiguration mit angewendeten Standardwerten.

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

**Rückgabewert:**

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

Prüft, ob ein Plugin eine bestimmte Tabelle verarbeiten soll, und berücksichtigt dabei die Whitelist-/Blacklist-Konfiguration. Verwenden Sie diese Funktion in benutzerdefinierten Plugins, statt die Tabellenfilterung selbst zu implementieren.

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

**Regeln:** Eine nicht-leere `tables`-Whitelist hat Vorrang (nur aufgelistete Tabellen treffen zu, `excludeTables` wird ignoriert); andernfalls schließt eine nicht-leere `excludeTables`-Blacklist ihre Einträge aus; ist keines von beiden gesetzt (oder sind die Arrays leer), trifft jede Tabelle zu.

**Beispiel:**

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

Da `BasePluginOptions` `TableFilterConfig` erweitert, kann das von `createPluginConfig()` erzeugte Konfigurationsobjekt direkt übergeben werden.

### createPluginMetadata() {#createpluginmetadata}

Erstellt Plugin-Metadaten mit optionalen Standardwerten.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Rückgabewert:**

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

Empfohlene Prioritätswerte für verschiedene Plugin-Typen. Höhere Priorität = wird zuerst ausgeführt.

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

**Ausführungsreihenfolge:**

1. **CONTEXT (1100)** – Schema-Routing, Request-Scoping (z. B. `schemaPlugin` aus `@kysera/executor`) – läuft vor Security-Plugins, damit diese den aufgelösten Kontext (wie `metadata.__resolvedSchema`) lesen können
2. **SECURITY (1000)** – RLS, Authentifizierungsfilter
3. **FILTER (500)** – Soft-Delete, Mandantenisolation
4. **TRANSFORM (100)** – Zeitstempel, Datentransformation
5. **AUDIT (50)** – Audit-Logging, Änderungsverfolgung
6. **DEFAULT (0)** – Plugins ohne explizite Priorität
7. **DEBUG (-100)** – Query-Logging, Profiling

**Beispiel:**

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

## Migrationsleitfaden {#migration-guide}

Wenn Sie von einer früheren Version aktualisieren, in der diese Hilfsfunktionen noch in `@kysera/core` enthalten waren:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
