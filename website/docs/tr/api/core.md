---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Çekirdek yardımcı araçlar paketi API referansı"
slug: "/tr/docs/api/core"
locale: "tr"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Kysely ile veritabanı işlemleri için minimal çekirdek yardımcı araçlar.

**Sürüm:** 0.10.7

## Kurulum {#installation}

```bash
npm install @kysera/core
```

## Genel Bakış {#overview}

**Bağımlılıklar:** `@kysera/executor` (çalışma zamanı bağımlılığı olarak bildirilir, ancak yalnızca tür içe aktarımları için kullanılır — çalışma zamanı kod yolu eklemez) (eş bağımlılık: kysely >=0.29.0)
**Veritabanı Desteği:** PostgreSQL, MySQL, SQLite, MSSQL

## Dışa Aktarımlar {#exports}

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

:::info{title="Ayrı Paketlere Taşınan Modüller"}
Daha iyi tree-shaking ve sorumlulukların ayrılması amacıyla aşağıdaki modüller kendi özel paketlerine taşınmıştır:

- **Hata ayıklama yardımcı araçları** → [`@kysera/debug`](/tr/docs/api/debug)
- **Sağlık kontrolleri, yeniden deneme, devre kesici, kapatma** → [`@kysera/infra`](/tr/docs/api/infra)
- **Test yardımcı araçları** → [`@kysera/testing`](/tr/docs/api/testing)
  :::

## Modüller {#modules}

### [Hatalar](/tr/docs/api/core/errors) {#errors}

Tür güvenli hatalarla çoklu veritabanı hata ayrıştırma.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Birleşik hata kodu sistemi de içe aktarılabilir:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - Tüm birleşik hata kodlarını içeren sabit nesne (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` - Tüm kod dizelerinin birleşim türü
- `isValidErrorCode(code)` - Bilinmeyen dizeler için tür koruyucusu (type guard)
- `getErrorCategory(code)` - Kodun kategori ön ekini döndürür (ör. `'DB'`, `'VALIDATION'`; ön eki yoksa `'UNKNOWN'`)

### [Sayfalama](/tr/docs/api/core/pagination) {#pagination}

Yapılandırılabilir sınırlarla ofset (offset) ve imleç (cursor) tabanlı sayfalama.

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

**Sayfalama Sınırları** (dahili sabitler — otomatik olarak uygulanır, dışa aktarılmaz):
- Maksimum sayfa numarası: 1.000.000
- Sayfa başına maksimum öğe sayısı: 10.000
- Varsayılan limit: 20 öğe
- `limit: 0` özel bir durum olarak kabul edilir: hiçbir satır getirilmez (`data: []`); `paginate()` yine de COUNT sorgusunu çalıştırır ve `totalPages: 0` bildirir
- Bu sınırlar aşırı veritabanı yükünü ve bellek kullanımını önler

### Sorgu Yardımcıları {#query-helpers}

Yaygın sorgu kalıpları için hafif yardımcı fonksiyonlar.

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

### [Günlükleyici](/tr/docs/api/core/logger) {#logger}

Yapılandırılabilir günlükleme arayüzü.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### İmleç Güvenliği {#cursor-security}

Sayfalama imleçlerini HMAC imzalama ve AES-256-GCM şifreleme ile güvence altına almaya yönelik kriptografik fonksiyonlar.

:::caution{title="Gizli anahtar uzunluğu gereksinimi"}
Tüm cursor-crypto fonksiyonları, gizli anahtar 32 karakterden kısaysa **hata fırlatır**. Güçlü bir gizli anahtar oluşturun (ör. `openssl rand -hex 32`) ve yapılandırma üzerinden sağlayın.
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

**Dışa Aktarımlar:**
- `signCursor(cursor, secret, algorithm?)` - İmleci HMAC ile imzalar
- `verifyCursor(signedCursor, secret, algorithm?)` - İmleci doğrular ve çıkarır
- `encryptCursor(cursor, secret)` - İmleci AES-256-GCM ile şifreler
- `decryptCursor(encryptedCursor, secret)` - İmlecin şifresini çözer
- `CursorSecurityOptions` - Güvenlik seçenekleri türü

**CursorSecurityOptions** (`paginateCursor` tarafından `security` seçeneği aracılığıyla kabul edilir):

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

### Lehçe Algılama {#dialect-detection}

Kysely örneklerinden otomatik veritabanı lehçesi algılama.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Dışa Aktarımlar:**
- `detectDialect(executor)` - Kysely örneğinden veritabanı lehçesini algılar
- `Dialect` - Desteklenen lehçeler için tür

### Sürüm {#version}

Paket sürüm bilgisi.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Dışa Aktarımlar:**
- `VERSION` - Geçerli paket sürümü sabiti

## Türler {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Eklenti farkındalığına sahip yürütücülerin (executor) yanı sıra düz Kysely örneklerini ve işlemleri (transaction) de kabul etmesi gereken fonksiyonlar için doğru parametre türüdür. Bir `KyseraExecutor` (`@kysera/executor` paketinden) geçirilebileceği her yerde `Executor<DB>` yerine bunu kullanın:

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Ortak Arayüzler {#common-interfaces}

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

### Logger Arayüzü {#logger-interface}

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

### Sorgu Yardımcısı Arayüzleri {#query-helper-interfaces}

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

## Sorgu Yardımcıları API'si {#query-helpers-api}

### applyOffset {#applyoffset}

Toplam sayıyı hesaplamadan bir sorguya limit/ofset uygular. `paginate()` için hafif bir alternatiftir.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Özellikler:**

- COUNT(\*) sorgusu yoktur (büyük tablolarda paginate'e göre ~%50 daha hızlıdır)
- Varsayılan limit yoktur — `limit` belirtilmezse sorgu sınırsız kalır; sağlandığında ise 1-100 aralığına sınırlandırılır (yanlışlıkla büyük sorgular çalıştırılmasını önler)
- Ofset negatif olmamalıdır
- SQLite uyumludur: `offset`, `limit` olmadan kullanıldığında otomatik olarak büyük bir LIMIT eklenir; çünkü SQLite, OFFSET ile birlikte LIMIT gerektirir. Bu geçici çözüm, lehçe bilinmediğinde de geçerlidir (güvenli varsayılan) — SQLite olmadığı bilinen veritabanları için bunu atlamak amacıyla `dialect` parametresini geçirin

**Kullanım alanları:** Sonsuz kaydırma, "Daha Fazla Yükle" düğmeleri, toplam sayısı gerekmeyen basit listeler.

### formatTimestampForDb {#formattimestampfordb}

Bir `Date` nesnesini veritabanıyla uyumlu bir zaman damgası dizesi olarak biçimlendirir.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Lehçeye özgü çıktı:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — bu veritabanları DATETIME/TIMESTAMP sütunlarında ISO 8601'in `T` ayırıcısını ve `Z` son ekini reddeder
- `postgres` / `sqlite` (ve varsayılan): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Örnek:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Zaman damgalarını manuel olarak yazarken `new Date().toISOString()` yerine bunu kullanın; böylece biçim tüm lehçelerde doğru kalır.

### applyDateRange {#applydaterange}

Bir sorguya tarih aralığı filtresi uygular.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Özellikler:**

- Her iki sınır da dahildir (`>=` ve `<=`)
- Date nesnelerini işler (ISO dizesine dönüştürür)
- Ne `from` ne de `to` sağlanmışsa sorguyu değiştirmeden döndürür

### executeCount {#executecount}

Bir sayım (count) sorgusu çalıştırır ve sayısal sonucu döndürür.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Örnek:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Gruplanmış bir sayım sorgusu çalıştırır ve gruplara göre sayıları döndürür.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Örnek:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Artan sırada `id` sütununu kullanan basit imleç tabanlı sayfalama. `paginateCursor` etrafında kullanışlı bir sarmalayıcıdır.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Örnek:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Eklenti Temel Yardımcı Araçları {#plugin-base-utilities}

Core, Kysera eklentileri oluşturmak için temel soyutlamalar sunarak tekrarlayan kodu azaltır ve eklenti ekosistemi genelinde tutarlı davranış sağlar.

### BasePluginOptions {#basepluginoptions}

Tüm Kysera eklentileri tarafından paylaşılan ortak seçenekler.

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

**BasePluginOptions Arayüzü:**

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

Varsayılanların uygulandığı çözümlenmiş bir eklenti yapılandırması oluşturur.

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

**Döndürdüğü değer:**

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

Beyaz liste/kara liste yapılandırmasına uyarak bir eklentinin belirli bir tabloyu işleyip işlememesi gerektiğini kontrol eder. Özel eklentilerde tablo filtrelemeyi elle yazmak yerine bunu kullanın.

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

**Kurallar:** Boş olmayan bir `tables` beyaz listesi önceliklidir (yalnızca listelenen tablolar eşleşir, `excludeTables` yok sayılır); aksi takdirde boş olmayan bir `excludeTables` kara listesi kendi girdilerini reddeder; ikisi de ayarlanmamışsa (veya boş dizilerse) her tablo eşleşir.

**Örnek:**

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

`BasePluginOptions`, `TableFilterConfig` arayüzünü genişlettiği için `createPluginConfig()` tarafından üretilen yapılandırma nesnesi doğrudan geçirilebilir.

### createPluginMetadata() {#createpluginmetadata}

İsteğe bağlı varsayılanlarla eklenti meta verilerini oluşturur.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Döndürdüğü değer:**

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

Farklı eklenti türleri için önerilen öncelik değerleri. Daha yüksek öncelik = ilk çalışır.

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

**Çalışma Sırası:**

1. **CONTEXT (1100)** - Şema yönlendirme, istek kapsamlandırma (ör. `@kysera/executor` içindeki `schemaPlugin`) — güvenlik eklentilerinin çözümlenmiş bağlamı (`metadata.__resolvedSchema` gibi) okuyabilmesi için güvenlikten önce çalışır
2. **SECURITY (1000)** - RLS, kimlik doğrulama filtreleri
3. **FILTER (500)** - Geçici silme (soft delete), kiracı (tenant) izolasyonu
4. **TRANSFORM (100)** - Zaman damgaları, veri dönüştürme
5. **AUDIT (50)** - Denetim günlükleme (audit logging), değişiklik takibi
6. **DEFAULT (0)** - Açık önceliği olmayan eklentiler
7. **DEBUG (-100)** - Sorgu günlükleme, profilleme

**Örnek:**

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

## Geçiş Rehberi {#migration-guide}

Bu yardımcı araçların `@kysera/core` içinde olduğu daha eski bir sürümden yükseltme yapıyorsanız:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
