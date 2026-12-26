---
title: "Migrasi"
description: "Strategi migrasi basis data"
slug: "/id/docs/guides/migrations"
locale: "id"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migrasi {#migrations}

Praktik terbaik untuk migrasi basis data dengan Kysera.

## Kontrak eksekusi dan pemulihan {#execution-and-recovery-contract}

Pustaka dan CLI berbagi satu mesin eksekusi yang sama. Dengan `useTransactions: true`,
isi migrasi, baris riwayat, dan checksum akan di-commit dalam transaksi yang sama.
Advisory lock PostgreSQL dan migrasi itu sendiri menggunakan **koneksi yang sama**,
termasuk pada pool berukuran satu. Perolehan lock dilakukan sebelum penyiapan dan pembacaan rencana tertunda.
Pemanggilan yang tumpang tindih pada instance runner yang sama akan ditolak; runner yang terpisah
berkoordinasi melalui lock basis data.

Aktifkan transaksi secara eksplisit saat menggunakan pustaka (default kompatibilitasnya
adalah `false`). PostgreSQL dan SQLite mendukung perubahan skema transaksional. DDL
MySQL dapat melakukan commit secara implisit: opsi transaksi tidak dapat membuat pernyataan tersebut
aman untuk rollback. Gunakan peluncuran expand/contract dan prosedur pemulihan yang telah diuji.
Lihat [kontrak advisory-lock PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
dan [commit implisit MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite tidak memiliki advisory lock lintas proses; penulis konkuren dapat gagal dengan error
busy. Baik runner maupun adaptor framework-nya tidak mencoba ulang secara membabi buta isi migrasi
yang gagal. Efek samping eksternal, termasuk pengiriman email, tidak mengalami rollback bersama SQL.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()`, dan dry run tidak membuat tabel atau mengadopsi checksum.
`down(0)` tidak membatalkan apa pun; jumlah negatif, pecahan, dan non-finite akan ditolak.
`strictRollback` memeriksa seluruh rencana rollback sebelum menjalankan fungsi `down` apa pun.
`upTo` dan `reset` menggunakan siklus hidup plugin yang sama seperti `up` dan `down`.

Berikan `checksum` yang stabil pada setiap migrasi untuk memverifikasi isinya. CLI melakukan hash
pada file migrasi. Pustaka sengaja tidak melakukan hash pada `Function.toString()`:
closure dapat berubah tanpa mengubah string tersebut, dan alat build dapat mengubah
string tersebut tanpa mengubah perilakunya. `inspect().unknownChecksums` berarti integritas
tidak dapat dipastikan, **bukan** berarti sumber telah terverifikasi. `adoptChecksums()`
adalah keputusan kepercayaan eksplisit; metode ini mengisi checksum yang hilang dan tidak pernah mengganti
nilai yang sudah tercatat. `baseline(names)` mencatat skema yang sudah ada dan telah ditinjau tanpa
menjalankan DDL. Kedua operasi tersebut mengambil lock migrasi dan memperbarui riwayat secara atomik.

Riwayat yang sudah ada dapat digunakan kembali alih-alih disalin ke ledger kedua:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` menyimpan digest secara inline; `checksumTable` mendukung tabel pendamping
`name/checksum/recorded_at` lama. Gunakan salah satunya. Kolom checksum inline yang dikonfigurasi
akan ditambahkan selama penyiapan penulisan jika belum ada. `orderColumn` lebih ketat: jurnal yang ada
harus sudah memilikinya; runner tidak pernah menambahkan kolom pengurutan secara diam-diam.
Tanpanya, kesamaan timestamp akan jatuh kembali ke kunci migrasi. Jurnal integer dapat
menggunakan urutan versi numeriknya. Pertahankan identitas lock yang telah di-deploy dengan
`advisoryLockKey`; identitas teks PostgreSQL menggunakan `hashtext`, yang memungkinkan kompatibilitas
dengan lock aplikasi yang sudah ada.

`MigrationChecksumError` menghentikan migrasi yang telah diubah agar tidak berjalan ke arah mana pun.
`MigrationHookError` dengan `applied: true` berarti SQL telah di-commit dan sebuah
hook after mengalami kegagalan. Kegagalan unlock adalah sebuah error, bukan eksekusi yang berhasil. Untuk koneksi
yang terputus atau konfirmasi commit yang tidak pasti, sambungkan ulang dan periksa riwayat
sebelum mengambil tindakan pemulihan. Simpan penyebab asli basis data di log
operasional; jangan terapkan ulang secara otomatis hanya berdasarkan error jaringan.

Pemilik pool PostgreSQL juga harus memantau event `error` pool/client secara
asinkron. Penanganan penolakan kueri saja tidak mencakup semua kegagalan koneksi.
Pisahkan pengiriman diagnostik dari keberhasilan migrasi: kegagalan notifikasi
tidak dapat mengubah perubahan skema yang sudah di-commit menjadi migrasi yang belum diterapkan.

## Membuat Migrasi {#creating-migrations}

### Menggunakan CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Pembuatan Manual {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Pola Migrasi {#migration-patterns}

### Membuat Tabel {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### Menambahkan Kolom {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### Mengubah Kolom {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### Menambahkan Indeks {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### Menambahkan Foreign Key {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Menjalankan Migrasi {#running-migrations}

### Menggunakan API {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### Deployment Konkuren (Advisory Lock) {#concurrent-deployments-advisory-lock}

Dua instance aplikasi yang bermigrasi secara bersamaan akan melihat daftar tertunda
yang sama dan menjalankan setiap migrasi dua kali. Sejak v0.9, runner menserialisasi
eksekusi konkuren dengan advisory lock basis data (diaktifkan secara default):

- **PostgreSQL** — `pg_try_advisory_lock` di-poll hingga `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — no-op (single-writer secara desain)
- **MSSQL** — belum didukung (no-op)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Jika lock tidak dapat diperoleh tepat waktu, `up()`/`down()` akan melempar
`MigrationLockError` — runner lain kemungkinan masih menjalankan migrasi.

### Menggunakan CLI {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## Lanjutan {#advanced}

### Mendefinisikan Migrasi dengan Helper {#defining-migrations-with-helpers}

`createMigration` dan `createMigrationWithMeta` membangun objek migrasi; `defineMigrations` mengubah objek literal menjadi array migrasi beserta metadatanya:

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### Eksekusi Parsial dan Baselining {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Plugin Runner {#runner-plugins}

`MigrationRunnerWithPlugins` memanggil hook siklus hidup (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) di sekitar setiap migrasi. Dua plugin disertakan dalam paket:

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

Plugin kustom mengimplementasikan antarmuka `MigrationPlugin`:

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## Migrasi Aman {#safe-migrations}

### Perubahan Non-Destruktif {#non-destructive-changes}

Aman dijalankan di produksi tanpa waktu henti:

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### Perubahan Destruktif {#destructive-changes}

Memerlukan perencanaan yang matang:

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### Pola Aman untuk Perubahan Destruktif {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## Praktik Terbaik {#best-practices}

### 1. Satu Perubahan Per Migrasi {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Selalu Sertakan Migrasi Down {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Gunakan Transaksi (Jika Memungkinkan) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Uji Migrasi {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. Gunakan Dry Run Terlebih Dahulu {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Cadangkan Sebelum Migrasi Produksi {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Batch migrasi atomik {#atomic-migration-batches}

Gunakan `useTransactions: true, transactionMode: 'batch', stopOnError: true` untuk melakukan commit
seluruh operasi `up`, `upTo`, `down`, atau `reset` secara bersamaan. Runner mengambil
advisory lock, memulai satu transaksi pada koneksi yang sama, dan melakukan commit seluruh
perubahan skema dan riwayat sebelum melepaskan lock. Migrasi yang gagal akan membatalkan (rollback)
seluruh batch; hook plugin after-migration hanya berjalan setelah commit. Kegagalan
hook after tetap melaporkan `MigrationHookError` dengan `applied: true`.

Default `transactionMode: 'migration'` melakukan commit setiap migrasi secara terpisah.
Mode batch menolak MySQL (commit DDL implisit) dan transaksi milik pemanggil;
mode ini memerlukan handle Kysely root dan `stopOnError: true`. Dry run tetap bersifat baca-saja.
Batch yang panjang menahan lock lebih lama, jadi pilih mode ini hanya ketika atomisitas
seluruh batch merupakan bagian dari kontrak deployment aplikasi.

### Resolusi skema PostgreSQL {#postgresql-schema-resolution}

Adaptor riwayat menyelesaikan nama jurnal yang tidak terkualifikasi melalui `search_path`
koneksi, termasuk fallback ke skema berikutnya. Atur `schema` secara eksplisit jika
jurnal harus berada di skema tetap. Inspeksi dan penulisan menyelesaikan relasi yang sama,
sehingga jurnal tenant tidak tertukar dengan jurnal publik.
