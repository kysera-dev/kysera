---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Referencia de la API del paquete de utilidades centrales"
slug: "/es/docs/api/core"
locale: "es"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Utilidades centrales mínimas para operaciones de base de datos con Kysely.

**Versión:** 0.10.7

## Instalación {#installation}

```bash
npm install @kysera/core
```

## Descripción general {#overview}

**Dependencias:** `@kysera/executor` (declarado como dependencia de tiempo de ejecución, pero utilizado únicamente para importaciones de tipos — no añade rutas de código en tiempo de ejecución) (peer: kysely >=0.29.0)
**Bases de datos compatibles:** PostgreSQL, MySQL, SQLite, MSSQL

## Exportaciones {#exports}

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

:::info{title="Módulos trasladados a paquetes independientes"}
Los siguientes módulos se han trasladado a paquetes dedicados para mejorar el tree-shaking y la separación de responsabilidades:

- **Utilidades de depuración** → [`@kysera/debug`](/es/docs/api/debug)
- **Comprobaciones de salud, reintentos, disyuntor (circuit breaker) y apagado** → [`@kysera/infra`](/es/docs/api/infra)
- **Utilidades de pruebas** → [`@kysera/testing`](/es/docs/api/testing)
  :::

## Módulos {#modules}

### [Errores](/es/docs/api/core/errors) {#errors}

Análisis de errores multi-base de datos con errores tipados.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

El sistema unificado de códigos de error también se puede importar:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Objeto constante con cada código de error unificado (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Tipo unión de todas las cadenas de código
- `isValidErrorCode(code)` - Guarda de tipo para cadenas desconocidas
- `getErrorCategory(code)` - Devuelve el prefijo de categoría del código (p. ej., `'DB'`, `'VALIDATION'`; `'UNKNOWN'` si no tiene prefijo)

### [Paginación](/es/docs/api/core/pagination) {#pagination}

Paginación basada en desplazamiento (offset) y en cursor con límites configurables.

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

**Límites de paginación** (constantes internas — aplicadas automáticamente, no exportadas):
- Número máximo de página: 1,000,000
- Máximo de elementos por página: 10,000
- Límite predeterminado: 20 elementos
- `limit: 0` se respeta como caso especial: no se obtienen filas (`data: []`); `paginate()` sigue ejecutando la consulta COUNT e informa `totalPages: 0`
- Estos límites evitan una carga excesiva en la base de datos y un consumo elevado de memoria

### Helpers de consulta {#query-helpers}

Funciones de utilidad ligeras para patrones de consulta comunes.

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

### [Logger](/es/docs/api/core/logger) {#logger}

Interfaz de registro configurable.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Seguridad de cursores {#cursor-security}

Funciones criptográficas para proteger cursores de paginación mediante firma HMAC y cifrado AES-256-GCM.

:::caution{title="Requisito de longitud del secreto"}
Todas las funciones de `cursor-crypto` **lanzan un error** si el secreto tiene menos de 32 caracteres. Genera un secreto seguro (p. ej., `openssl rand -hex 32`) y proporciónalo mediante la configuración.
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

**Exportaciones:**
- `signCursor(cursor, secret, algorithm?)` - Firma un cursor con HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` - Verifica y extrae un cursor
- `encryptCursor(cursor, secret)` - Cifra un cursor con AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` - Descifra un cursor
- `CursorSecurityOptions` - Tipo de opciones de seguridad

**CursorSecurityOptions** (aceptado por `paginateCursor` mediante la opción `security`):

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

### Detección de dialecto {#dialect-detection}

Detección automática del dialecto de base de datos a partir de instancias de Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Exportaciones:**
- `detectDialect(executor)` - Detecta el dialecto de base de datos a partir de una instancia de Kysely
- `Dialect` - Tipo para los dialectos compatibles

### Versión {#version}

Información de la versión del paquete.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Exportaciones:**
- `VERSION` - Constante con la versión actual del paquete

## Tipos {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

El tipo de parámetro correcto para funciones que deben aceptar ejecutores compatibles con plugins, así como instancias simples de Kysely y transacciones. Úsalo en lugar de `Executor<DB>` siempre que se pueda pasar un `KyseraExecutor` (de `@kysera/executor`):

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Interfaces comunes {#common-interfaces}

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

### Interfaz Logger {#logger-interface}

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

### Interfaces de helpers de consulta {#query-helper-interfaces}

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

## API de helpers de consulta {#query-helpers-api}

### applyOffset {#applyoffset}

Aplica `limit`/`offset` a una consulta sin contar el total. Alternativa ligera a `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Características:**

- Sin consulta COUNT(\*) (~50% más rápido que `paginate` en tablas grandes)
- Sin límite predeterminado — omitir `limit` deja la consulta sin límite; cuando se proporciona, se restringe al rango 1-100 (evita consultas grandes accidentales)
- `offset` debe ser no negativo
- Compatible con SQLite: cuando se usa `offset` sin `limit`, se añade automáticamente un LIMIT grande porque SQLite requiere LIMIT junto con OFFSET. Esta solución alternativa también se aplica cuando el dialecto es desconocido (valor predeterminado seguro) — pasa `dialect` para omitirla en bases de datos conocidas que no son SQLite

**Casos de uso:** Desplazamiento infinito, botones «Cargar más», listas simples sin conteo total.

### formatTimestampForDb {#formattimestampfordb}

Formatea un `Date` como una cadena de marca de tiempo compatible con la base de datos.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Salida específica por dialecto:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — estas bases de datos rechazan el separador `T` y el sufijo `Z` de ISO 8601 en columnas DATETIME/TIMESTAMP
- `postgres` / `sqlite` (y el valor predeterminado): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Ejemplo:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Úsalo en lugar de `new Date().toISOString()` al escribir marcas de tiempo manualmente, para que el formato siga siendo correcto en todos los dialectos.

### applyDateRange {#applydaterange}

Aplica un filtro de rango de fechas a una consulta.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Características:**

- Ambos límites inclusivos (`>=` y `<=`)
- Maneja objetos `Date` (los convierte a cadena ISO)
- Devuelve la consulta sin cambios si no se proporcionan ni `from` ni `to`

### executeCount {#executecount}

Ejecuta una consulta de conteo y devuelve el resultado numérico.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Ejemplo:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Ejecuta una consulta de conteo agrupada y devuelve los conteos por grupo.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Ejemplo:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Paginación simple basada en cursor que usa la columna `id` en orden ascendente. Un envoltorio de conveniencia sobre `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Ejemplo:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Utilidades base para plugins {#plugin-base-utilities}

Core proporciona abstracciones base para crear plugins de Kysera, reduciendo el código repetitivo y garantizando un comportamiento coherente en todo el ecosistema de plugins.

### BasePluginOptions {#basepluginoptions}

Opciones comunes compartidas por todos los plugins de Kysera.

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

**Interfaz BasePluginOptions:**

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

Crea una configuración de plugin resuelta con los valores predeterminados aplicados.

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

**Devuelve:**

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

Comprueba si un plugin debe procesar una tabla determinada, respetando la configuración de lista blanca/lista negra. Úsalo en lugar de implementar manualmente el filtrado de tablas en plugins personalizados.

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

**Reglas:** una lista blanca `tables` no vacía prevalece (solo coinciden las tablas listadas, se ignora `excludeTables`); de lo contrario, una lista negra `excludeTables` no vacía rechaza sus entradas; sin ninguna establecida (o con arreglos vacíos), coinciden todas las tablas.

**Ejemplo:**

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

Dado que `BasePluginOptions` extiende `TableFilterConfig`, el objeto de configuración producido por `createPluginConfig()` puede pasarse directamente.

### createPluginMetadata() {#createpluginmetadata}

Crea metadatos de plugin con valores predeterminados opcionales.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Devuelve:**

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

Valores de prioridad recomendados para diferentes tipos de plugins. Mayor prioridad = se ejecuta primero.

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

**Orden de ejecución:**

1. **CONTEXT (1100)** - Enrutamiento de esquemas, alcance de solicitud (p. ej., `schemaPlugin` de `@kysera/executor`) — se ejecuta antes de seguridad para que los plugins de seguridad puedan leer el contexto resuelto (como `metadata.__resolvedSchema`)
2. **SECURITY (1000)** - RLS, filtros de autenticación
3. **FILTER (500)** - Borrado lógico (soft delete), aislamiento de inquilinos
4. **TRANSFORM (100)** - Marcas de tiempo, transformación de datos
5. **AUDIT (50)** - Registro de auditoría, seguimiento de cambios
6. **DEFAULT (0)** - Plugins sin prioridad explícita
7. **DEBUG (-100)** - Registro de consultas, perfilado

**Ejemplo:**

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

## Guía de migración {#migration-guide}

Si estás actualizando desde una versión anterior donde estas utilidades estaban en `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
