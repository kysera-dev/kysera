---
title: "Panduan Migrasi v0.6 → v0.7"
description: "Upgrade dari Kysera v0.6 ke v0.7"
slug: "/id/docs/guides/migration-v07"
locale: "id"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Panduan Migrasi: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Panduan ini membahas migrasi dari Kysera v0.6 ke v0.7, yang memperkenalkan **Unified Execution Layer** — sebuah peningkatan arsitektur signifikan yang memungkinkan plugin bekerja secara mulus dengan pola Repository maupun DAL.

## Ringkasan {#overview}

**Versi 0.7** adalah rilis besar yang memperkenalkan:

- **@kysera/executor** - Paket fondasi baru untuk eksekusi kueri yang mendukung plugin
- **Unified Plugin System** - Plugin kini bekerja dengan pola Repository maupun DAL
- **Dukungan MSSQL (SQL Server)** - Dukungan penuh untuk Microsoft SQL Server
- **Paginasi Sadar Dialek (Dialect-Aware Pagination)** - Paginasi yang dioptimalkan untuk setiap dialek database
- **Arsitektur Plugin yang Ditingkatkan** - Performa dan fleksibilitas yang lebih baik

:::tip{title="Tidak Ada Perubahan yang Memecah Kompatibilitas bagi Sebagian Besar Pengguna"}
Jika Anda menggunakan Repository atau DAL tanpa plugin, **tidak ada perubahan kode yang diperlukan**. API v0.7 kompatibel mundur (backward compatible). Panduan ini berfokus pada pengguna yang ingin memanfaatkan kapabilitas plugin baru.
:::

## Apa yang Baru di v0.7 {#whats-new-in-v07}

### 1. Unified Execution Layer (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

Perubahan terbesar di v0.7 adalah hadirnya `@kysera/executor`, paket fondasi baru yang berada di antara Kysely dan lapisan akses data Anda:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

Pada v0.6, setiap pola berkomunikasi langsung dengan Kysely, sehingga perilaku plugin hanya ada (dan berhenti) di dalam Repository. Pada v0.7, kedua pola berbagi satu executor yang menerapkan intersepsi plugin yang sama pada setiap kueri, terlepas dari pola mana yang menjalankannya.

**Manfaat Utama:**

- **Sistem Plugin Tunggal** - Tulis plugin sekali, gunakan di Repository maupun DAL
- **Tanpa Overhead** - Tidak ada penalti performa saat plugin tidak aktif
- **Keamanan Tipe (Type Safety)** - Dukungan TypeScript penuh dengan tipe Kysely yang tetap terjaga
- **Propagasi Transaksi** - Plugin bekerja secara otomatis di dalam transaksi

### 2. Peningkatan Sistem Plugin {#2-plugin-system-improvements}

**Arsitektur Plugin v0.6:**
- Interceptor kueri hanya bekerja dengan pola Repository
- DAL tidak memiliki dukungan plugin
- Setiap pola memiliki mekanisme pemuatan plugin sendiri

**Arsitektur Plugin v0.7:**
- `createExecutor` menyediakan intersepsi plugin terpadu
- Repository dan DAL sama-sama dapat menggunakan plugin interceptor kueri
- Repository juga mendukung plugin ekstensi (restore(), softDelete(), dll.)
- Perilaku plugin yang konsisten di semua pola

### 3. Dukungan MSSQL (SQL Server) {#3-mssql-sql-server-support}

Dukungan penuh untuk Microsoft SQL Server telah ditambahkan:

- Paginasi khusus MSSQL menggunakan `OFFSET/FETCH NEXT`
- Paginasi cursor dengan optimasi klausa `TOP`
- Deteksi dialek dan pembuatan SQL yang tepat
- Semua fungsi paginasi menerima parameter opsional `dialect: 'mssql'`

### 4. Paginasi Sadar Dialek {#4-dialect-aware-pagination}

Fungsi paginasi kini dioptimalkan untuk setiap database:

| Database   | Paginasi Offset       | Paginasi Cursor            |
| ---------- | --------------------- | -------------------------- |
| PostgreSQL | `LIMIT/OFFSET`        | Klausa WHERE standar       |
| MySQL      | `LIMIT/OFFSET`        | Klausa WHERE standar       |
| SQLite     | `LIMIT/OFFSET`        | Klausa WHERE standar       |
| MSSQL      | `OFFSET/FETCH NEXT`   | Klausa `TOP`               |

## Perubahan yang Memecah Kompatibilitas {#breaking-changes}

:::warning{title="Perubahan yang Memecah Kompatibilitas"}
Meskipun v0.7 sebagian besar kompatibel mundur, ada beberapa perubahan yang memecah kompatibilitas yang perlu diperhatikan.
:::

### 1. Dependensi Paket {#1-package-dependencies}

`@kysera/executor` kini menjadi fondasi sistem plugin:

- `@kysera/repository` dan `@kysera/dal` menyertakannya sebagai **dependensi reguler** — paket ini terinstal secara otomatis bersama keduanya
- Paket plugin (`@kysera/soft-delete`, `@kysera/rls`, dll.) mendeklarasikannya sebagai **peer dependency**

**Tindakan yang Diperlukan:** Tambahkan `@kysera/executor` secara eksplisit hanya jika Anda mengimpor langsung darinya (misalnya `createExecutor`), atau jika package manager Anda tidak menginstal peer dependency secara otomatis:

```bash
pnpm add @kysera/executor
```

### 2. Perubahan Arsitektur Plugin {#2-plugin-architecture-changes}

**v0.6:** Plugin diteruskan langsung ke `createORM()` atau factory repository.

**v0.7:** Plugin dimuat melalui `createExecutor()` terlebih dahulu, lalu executor diteruskan ke `createORM()`.

**Sebelum (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Sesudah (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="API yang Disederhanakan"}
Sebenarnya, di v0.7, `createORM()` masih menerima plugin untuk kemudahan! Kedua pendekatan ini dapat digunakan:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Gunakan **Pendekatan 2** jika Anda menggunakan pola Repository dan DAL secara bersamaan dengan plugin bersama.
:::

### 3. Dukungan Plugin DAL {#3-dal-plugin-support}

**v0.6:** Kueri DAL **tidak memiliki dukungan plugin**. Semua pemfilteran dilakukan secara manual.

**v0.7:** Kueri DAL mendukung plugin melalui `createExecutor()`.

**Sebelum (v0.6) - Pemfilteran Manual:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Sesudah (v0.7) - Pemfilteran Otomatis:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. Paginasi MSSQL Memerlukan ORDER BY {#4-mssql-pagination-requires-order-by}

Sintaks `OFFSET/FETCH NEXT` pada MSSQL **memerlukan** klausa `ORDER BY`:

**Sebelum (v0.6) - Mungkin Berjalan Tanpa ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Sesudah (v0.7) - MSSQL Memerlukan ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Menentukan Dialek"}
Parameter `dialect` **tidak** dideteksi secara otomatis — `paginate` dan `paginateCursor` menghasilkan SQL `LIMIT/OFFSET` standar kecuali Anda meneruskannya. PostgreSQL, MySQL, dan SQLite bekerja tanpa parameter ini; pada MSSQL Anda harus meneruskan `dialect: 'mssql'`. Untuk menentukannya saat runtime, gunakan `detectDialect(db)` dari `@kysera/core`.
:::

## Langkah Migrasi {#migration-steps}

### Langkah 1: Perbarui Dependensi {#step-1-update-dependencies}

Perbarui semua paket Kysera ke v0.7.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Baru di v0.7:**
- `@kysera/executor` kini diperlukan jika menggunakan plugin

### Langkah 2: Perbarui Impor {#step-2-update-imports}

Tidak ada perubahan impor yang diperlukan untuk penggunaan dasar. Jika Anda menggunakan plugin, Anda mungkin perlu mengimpor `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Langkah 3: Perbarui Pola Repository (Jika Menggunakan Plugin) {#step-3-update-repository-pattern-if-using-plugins}

Jika Anda menggunakan pola Repository dengan plugin:

**Sebelum (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Sesudah (v0.7) - Opsi 1 (Kompatibel Mundur):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Sesudah (v0.7) - Opsi 2 (Direkomendasikan untuk DAL + Repository):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Mengapa Opsi 2?** Jika Anda menggunakan pola Repository dan DAL secara bersamaan, Opsi 2 memungkinkan Anda **berbagi executor dan plugin yang sama** di kedua pola.

### Langkah 4: Perbarui Pola DAL (Dukungan Plugin BARU) {#step-4-update-dal-pattern-new-plugin-support}

Pola DAL kini mendukung plugin melalui `createExecutor`:

**Sebelum (v0.6) - Tanpa Plugin:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Sesudah (v0.7) - Dengan Plugin:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Transaksi Juga Berfungsi:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Langkah 5: Perbarui Paginasi untuk MSSQL (Jika Berlaku) {#step-5-update-pagination-for-mssql-if-applicable}

Jika Anda menggunakan MSSQL, pastikan semua kueri paginasi offset menyertakan klausa `ORDER BY`:

**Sebelum (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Sesudah (v0.7) - MSSQL Memerlukan ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Paginasi Cursor (Dioptimalkan untuk MSSQL):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Langkah 6: Perbarui Pengujian {#step-6-update-tests}

Jika Anda melakukan pengujian dengan plugin, perbarui penyiapan pengujian Anda:

**Sebelum (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Sesudah (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Pembersihan Sumber Daya"}
Selalu panggil `destroyExecutor(executor)` di dalam pengujian atau saat aplikasi dimatikan untuk membersihkan sumber daya plugin (koneksi, timer, dll.). `executor.destroy()` hanya menghancurkan instance Kysely di baliknya — metode ini **tidak** menjalankan hook `onDestroy` milik plugin.
:::

## Fitur Baru di v0.7 {#new-features-in-v07}

### 1. Pola CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Anda kini dapat menggunakan pola Repository dan DAL dalam aplikasi yang sama dengan **plugin bersama**:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Manfaat:**
- Repository untuk operasi tulis (dengan metode ekstensi seperti `softDelete()`, `restore()`)
- DAL untuk operasi baca yang kompleks (inferensi tipe lebih baik, overhead lebih rendah)
- Plugin bersama di kedua pola
- Satu transaksi yang mencakup kedua pola

### 2. Konfigurasi Executor {#2-executor-configuration}

Konfigurasikan perilaku plugin saat runtime:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Hook Siklus Hidup Plugin {#3-plugin-lifecycle-hooks}

Plugin kini mendukung hook siklus hidup `onInit` dan `onDestroy`:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Validasi Plugin {#4-plugin-validation}

Validasi plugin otomatis mendeteksi konflik dan dependensi yang hilang:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Pemeriksaan Validasi:**
- Nama plugin duplikat
- Dependensi yang hilang
- Plugin yang berkonflik
- Dependensi melingkar

### 5. Akses Database Mentah {#5-raw-database-access}

Lewati interceptor plugin bila diperlukan:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Kasus Penggunaan:**
- Operasi admin yang memerlukan akses database penuh
- Kueri internal plugin (menghindari pemfilteran ganda)
- Kueri yang kritis terhadap performa

### 6. Pengujian Multi-Database {#6-multi-database-testing}

Saat memeriksa migrasi terhadap checkout Kysera saat ini, jalankan
rangkaian pengujian multi-database pada layanan sementara (disposable services). Perintah root mendelegasikan ke
`xec test-docker`. Docker Compose menyediakan PostgreSQL dan MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Jika CI sudah menyediakan layanan pengujian khusus, konfigurasikan host dan
port, tunggu hingga siap, lalu jalankan rangkaian pengujian secara langsung.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Pemberitahuan Penghentian (Deprecation) {#deprecation-notices}

### 1. Instance Kysely Langsung dengan Plugin (Soft Deprecation) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Apa yang Dihentikan:**
Meneruskan instance Kysely mentah ke Repository atau DAL saat menggunakan plugin.

**Perilaku Saat Ini (v0.7):**
Masih berfungsi, tetapi plugin tidak akan mencegat kueri di DAL.

**Pendekatan yang Direkomendasikan:**
Gunakan `createExecutor()` untuk dukungan plugin:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Linimasa:**
- v0.7: Soft deprecation (peringatan di dokumentasi)
- v0.8: Peringatan penghentian di konsol
- v1.0: Mungkin mewajibkan executor untuk plugin

### 2. Fungsi Helper di @kysera/dialects (Soft Deprecation) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Apa yang Dihentikan:**
Fungsi helper seperti `tableExists(db, table, dialect)`.

**Pendekatan yang Direkomendasikan:**
Gunakan pola adapter:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Linimasa:**
- v0.7: Soft deprecation (rekomendasi di dokumentasi)
- Versi mendatang: Mungkin dihapus demi pola adapter

## Pemecahan Masalah {#troubleshooting}

### Masalah: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Penyebab:** Peer dependency tidak ditemukan.

**Solusi:** Instal `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Masalah: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Penyebab:** Sintaks `OFFSET/FETCH NEXT` pada MSSQL memerlukan klausa ORDER BY.

**Solusi:** Tambahkan `.orderBy()` ke kueri Anda:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Masalah: Plugin Tidak Diterapkan pada Kueri DAL {#issue-plugins-not-applying-in-dal-queries}

**Penyebab:** Meneruskan instance Kysely mentah alih-alih executor.

**Solusi:** Buat executor dan teruskan ke kueri DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Masalah: Kebocoran Memori dalam Pengujian {#issue-memory-leak-in-tests}

**Penyebab:** Tidak menghancurkan executor setelah pengujian.

**Solusi:** Panggil `destroyExecutor(executor)` saat pembersihan:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Masalah: Kesalahan Tipe Setelah Upgrade {#issue-type-errors-after-upgrade}

**Penyebab:** Definisi tipe sudah usang.

**Solusi:** Bersihkan cache dan bangun ulang:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Pertimbangan Performa {#performance-considerations}

### Tanpa Overhead Saat Tidak Ada Plugin {#zero-overhead-when-no-plugins}

Executor berjalan **tanpa overhead** saat tidak ada plugin yang didaftarkan atau saat plugin tidak menggunakan interceptor:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Overhead Intersepsi Plugin {#plugin-interception-overhead}

Hasil benchmark (relatif terhadap Kysely standar):

| Skenario                     | Overhead |
| ---------------------------- | -------- |
| Kysely standar               | 1.0x     |
| Executor tanpa plugin        | ~1.0x    |
| Executor dengan 1 plugin     | ~1.1x    |
| Executor dengan 3 plugin     | ~1.2x    |
| Executor dengan 5 plugin     | ~1.3x    |

**Optimasi:** Gunakan plugin tertentu hanya di tempat yang diperlukan, bukan secara global.

### Performa Transaksi {#transaction-performance}

Transaksi mewarisi plugin dengan overhead minimal:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Pembaruan Pengujian {#testing-updates}

### Pengujian Multi-Database {#multi-database-testing}

Untuk menyertakan SQL Server eksperimental bersama PostgreSQL dan MySQL di
checkout Kysera saat ini, gunakan [pengaturan Docker](/id/docs/guides/multi-database#docker-setup) yang sama
dengan `--mssql`. Xec menangani proses startup, eksekusi pengujian, dan pembersihan.

```bash
pnpm test:docker --mssql
```

### Utilitas Pengujian {#test-utilities}

Utilitas pengujian baru di v0.7:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Langkah Selanjutnya {#next-steps}

Setelah bermigrasi ke v0.7:

1. **Baca Dokumentasi Executor:** [Referensi API](/id/docs/api/executor)
2. **Jelajahi Kemampuan Plugin:** [Ikhtisar Plugin](/id/docs/plugins/overview)
3. **Tinjau Praktik Terbaik:** [Panduan Praktik Terbaik](/id/docs/guides/best-practices)
4. **Coba Pola CQRS-lite:** [Panduan Repository vs DAL](/id/docs/guides/dal-vs-repository)
5. **Periksa Dukungan MSSQL:** [API Dialek](/id/docs/api/dialects)

## Mendapatkan Bantuan {#getting-help}

Jika Anda mengalami kendala selama migrasi:

- **Dokumentasi:** Periksa [Referensi API](/id/docs/api/overview)
- **GitHub Issues:** [Laporkan bug atau ajukan pertanyaan](https://github.com/kysera-dev/kysera/issues)

## Lihat Juga {#see-also}

- [API Executor](/id/docs/api/executor) - Referensi executor lengkap
- [API Repository](/id/docs/api/repository) - Referensi pola repository
- [API DAL](/id/docs/api/dal) - Referensi DAL fungsional
- [Praktik Terbaik](/id/docs/guides/best-practices) - Pola untuk produksi
- [Repository vs DAL](/id/docs/guides/dal-vs-repository) - Perbandingan pola
- [Panduan Paginasi](/id/docs/guides/pagination) - Dukungan paginasi MSSQL
- [API Dialek](/id/docs/api/dialects) - Dukungan multi-database
