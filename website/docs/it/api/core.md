---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Riferimento API del pacchetto di utilità core"
slug: "/it/docs/api/core"
locale: "it"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Utilità core minimali per le operazioni sul database con Kysely.

**Versione:** 0.10.7

## Installazione {#installation}

```bash
npm install @kysera/core
```

## Panoramica {#overview}

**Dipendenze:** `@kysera/executor` (dichiarato come dipendenza runtime, ma utilizzato solo per importazioni di tipi — non aggiunge percorsi di codice a runtime) (peer: kysely >=0.29.0)
**Supporto database:** PostgreSQL, MySQL, SQLite, MSSQL

## Esportazioni {#exports}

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

:::info{title="Moduli spostati in pacchetti separati"}
I seguenti moduli sono stati spostati in pacchetti dedicati per migliorare il tree-shaking e la separazione delle responsabilità:

- **Utilità di debug** → [`@kysera/debug`](/it/docs/api/debug)
- **Health check, retry, circuit breaker, shutdown** → [`@kysera/infra`](/it/docs/api/infra)
- **Utilità di testing** → [`@kysera/testing`](/it/docs/api/testing)
  :::

## Moduli {#modules}

### [Errori](/it/docs/api/core/errors) {#errors}

Parsing degli errori multi-database con errori tipizzati.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

È inoltre possibile importare il sistema unificato dei codici di errore:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Oggetto costante contenente tutti i codici di errore unificati (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Tipo union di tutte le stringhe di codice
- `isValidErrorCode(code)` - Type guard per stringhe sconosciute
- `getErrorCategory(code)` - Restituisce il prefisso di categoria del codice (es. `'DB'`, `'VALIDATION'`; `'UNKNOWN'` se privo di prefisso)

### [Paginazione](/it/docs/api/core/pagination) {#pagination}

Paginazione basata su offset e su cursore con limiti configurabili.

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

**Limiti di paginazione** (costanti interne — applicate automaticamente, non esportate):
- Numero massimo di pagine: 1.000.000
- Numero massimo di elementi per pagina: 10.000
- Limite predefinito: 20 elementi
- `limit: 0` viene gestito come caso speciale: non viene recuperata alcuna riga (`data: []`); `paginate()` esegue comunque la query COUNT e restituisce `totalPages: 0`
- Questi limiti prevengono un carico eccessivo sul database e un consumo smodato di memoria

### Helper di query {#query-helpers}

Funzioni di utilità leggere per i pattern di query più comuni.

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

### [Logger](/it/docs/api/core/logger) {#logger}

Interfaccia di logging configurabile.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Sicurezza dei cursori {#cursor-security}

Funzioni crittografiche per proteggere i cursori di paginazione con firma HMAC e cifratura AES-256-GCM.

:::caution{title="Requisito di lunghezza del segreto"}
Tutte le funzioni di cursor-crypto **sollevano un'eccezione** se il segreto è più corto di 32 caratteri. Genera un segreto robusto (es. `openssl rand -hex 32`) e forniscilo tramite configurazione.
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

**Esportazioni:**
- `signCursor(cursor, secret, algorithm?)` - Firma il cursore con HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` - Verifica ed estrae il cursore
- `encryptCursor(cursor, secret)` - Cifra il cursore con AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` - Decifra il cursore
- `CursorSecurityOptions` - Tipo per le opzioni di sicurezza

**CursorSecurityOptions** (accettato da `paginateCursor` tramite l'opzione `security`):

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

### Rilevamento del dialetto {#dialect-detection}

Rilevamento automatico del dialetto del database dalle istanze Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Esportazioni:**
- `detectDialect(executor)` - Rileva il dialetto del database dall'istanza Kysely
- `Dialect` - Tipo per i dialetti supportati

### Versione {#version}

Informazioni sulla versione del pacchetto.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Esportazioni:**
- `VERSION` - Costante con la versione corrente del pacchetto

## Tipi {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Il tipo di parametro corretto per le funzioni che devono accettare sia executor compatibili con i plugin sia istanze Kysely semplici e transazioni. Usalo al posto di `Executor<DB>` ogni volta che può essere passato un `KyseraExecutor` (da `@kysera/executor`):

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Interfacce comuni {#common-interfaces}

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

### Interfaccia Logger {#logger-interface}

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

### Interfacce degli helper di query {#query-helper-interfaces}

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

## API degli helper di query {#query-helpers-api}

### applyOffset {#applyoffset}

Applica limit/offset a una query senza calcolare il totale. Alternativa leggera a `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Funzionalità:**

- Nessuna query COUNT(\*) (~50% più veloce di paginate su tabelle di grandi dimensioni)
- Nessun limite predefinito — omettendo `limit` la query resta illimitata; quando fornito, viene limitato all'intervallo 1-100 (previene query involontariamente troppo grandi)
- L'offset deve essere non negativo
- Compatibile con SQLite: quando `offset` viene usato senza `limit`, viene aggiunto automaticamente un LIMIT elevato perché SQLite richiede LIMIT insieme a OFFSET. Questo workaround si applica anche quando il dialetto è sconosciuto (impostazione predefinita sicura) — passa `dialect` per saltarlo sui database noti diversi da SQLite

**Casi d'uso:** Scorrimento infinito, pulsanti "Carica altro", elenchi semplici senza conteggio totale.

### formatTimestampForDb {#formattimestampfordb}

Formatta un oggetto `Date` come stringa timestamp compatibile con il database.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Output specifico per dialetto:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — questi database rifiutano il separatore `T` e il suffisso `Z` dello standard ISO 8601 nelle colonne DATETIME/TIMESTAMP
- `postgres` / `sqlite` (e il valore predefinito): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Esempio:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Usa questa funzione invece di `new Date().toISOString()` quando scrivi timestamp manualmente, così il formato rimane corretto su tutti i dialetti.

### applyDateRange {#applydaterange}

Applica un filtro di intervallo di date a una query.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Funzionalità:**

- Entrambi gli estremi inclusi (`>=` e `<=`)
- Gestisce oggetti Date (li converte in stringa ISO)
- Restituisce la query invariata se non vengono forniti né `from` né `to`

### executeCount {#executecount}

Esegue una query di conteggio e restituisce il risultato numerico.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Esempio:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Esegue una query di conteggio raggruppata e restituisce i conteggi per gruppo.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Esempio:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Paginazione semplice basata su cursore che utilizza la colonna `id` in ordine crescente. Un wrapper di comodità attorno a `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Esempio:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Utilità di base per i plugin {#plugin-base-utilities}

Core fornisce astrazioni di base per creare plugin Kysera, riducendo il boilerplate e garantendo un comportamento coerente nell'ecosistema dei plugin.

### BasePluginOptions {#basepluginoptions}

Opzioni comuni condivise da tutti i plugin Kysera.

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

**Interfaccia BasePluginOptions:**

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

Crea una configurazione risolta del plugin con i valori predefiniti applicati.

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

**Restituisce:**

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

Verifica se un plugin debba elaborare una determinata tabella, rispettando la configurazione di whitelist/blacklist. Usala invece di implementare manualmente il filtro delle tabelle nei plugin personalizzati.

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

**Regole:** una whitelist `tables` non vuota ha la precedenza (corrispondono solo le tabelle elencate, `excludeTables` viene ignorato); altrimenti una blacklist `excludeTables` non vuota esclude le sue voci; senza nessuna delle due impostate (o con array vuoti), corrisponde ogni tabella.

**Esempio:**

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

Poiché `BasePluginOptions` estende `TableFilterConfig`, l'oggetto di configurazione prodotto da `createPluginConfig()` può essere passato direttamente.

### createPluginMetadata() {#createpluginmetadata}

Crea i metadati del plugin con valori predefiniti opzionali.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Restituisce:**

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

Valori di priorità consigliati per i diversi tipi di plugin. Priorità più alta = eseguito per primo.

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

**Ordine di esecuzione:**

1. **CONTEXT (1100)** - Routing dello schema, scoping della richiesta (es. `schemaPlugin` di `@kysera/executor`) — viene eseguito prima della sicurezza in modo che i plugin di sicurezza possano leggere il contesto risolto (come `metadata.__resolvedSchema`)
2. **SECURITY (1000)** - RLS, filtri di autenticazione
3. **FILTER (500)** - Soft delete, isolamento dei tenant
4. **TRANSFORM (100)** - Timestamp, trasformazione dei dati
5. **AUDIT (50)** - Audit logging, tracciamento delle modifiche
6. **DEFAULT (0)** - Plugin senza priorità esplicita
7. **DEBUG (-100)** - Logging delle query, profilazione

**Esempio:**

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

## Guida alla migrazione {#migration-guide}

Se stai aggiornando da una versione precedente in cui queste utilità erano presenti in `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
