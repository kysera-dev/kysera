---
title: "Panduan Migrasi v0.7 → v0.8"
description: "Memperbarui dari Kysera v0.7 ke v0.8"
slug: "/id/docs/guides/migration-v08"
locale: "id"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# Panduan Migrasi: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

Panduan ini membahas migrasi dari Kysera v0.7 ke v0.8, yang merupakan **rilis pembersihan besar** untuk menghapus API yang sudah deprecated dan menstandarkan konvensi penamaan di seluruh codebase.

## Ringkasan {#overview}

**Versi 0.8** adalah rilis dengan perubahan yang memengaruhi kompatibilitas (breaking change) yang berfokus pada:

- **RLS Aman secara Default** - `requireContext` kini bernilai default `true` untuk meningkatkan keamanan
- **Menghapus API yang Deprecated** - Semua opsi dan alias tipe yang deprecated dari v0.7 kini dihapus
- **Penamaan yang Terstandar** - Penggunaan tipe `Dialect` secara konsisten di semua paket
- **Permukaan API yang Lebih Bersih** - Impor yang lebih sederhana dan lebih sedikit ekspor lama (legacy)

:::warning{title="Perubahan Kompatibilitas (Breaking Changes)"}
v0.8 menghapus semua API yang deprecated dari v0.7. Jika Anda belum bermigrasi dari API yang deprecated, **tinjau panduan migrasi v0.7 terlebih dahulu**, lalu ikuti panduan ini untuk menyelesaikan pembaruan ke v0.8.
:::

## Apa yang Berubah di v0.8 {#whats-changed-in-v08}

### 1. Encoding Cursor Kini Melakukan Lazy-Load pada Crypto {#1-cursor-encoding-now-lazy-loads-crypto}

Encoding cursor di dalam `paginateCursor` dan `paginateCursorSimple` kini melakukan lazy-load pada mekanisme keamanan cursor, sehingga `node:crypto` hanya dimuat ketika penandatanganan/enkripsi cursor benar-benar digunakan. Hal ini menjaga kompatibilitas lintas runtime (Node.js, Bun, Deno) bagi pengguna yang tidak memerlukan signed cursor.

Tidak ada perubahan yang diperlukan pada sisi pemanggil (call-site): kedua fungsi paginasi tersebut sudah bersifat asinkron, dan cursor tetap berupa string buram (opaque) yang mengalir melalui `pagination.nextCursor` serta opsi `cursor`. (`encodeCursor`/`decodeCursor` adalah helper internal — keduanya tidak pernah menjadi ekspor publik dari `@kysera/core`.)

### 2. Cursor Crypto Tersedia sebagai Subpath Export {#2-cursor-crypto-available-as-subpath-export}

Fungsi penandatanganan dan enkripsi cursor kini tersedia melalui subpath export khusus agar tidak menarik `node:crypto` bagi pengguna yang tidak membutuhkannya:

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

Tipe `CursorSecurityOptions` tetap diekspor ulang dari entry point utama `@kysera/core`.

### 3. Plugin RLS: `requireContext` Kini Bernilai Default `true` {#3-rls-plugin-requirecontext-now-defaults-to-true}

**Dampak:** Ini adalah peningkatan keamanan.

Plugin RLS kini mewajibkan konteks secara default untuk meningkatkan keamanan. Sebelumnya, query tanpa konteks RLS akan dijalankan tanpa filter, yang dapat menyebabkan kebocoran data yang tidak disengaja pada aplikasi multi-tenant.

**Dampak:** Jika aplikasi Anda memiliki jalur kode yang berjalan tanpa konteks RLS (misalnya, background job, operasi sistem), Anda harus memilih salah satu dari berikut:
- Membungkusnya di dalam `rlsContext.asSystemAsync()` (direkomendasikan)
- Atau mengatur `requireContext: false` secara eksplisit di opsi plugin

### 4. Plugin RLS: Opsi `skipTables` Dihapus {#4-rls-plugin-skiptables-option-removed}

Opsi `skipTables` yang deprecated pada plugin RLS telah dihapus sepenuhnya. Opsi ini sebelumnya ditandai deprecated di v0.7.x dan digantikan oleh opsi `excludeTables` yang lebih deskriptif.

**Dampak:** Jika Anda masih menggunakan `skipTables`, kode Anda akan mengalami error di v0.8.

### 5. Alias Tipe `DatabaseDialect` Dihapus {#5-databasedialect-type-alias-removed}

Alias tipe `DatabaseDialect` telah dihapus dari beberapa paket:
- `@kysera/dialects`
- `@kysera/testing`
- Paket lain yang mengekspor ulang tipe tersebut

**Dampak:** Jika Anda mengimpor `DatabaseDialect` alih-alih `Dialect`, TypeScript akan melaporkan error.

### 6. Ekspor Paket yang Lebih Bersih {#6-cleaner-package-exports}

v0.8 menghapus ekspor ulang lama dan menstandarkan permukaan API publik di semua paket.

**Dampak:** Beberapa impor yang tidak terdokumentasi atau bersifat internal mungkin tidak lagi berfungsi.

## Perubahan Kompatibilitas (Breaking Changes) {#breaking-changes}

:::danger{title="Tindakan yang Diperlukan"}
Semua API yang deprecated dari v0.7 telah dihapus. Anda harus memperbarui kode sebelum melakukan upgrade ke v0.8.
:::

### 3. Plugin RLS: `requireContext` Kini Bernilai Default `true` {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**Yang Berubah:**
Opsi `requireContext` kini bernilai default `true` alih-alih `false`. Ini adalah peningkatan keamanan yang mencegah kebocoran data yang tidak disengaja.

**Sebelum (v0.7.x - default permisif):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**Sesudah (v0.8.0 - default aman):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**Langkah Migrasi:**
1. Identifikasi jalur kode yang tidak mengatur konteks RLS (background job, tugas cron, operasi sistem)
2. Bungkus jalur kode tersebut di dalam `rlsContext.asSystemAsync()` untuk akses istimewa secara eksplisit
3. Atau atur `requireContext: false` jika Anda membutuhkan perilaku lama (tidak direkomendasikan)

### 4. Plugin RLS: `skipTables` Dihapus {#4-rls-plugin-skiptables-removed}

**Yang Berubah:**
Opsi `skipTables` tidak lagi tersedia dalam konfigurasi plugin RLS.

**Sebelum (v0.7.x dengan peringatan deprecation):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**Sesudah (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**Langkah Migrasi:**
1. Temukan semua kemunculan `skipTables` di codebase Anda
2. Ubah namanya menjadi `excludeTables` (fungsionalitasnya identik)
3. Tidak ada perubahan lain yang diperlukan - opsi ini bekerja dengan cara yang sama

**Pola Pencarian:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. Alias Tipe `DatabaseDialect` Dihapus {#5-databasedialect-type-alias-removed-1}

**Yang Berubah:**
Alias tipe `DatabaseDialect` telah dihapus. Gunakan `Dialect` dari `@kysera/core` sebagai gantinya.

**Sebelum (v0.7.x dengan pemberitahuan deprecation):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**Sesudah (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**Langkah Migrasi:**
1. Temukan semua impor `DatabaseDialect`
2. Ganti dengan `Dialect` dari paket yang sama (kini diekspor ulang dari `@kysera/core`)
3. Atau impor langsung dari `@kysera/core` jika diinginkan

**Pola Migrasi TypeScript:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**Pola Pencarian:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## Langkah Migrasi {#migration-steps}

### Langkah 1: Tinjau Deprecation v0.7 {#step-1-review-v07-deprecations}

Sebelum melakukan upgrade ke v0.8, pastikan Anda telah bermigrasi dari semua deprecation v0.7:

**Periksa API yang deprecated:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

Jika Anda menemukan kemunculan apa pun, ikuti langkah migrasi pada bagian **Perubahan Kompatibilitas (Breaking Changes)** di atas.

### Langkah 2: Perbarui Dependensi {#step-2-update-dependencies}

Perbarui semua paket Kysera ke v0.8.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**Peer Dependencies:**
Pastikan peer dependencies sudah versi terbaru:

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### Langkah 3: Perbarui Konfigurasi Plugin RLS {#step-3-update-rls-plugin-configuration}

Ganti semua opsi `skipTables` dengan `excludeTables`:

**Sebelum (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**Sesudah (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**Migrasi Otomatis:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### Langkah 4: Perbarui Impor Tipe {#step-4-update-type-imports}

Ganti `DatabaseDialect` dengan `Dialect`:

**Sebelum (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Sesudah (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**Atau impor langsung dari @kysera/core:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**Migrasi Otomatis:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### Langkah 5: Jalankan Pemeriksaan Tipe {#step-5-run-type-checking}

Setelah memperbarui impor dan opsi, pastikan tidak ada error tipe:

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**Error Tipe yang Umum:**

1. **excludeTables tidak ditemukan:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **Perbaikan:** Ganti `skipTables` dengan `excludeTables`

2. **Tipe DatabaseDialect tidak dikenal:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **Perbaikan:** Impor `Dialect` sebagai gantinya

### Langkah 6: Perbarui Pengujian {#step-6-update-tests}

Jika pengujian Anda mereferensikan API yang deprecated, perbarui pengujian tersebut:

**Sebelum (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**Sesudah (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### Langkah 7: Jalankan Rangkaian Pengujian Lengkap {#step-7-run-full-test-suite}

Pastikan semua pengujian lolos dengan v0.8:

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### Langkah 8: Perbarui Dokumentasi (Jika Berlaku) {#step-8-update-documentation-if-applicable}

Jika Anda mengelola dokumentasi internal atau contoh kode:

1. Perbarui semua referensi `skipTables` → `excludeTables`
2. Perbarui semua referensi `DatabaseDialect` → `Dialect`
3. Perbarui nomor versi pada contoh menjadi v0.8.x

## Contoh Migrasi Lengkap {#complete-migration-example}

Berikut adalah contoh lengkap yang menampilkan semua perubahan secara bersamaan:

**Sebelum (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**Sesudah (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## Ringkasan Perubahan Kompatibilitas (Breaking Changes) {#breaking-changes-summary}

Berikut adalah daftar lengkap breaking changes di v0.8.0:

### @kysera/core {#kyseracore}

| Perubahan                          | Perilaku Sebelumnya          | Perilaku Baru                                        |
| ---------------------------------- | ---------------------------- | ---------------------------------------------------- |
| Encoding cursor internal           | Crypto dimuat secara eager   | Lazy-load crypto (tidak ada perubahan API publik)    |
| Subpath cursor crypto              | Tidak tersedia               | Tersedia melalui `@kysera/core/cursor-crypto`        |

### @kysera/rls {#kyserarls}

| Perubahan                        | Perilaku Sebelumnya       | Perilaku Baru                                     |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| Default `requireContext`         | `false` (permisif)        | `true` (aman secara default)                      |
| Opsi `skipTables`                | Deprecated namun tersedia | **Dihapus** - gunakan `excludeTables`             |

### Alias Tipe {#type-aliases}

| Tipe yang Dihapus   | Pengganti | Paket                |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect`   | `Dialect`   | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`   | `@kysera/testing`    |

**Catatan:** `Dialect` diekspor dari `@kysera/core` dan diekspor ulang oleh `@kysera/dialects` serta `@kysera/testing` untuk kemudahan penggunaan.

## Pemecahan Masalah {#troubleshooting}

### Masalah: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**Error Lengkap:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**Penyebab:** Menjalankan query tanpa konteks RLS setelah melakukan upgrade ke v0.8.0 (yang nilai default-nya adalah `requireContext: true`).

**Solusi:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### Masalah: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**Error Lengkap:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**Penyebab:** Menggunakan opsi `skipTables` yang telah dihapus.

**Solusi:** Ganti dengan `excludeTables`:

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### Masalah: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**Error Lengkap:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**Penyebab:** Mengimpor tipe `DatabaseDialect` yang telah dihapus.

**Solusi:** Impor `Dialect` sebagai gantinya:

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### Masalah: Build Gagal Setelah Upgrade {#issue-build-fails-after-upgrade}

**Penyebab:** Definisi tipe yang usang atau cache build yang tersimpan.

**Solusi:** Bersihkan cache dan lakukan build ulang:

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

### Masalah: Pengujian Gagal Setelah Migrasi {#issue-tests-fail-after-migration}

**Penyebab:** Utilitas pengujian atau mock masih menggunakan API yang deprecated.

**Solusi:** Cari API yang deprecated di file pengujian:

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

Lalu perbarui sesuai dengan langkah migrasi di atas.

### Masalah: Plugin Pihak Ketiga Tidak Berfungsi {#issue-third-party-plugins-dont-work}

**Penyebab:** Plugin pihak ketiga mungkin masih menggunakan API yang deprecated.

**Solusi:**
1. Periksa apakah plugin memiliki versi yang kompatibel dengan v0.8
2. Hubungi pembuat plugin untuk memperbaruinya ke v0.8
3. Jika plugin tidak lagi dikelola, pertimbangkan untuk melakukan fork dan memperbaruinya

**Solusi Sementara:**
Tetap gunakan v0.7.x hingga plugin diperbarui, atau bermigrasi ke plugin resmi Kysera.
## Daftar Periksa Migrasi {#migration-checklist}

Gunakan daftar periksa ini untuk memastikan migrasi selesai sepenuhnya:

- [ ] **Perbarui package.json** - Semua paket Kysera ke ^0.8.0
- [ ] **Tangani konteks RLS** - Pastikan semua kueri berjalan di dalam `rlsContext.runAsync()` atau gunakan `asSystemAsync()` untuk operasi sistem
- [ ] **Ganti skipTables** - Semua kemunculan diganti dengan `excludeTables`
- [ ] **Ganti DatabaseDialect** - Semua kemunculan diganti dengan `Dialect`
- [ ] **Perbarui impor** - Impor `Dialect` dari paket yang tepat
- [ ] **Jalankan typecheck** - Tidak ada error TypeScript
- [ ] **Perbarui pengujian** - Semua file pengujian dimigrasikan (periksa RLSContextError dalam pengujian)
- [ ] **Jalankan rangkaian pengujian** - Semua pengujian lulus
- [ ] **Perbarui dokumentasi** - Dokumentasi internal diperbarui (jika berlaku)
- [ ] **Tinjau changelog** - Periksa perubahan khusus untuk setiap paket

## Skrip Migrasi Otomatis {#automated-migration-script}

Gunakan skrip bash ini untuk mengotomatiskan sebagian besar migrasi:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**Penggunaan:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**Catatan:** Selalu tinjau perubahan otomatis sebelum melakukan commit!

## Langkah Selanjutnya {#next-steps}

Setelah berhasil bermigrasi ke v0.8:

1. **Tinjau Changelog:** [Catatan Rilis v0.8.0](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **Perbarui CI/CD:** Pastikan pipeline deployment menggunakan v0.8.x
3. **Pantau Masalah:** Awasi kasus-kasus tepi (edge cases) di lingkungan produksi
4. **Rencanakan peningkatan berikutnya:** v0.9 sudah tersedia — lihat [Panduan Migrasi v0.8 → v0.9](/id/docs/guides/migration-v09)

## Mendapatkan Bantuan {#getting-help}

Jika Anda mengalami masalah selama migrasi:

- **Dokumentasi:** Periksa [Referensi API](/id/docs/api/overview)
- **GitHub Issues:** [Laporkan bug atau ajukan pertanyaan](https://github.com/kysera-dev/kysera/issues)

## Lihat Juga {#see-also}

- [Panduan Migrasi v0.6 → v0.7](/id/docs/guides/migration-v07) - Panduan migrasi sebelumnya
- [Plugin RLS](/id/docs/plugins/rls) - Dokumentasi Row-Level Security
- [API Dialects](/id/docs/api/dialects) - Dukungan dialek basis data
- [Panduan Pengujian](/id/docs/guides/testing) - Praktik terbaik pengujian
- [Praktik Terbaik](/id/docs/guides/best-practices) - Pola untuk produksi
- [Changelog](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - Changelog lengkap
