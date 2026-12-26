---
title: "Audit"
description: "Plugin pencatatan audit untuk Kysera"
slug: "/id/docs/plugins/audit"
locale: "id"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Plugin Audit {#audit-plugin}

Lacak perubahan basis data secara otomatis dengan pencatatan audit yang komprehensif. Ini adalah **plugin tingkat repositori**: ia bekerja dengan membungkus metode mutasi repositori melalui `extendRepository()` dan tidak memiliki interceptor kueri — hanya mutasi yang dilakukan melalui repositori yang akan diaudit.

## Instalasi {#installation}

```bash
npm install @kysera/audit
```

## Penggunaan Dasar {#basic-usage}

### Dengan Pola Repositori {#with-repository-pattern}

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

### Penulisan Executor Langsung TIDAK Diaudit {#direct-executor-writes-are-not-audited}

Plugin ini tidak memiliki hook `interceptQuery` — proses audit hanya terjadi di dalam pembungkus metode repositori. Penulisan yang dikirim langsung ke executor (atau dari mutasi DAL) dieksekusi secara normal, tetapi **tidak menghasilkan entri log audit**. Hal ini terjadi secara diam-diam: tidak ada yang gagal, hanya saja baris tersebut tidak pernah muncul dalam jejak audit.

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
Jika jejak audit yang lengkap penting bagi Anda, arahkan **setiap mutasi** melalui repositori dan gunakan executor/DAL secara langsung hanya untuk pembacaan data.
:::

## Konfigurasi {#configuration}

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

### Contoh Konfigurasi {#configuration-examples}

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

## Struktur Log Audit {#audit-log-structure}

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

## Metode yang Ditambahkan {#added-methods}

| Metode                                | Deskripsi                                             | Nilai Kembalian          |
| ------------------------------------- | ----------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Mengambil riwayat perubahan untuk suatu entitas       | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Alias untuk `getAuditHistory`                         | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Mengambil entri log audit tertentu (mentah)           | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Mengkueri log audit di seluruh tabel dengan filter    | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Perubahan yang dilakukan pengguna pada tabel repositori ini | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Memulihkan entitas ke kondisi sebelumnya              | `T`                      |

:::info{title="Hasil Parse vs Mentah"}
Metode riwayat mengembalikan `ParsedAuditLogEntry[]`. Metode tersebut menerima teks JSON maupun objek yang didekodekan oleh driver basis data. `restoreFromAudit()` menghidupkan kembali tanggal yang diberi tag dan big integer dalam kedua format tersebut. `getAuditLog()` mengembalikan baris mentah, berupa string untuk kolom teks default atau nilai khusus driver untuk kolom JSON bawaan.
:::

## Melakukan Kueri Log Audit {#querying-audit-logs}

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

### Kueri Tingkat Tabel {#table-wide-queries}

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

### Pelacakan Aktivitas Pengguna {#user-activity-tracking}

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

### Tipe Filter {#filter-types}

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

## Pemulihan dari Audit {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Hal yang terjadi bergantung pada operasi yang tercatat di dalam entri audit:

| Operasi entri | Perilaku pemulihan                                                     |
| ------------- | ---------------------------------------------------------------------- |
| `UPDATE`      | Mengembalikan entitas ke `old_values` melalui pembaruan yang diaudit. Tetap berfungsi meskipun baris tersebut di-soft-delete setelah perubahan yang diaudit — pembaruan dikirim ulang melalui executor dengan cakupan `includeDeleted`. |
| `DELETE`      | Membuat ulang entitas dari `old_values` melalui pembuatan yang diaudit. |
| `INSERT`      | Melempar `AuditRestoreError` — entitas sudah ada; tidak ada kondisi sebelumnya untuk dikembalikan. |

Pemulihan dijalankan melalui jalur pembuatan/pembaruan yang diaudit, sehingga menghasilkan entri audit baru dan bersifat atomik seperti mutasi lainnya.

## Skema Basis Data {#database-schema}

Selama `onInit`, plugin memeriksa `auditTable` (default `audit_logs`). Tabel yang sudah ada dibiarkan tidak berubah. Untuk tabel yang belum ada, plugin membuat primary key integer yang dihasilkan otomatis (`GENERATED BY DEFAULT AS IDENTITY` pada PostgreSQL, `AUTO_INCREMENT` pada MySQL) dan kolom `TEXT` untuk field audit. Plugin ini tidak membuat indeks sekunder apa pun.

Pada MySQL, inisialisasi plugin pada basis data **sebelum membuka transaksi**, atau buat tabel di dalam migrasi. DDL MySQL melakukan commit secara implisit terhadap penulisan yang tertunda. Inisialisasi di dalam transaksi akan menolak pembuatan tabel yang belum ada dan hanya menerima tabel yang sudah ada.

Membuat tabel secara manual bersifat opsional — lakukan jika Anda menginginkan tipe data bawaan basis data (misalnya `JSONB` pada PostgreSQL) atau jika sistem migrasi Anda harus mengelola skema secara penuh:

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

## Dukungan Transaksi {#transaction-support}

Log audit sadar transaksi (transaction-aware):

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Atomisitas di Luar Transaksi Eksplisit {#atomicity-outside-explicit-transactions}

Ketika mutasi dijalankan pada **executor akar** (tidak ada transaksi yang terbuka), plugin mengirimkannya ulang di dalam transaksi implisit dengan seluruh rantai plugin diterapkan kembali, sehingga mutasi dan entri auditnya melakukan commit atau rollback **secara bersamaan**.

- **Di dalam transaksi eksplisit**: pemanggil sudah mengendalikan atomisitas — mutasi dan entri audit ditulis pada transaksi yang sama.
- **Transaksi implisit tidak tersedia** (misalnya repositori tidak dapat dibangun ulang di atas transaksi): plugin beralih ke pencatatan berurutan berbasis best-effort — mutasi lebih dulu, entri audit menyusul.

## Optimasi Operasi Massal {#bulk-operation-optimization}

:::tip{title="Optimasi Performa (v0.7.3)"}
Plugin audit menyertakan optimasi performa yang signifikan untuk operasi batch, mencapai eksekusi **~100x lebih cepat** untuk batch besar dibandingkan implementasi naif.
:::

Plugin audit mengoptimalkan operasi massal menggunakan batch INSERT untuk semua entri audit:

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

### Perbandingan Performa {#performance-comparison}

| Pendekatan | 100 rekaman | Jumlah Kueri |
| ---------- | ----------- | ------------ |
| **Lama (N+1)** | 100 kueri INSERT | ~102 kueri |
| **Baru (batch)** | 1 batch INSERT | ~3 kueri |
| **Peningkatan** | **~100x lebih cepat** | **~97% lebih sedikit kueri** |

### Metode yang Dioptimalkan {#optimized-methods}

Plugin audit membungkus metode massal repositori dasar dengan pencatatan audit batch:

- `bulkCreate(inputs)` - Satu batch INSERT untuk entri audit
- `bulkUpdate(updates)` - Pengambilan batch nilai lama, batch INSERT audit
- `bulkDelete(ids)` - Pemeriksaan batch pra-penghapusan (juga menangkap nilai lama), batch INSERT audit

:::warning{title="createMany / updateMany TIDAK diaudit"}
`createMany()` dan `updateMany()` ditambahkan oleh **plugin timestamps** dan menulis langsung melalui executor — metode tersebut tidak pernah melewati pembungkus audit, sehingga tidak menghasilkan entri audit. Untuk penulisan massal yang diaudit, gunakan `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Pengambilan Baris Bersama dengan Plugin Lain (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

Pengambilan nilai lama untuk `update()`, `delete()`, dan `bulkUpdate()` berjalan
melalui **cache baris per-operasi** di `@kysera/core` dan membaca baris
melalui db mentah (intersepsi plugin dilewati). Saat ditumpuk dengan `@kysera/rls`,
satu mutasi yang dilindungi kini hanya mengeluarkan satu SELECT pra-pengambilan bersama — penangkapan nilai lama oleh audit
dan pemeriksaan kebijakan nilai oleh RLS menggunakan ulang baris yang sama — alih-alih
satu SELECT per plugin. Cache ini dibatasi tepat untuk satu pemanggilan repositori
dan tidak pernah digunakan ulang antar pemanggilan.

Karena entri audit hanya ditulis ketika mutasi benar-benar berhasil
(baris yang berhasil telah memenuhi setiap penyempitan tingkat SQL — filter RLS,
predikat soft-delete — pada waktu mutasi), pengalihan pengambilan ke db mentah
tidak mengubah entri mana yang ditulis. Pada jendela race condition check-then-act,
`old_values` yang tertangkap kini merupakan pra-gambar baris yang sebenarnya, bukan
`null`-saat-terfilter.

### Cakupan Operasi Soft-Delete {#soft-delete-operation-coverage}

Ketika plugin soft-delete memperluas repositori yang sama (plugin tersebut berjalan lebih dulu — prioritas lebih tinggi), plugin audit juga membungkus metode-metodenya:

| Metode                                   | Diaudit Sebagai |
| ---------------------------------------- | --------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`        |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`        |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`        |

Nilai lama untuk entri ini ditangkap melalui executor dengan cakupan `includeDeleted`, sehingga baris yang disembunyikan oleh filter soft-delete (target restore atau hard-delete) tetap dapat dibaca untuk entri audit — setiap plugin lain (RLS, ...) tetap aktif. Untuk `softDelete(id)` dan `restore(id)`, pengambilan ini juga melewati cache baris per-operasi: pemeriksaan keberadaan milik `restore()` pada soft-delete memiliki visibilitas yang identik dan menggunakannya ulang (satu SELECT bersama alih-alih dua).

## Plugin Khusus Basis Data {#database-specific-plugins}

Untuk kompatibilitas optimal, gunakan plugin audit khusus basis data:

:::info{title="Deteksi Dialek Otomatis"}
Sejak v0.8.7, `auditPlugin()` secara otomatis mendeteksi dialek basis data melalui `detectDialect()` dari `@kysera/core` dan memformat timestamp secara tepat untuk setiap basis data. Varian khusus dialek telah dihentikan (deprecated).
:::

| Basis Data | Plugin                     | Catatan                            |
| ---------- | -------------------------- | ---------------------------------- |
| Semua      | `auditPlugin()`            | Mendeteksi dialek otomatis, memformat timestamp dengan benar |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **Dihentikan** — gunakan `auditPlugin()` |
| MySQL      | ~~`auditPluginMySQL()`~~      | **Dihentikan** — gunakan `auditPlugin()` |
| SQLite     | ~~`auditPluginSQLite()`~~     | **Dihentikan** — gunakan `auditPlugin()` |

### Penggunaan yang Direkomendasikan (Semua Basis Data) {#recommended-usage-all-databases}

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

### Varian Khusus Basis Data yang Dihentikan {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Semua plugin khusus basis data saat ini menggunakan implementasi inti yang sama dengan pemformatan timestamp yang sesuai dengan masing-masing basis data. `auditPlugin()` generik juga berfungsi di semua basis data. Varian khusus basis data disediakan untuk optimasi di masa mendatang dan kejelasan tipe secara eksplisit.
:::

## Praktik Terbaik {#best-practices}

### 1. Kecualikan Tabel Audit dari Proses Audit {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Sertakan Konteks Permintaan {#2-include-request-context}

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

### 3. Partisi Tabel Audit yang Besar {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Arsipkan Log Audit Lama {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Lihat Juga {#see-also}

- [Referensi API @kysera/audit](/id/docs/api/audit)
- [Panduan Plugin Timestamps](/id/docs/plugins/timestamps)
