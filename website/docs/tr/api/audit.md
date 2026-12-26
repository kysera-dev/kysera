---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Denetim günlüğü eklentisi API referansı"
slug: "/tr/docs/api/audit"
locale: "tr"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Kysera için denetim günlüğü (audit logging) eklentisi - Kapsamlı denetim günlüğü ile tüm veritabanı değişikliklerini otomatik olarak takip edin.

## Kurulum {#installation}

```bash
npm install @kysera/audit
```

## Genel Bakış {#overview}

| Metrik                  | Değer                                                                             |
| ----------------------- | --------------------------------------------------------------------------------- |
| **Paket Boyutu**        | ~8 KB (küçültülmüş)                                                               |
| **Bağımlılıklar**       | @kysera/core                                                                       |
| **Eş Bağımlılıklar**    | @kysera/executor, kysely >=0.29.0, @kysera/repository (isteğe bağlı), zod (isteğe bağlı) |

## Dışa Aktarımlar {#exports}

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

| Dışa Aktarım | Amaç |
| --- | --- |
| `AuditTimestamp` | Denetim zaman damgası bir Date veya string olabilir |

## auditPlugin {#auditplugin}

Bir denetim günlüğü eklentisi örneği oluşturur.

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

### Yapılandırma Örnekleri {#configuration-examples}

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

## Repository Metotları {#repository-methods}

Bir repository denetim eklentisi ile genişletildiğinde aşağıdaki metotlar eklenir:

### AuditRepositoryExtensions Arayüzü {#auditrepositoryextensions-interface}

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

Belirli bir varlık için değişiklik geçmişini alır.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parametreler:**

- `entityId` - Varlığın birincil anahtarı
- `options.limit` - Maksimum kayıt sayısı
- `options.offset` - Atlanacak kayıt sayısı

**Dönüş Değeri:** En yeniden eskiye doğru sıralanmış, ayrıştırılmış denetim günlüğü kayıtları dizisi. `old_values`, `new_values` ve `metadata` alanları JSON metni veya sürücü tarafından çözümlenmiş nesneler olarak kabul edilir.

**Örnek:**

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

`getAuditHistory` için takma ad (alias).

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Belirli bir denetim günlüğü kaydını alır.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Parametreler:**

- `auditId` - Denetim günlüğü kaydının kimliği (ID)

**Dönüş Değeri:** Denetim günlüğü kaydı veya `null`

**Örnek:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

İsteğe bağlı filtrelerle tablo için tüm denetim günlüklerini alır.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Parametreler:**

- `filters` - Sorgu için isteğe bağlı filtreler

**Dönüş Değeri:** Filtrelerle eşleşen ayrıştırılmış denetim günlüğü kayıtları dizisi

**Örnek:**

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

Belirli bir kullanıcı tarafından bu tabloda yapılan tüm değişiklikleri alır.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parametreler:**

- `userId` - Değişiklikleri alınacak kullanıcının kimliği (string)
- `options.limit` - Maksimum kayıt sayısı
- `options.offset` - Atlanacak kayıt sayısı

**Dönüş Değeri:** Kullanıcıya ait ayrıştırılmış denetim günlüğü kayıtları dizisi

**Örnek:**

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

Bir varlığı denetim günlüğü kaydından önceki bir duruma geri yükler.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Parametreler:**

- `auditId` - Geri yükleme yapılacak denetim günlüğü kaydının kimliği (ID)

**Dönüş Değeri:** Geri yüklenen varlık

**İşlem türüne göre davranış:**

- `UPDATE` kayıtları — varlık, kaydın `old_values` değerlerine geri güncellenerek değişiklik geri alınır. Bu işlem, satır denetlenen güncellemeden sonra soft-delete ile silinmiş olsa bile çalışır. Geri yükleme denetlenen `update()` üzerinden çalışır, bu nedenle bunun için de yeni bir denetim kaydı yazılır.
- `DELETE` kayıtları — varlık, denetlenen `create()` aracılığıyla `old_values` üzerinden yeniden oluşturulur ve yeni bir INSERT kaydı oluşturulur.
- `INSERT` kayıtları — geri yüklenemez (varlık zaten mevcuttur); `AuditRestoreError` hatası fırlatır.

**Fırlatılan Hatalar:**

- `NotFoundError` — verilen kimliğe sahip bir denetim günlüğü kaydı bulunamadı
- `AuditMissingValuesError` — kaydın `old_values` alanı yok (veya ayrıştırılamıyor)
- `AuditRestoreError` — INSERT kayıtları, `old_values` içinde birincil anahtarın eksik olması veya gerekli `create`/`update` metoduna sahip olmayan bir repository

Bu üç hata sınıfının tümü `@kysera/core` paketinden dışa aktarılır.

**Örnek:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Denetim günlüğü kayıtlarının yapısı.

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

`operation` alanı düz bir `string` olarak tiplenmiştir (dışa aktarılan bir `AuditOperation` tipi yoktur); eklenti geleneksel olarak `'INSERT'`, `'UPDATE'` ve `'DELETE'` değerlerini yazar.

## AuditFilters {#auditfilters}

Denetim günlüklerini sorgulamak için filtreler.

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

Sorgu metotları (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`), sürücünün JSON metni veya çözümlenmiş nesneler döndürmesinden bağımsız olarak `old_values`, `new_values` ve `metadata` alanlarının nesne veya `null` olduğu `ParsedAuditLogEntry[]` dizisi döndürür.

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

**Not** — `getAuditLog(auditId)` ham satırı döndürür. `AuditLogEntry` tipi varsayılan metin sütunlarını tanımlar. Sürücüler yerel JSON sütunları için nesne döndürebilir. Tutarlı ayrıştırılmış değerler için geçmiş metotlarını kullanın.

### BigInt ve Date Serileştirmesi {#bigint-and-date-serialization}

`old_values` ve `new_values` alanları JSON olarak saklanır. JSON'ın yerel olarak temsil edemediği değerler etiketlenmiş bir biçimde yazılır ve `restoreFromAudit()` tarafından şeffaf bir şekilde yeniden canlandırılır:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Geri yükleme sırasında etiketlenmiş tarihler `Date` nesneleri olarak, etiketlenmiş bigint değerleri ise `bigint` değerleri olarak geri gelir — böylece string'e indirgenmek (Date) veya serileştirme sırasında hata fırlatmak (BigInt) yerine asıl tiplerini korurlar.

## Otomatik Denetim Günlüğü {#automatic-audit-logging}

Eklenti, INSERT, UPDATE ve DELETE işlemleri için değişiklikleri otomatik olarak günlüğe kaydeder:

### INSERT İşleminde {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### UPDATE İşleminde {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### DELETE İşleminde {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Nasıl Çalışır {#how-it-works}

Eklentide **sorgu yakalayıcı (query interceptor) yoktur** — tamamen `extendRepository()` kancası üzerinden çalışır. Bir repository oluşturulduğunda eklenti onun mutasyon metotlarını (`create`, `update`, `delete`, bunların toplu varyantları ve mevcutsa soft-delete metotları) sarmalar; böylece her çağrı eski/yeni değerleri yakalar ve bir denetim kaydı yazar:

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

Eklenti, sorguları yakalamak yerine repository metotlarını sarmaladığı için, doğrudan executor veya DAL üzerinden yapılan mutasyonlar (`executor.updateTable(...)`, ham Kysely sorguları) **denetlenmez** — yalnızca repository metotları denetlenir.

## Plugin Container ile Kullanım {#usage-with-plugin-container}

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

## Veritabanına Özgü Eklentiler (Kullanımdan Kaldırıldı) {#database-specific-plugins-deprecated}

:::warning{title="Kullanımdan Kaldırıldı"}
v0.8.7 sürümünden itibaren `auditPlugin()` diyalekti otomatik olarak algılar ve zaman damgalarını doğru şekilde biçimlendirir. Tüm veritabanları için `auditPlugin()` kullanın. `auditPluginPostgreSQL`, `auditPluginMySQL` ve `auditPluginSQLite` yalnızca `auditPlugin()` fonksiyonunu çağıran ince takma adlardır — kendilerine özgü diyalekt davranışı içermezler.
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

## Veritabanı Şeması {#database-schema}

:::info{title="Otomatik tablo oluşturma"}
`onInit` sırasında eklenti `auditTable` (varsayılan `audit_logs`) tablosunu kontrol eder. Mevcut tabloları olduğu gibi bırakır. Eksik bir tablo için otomatik üretilen tamsayı birincil anahtar (PostgreSQL üzerinde `GENERATED BY DEFAULT AS IDENTITY`, MySQL üzerinde `AUTO_INCREMENT`) ve denetim alanları için `TEXT` sütunları oluşturur. İkincil indeksler oluşturmaz.

MySQL'de eklentiyi **bir transaction başlatmadan önce** veritabanı üzerinde başlatın veya tabloyu bir migration içinde oluşturun. MySQL DDL işlemleri bekleyen yazma işlemlerini örtük olarak commit eder. Bir transaction içinde başlatma, eksik tabloyu oluşturmayı reddeder ancak mevcut olanı kabul eder.
:::

Yerel JSON sütunları veya indeksler için bu isteğe bağlı migration şemalarından birini kullanın. Uygulamanızda zaten farklı bir `audit_logs` şeması varsa ayrı bir `auditTable` adı seçin.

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

## Transaction Desteği {#transaction-support}

Denetim günlükleri transaction uyumludur:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomik Denetim Kayıtları (v0.9) {#atomic-audit-entries-v09}

v0.9 sürümünden itibaren **kök executor** üzerindeki mutasyonlar (herhangi bir transaction dışında) örtük bir transaction üzerinden yeniden yönlendirilir; böylece mutasyon ve denetim kaydı birlikte commit edilir veya geri alınır (rollback). Repository bir transaction'a yeniden bağlanamazsa (ör. `withTransaction` içermeyen özel repository yapıları), eklenti en iyi çaba (best-effort) sıralı yazma yöntemine geri döner — önce mutasyon commit edilir ve ardından denetim kaydı yazılır. Açık bir transaction içinde ise her iki yazma işlemi de mevcut transaction'a katılır ve atomikliği çağıran taraf kontrol eder.

## Toplu İşlem Optimizasyonu {#bulk-operation-optimization}

Denetim eklentisi toplu işlemleri optimize eder:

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

## TypeScript Tipleri {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Paket bir `AuditRepository` tipi dışa aktarmaz — bunun yerine `AuditRepositoryExtensions<T>` arayüzünü kendi repository tipinizle birleştirin:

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

## En İyi Uygulamalar {#best-practices}

### 1. Denetim Tablosunu Denetimden Hariç Tutun {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. İstek Bağlamını Dahil Edin {#2-include-request-context}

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

### 3. Büyük Denetim Tablolarını Bölümleyin {#3-partition-large-audit-tables}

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

### 4. Eski Denetim Kayıtlarını Arşivleyin {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Yaygın Sorgular İçin İndeks Kullanın {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Performans Değerlendirmeleri {#performance-considerations}

### Bellek Yönetimi {#memory-management}

- Eski/yeni değerler işlem başına yakalanır
- Gerekli değilse `captureOldValues: false` kullanın
- Gerekli değilse `captureNewValues: false` kullanın

### Sorgu Optimizasyonu {#query-optimization}

- Toplu işlemler eski değerler için tek sorgu kullanır
- Denetim kayıtları toplu olarak eklenir (bulk-insert)
- `(table_name, entity_id)` üzerindeki indeksler kritik öneme sahiptir

### Depolama Büyümesi {#storage-growth}

- Denetim günlükleri her değişiklikle birlikte büyür
- Arşivleme veya bölümleme (partitioning) planlayın
- Eski kayıtlar için TTL politikalarını değerlendirin

## Diğer Eklentilerle Birleştirme {#combining-with-other-plugins}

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

### Soft-Delete Kapsamı {#soft-delete-coverage}

Denetim ile birlikte soft-delete eklentisi kurulduğunda onun metotları da denetlenir:

- `softDelete()` ve `restore()` (ayrıca `softDeleteMany()` / `restoreMany()`) `UPDATE` kayıtları olarak kaydedilir — bunlar `deleted_at` sütunu üzerindeki durum geçişleridir
- `hardDelete()` ve `hardDeleteMany()` `DELETE` kayıtları olarak kaydedilir
- Eski değerler `includeDeleted` kapsamlı bir executor üzerinden getirilir; böylece hedef satır zaten soft-delete ile silinmiş olsa bile (ör. görünmez bir satırın `restore()` veya `hardDelete()` işlemi) kayıtlar eksiksiz olur

## Şema Doğrulama (İsteğe Bağlı) {#schema-validation-optional}

Denetim eklentisi, yapılandırma doğrulaması için isteğe bağlı Zod şemaları sağlar. Bu özellik CLI araçları, yapılandırma dosyası ayrıştırma ve çalışma zamanı doğrulaması için kullanışlıdır.

:::info{title="Ayrı Dışa Aktarım"}
Zod'u isteğe bağlı bir bağımlılık olarak tutmak için şemalar `@kysera/audit/schema` üzerinden dışa aktarılır. Ana `@kysera/audit` dışa aktarımı Zod kurulu olmadan da çalışır.
:::

### AuditOptionsSchema {#auditoptionsschema}

`AuditOptions` yapılandırmasını doğrulamak için Zod şeması.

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

### Şema Alanları {#schema-fields}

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

### Tip Çıkarımı {#type-inference}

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

## Ayrıca Bakınız {#see-also}

- [Denetim Eklentisi Kılavuzu](/tr/docs/plugins/audit)
- [@kysera/repository](/tr/docs/api/repository)
- [@kysera/soft-delete](/tr/docs/api/soft-delete)
