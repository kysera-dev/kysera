---
title: "Denetim"
description: "Kysera için denetim günlüğü eklentisi"
slug: "/tr/docs/plugins/audit"
locale: "tr"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Denetim Eklentisi {#audit-plugin}

Kapsamlı denetim günlüğü (audit logging) ile veritabanı değişikliklerini otomatik olarak takip edin. Bu bir **repository düzeyinde eklentidir**: `extendRepository()` aracılığıyla repository mutasyon metotlarını sarmalayarak çalışır ve bir sorgu kesicisi (query interceptor) yoktur — yalnızca repository'ler üzerinden yapılan mutasyonlar denetlenir.

## Kurulum {#installation}

```bash
npm install @kysera/audit
```

## Temel Kullanım {#basic-usage}

### Repository Deseni ile {#with-repository-pattern}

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

### Doğrudan Executor Yazmaları Denetlenmez {#direct-executor-writes-are-not-audited}

Eklentinin bir `interceptQuery` kancası yoktur — denetleme yalnızca repository metot sarmalayıcıları içinde gerçekleşir. Doğrudan executor üzerinde (veya bir DAL mutasyonundan) yapılan bir yazma işlemi normal şekilde yürütülür ancak **denetim günlüğü kaydı üretmez**. Bu durum sessizce gerçekleşir: hiçbir hata oluşmaz, satır yalnızca denetim izinde hiç görünmez.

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
Eksiksiz bir denetim izi önemliyse **her mutasyonu** bir repository üzerinden yönlendirin ve doğrudan executor/DAL kullanımını yalnızca okumalar için tutun.
:::

## Yapılandırma {#configuration}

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

### Yapılandırma Örnekleri {#configuration-examples}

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

## Denetim Günlüğü Yapısı {#audit-log-structure}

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

## Eklenen Metotlar {#added-methods}

| Metot                                 | Açıklama                                                     | Dönüş Değeri             |
| ------------------------------------- | ------------------------------------------------------------ | ------------------------ |
| `getAuditHistory(entityId, options?)` | Bir varlık için değişiklik geçmişini getirir                 | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | `getAuditHistory` için takma ad                              | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Belirli bir denetim günlüğü kaydını getirir (ham)            | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Tablo genelindeki denetim günlüklerini filtrelerle sorgular  | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Bir kullanıcının bu repository'nin tablosunda yaptığı değişiklikler | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Varlığı önceki durumuna geri yükler                          | `T`                      |

:::info{title="Ayrıştırılmış vs Ham"}
Geçmiş metotları `ParsedAuditLogEntry[]` döndürür. Hem JSON metnini hem de veritabanı sürücüsü tarafından çözümlenmiş nesneleri kabul ederler. `restoreFromAudit()` her iki formatta da etiketlenmiş tarihleri ve büyük tam sayıları (big integer) yeniden canlandırır. `getAuditLog()` ise varsayılan metin sütunları için dizeler veya yerel JSON sütunları için sürücüye özgü değerlerle ham satırı döndürür.
:::

## Denetim Günlüklerini Sorgulama {#querying-audit-logs}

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

### Tablo Genelinde Sorgular {#table-wide-queries}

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

### Kullanıcı Etkinliği Takibi {#user-activity-tracking}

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

### Filtre Türleri {#filter-types}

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

## Denetimden Geri Yükleme {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Ne olacağı, denetim kaydında kaydedilen işleme bağlıdır:

| Kayıt işlemi    | Geri yükleme davranışı                                                 |
| --------------- | ---------------------------------------------------------------------- |
| `UPDATE`        | Varlığı denetlenen bir güncelleme aracılığıyla `old_values` değerine geri döndürür. Satır, denetlenen değişiklikten sonra geçici olarak silinmiş (soft-deleted) olsa bile çalışır — güncelleme `includeDeleted` kapsamlı bir executor üzerinden yeniden gönderilir. |
| `DELETE`        | Varlığı denetlenen bir oluşturma işlemi aracılığıyla `old_values` değerinden yeniden oluşturur. |
| `INSERT`        | `AuditRestoreError` fırlatır — varlık zaten mevcuttur; geri dönülecek önceki bir durum yoktur. |

Geri yükleme işlemi denetlenen oluşturma/güncelleme yolu üzerinden çalışır; bu nedenle yeni bir denetim kaydı üretir ve diğer tüm mutasyonlar gibi atomiktir.

## Veritabanı Şeması {#database-schema}

Eklenti, `onInit` sırasında `auditTable` tablosunu (varsayılan `audit_logs`) kontrol eder. Mevcut tabloları değiştirmez. Eksik bir tablo için üretilmiş bir tam sayı birincil anahtar (PostgreSQL'de `GENERATED BY DEFAULT AS IDENTITY`, MySQL'de `AUTO_INCREMENT`) ve denetim alanları için `TEXT` sütunları oluşturur. İkincil indeks oluşturmaz.

MySQL'de eklentiyi **bir transaction açmadan önce** veritabanı üzerinde başlatın veya tabloyu bir migration içinde oluşturun. MySQL DDL'i bekleyen yazmaları örtük olarak commit eder. Bir transaction içinde başlatma, eksik bir tabloyu oluşturmayı reddeder ve mevcut bir tabloyu kabul eder.

Tabloyu manuel olarak oluşturmak isteğe bağlıdır — veritabanına özgü yerel tipler (ör. PostgreSQL'de `JSONB`) istediğinizde veya şemanın migration sisteminiz tarafından yönetilmesi gerektiğinde bunu yapın:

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

### Açık Transaction Dışında Atomiklik {#atomicity-outside-explicit-transactions}

Bir mutasyon **kök executor** üzerinde çalıştığında (açık bir transaction yokken), eklenti tam eklenti zinciri yeniden uygulanmış şekilde mutasyonu örtük bir transaction içinde yeniden gönderir; böylece mutasyon ve denetim kaydı **birlikte** commit edilir veya geri alınır (roll back).

- **Açık bir transaction içinde**: çağırıcı atomikliği zaten kontrol eder — mutasyon ve denetim kaydı aynı transaction üzerinde yazılır.
- **Örtük transaction kullanılamadığında** (ör. repository bir transaction üzerinde yeniden oluşturulamıyorsa): eklenti en iyi çaba (best-effort) sıralı günlüklemeye geri döner — önce mutasyon, ardından denetim kaydı.

## Toplu İşlem Optimizasyonu {#bulk-operation-optimization}

:::tip{title="Performans Optimizasyonları (v0.7.3)"}
Denetim eklentisi toplu işlemler için önemli performans optimizasyonları içerir ve büyük yığınlar için basit uygulamalara kıyasla **~100 kat daha hızlı** yürütme sağlar.
:::

Denetim eklentisi, tüm denetim kayıtları için toplu INSERT kullanarak toplu işlemleri optimize eder:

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

### Performans Karşılaştırması {#performance-comparison}

| Yaklaşım       | 100 kayıt       | Sorgu Sayısı           |
| -------------- | --------------- | ---------------------- |
| **Eski (N+1)** | 100 INSERT sorgusu | ~102 sorgu          |
| **Yeni (toplu)** | 1 toplu INSERT | ~3 sorgu               |
| **İyileşme**   | **~100x daha hızlı** | **~%97 daha az sorgu** |

### Optimize Edilmiş Metotlar {#optimized-methods}

Denetim eklentisi, temel repository'nin toplu metotlarını toplu denetim günlüğü ile sarmalar:

- `bulkCreate(inputs)` - Denetim kayıtları için tek toplu INSERT
- `bulkUpdate(updates)` - Eski değerleri toplu getirme, toplu denetim INSERT'ü
- `bulkDelete(ids)` - Silme öncesi toplu yoklama (eski değerleri de yakalar), toplu denetim INSERT'ü

:::warning{title="createMany / updateMany denetlenmez"}
`createMany()` ve `updateMany()` **timestamps eklentisi** tarafından eklenir ve doğrudan executor üzerinden yazar — hiçbir zaman denetim sarmalayıcılarından geçmezler, bu nedenle denetim kaydı üretmezler. Denetlenen toplu yazmalar için `bulkCreate()` / `bulkUpdate()` / `bulkDelete()` kullanın.
:::

### Diğer Eklentilerle Paylaşılan Satır Getirme (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

`update()`, `delete()` ve `bulkUpdate()` için eski değerleri getirme işlemi
`@kysera/core` içindeki **işlem başına satır önbelleği** (per-operation row cache) üzerinden çalışır ve satırı
ham veritabanı aracılığıyla okur (eklenti araya girmesi atlanır). `@kysera/rls` ile üst üste kullanıldığında,
korumalı bir mutasyon artık eklenti başına bir SELECT yerine tek bir paylaşılan ön getirme SELECT'i gönderir —
denetimin eski değer yakalaması ve RLS'nin değer politikası kontrolü aynı satırı yeniden kullanır.
Önbellek tam olarak bir repository çağrısı kapsamındadır ve çağrılar arasında asla yeniden kullanılmaz.

Denetim kayıtları yalnızca mutasyon gerçekten başarılı olduğunda yazıldığından
(başarılı olan bir satır mutasyon anında her SQL düzeyindeki daraltmayla — RLS filtreleri,
soft-delete koşulu — eşleşmiştir), getirme işlemini ham veritabanına geçirmek
hangi kayıtların yazıldığını değiştirmez. Kontrol-et-sonra-eyleme-geç (check-then-act) yarış pencerelerinde,
yakalanan `old_values` artık filtrelendiğinde `null` olmak yerine satırın gerçek ön görüntüsüdür.

### Geçici Silme (Soft-Delete) İşlem Kapsamı {#soft-delete-operation-coverage}

Soft-delete eklentisi aynı repository'yi genişlettiğinde (önce çalışır — daha yüksek öncelik), denetim eklentisi onun metotlarını da sarmalar:

| Metot                                    | Denetlenme Türü |
| ---------------------------------------- | --------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`        |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`        |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`        |

Bu kayıtlar için eski değerler `includeDeleted` kapsamlı bir executor üzerinden yakalanır; böylece soft-delete filtresi tarafından gizlenen satırlar (bir geri yükleme veya kalıcı silme hedefi) denetim kaydı için yine de okunabilir — diğer tüm eklentiler (RLS, ...) etkin kalır. `softDelete(id)` ve `restore(id)` için bu getirme işlemi de işlem başına satır önbelleğinden geçer: soft-delete'in kendi `restore()` varlık yoklaması aynı görünürlüğe sahiptir ve bunu yeniden kullanır (iki yerine bir paylaşılan SELECT).

## Veritabanına Özgü Eklentiler {#database-specific-plugins}

En iyi uyumluluk için veritabanına özgü denetim eklentisini kullanın:

:::info{title="Otomatik Lehçe Algılama"}
v0.8.7 sürümünden itibaren `auditPlugin()`, `@kysera/core` içindeki `detectDialect()` aracılığıyla veritabanı lehçesini (dialect) otomatik olarak algılar ve zaman damgalarını her veritabanı için uygun şekilde biçimlendirir. Lehçeye özgü varyantlar kullanımdan kaldırılmıştır (deprecated).
:::

| Veritabanı | Eklenti                     | Notlar                            |
| ---------- | --------------------------- | --------------------------------- |
| Tümü       | `auditPlugin()`             | Lehçeyi otomatik algılar, zaman damgalarını doğru biçimlendirir |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **Kullanımdan kaldırıldı** — `auditPlugin()` kullanın |
| MySQL      | ~~`auditPluginMySQL()`~~      | **Kullanımdan kaldırıldı** — `auditPlugin()` kullanın |
| SQLite     | ~~`auditPluginSQLite()`~~     | **Kullanımdan kaldırıldı** — `auditPlugin()` kullanın |

### Önerilen Kullanım (Tüm Veritabanları) {#recommended-usage-all-databases}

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

### Kullanımdan Kaldırılan Veritabanına Özgü Varyantlar {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Veritabanına özgü tüm eklentiler şu anda veritabanına uygun zaman damgası biçimlendirmesiyle aynı temel uygulamayı kullanmaktadır. Genel `auditPlugin()` de tüm veritabanlarında çalışır. Veritabanına özgü varyantlar, gelecekteki optimizasyonlar ve açık tip netliği için sunulmuştur.
:::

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
    userAgent: request.headers['user-agent']
  })
})
```

### 3. Büyük Denetim Tablolarını Bölümleyin (Partition) {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Eski Denetim Günlüklerini Arşivleyin {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Ayrıca Bakınız {#see-also}

- [@kysera/audit API Referansı](/tr/docs/api/audit)
- [Zaman Damgaları Eklentisi Rehberi](/tr/docs/plugins/timestamps)
