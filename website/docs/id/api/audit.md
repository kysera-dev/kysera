---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Referensi API plugin pencatatan audit"
slug: "/id/docs/api/audit"
locale: "id"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Plugin pencatatan audit untuk Kysera - Lacak semua perubahan basis data secara otomatis dengan pencatatan audit yang komprehensif.

## Instalasi {#installation}

```bash
npm install @kysera/audit
```

## Ringkasan {#overview}

| Metrik                | Nilai                                                                             |
| --------------------- | --------------------------------------------------------------------------------- |
| **Ukuran Bundel**     | ~8 KB (minified)                                                                  |
| **Dependensi**        | @kysera/core                                                                      |
| **Dependensi Peer**   | @kysera/executor, kysely >=0.29.0, @kysera/repository (opsional), zod (opsional) |

## Ekspor {#exports}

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

| Ekspor | Kegunaan |
| --- | --- |
| `AuditTimestamp` | Stempel waktu audit dapat berupa Date atau string |

## auditPlugin {#auditplugin}

Membuat instans plugin pencatatan audit.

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

### Contoh Konfigurasi {#configuration-examples}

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

## Metode Repositori {#repository-methods}

Ketika sebuah repositori diperluas oleh plugin audit, metode-metode berikut akan ditambahkan:

### Antarmuka AuditRepositoryExtensions {#auditrepositoryextensions-interface}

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

Mendapatkan riwayat perubahan untuk entitas tertentu.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parameter:**

- `entityId` - Kunci utama entitas
- `options.limit` - Jumlah maksimum entri
- `options.offset` - Jumlah entri yang dilewati

**Mengembalikan:** Array entri log audit yang telah diurai, mulai dari yang terbaru. Bidang `old_values`, `new_values`, dan `metadata` menerima teks JSON atau objek yang didekodekan oleh driver.

**Contoh:**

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

Alias untuk `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Mendapatkan entri log audit tertentu.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Parameter:**

- `auditId` - ID entri log audit

**Mengembalikan:** Entri log audit atau null

**Contoh:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Mendapatkan semua log audit untuk tabel dengan filter opsional.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Parameter:**

- `filters` - Filter opsional untuk kueri

**Mengembalikan:** Array entri log audit yang telah diurai dan cocok dengan filter

**Contoh:**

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

Mendapatkan semua perubahan yang dibuat oleh pengguna tertentu di seluruh tabel ini.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Parameter:**

- `userId` - ID pengguna yang perubahannya ingin diambil (string)
- `options.limit` - Jumlah maksimum entri
- `options.offset` - Jumlah entri yang dilewati

**Mengembalikan:** Array entri log audit yang telah diurai untuk pengguna tersebut

**Contoh:**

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

Memulihkan entitas ke status sebelumnya dari entri log audit.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Parameter:**

- `auditId` - ID entri log audit yang akan digunakan untuk pemulihan

**Mengembalikan:** Entitas yang dipulihkan

**Perilaku berdasarkan jenis operasi:**

- Entri `UPDATE` — entitas diperbarui kembali ke `old_values` milik entri tersebut, membatalkan perubahan. Ini tetap berfungsi meskipun baris telah di-soft-delete setelah pembaruan yang diaudit. Pemulihan berjalan melalui `update()` yang diaudit, sehingga entri audit baru ditulis untuknya.
- Entri `DELETE` — entitas dibuat ulang dari `old_values` melalui `create()` yang diaudit, yang mencatat entri INSERT baru.
- Entri `INSERT` — tidak dapat dipulihkan (entitas sudah ada); melempar `AuditRestoreError`.

**Melempar:**

- `NotFoundError` — tidak ada entri log audit dengan ID yang diberikan
- `AuditMissingValuesError` — entri tidak memiliki `old_values` (atau tidak dapat diurai)
- `AuditRestoreError` — entri INSERT, kunci utama hilang di `old_values`, atau repositori tidak memiliki metode `create`/`update` yang diperlukan

Ketiga kelas galat tersebut diekspor dari `@kysera/core`.

**Contoh:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Struktur entri log audit.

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

`operation` bertipe `string` biasa (tidak ada tipe `AuditOperation` yang diekspor); plugin menulis nilai konvensional `'INSERT'`, `'UPDATE'`, dan `'DELETE'`.

## AuditFilters {#auditfilters}

Filter untuk mengkueri log audit.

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

Metode kueri (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) mengembalikan `ParsedAuditLogEntry[]` di mana `old_values`, `new_values`, dan `metadata` berupa objek atau `null`, terlepas dari apakah driver mengembalikan teks JSON atau objek yang telah didekodekan.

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

**Catatan** — `getAuditLog(auditId)` mengembalikan baris mentah. Tipe `AuditLogEntry` mendeskripsikan kolom teks bawaan. Driver dapat mengembalikan objek untuk kolom JSON native. Gunakan metode riwayat untuk mendapatkan nilai terurai yang konsisten.

### Serialisasi BigInt dan Date {#bigint-and-date-serialization}

`old_values` dan `new_values` disimpan sebagai JSON. Nilai yang tidak dapat direpresentasikan JSON secara native ditulis dalam bentuk bertanda (tagged form) dan dipulihkan secara transparan oleh `restoreFromAudit()`:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Saat pemulihan, tanggal bertanda kembali sebagai objek `Date` dan bigint bertanda sebagai nilai `bigint` — alih-alih turun kelas menjadi string (Date) atau melempar galat saat serialisasi (BigInt).

## Pencatatan Audit Otomatis {#automatic-audit-logging}

Plugin secara otomatis mencatat perubahan untuk operasi INSERT, UPDATE, dan DELETE:

### Saat INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### Saat UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### Saat DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Cara Kerja {#how-it-works}

Plugin ini **tidak memiliki interceptor kueri** — ia bekerja sepenuhnya melalui hook `extendRepository()`. Ketika repositori dibuat, plugin membungkus metode mutasinya (`create`, `update`, `delete`, varian massalnya, dan metode soft-delete jika ada) sehingga setiap pemanggilan menangkap nilai lama/baru dan menulis entri audit:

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

Karena plugin membungkus metode repositori alih-alih mencegat kueri, mutasi yang dibuat langsung melalui executor atau DAL (`executor.updateTable(...)`, kueri Kysely mentah) **tidak** diaudit — hanya metode repositori yang diaudit.

## Penggunaan dengan Plugin Container {#usage-with-plugin-container}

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

## Plugin Khusus Basis Data (Usang) {#database-specific-plugins-deprecated}

:::warning{title="Usang"}
Sejak v0.8.7, `auditPlugin()` secara otomatis mendeteksi dialek dan memformat stempel waktu dengan benar. Gunakan `auditPlugin()` untuk semua basis data. `auditPluginPostgreSQL`, `auditPluginMySQL`, dan `auditPluginSQLite` adalah alias tipis yang sekadar memanggil `auditPlugin()` — ketiganya tidak memiliki perilaku khusus dialeknya sendiri.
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

## Skema Basis Data {#database-schema}

:::info{title="Pembuatan tabel otomatis"}
Selama `onInit`, plugin memeriksa `auditTable` (bawaan `audit_logs`). Tabel yang sudah ada dibiarkan tanpa perubahan. Untuk tabel yang belum ada, plugin membuat kunci utama integer yang dihasilkan otomatis (`GENERATED BY DEFAULT AS IDENTITY` pada PostgreSQL, `AUTO_INCREMENT` pada MySQL) serta kolom `TEXT` untuk bidang-bidang audit. Plugin tidak membuat indeks sekunder.

Pada MySQL, inisialisasi plugin pada basis data **sebelum membuka transaksi**, atau buat tabel dalam migrasi. DDL MySQL secara implisit meng-commit penulisan yang tertunda. Inisialisasi di dalam transaksi menolak membuat tabel yang hilang dan hanya menerima tabel yang sudah ada.
:::

Gunakan salah satu skema migrasi opsional ini untuk kolom JSON native atau indeks. Pilih `auditTable` yang berbeda jika aplikasi Anda sudah memiliki skema `audit_logs` lain.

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

## Dukungan Transaksi {#transaction-support}

Log audit sadar-transaksi (transaction-aware):

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Entri Audit Atomik (v0.9) {#atomic-audit-entries-v09}

Sejak v0.9, mutasi pada **root executor** (di luar transaksi apa pun) dikirim ulang melalui transaksi implisit, sehingga mutasi dan entri auditnya di-commit atau di-rollback bersama-sama. Jika repositori tidak dapat diikat ulang ke transaksi (misalnya bentuk repositori kustom tanpa `withTransaction`), plugin kembali ke penulisan berurutan upaya terbaik (best-effort) — mutasi di-commit lebih dulu dan entri audit ditulis setelahnya. Di dalam transaksi eksplisit, kedua penulisan cukup bergabung ke dalamnya dan pemanggil yang mengontrol atomisitasnya.

## Optimasi Operasi Massal {#bulk-operation-optimization}

Plugin audit mengoptimalkan operasi massal:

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

## Tipe TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Paket ini tidak mengekspor tipe `AuditRepository` — sebagai gantinya, gabungkan antarmuka `AuditRepositoryExtensions<T>` dengan tipe repositori Anda:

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

## Praktik Terbaik {#best-practices}

### 1. Kecualikan Tabel Audit dari Pengauditan {#1-exclude-audit-table-from-auditing}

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
    userAgent: request.headers['user-agent'],
    requestId: request.id
  })
})
```

### 3. Partisi Tabel Audit Besar {#3-partition-large-audit-tables}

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

### 4. Arsipkan Log Audit Lama {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Gunakan Indeks untuk Kueri Umum {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Pertimbangan Performa {#performance-considerations}

### Manajemen Memori {#memory-management}

- Nilai lama/baru ditangkap per operasi
- Gunakan `captureOldValues: false` jika tidak diperlukan
- Gunakan `captureNewValues: false` jika tidak diperlukan

### Optimasi Kueri {#query-optimization}

- Operasi massal menggunakan kueri tunggal untuk nilai lama
- Entri audit disisipkan secara massal
- Indeks pada `(table_name, entity_id)` sangat penting

### Pertumbuhan Penyimpanan {#storage-growth}

- Log audit bertambah seiring setiap perubahan
- Rencanakan pengarsipan atau partisi
- Pertimbangkan kebijakan TTL untuk entri lama

## Menggabungkan dengan Plugin Lain {#combining-with-other-plugins}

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

### Cakupan Soft-Delete {#soft-delete-coverage}

Ketika plugin soft-delete dipasang bersama audit, metode-metodenya ikut diaudit:

- `softDelete()` dan `restore()` (serta `softDeleteMany()` / `restoreMany()`) dicatat sebagai entri `UPDATE` — semuanya adalah transisi status pada kolom `deleted_at`
- `hardDelete()` dan `hardDeleteMany()` dicatat sebagai entri `DELETE`
- Nilai lama diambil melalui executor bercakupan `includeDeleted`, sehingga entri tetap lengkap meskipun baris target sudah di-soft-delete (misalnya `restore()` atau `hardDelete()` pada baris yang tidak terlihat)

## Validasi Skema (Opsional) {#schema-validation-optional}

Plugin audit menyediakan skema Zod opsional untuk validasi konfigurasi. Ini berguna untuk alat CLI, penguraian berkas konfigurasi, dan validasi waktu jalan.

:::info{title="Ekspor Terpisah"}
Skema diekspor dari `@kysera/audit/schema` agar Zod tetap menjadi dependensi opsional. Ekspor utama `@kysera/audit` berfungsi tanpa Zod terpasang.
:::

### AuditOptionsSchema {#auditoptionsschema}

Skema Zod untuk memvalidasi konfigurasi `AuditOptions`.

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

### Bidang Skema {#schema-fields}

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

### Inferensi Tipe {#type-inference}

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

## Lihat Juga {#see-also}

- [Panduan Plugin Audit](/id/docs/plugins/audit)
- [@kysera/repository](/id/docs/api/repository)
- [@kysera/soft-delete](/id/docs/api/soft-delete)
