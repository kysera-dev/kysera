---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Referensi API paket utilitas inti"
slug: "/id/docs/api/core"
locale: "id"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Utilitas inti minimal untuk operasi basis data dengan Kysely.

**Versi:** 0.10.7

## Instalasi {#installation}

```bash
npm install @kysera/core
```

## Ringkasan {#overview}

**Dependensi:** `@kysera/executor` (dideklarasikan sebagai dependensi runtime, tetapi hanya digunakan untuk impor tipe — tidak menambahkan jalur kode runtime) (peer: kysely >=0.29.0)
**Dukungan Basis Data:** PostgreSQL, MySQL, SQLite, MSSQL

## Ekspor {#exports}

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

:::info{title="Modul yang Dipindahkan ke Paket Terpisah"}
Modul berikut telah dipindahkan ke paket khusus untuk tree-shaking dan pemisahan tanggung jawab yang lebih baik:

- **Utilitas debug** → [`@kysera/debug`](/id/docs/api/debug)
- **Pemeriksaan kesehatan, coba ulang, circuit breaker, shutdown** → [`@kysera/infra`](/id/docs/api/infra)
- **Utilitas pengujian** → [`@kysera/testing`](/id/docs/api/testing)
  :::

## Modul {#modules}

### [Error](/id/docs/api/core/errors) {#errors}

Penguraian error multi-basis data dengan error bertipe.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Sistem kode error terpadu juga dapat diimpor:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Objek konstan dengan setiap kode error terpadu (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Tipe union dari semua string kode
- `isValidErrorCode(code)` - Type guard untuk string yang tidak diketahui
- `getErrorCategory(code)` - Mengembalikan prefiks kategori kode (misalnya `'DB'`, `'VALIDATION'`; `'UNKNOWN'` jika tidak berprefiks)

### [Paginasi](/id/docs/api/core/pagination) {#pagination}

Paginasi berbasis offset dan kursor dengan batas yang dapat dikonfigurasi.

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

**Batas Paginasi** (konstanta internal — diterapkan secara otomatis, tidak diekspor):
- Nomor halaman maksimum: 1.000.000
- Item maksimum per halaman: 10.000
- Batas default: 20 item
- `limit: 0` diperlakukan sebagai kasus khusus: tidak ada baris yang diambil (`data: []`); `paginate()` tetap menjalankan kueri COUNT dan melaporkan `totalPages: 0`
- Batas ini mencegah beban basis data dan penggunaan memori yang berlebihan

### Helper Kueri {#query-helpers}

Fungsi utilitas ringan untuk pola kueri umum.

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

### [Logger](/id/docs/api/core/logger) {#logger}

Antarmuka logging yang dapat dikonfigurasi.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Keamanan Kursor {#cursor-security}

Fungsi kriptografi untuk mengamankan kursor paginasi dengan penandatanganan HMAC dan enkripsi AES-256-GCM.

:::caution{title="Persyaratan panjang rahasia"}
Semua fungsi cursor-crypto akan **melempar error** jika rahasia lebih pendek dari 32 karakter. Buat rahasia yang kuat (misalnya `openssl rand -hex 32`) dan berikan melalui konfigurasi.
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

**Ekspor:**
- `signCursor(cursor, secret, algorithm?)` - Menandatangani kursor dengan HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` - Memverifikasi dan mengekstrak kursor
- `encryptCursor(cursor, secret)` - Mengenkripsi kursor dengan AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` - Mendekripsi kursor
- `CursorSecurityOptions` - Tipe opsi keamanan

**CursorSecurityOptions** (diterima oleh `paginateCursor` melalui opsi `security`):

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

### Deteksi Dialek {#dialect-detection}

Deteksi dialek basis data otomatis dari instans Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Ekspor:**
- `detectDialect(executor)` - Mendeteksi dialek basis data dari instans Kysely
- `Dialect` - Tipe untuk dialek yang didukung

### Versi {#version}

Informasi versi paket.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Ekspor:**
- `VERSION` - Konstanta versi paket saat ini

## Tipe {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Tipe parameter yang tepat untuk fungsi yang harus menerima executor sadar-plugin serta instans dan transaksi Kysely biasa. Gunakan ini alih-alih `Executor<DB>` setiap kali `KyseraExecutor` (dari `@kysera/executor`) mungkin diteruskan:

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Antarmuka Umum {#common-interfaces}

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

### Antarmuka Logger {#logger-interface}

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

### Antarmuka Helper Kueri {#query-helper-interfaces}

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

## API Helper Kueri {#query-helpers-api}

### applyOffset {#applyoffset}

Terapkan limit/offset ke kueri tanpa menghitung total. Alternatif ringan untuk `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Fitur:**

- Tanpa kueri COUNT(\*) (~50% lebih cepat daripada paginate pada tabel besar)
- Tanpa batas default — mengabaikan `limit` membuat kueri tidak terbatas; jika diberikan, nilainya dijepit antara 1-100 (mencegah kueri besar yang tidak disengaja)
- Offset tidak boleh negatif
- Kompatibel dengan SQLite: ketika `offset` digunakan tanpa `limit`, LIMIT yang besar ditambahkan secara otomatis karena SQLite mewajibkan LIMIT bersama OFFSET. Penanganan ini juga berlaku ketika dialek tidak diketahui (default aman) — teruskan `dialect` untuk melewatinya pada basis data non-SQLite yang diketahui

**Kasus penggunaan:** Infinite scroll, tombol "Muat Lebih Banyak", daftar sederhana tanpa jumlah total.

### formatTimestampForDb {#formattimestampfordb}

Memformat `Date` menjadi string stempel waktu yang kompatibel dengan basis data.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Output khusus dialek:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — basis data ini menolak pemisah `T` dan akhiran `Z` ISO 8601 pada kolom DATETIME/TIMESTAMP
- `postgres` / `sqlite` (dan default): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Contoh:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Gunakan ini alih-alih `new Date().toISOString()` saat menulis stempel waktu secara manual, agar formatnya tetap benar di seluruh dialek.

### applyDateRange {#applydaterange}

Terapkan filter rentang tanggal ke kueri.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Fitur:**

- Kedua batas bersifat inklusif (`>=` dan `<=`)
- Menangani objek Date (mengonversi ke string ISO)
- Mengembalikan kueri tanpa perubahan jika baik from maupun to tidak diberikan

### executeCount {#executecount}

Menjalankan kueri count dan mengembalikan hasil numerik.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Contoh:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Menjalankan kueri count berkelompok dan mengembalikan jumlah per kelompok.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Contoh:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Paginasi berbasis kursor sederhana yang menggunakan kolom `id` dalam urutan menaik. Pembungkus praktis di sekitar `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Contoh:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Utilitas Dasar Plugin {#plugin-base-utilities}

Core menyediakan abstraksi dasar untuk membuat plugin Kysera, mengurangi boilerplate dan memastikan perilaku yang konsisten di seluruh ekosistem plugin.

### BasePluginOptions {#basepluginoptions}

Opsi umum yang digunakan bersama oleh semua plugin Kysera.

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

**Antarmuka BasePluginOptions:**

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

Membuat konfigurasi plugin yang telah diselesaikan dengan nilai default diterapkan.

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

**Mengembalikan:**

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

Memeriksa apakah sebuah plugin harus memproses tabel tertentu, dengan mematuhi konfigurasi whitelist/blacklist. Gunakan ini alih-alih menulis penyaringan tabel secara manual di plugin kustom.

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

**Aturan:** whitelist `tables` yang tidak kosong akan diutamakan (hanya tabel yang terdaftar yang cocok, `excludeTables` diabaikan); jika tidak, blacklist `excludeTables` yang tidak kosong menolak entrinya; jika keduanya tidak diatur (atau berupa array kosong), setiap tabel cocok.

**Contoh:**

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

Karena `BasePluginOptions` memperluas `TableFilterConfig`, objek konfigurasi yang dihasilkan oleh `createPluginConfig()` dapat langsung diteruskan.

### createPluginMetadata() {#createpluginmetadata}

Membuat metadata plugin dengan default opsional.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Mengembalikan:**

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

Nilai prioritas yang direkomendasikan untuk berbagai jenis plugin. Prioritas lebih tinggi = berjalan lebih dulu.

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

**Urutan Eksekusi:**

1. **CONTEXT (1100)** - Perutean skema, pembatasan cakupan permintaan (misalnya `schemaPlugin` milik `@kysera/executor`) — berjalan sebelum keamanan sehingga plugin keamanan dapat membaca konteks yang telah diselesaikan (seperti `metadata.__resolvedSchema`)
2. **SECURITY (1000)** - RLS, filter autentikasi
3. **FILTER (500)** - Soft delete, isolasi tenant
4. **TRANSFORM (100)** - Stempel waktu, transformasi data
5. **AUDIT (50)** - Pencatatan audit, pelacakan perubahan
6. **DEFAULT (0)** - Plugin tanpa prioritas eksplisit
7. **DEBUG (-100)** - Pencatatan kueri, pemrofilan

**Contoh:**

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

## Panduan Migrasi {#migration-guide}

Jika Anda meningkatkan dari versi sebelumnya saat utilitas ini masih berada di `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
