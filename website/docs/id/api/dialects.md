---
symbols:
  - ConnectionConfig
  - DatabaseErrorLike
  - DialectAdapter
  - DialectAdapterOptions
  - MSSQLAdapter
  - MySQLAdapter
  - PostgresAdapter
  - SQLiteAdapter
  - SchemaCopyOptions
  - createMSSQLAdapter
  - createMySQLAdapter
  - createPostgresAdapter
  - createSQLiteAdapter
  - escapeIdentifier
  - formatDate
  - getCurrentTimestamp
  - getDatabaseSize
  - getTableColumns
  - getTables
  - isForeignKeyError
  - isNotNullError
  - isUniqueConstraintError
  - mssqlAdapter
  - mysqlAdapter
  - postgresAdapter
  - sqliteAdapter
  - tableExists
  - truncateAllTables
title: "@kysera/dialects"
description: "Utilitas khusus dialek untuk PostgreSQL, MySQL, SQLite, dan MSSQL"
slug: "/id/docs/api/dialects"
locale: "id"
canonicalId: "api/dialects"
canonicalSha256: "218fd43b819955c2"
---

# @kysera/dialects {#kysera-dialects}

Utilitas khusus dialek untuk operasi database Kysely. Menyediakan antarmuka adapter terpadu untuk PostgreSQL, MySQL, SQLite, dan MSSQL dengan manajemen koneksi, deteksi kesalahan, introspeksi database, utilitas skema multi-tenant, dan alat produktivitas.

## Instalasi {#installation}

```bash
npm install @kysera/dialects kysely
```

## Ikhtisar {#overview}

**Dependensi:** @kysera/core (peer: kysely >=0.29.0)
**Dukungan Database:** PostgreSQL, MySQL, SQLite, MSSQL

:::info{title="Tipe Paket"}
Ini adalah **paket utilitas** yang menyediakan abstraksi khusus dialek. Paket ini bekerja langsung dengan instance Kysely dan digunakan secara internal oleh paket Kysera lainnya (executor, repository, DAL) untuk kompatibilitas lintas database.
:::

## Fitur Utama {#key-features}

- **Antarmuka Adapter Terpadu** - Satu API untuk semua dialek yang didukung
- **Utilitas URL Koneksi** - Mengurai dan membangun URL koneksi
- **Deteksi Kesalahan** - Mengidentifikasi pelanggaran batasan (unique, foreign key, not-null)
- **Introspeksi Database** - Memeriksa keberadaan tabel, mendapatkan kolom, mencantumkan tabel
- **Manajemen Skema** - Membuat, menghapus, mengkloning skema (PostgreSQL/MSSQL)
- **Utilitas Multi-Tenant** - Membuat dan mengurai nama skema tenant
- **Inspeksi Skema** - Mendapatkan indeks, foreign key, info skema (PostgreSQL)
- **Manajemen Search Path** - Mengontrol search_path PostgreSQL
- **Pembantu Dialek** - Escaping identifier, pemformatan stempel waktu, penanganan tanggal
- **Utilitas Pengujian** - Memotong isi tabel (truncate), mendapatkan ukuran database

## Mulai Cepat {#quick-start}

### Menggunakan Adapter (Direkomendasikan) {#using-adapters-recommended}

```typescript
import { getAdapter } from '@kysera/dialects'
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      /* ... */
    })
  })
})

// Get adapter for your dialect
const adapter = getAdapter('postgres')

// Use adapter methods
const exists = await adapter.tableExists(db, 'users')
console.log('Users table exists:', exists)

// With schema support
const authTables = await adapter.getTables(db, { schema: 'auth' })
console.log('Auth tables:', authTables)

// Get table columns
const columns = await adapter.getTableColumns(db, 'users', { schema: 'auth' })
console.log('Columns:', columns)

// Check error types
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Duplicate email!')
  }
}
```

### Menggunakan Fungsi Pembantu (Kompatibel ke Belakang) {#using-helper-functions-backward-compatible}

```typescript
import {
  tableExists,
  getTableColumns,
  escapeIdentifier,
  isUniqueConstraintError,
  parseConnectionUrl,
  buildConnectionUrl,
  // Multi-tenant utilities
  getTenantSchemaName,
  filterTenantSchemas,
  // Error detection
  errorMatchers
} from '@kysera/dialects'

// Check table existence with schema
const exists = await tableExists(db, 'users', 'postgres', { schema: 'auth' })

// Get columns
const columns = await getTableColumns(db, 'users', 'mysql')

// Escape identifier
const escaped = escapeIdentifier('my-table', 'sqlite')

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

// Multi-tenant schema naming
const tenantSchema = getTenantSchemaName('acme')  // 'tenant_acme'

// Pre-built error matchers
if (errorMatchers.postgres.uniqueConstraint(error)) {
  console.log('Duplicate value!')
}
```

## Ekspor {#exports}

```typescript
// Types
export type {
  Dialect,                // 'postgres' | 'mysql' | 'sqlite' | 'mssql' (from @kysera/core)
  ConnectionConfig,       // Connection configuration interface
  DialectAdapter,         // Adapter interface
  DialectAdapterOptions,  // Adapter configuration options
  SchemaOptions,          // Schema-aware operation options
  DatabaseErrorLike       // Error object shape
} from './types'

// Factory and adapters
export {
  getAdapter,             // Get singleton adapter instance
  createDialectAdapter,   // Create new adapter instance
  registerAdapter,        // Register custom adapter
  type AdapterOptions     // Discriminated union of dialect + adapter options
} from './factory'

export {
  PostgresAdapter,        // PostgreSQL adapter class
  postgresAdapter,        // PostgreSQL singleton
  createPostgresAdapter,  // Factory function
  type PostgresAdapterOptions
} from './adapters/postgres'

export {
  MySQLAdapter,           // MySQL adapter class
  mysqlAdapter,           // MySQL singleton
  createMySQLAdapter,     // Factory function
  type MySQLAdapterOptions
} from './adapters/mysql'

export {
  SQLiteAdapter,          // SQLite adapter class
  sqliteAdapter,          // SQLite singleton
  createSQLiteAdapter,    // Factory function
  type SQLiteAdapterOptions
} from './adapters/sqlite'

export {
  MSSQLAdapter,           // MSSQL adapter class
  mssqlAdapter,           // MSSQL singleton
  createMSSQLAdapter,     // Factory function
  type MSSQLAdapterOptions
} from './adapters/mssql'

// Connection utilities
export {
  parseConnectionUrl,     // Parse database URL
  buildConnectionUrl,     // Build database URL
  getDefaultPort          // Get default port for dialect
} from './connection'

// Helper functions (standalone, backward compatible)
export {
  validateIdentifier,     // Validate SQL identifier
  assertValidIdentifier,  // Assert valid identifier (throws)
  tableExists,            // Check if table exists
  getTableColumns,        // Get table column names
  getTables,              // Get all tables
  escapeIdentifier,       // Escape SQL identifier
  getCurrentTimestamp,    // Get current timestamp expression
  formatDate,             // Format date for database
  isUniqueConstraintError,// Check unique constraint error
  isForeignKeyError,      // Check foreign key error
  isNotNullError,         // Check not-null constraint error
  getDatabaseSize,        // Get database size in bytes
  truncateAllTables,      // Truncate all tables (testing)
  // Schema utilities
  resolveSchema,          // Resolve schema name with validation
  qualifyTableName,       // Create qualified table name
  // Multi-tenant utilities
  getTenantSchemaName,    // Generate tenant schema name
  parseTenantSchemaName,  // Extract tenant ID from schema name
  isTenantSchema,         // Check if schema is a tenant schema
  filterTenantSchemas,    // Filter array to tenant schemas only
  extractTenantIds,       // Extract tenant IDs from schema array
  type TenantSchemaConfig,  // Multi-tenant configuration
  type SchemaCopyOptions,   // Standalone schema-copy options type (NOT the cloneSchema parameter)
  // Error detection utilities
  extractErrorInfo,       // Extract normalized error info
  createErrorMatcher,     // Create custom error matcher
  errorMatchers,          // Pre-built error matchers
  type ExtractedErrorInfo,  // Normalized error information
  type ErrorMatcherConfig   // Error matcher configuration
} from './helpers'
```

| Ekspor | Tujuan |
| --- | --- |
| `DatabaseErrorLike` | Bentuk objek kesalahan untuk deteksi kesalahan database |
| `postgresAdapter` | Instance adapter PostgreSQL default dengan skema 'public' |
| `mysqlAdapter` | Instance adapter MySQL default |
| `sqliteAdapter` | Instance adapter SQLite default |
| `mssqlAdapter` | Instance adapter MSSQL default dengan skema 'dbo' |

## Konsep Inti {#core-concepts}

### Pola Adapter {#adapter-pattern}

Antarmuka `DialectAdapter` menyediakan API terpadu untuk operasi khusus dialek:

```typescript
interface DialectAdapter {
  readonly dialect: Dialect
  readonly defaultSchema: string

  // Port and formatting
  getDefaultPort(): number | null
  getCurrentTimestamp(): string
  escapeIdentifier(identifier: string): string
  formatDate(date: Date): string

  // Error detection
  isUniqueConstraintError(error: unknown): boolean
  isForeignKeyError(error: unknown): boolean
  isNotNullError(error: unknown): boolean

  // Introspection (with optional schema support)
  tableExists(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<boolean>
  getTableColumns(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<string[]>
  getTables(db: Kysely<any>, options?: SchemaOptions): Promise<string[]>

  // Testing utilities (with optional schema support)
  getDatabaseSize(db: Kysely<any>, databaseName?: string): Promise<number>
  truncateTable(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<boolean>
  truncateAllTables(db: Kysely<any>, exclude?: string[], options?: SchemaOptions): Promise<void>
}
```

### Antarmuka SchemaOptions {#schemaoptions-interface}

Opsi untuk operasi database yang sadar skema:

```typescript
interface SchemaOptions {
  /**
   * Schema name for the operation.
   * - PostgreSQL: Defaults to 'public' if not specified
   * - MySQL: Uses DATABASE() (schema = database in MySQL)
   * - SQLite: Not supported (single schema only)
   * - MSSQL: Defaults to 'dbo' if not specified
   */
  schema?: string
}
```

**Contoh:**
```typescript
// Query tables in specific schema
await adapter.tableExists(db, 'users', { schema: 'auth' })

// Multi-tenant usage
await adapter.getTables(db, { schema: `tenant_${tenantId}` })
```

## Referensi API {#api-reference}

### Fungsi Factory {#factory-functions}

#### `getAdapter(dialect)` {#getadapterdialect}

Mendapatkan instance adapter singleton untuk dialek yang ditentukan.

<!-- doc-snippet: skip -->
```typescript
function getAdapter(dialect: Dialect): DialectAdapter

// Example
const adapter = getAdapter('postgres')
console.log(adapter.getDefaultPort())   // 5432
console.log(adapter.defaultSchema)      // 'public'
```

**Dialek yang didukung:** `postgres`, `mysql`, `sqlite`, `mssql`

#### `createDialectAdapter(dialect, options?)` {#createdialectadapterdialect-options}

Membuat instance adapter baru dengan opsi kustom.

```typescript standalone
import { createDialectAdapter } from '@kysera/dialects'

// Example - custom default schema
const adapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
console.log(adapter.defaultSchema)  // 'auth'
```

#### `registerAdapter(adapter)` {#registeradapteradapter}

Mendaftarkan adapter dialek kustom, menggantikan instance default.

<!-- doc-snippet: skip -->
```typescript
function registerAdapter(adapter: DialectAdapter): void

// Example
const customAdapter = new PostgresAdapter({ defaultSchema: 'custom' })
registerAdapter(customAdapter)
```

#### Tipe `AdapterOptions` {#adapteroptions-type}

Discriminated union yang memasangkan setiap dialek dengan opsi adapternya - berguna untuk menyimpan konfigurasi adapter sebagai satu nilai:

```typescript
type AdapterOptions =
  | { dialect: 'postgres'; options?: PostgresAdapterOptions }
  | { dialect: 'mysql'; options?: MySQLAdapterOptions }
  | { dialect: 'sqlite'; options?: SQLiteAdapterOptions }
  | { dialect: 'mssql'; options?: MSSQLAdapterOptions }

// Example
const config: AdapterOptions = { dialect: 'postgres', options: { defaultSchema: 'app' } }
const adapter = createDialectAdapter(config.dialect, config.options)
```

### Utilitas Koneksi {#connection-utilities}

#### `parseConnectionUrl(url)` {#parseconnectionurlurl}

Mengurai URL koneksi database menjadi objek konfigurasi.

```typescript standalone
import { parseConnectionUrl } from '@kysera/dialects'

// Examples
const config1 = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

const config2 = parseConnectionUrl('mysql://localhost/testdb')
// host: 'localhost', database: 'testdb', ssl: false. No port or credentials.
```

#### `buildConnectionUrl(dialect, config)` {#buildconnectionurldialect-config}

Membangun URL koneksi dari objek konfigurasi.

```typescript standalone
import { buildConnectionUrl } from '@kysera/dialects'

// Examples
const url = buildConnectionUrl('postgres', {
  host: 'localhost',
  database: 'mydb',
  user: 'admin',
  password: 'secret',
  ssl: true
})
// 'postgresql://admin:secret@localhost:5432/mydb?ssl=true'
```

#### `getDefaultPort(dialect)` {#getdefaultportdialect}

Mendapatkan port default untuk suatu dialek.

```typescript
getDefaultPort('postgres')  // 5432
getDefaultPort('mysql')     // 3306
getDefaultPort('sqlite')    // null
getDefaultPort('mssql')     // 1433
```

---

## Utilitas Multi-Tenant {#multi-tenant-utilities}

Utilitas untuk mengelola pola multi-tenancy berbasis skema per tenant.

### `getTenantSchemaName(tenantId, config?)` {#gettenantschemanametenantid-config}

Menghasilkan nama skema tenant dari ID tenant.

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'

// Examples
getTenantSchemaName('123')                        // 'tenant_123'
getTenantSchemaName('acme')                       // 'tenant_acme'
getTenantSchemaName('corp', { prefix: 'org_' })   // 'org_corp'
```

**Melempar:** Error jika nama skema yang dihasilkan tidak valid

### `parseTenantSchemaName(schemaName, config?)` {#parsetenantschemanameschemaname-config}

Mengekstrak ID tenant dari nama skema tenant.

```typescript standalone
import { parseTenantSchemaName } from '@kysera/dialects'

// Examples
parseTenantSchemaName('tenant_123')                       // '123'
parseTenantSchemaName('tenant_acme')                      // 'acme'
parseTenantSchemaName('public')                           // null
parseTenantSchemaName('org_corp', { prefix: 'org_' })     // 'corp'
```

### `isTenantSchema(schemaName, config?)` {#istenantschemaschemaname-config}

Memeriksa apakah nama skema cocok dengan pola skema tenant.

```typescript standalone
import { isTenantSchema } from '@kysera/dialects'

// Examples
isTenantSchema('tenant_123')                       // true
isTenantSchema('public')                           // false
isTenantSchema('org_corp', { prefix: 'org_' })     // true
```

### `filterTenantSchemas(schemas, config?)` {#filtertenantschemasschemas-config}

Memfilter array nama skema agar hanya menyisakan skema tenant.

<!-- doc-snippet: skip -->
```typescript
function filterTenantSchemas(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
filterTenantSchemas(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['tenant_1', 'tenant_2']
```

### `extractTenantIds(schemas, config?)` {#extracttenantidsschemas-config}

Mengekstrak ID tenant dari array nama skema.

<!-- doc-snippet: skip -->
```typescript
function extractTenantIds(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
extractTenantIds(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['1', '2']
```

### Antarmuka `TenantSchemaConfig` {#tenantschemaconfig-interface}

```typescript
interface TenantSchemaConfig {
  /** Prefix for tenant schema names (default: 'tenant_') */
  prefix?: string
}
```

---

## Utilitas Deteksi Kesalahan {#error-detection-utilities}

Utilitas untuk mendeteksi dan menangani kesalahan batasan database.

### `extractErrorInfo(error)` {#extracterrorinfoerror}

Mengekstrak dan menormalkan informasi kesalahan dari kesalahan database.

```typescript standalone
import { extractErrorInfo } from '@kysera/dialects'

const error = Object.assign(new Error('Unique constraint violation'), { code: '23505' })
const info = extractErrorInfo(error)
console.log(info.code)            // '23505'
console.log(info.message)         // 'unique constraint violation' (lowercase)
console.log(info.originalMessage) // 'Unique constraint violation'
console.log(info.number)          // undefined (an MSSQL error can have a number)
```

### Antarmuka `ExtractedErrorInfo` {#extractederrorinfo-interface}

```typescript
interface ExtractedErrorInfo {
  code: string                  // Error code (e.g., '23505')
  message: string               // Lowercase message for matching
  originalMessage: string       // Original error message
  number: number | undefined    // MSSQL error number
}
```

### `createErrorMatcher(config)` {#createerrormatcherconfig}

Membuat fungsi pencocok kesalahan kustom.

```typescript standalone
import { createErrorMatcher } from '@kysera/dialects'

// Example - create a unique constraint matcher
const isUniqueConstraint = createErrorMatcher({
  codes: ['23505'],
  messages: ['unique constraint']
})

const error = Object.assign(new Error('Duplicate email'), { code: '23505' })
if (isUniqueConstraint(error)) {
  console.log('Duplicate value!')
}
```

### Antarmuka `ErrorMatcherConfig` {#errormatcherconfig-interface}

```typescript
interface ErrorMatcherConfig {
  codes?: string[]      // PostgreSQL/MySQL error codes
  numbers?: number[]    // MSSQL error numbers
  messages?: string[]   // Message substrings (case-insensitive)
}
```

### Objek `errorMatchers` {#errormatchers-object}

Pencocok kesalahan bawaan untuk semua dialek:

```typescript standalone
import { errorMatchers } from '@kysera/dialects'

function classify(dialect: keyof typeof errorMatchers, error: unknown) {
  const match = errorMatchers[dialect]
  if (match.uniqueConstraint(error)) return 'duplicate'
  if (match.foreignKey(error)) return 'foreign-key'
  if (match.notNull(error)) return 'missing-value'
  return 'unknown'
}

// PostgreSQL codes 23505, 23503, 23502
classify('postgres', { code: '23505' }) // 'duplicate'
// MySQL codes ER_DUP_ENTRY, ER_NO_REFERENCED_ROW_2, ER_BAD_NULL_ERROR
classify('mysql', { code: 'ER_NO_REFERENCED_ROW_2' }) // 'foreign-key'
// SQLite reports UNIQUE, FOREIGN KEY and NOT NULL constraint failures in messages.
classify('sqlite', new Error('NOT NULL constraint failed: users.name')) // 'missing-value'
// SQL Server numbers 2627/2601, 547, 515
classify('mssql', { number: 2601 }) // 'duplicate'
```

**Contoh:**
```typescript
import { errorMatchers } from '@kysera/dialects'

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    console.log('Duplicate email')
  } else if (errorMatchers.postgres.foreignKey(error)) {
    console.log('Invalid foreign key reference')
  }
}
```

---

## Utilitas Skema {#schema-utilities}

### `resolveSchema(defaultSchema, options?)` {#resolveschemadefaultschema-options}

Menyelesaikan nama skema dengan validasi.

```typescript standalone
import { resolveSchema } from '@kysera/dialects'

// Examples
resolveSchema('public', { schema: 'auth' })  // 'auth'
resolveSchema('public', {})                  // 'public'
resolveSchema('public')                      // 'public'
```

**Melempar:** Error jika nama skema tidak valid

### `qualifyTableName(schema, tableName, escapeIdentifierFn)` {#qualifytablenameschema-tablename-escapeidentifierfn}

Membuat nama tabel terkualifikasi dengan awalan skema.

```typescript standalone
import { qualifyTableName, escapeIdentifier } from '@kysera/dialects'

qualifyTableName('auth', 'users', id => escapeIdentifier(id, 'postgres'))
// PostgreSQL: "auth"."users"

qualifyTableName('app', 'users', id => escapeIdentifier(id, 'mysql'))
// MySQL: `app`.`users`
```

### `validateIdentifier(name)` {#validateidentifiername}

Memvalidasi identifier SQL (nama tabel, nama kolom, nama skema).

```typescript standalone
import { validateIdentifier } from '@kysera/dialects'

// Examples
validateIdentifier('users')           // true
validateIdentifier('public.users')    // true
validateIdentifier('_private_table')  // true
validateIdentifier('123invalid')      // false (starts with number)
validateIdentifier('table-name')      // false (contains hyphen)
validateIdentifier('')                // false (empty)
```

**Aturan:**
- Harus dimulai dengan huruf atau garis bawah
- Dapat berisi huruf, angka, garis bawah, dan titik
- Maksimum 128 karakter

### `assertValidIdentifier(name, context?)` {#assertvalididentifiername-context}

Memastikan bahwa identifier valid, melempar kesalahan jika tidak.

<!-- doc-snippet: skip -->
```typescript
function assertValidIdentifier(name: string, context?: string): void

// Examples
assertValidIdentifier('users', 'table name')     // passes
assertValidIdentifier('123bad', 'table name')    // throws: "Invalid table name: 123bad"
```

---

## Adapter PostgreSQL {#postgresql-adapter}

### PostgresAdapterOptions {#postgresadapteroptions}

```typescript
interface PostgresAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

### Membuat Adapter {#creating-an-adapter}

```typescript standalone
import { consoleLogger } from '@kysera/core'
import { createPostgresAdapter } from '@kysera/dialects'

// Default (public schema)
const adapter = createPostgresAdapter()

// Custom default schema
const authAdapter = createPostgresAdapter({ defaultSchema: 'auth' })

// With logger
const customAdapter = createPostgresAdapter({
  defaultSchema: 'app',
  logger: consoleLogger
})
```

### Metode Manajemen Skema {#schema-management-methods}

Adapter PostgreSQL menyediakan kemampuan manajemen skema yang lengkap:

#### `schemaExists(db, schemaName)` {#schemaexistsdb-schemaname}

Memeriksa apakah suatu skema ada.

```typescript
const exists = await adapter.schemaExists(db, 'auth')
```

#### `getSchemas(db)` {#getschemasdb}

Mendapatkan semua skema (tidak termasuk skema sistem: `pg_%`, `information_schema`).

```typescript
const schemas = await adapter.getSchemas(db)
// ['public', 'auth', 'admin', 'tenant_1', 'tenant_2']
```

#### `createSchema(db, schemaName, options?)` {#createschemadb-schemaname-options}

Membuat skema baru.

```typescript
// Basic usage
await adapter.createSchema(db, 'tenant_123')

// With IF NOT EXISTS
await adapter.createSchema(db, 'tenant_123', { ifNotExists: true })
```

**Mengembalikan:** `true` jika dibuat, `false` jika sudah ada

#### `dropSchema(db, schemaName, options?)` {#dropschemadb-schemaname-options}

Menghapus skema.

```typescript
// Basic usage
await adapter.dropSchema(db, 'tenant_123')

// With IF EXISTS
await adapter.dropSchema(db, 'tenant_123', { ifExists: true })

// With CASCADE (drops all contained objects)
await adapter.dropSchema(db, 'tenant_123', { ifExists: true, cascade: true })
```

**Skema yang dilindungi** (tidak dapat dihapus):
- `public`
- `pg_catalog`
- `information_schema`

### Metode Inspeksi Skema {#schema-inspection-methods}

#### `getSchemaInfo(db, schemaName)` {#getschemainfodb-schemaname}

Mendapatkan informasi terperinci tentang suatu skema.

```typescript
const info = await adapter.getSchemaInfo(db, 'tenant_123')
// {
//   name: 'tenant_123',
//   tableCount: 15,
//   owner: 'app_user',
//   sizeBytes: 1048576
// }
```

#### `getSchemaIndexes(db, options?)` {#getschemaindexesdb-options}

Mendapatkan informasi indeks untuk semua tabel dalam suatu skema.

```typescript
const indexes = await adapter.getSchemaIndexes(db, { schema: 'auth' })
// [
//   {
//     tableName: 'users',
//     indexName: 'users_pkey',
//     indexType: 'btree',
//     isUnique: true,
//     isPrimary: true,
//     columns: ['id']
//   },
//   {
//     tableName: 'users',
//     indexName: 'users_email_idx',
//     indexType: 'btree',
//     isUnique: true,
//     isPrimary: false,
//     columns: ['email']
//   }
// ]
```

#### `getSchemaForeignKeys(db, options?)` {#getschemaforeignkeysdb-options}

Mendapatkan relasi foreign key dalam suatu skema.

```typescript
const fks = await adapter.getSchemaForeignKeys(db, { schema: 'public' })
// [
//   {
//     constraintName: 'posts_user_id_fkey',
//     tableName: 'posts',
//     columnName: 'user_id',
//     referencedSchema: 'public',
//     referencedTable: 'users',
//     referencedColumn: 'id',
//     onDelete: 'CASCADE',
//     onUpdate: 'CASCADE'
//   }
// ]
```

### Manajemen Search Path {#search-path-management}

#### `getSearchPath(db)` {#getsearchpathdb}

Mendapatkan pengaturan search_path saat ini.

```typescript
const path = await adapter.getSearchPath(db)
// ['public', 'tenant_123']
```

#### `setSearchPath(db, schemas)` {#setsearchpathdb-schemas}

Mengatur search path untuk sesi saat ini. Placeholder PostgreSQL yang tepat `$user` didukung bersama nama skema sederhana.

```typescript
await adapter.setSearchPath(db, ['tenant_123', 'public'])
```

#### `withSearchPath(db, schemas, fn)` {#withsearchpathdb-schemas-fn}

Menjalankan fungsi dengan search path sementara dan memulihkan pengaturan sebelumnya secara persis, termasuk path kosong. Saat menggunakan pool, peroleh satu koneksi untuk seluruh operasi. Gunakan koneksi ini untuk setiap kueri dalam callback.

```typescript
const result = await db.connection().execute(conn =>
  adapter.withSearchPath(conn, ['tenant_123'], () =>
    conn.selectFrom('users').selectAll().execute()
  )
)
```

### Metode Kloning Skema {#schema-cloning-methods}

#### `cloneSchema(db, sourceSchema, targetSchema, options?)` {#cloneschemadb-sourceschema-targetschema-options}

Mengkloning struktur skema (tabel, indeks, batasan) ke skema baru.

```typescript
// Clone structure only
await adapter.cloneSchema(db, 'template', 'tenant_456')

// Clone with data
await adapter.cloneSchema(db, 'template', 'tenant_456', { includeData: true })

// Exclude certain tables
await adapter.cloneSchema(db, 'template', 'tenant_456', { excludeTables: ['logs'] })
```

**Opsi:** `{ includeData?: boolean; excludeTables?: string[] }`
- `includeData` - Sertakan data tabel (default: `false`)
- `excludeTables` - Tabel yang dikecualikan dari pengkloningan

:::note
Tipe `SchemaCopyOptions` yang diekspor adalah tipe pembantu mandiri dan **bukan** tipe parameter dari `cloneSchema()` - khususnya, bidang `includeTables` miliknya tidak didukung oleh `cloneSchema()`.
:::

#### `compareSchemas(db, schema1, schema2)` {#compareschemasdb-schema1-schema2}

Membandingkan dua skema dan mengembalikan perbedaannya.

```typescript
const diff = await adapter.compareSchemas(db, 'template', 'tenant_123')
// {
//   onlyInFirst: ['archived_users'],
//   onlyInSecond: ['custom_settings'],
//   inBoth: ['users', 'posts']
// }
```

---

## Adapter MySQL {#mysql-adapter}

### MySQLAdapterOptions {#mysqladapteroptions}

```typescript
interface MySQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="Perilaku Skema MySQL"}
Di MySQL, "skema" dan "database" adalah sinonim. Opsi `schema` dipetakan ke konteks database saat ini. String kosong berarti menggunakan database saat ini (`DATABASE()`).
:::

### Membuat Adapter {#creating-an-adapter-1}

```typescript standalone
import { createMySQLAdapter } from '@kysera/dialects'

// Default (current database)
const adapter = createMySQLAdapter()

// Specific database as default
const customAdapter = createMySQLAdapter({ defaultSchema: 'my_database' })
```

### Perilaku Khusus Dialek {#dialect-specific-behavior}

```typescript
const adapter = getAdapter('mysql')

adapter.getDefaultPort()                    // 3306
adapter.getCurrentTimestamp()               // 'CURRENT_TIMESTAMP'
adapter.escapeIdentifier('my-table')        // `my-table`
adapter.formatDate(new Date())              // 'YYYY-MM-DD HH:MM:SS.mmm' (includes milliseconds)
adapter.isUniqueConstraintError(e)          // code 'ER_DUP_ENTRY' or '1062'
adapter.isForeignKeyError(e)                // code '1451', '1452'
adapter.isNotNullError(e)                   // code 'ER_BAD_NULL_ERROR' or '1048'
```

---

## Adapter SQLite {#sqlite-adapter}

### SQLiteAdapterOptions {#sqliteadapteroptions}

```typescript
interface SQLiteAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="Perilaku Skema SQLite"}
Nilai `defaultSchema` adalah `'main'`. Skema selain `'main'` yang diteruskan melalui SchemaOptions menargetkan database yang di-`ATTACH` dengan nama tersebut - kueri introspeksi kemudian melewati `<schema>.sqlite_master` dan nama tabel terkualifikasi. Tanpa database yang dilampirkan, hanya `'main'` yang ada.
:::

### Membuat Adapter {#creating-an-adapter-2}

```typescript standalone
import { createSQLiteAdapter } from '@kysera/dialects'

const adapter = createSQLiteAdapter()
```

### Perilaku Khusus Dialek {#dialect-specific-behavior-1}

```typescript
const adapter = getAdapter('sqlite')

adapter.getDefaultPort()                    // null (file-based)
adapter.getCurrentTimestamp()               // "datetime('now')"
adapter.escapeIdentifier('my-table')        // "my-table"
adapter.formatDate(new Date())              // ISO string
adapter.isUniqueConstraintError(e)          // message 'UNIQUE constraint failed'
adapter.isForeignKeyError(e)                // message 'FOREIGN KEY constraint failed'
adapter.isNotNullError(e)                   // message 'NOT NULL constraint failed'
```

---

## Adapter MSSQL {#mssql-adapter}

### MSSQLAdapterOptions {#mssqladapteroptions}

```typescript
interface MSSQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

Mendukung SQL Server 2017+, Azure SQL Database, dan Azure SQL Edge.

### Membuat Adapter {#creating-an-adapter-3}

```typescript standalone
import { createMSSQLAdapter } from '@kysera/dialects'

// Default (dbo schema)
const adapter = createMSSQLAdapter()

// Custom default schema
const customAdapter = createMSSQLAdapter({ defaultSchema: 'app' })
```

### Metode Manajemen Skema (MSSQL) {#schema-management-methods-mssql}

Adapter MSSQL menyediakan manajemen skema yang serupa dengan PostgreSQL:

```typescript
// Check if schema exists
const exists = await adapter.schemaExists(db, 'auth')

// Get all schemas (excludes system schemas)
const schemas = await adapter.getSchemas(db)
// ['dbo', 'auth', 'admin', ...]

// Create a new schema
await adapter.createSchema(db, 'auth')

// Drop a schema
await adapter.dropSchema(db, 'auth')
```

**Skema yang dilindungi** (tidak dapat dihapus):
- `dbo`
- `sys`
- `INFORMATION_SCHEMA`
- `guest`

### Perilaku Khusus Dialek {#dialect-specific-behavior-2}

```typescript
const adapter = getAdapter('mssql')

adapter.getDefaultPort()                    // 1433
adapter.getCurrentTimestamp()               // 'GETDATE()'
adapter.escapeIdentifier('my-table')        // [my-table]
adapter.formatDate(new Date())              // 'YYYY-MM-DD HH:MM:SS.mmm'
adapter.defaultSchema                       // 'dbo'
adapter.isUniqueConstraintError(e)          // number 2627 or 2601
adapter.isForeignKeyError(e)                // number 547
adapter.isNotNullError(e)                   // number 515
```

**Kode kesalahan khusus MSSQL:**
- `2627` - Pelanggaran batasan unique (PRIMARY KEY)
- `2601` - Pelanggaran batasan unique (UNIQUE INDEX)
- `547` - Pelanggaran batasan foreign key
- `515` - Pelanggaran batasan NOT NULL

---
## Kasus Penggunaan dan Contoh {#use-cases-and-examples}

### 1. Aplikasi SaaS Multi-Tenant {#1-multi-tenant-saas-application}

Pola isolasi skema per tenant:

```typescript
import {
  createPostgresAdapter,
  getTenantSchemaName,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

const adapter = createPostgresAdapter()

// Tenant provisioning
async function createTenant(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)  // 'tenant_acme'

  // Create tenant schema from template
  await adapter.createSchema(db, schema)
  await adapter.cloneSchema(db, 'template', schema)

  return schema
}

// List all tenants
async function listTenants(db: Kysely<any>) {
  const schemas = await adapter.getSchemas(db)
  return extractTenantIds(schemas)  // ['acme', 'globex', '123']
}

// Tenant cleanup
async function deleteTenant(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)
  await adapter.dropSchema(db, schema, { cascade: true })
}

// Query within tenant context
async function getTenantUsers(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)

  return db.connection().execute(conn =>
    adapter.withSearchPath(conn, [schema], () =>
      conn.selectFrom('users').selectAll().execute()
    )
  )
}
```

### 2. Penanganan Error yang Elegan {#2-graceful-error-handling}

Deteksi dan tangani pelanggaran constraint database:

```typescript
import { getAdapter, errorMatchers, extractErrorInfo } from '@kysera/dialects'

async function createUser(db: Kysely<Database>, data: UserInput) {
  try {
    return await db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
  } catch (error) {
    const info = extractErrorInfo(error)

    if (errorMatchers.postgres.uniqueConstraint(error)) {
      throw new ConflictError(`User with email ${data.email} already exists`)
    }
    if (errorMatchers.postgres.foreignKey(error)) {
      throw new BadRequestError('Invalid organization reference')
    }
    if (errorMatchers.postgres.notNull(error)) {
      throw new BadRequestError(`Missing required field: ${info.originalMessage}`)
    }

    throw error  // Unknown error
  }
}
```

### 3. Validasi Skema Database {#3-database-schema-validation}

Validasi state migrasi dan konsistensi skema:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

async function validateDatabase(db: Kysely<any>) {
  const adapter = createPostgresAdapter()

  // Check migrations table
  const hasMigrations = await adapter.tableExists(db, 'kysely_migrations')
  if (!hasMigrations) {
    throw new Error('Migrations table not found. Run migrations first.')
  }

  // Validate required tables
  const requiredTables = ['users', 'posts', 'comments']
  const existingTables = await adapter.getTables(db)

  const missingTables = requiredTables.filter(t => !existingTables.includes(t))
  if (missingTables.length > 0) {
    throw new Error(`Missing tables: ${missingTables.join(', ')}`)
  }

  // Validate indexes exist
  const indexes = await adapter.getSchemaIndexes(db)
  const requiredIndexes = ['users_email_idx', 'posts_user_id_idx']

  const indexNames = indexes.map(i => i.indexName)
  const missingIndexes = requiredIndexes.filter(i => !indexNames.includes(i))

  if (missingIndexes.length > 0) {
    console.warn(`Missing indexes: ${missingIndexes.join(', ')}`)
  }

  console.log('✓ Database validation passed')
}
```

### 4. Deteksi Schema Drift {#4-schema-drift-detection}

Bandingkan skema untuk mendeteksi pergeseran (drift):

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

async function detectSchemaDrift(db: Kysely<any>, tenantId: string) {
  const adapter = createPostgresAdapter()
  const tenantSchema = `tenant_${tenantId}`

  const diff = await adapter.compareSchemas(db, 'template', tenantSchema)

  if (diff.onlyInFirst.length > 0) {
    console.warn(`Tables missing in tenant schema: ${diff.onlyInFirst.join(', ')}`)
  }

  if (diff.onlyInSecond.length > 0) {
    console.info(`Custom tables in tenant schema: ${diff.onlyInSecond.join(', ')}`)
  }

  return {
    hasDrift: diff.onlyInFirst.length > 0,
    missingTables: diff.onlyInFirst,
    extraTables: diff.onlyInSecond
  }
}
```

### 5. Utilitas Pengujian {#5-testing-utilities}

Bersihkan state database di antara pengujian:

```typescript
import { getAdapter } from '@kysera/dialects'
import { beforeEach, describe, it } from 'vitest'

describe('User Repository', () => {
  const adapter = getAdapter('postgres')

  beforeEach(async () => {
    // Truncate all tables except migrations
    await adapter.truncateAllTables(db, ['kysely_migrations'])
  })

  it('creates user', async () => {
    const user = await createUser({ email: 'test@example.com' })
    expect(user.email).toBe('test@example.com')
  })
})
```

### 6. Pemantauan Database {#6-database-monitoring}

Pantau ukuran database dan skema:

```typescript
import { createPostgresAdapter, filterTenantSchemas } from '@kysera/dialects'

async function monitorDatabase(db: Kysely<any>) {
  const adapter = createPostgresAdapter()

  // Total database size
  const totalSize = await adapter.getDatabaseSize(db)
  console.log(`Total database size: ${(totalSize / 1024 / 1024).toFixed(2)} MB`)

  // Per-schema sizes
  const schemas = await adapter.getSchemas(db)
  const tenantSchemas = filterTenantSchemas(schemas)

  for (const schema of tenantSchemas) {
    const info = await adapter.getSchemaInfo(db, schema)
    console.log(`${schema}: ${info.tableCount} tables, ${(info.sizeBytes / 1024).toFixed(2)} KB`)
  }
}
```

---

## Praktik Terbaik {#best-practices}

1. **Gunakan adapter dibandingkan fungsi helper:**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - single adapter lookup
   const adapter = getAdapter('postgres')
   const exists = await adapter.tableExists(db, 'users')
   const columns = await adapter.getTableColumns(db, 'users')

   // ❌ Avoid - multiple adapter lookups
   const exists = await tableExists(db, 'users', 'postgres')
   const columns = await getTableColumns(db, 'users', 'postgres')
   ```

2. **Simpan dialek dalam konfigurasi:**

   ```typescript
   // ✅ Good - single source of truth
   const config = { dialect: 'postgres' as Dialect }
   const adapter = getAdapter(config.dialect)
   ```

3. **Gunakan error matcher bawaan:**

   ```typescript
   // ✅ Good - consistent error handling
   import { errorMatchers } from '@kysera/dialects'

   if (errorMatchers.postgres.uniqueConstraint(error)) {
     // Handle duplicate
   }
   ```

4. **Gunakan utilitas multi-tenant untuk penamaan skema:**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - consistent naming
   import { getTenantSchemaName } from '@kysera/dialects'
   const schema = getTenantSchemaName(tenantId)

   // ❌ Avoid - manual concatenation
   const schema = `tenant_${tenantId}`
   ```

5. **Gunakan withSearchPath untuk konteks tenant:**

   ```typescript
   await db.connection().execute(conn =>
     adapter.withSearchPath(conn, [tenantSchema], () =>
       conn.selectFrom('users').selectAll().execute()
     )
   )
   ```

6. **Kecualikan migrasi dari proses truncate:**

   ```typescript
   // ✅ Good - preserve migration history
   await adapter.truncateAllTables(db, ['kysely_migrations'])

   // ❌ Avoid - truncating everything
   await adapter.truncateAllTables(db)
   ```

---

## Pertimbangan Performa {#performance-considerations}

- **Pencarian adapter cepat:** Instance singleton di-cache
- **Caching proxy skema:** proxy `withSchema()` milik executor menggunakan cache LRU (hingga 100 skema) - fitur ini berada di [@kysera/executor](/id/docs/api/executor), bukan di paket ini
- **Kueri introspeksi:** Menggunakan `information_schema` (cepat untuk skema kecil)
- **Operasi truncate:** Menggunakan optimasi spesifik database (CASCADE, RESTART IDENTITY)
- **Deteksi error:** Pencocokan string/kode berlangsung cepat (tanpa regex)

---

## Dukungan Lintas Runtime {#cross-runtime-support}

Berjalan di Node.js >=22, Bun >=1.0, dan Deno (eksperimental):

```typescript standalone
import { getAdapter } from '@kysera/dialects'
import { Pool } from 'pg'
import Database from 'better-sqlite3'

// Node.js and Bun can both use pg. Match the adapter to the actual driver.
function openPostgres(connectionString: string) {
  return { pool: new Pool({ connectionString }), adapter: getAdapter('postgres') }
}

// The native SQLite driver below is for Node.js.
function openSqlite(filename: string) {
  return { connection: new Database(filename), adapter: getAdapter('sqlite') }
}
```

---

## Paket Terkait {#related-packages}

- [@kysera/core](/id/docs/api/core) - Utilitas dan tipe inti
- [@kysera/executor](/id/docs/api/executor) - Lapisan eksekusi terpadu (menggunakan dialek)
- [@kysera/repository](/id/docs/api/repository) - Pola repository (menggunakan dialek)
- [@kysera/dal](/id/docs/api/dal) - Lapisan akses data fungsional (menggunakan dialek)
- [@kysera/rls](/id/docs/api/rls) - Row-Level Security dengan dukungan skema
