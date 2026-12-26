---
title: "Multi-Tenancy dengan RLS"
description: "Isolasi tenant dengan plugin RLS, cakupan skema-per-tenant, dan RLS bawaan PostgreSQL"
slug: "/id/docs/guides/multi-tenancy"
locale: "id"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Multi-Tenancy dengan RLS {#multi-tenancy-with-rls}

Panduan ini membahas cara membangun aplikasi multi-tenant dengan Kysera: memilih arsitektur isolasi, menerapkan isolasi berbasis baris menggunakan `@kysera/rls`, membatasi cakupan berdasarkan skema dengan `@kysera/executor`, serta membuat kebijakan RLS bawaan PostgreSQL secara opsional.

## Memilih Arsitektur {#choosing-an-architecture}

**Isolasi berbasis baris** — semua tenant berbagi tabel yang sama; setiap baris milik tenant memiliki kolom `tenant_id`, dan [plugin RLS](/id/docs/plugins/rls) menyisipkan `WHERE tenant_id = ...` ke dalam kueri secara otomatis. Satu skema, satu jalur migrasi, satu connection pool. Ini adalah pilihan bawaan yang tepat untuk SaaS dengan banyak tenant berukuran kecil.

**Skema-per-tenant** — setiap tenant mendapatkan skema PostgreSQL tersendiri dengan tabel yang identik; kueri dibatasi cakupannya dengan `executor.withSchema('tenant_x')`. Pemisahan fisik lebih kuat serta memudahkan ekspor/penghapusan per tenant, dengan konsekuensi menjalankan migrasi satu kali per tenant. Pilih pendekatan ini untuk tenant yang lebih sedikit tetapi lebih besar, atau ketika persyaratan isolasi menuntut namespace yang terpisah.

Keduanya dapat dikombinasikan: Anda dapat menjalankan isolasi berbasis baris di dalam beberapa skema bersama.

## Isolasi Berbasis Baris, End-to-End {#row-based-isolation-end-to-end}

Contoh di bawah ini menggunakan skema berikut:

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. Mendefinisikan Kebijakan {#1-define-policies}

`defineRLSSchema` memvalidasi dan mengembalikan peta kebijakan per tabel. Kebijakan dibuat dengan fungsi builder berikut:

- `filter(operation, condition, options?)` — menambahkan kondisi WHERE; `operation` bernilai `'read'` atau `'all'`. Kondisi **harus sinkron** dan mengembalikan objek pasangan kolom/nilai.
- `allow(operation | operations[], condition, options?)` — memberikan akses ketika kondisi bernilai true (dievaluasi terhadap baris yang terpengaruh untuk operasi update/delete).
- `deny(operation, condition?, options?)` — memblokir akses ketika kondisi bernilai true; dijalankan sebelum `allow` (prioritas bawaan 100). Tanpa kondisi, selalu menolak akses.
- `validate('create' | 'update' | 'all', condition, options?)` — memeriksa data mutasi sebelum eksekusi.

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Mutasi repository secara bawaan menggunakan `defaultDeny: true`. Validator dapat menolak operasi tulis, tetapi kebijakan `allow` yang sesuai tetap diperlukan. `tenantId` yang tidak ada tidak boleh menghapus kondisi tenant. Array kosong di atas tidak cocok dengan baris mana pun.

### 2. Membuat Executor {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

Opsi `rlsPlugin` yang berguna (semuanya opsional kecuali `schema`): `tables` / `excludeTables` untuk membatasi tabel mana saja yang disentuh plugin, `bypassRoles` untuk peran yang melewati RLS pada **semua** tabel, `auditDecisions: true` untuk mencatat setiap keputusan kebijakan, callback `onViolation`, dan `primaryKeyColumn` (bawaan `'id'`) untuk pencarian baris yang dilakukan oleh guard mutasi.

### 3. Menetapkan Konteks Berbasis Permintaan {#3-establish-request-scoped-context}

Plugin membaca identitas tenant dari konteks yang didukung `AsyncLocalStorage`. Bungkus setiap permintaan dalam `rlsContext.run` / `rlsContext.runAsync` sehingga setiap kueri di dalam handler — baik melalui Repository, DAL, maupun executor secara langsung — difilter tanpa perlu mengoper ID tenant ke mana-mana:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` memvalidasi bahwa `userId` tersedia dan `roles` berupa array. Objek auth juga menerima `organizationIds`, `permissions`, `attributes`, dan `isSystem`.

### 4. Apa yang Diterapkan di Mana (0.9) {#4-what-is-enforced-where-09}

Sejak v0.9, kebijakan filter diterapkan pada **tingkat SQL untuk UPDATE dan DELETE maupun SELECT** — mutasi yang dikirim melalui jalur mana pun (Repository, DAL, executor mentah) tidak dapat menyentuh baris di luar cakupan filter pemanggil, karena predikat yang sama ditambahkan ke klausa WHERE pernyataan SQL tersebut.

INSERT tidak memiliki klausa WHERE untuk dipersempit, sehingga pemeriksaan tingkat nilai (kebijakan `validate` dan `allow`) dijalankan di dalam pembungkus metode repository (`create` / `update` / `delete` pada repository yang dibuat melalui `createORM`). Jika Anda melakukan insert melalui DAL atau executor secara langsung, arahkan operasi create melalui repository — atau dukung dengan [RLS bawaan PostgreSQL](#native-postgresql-rls) — untuk mempertahankan penegakan kebijakan di tingkat nilai.

Repository yang diperluas oleh plugin juga memperoleh dua helper berikut:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Tugas Sistem {#5-system-jobs}

Dua kasus yang berbeda:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` melewati semua kebijakan; hal ini terikat pada konteks dan terlihat di log audit, berbeda dengan jalur pintas koneksi mentah.

### 6. Menguji Kebijakan Tanpa Database {#6-test-policies-without-a-database}

Utilitas pengujian diekspor dari entry point utama `@kysera/rls`:

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` juga menyediakan `testPolicy(table, policyName, context)`, `listPolicies(table)`, dan `getTables()`.

## Skema-per-Tenant {#schema-per-tenant}

Untuk isolasi berbasis skema, batasi cakupan kueri dengan `withSchema` — instance yang dikembalikan tetap mempertahankan intersepsi plugin secara penuh — dan gunakan `schemaPlugin` bawaan dari `@kysera/executor` untuk memvalidasi dan menetapkan skema bawaan secara terpusat:

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

Catatan:

- `schemaPlugin` berjalan pada tier CONTEXT (prioritas 1100, sebelum plugin keamanan), dan juga menerima fungsi `resolveSchema(context)` untuk perutean dinamis serta hook asinkron `validateSchema` yang diperiksa saat inisialisasi. Plugin lain dapat membaca hasilnya melalui `getResolvedSchema(context)`.
- Proxy `withSchema` di-cache per executor dalam cache LRU yang dibatasi hingga **100 skema**; di atas batas tersebut, proxy yang paling jarang digunakan akan dibuat ulang sesuai kebutuhan. Memanggil `withSchema` per permintaan tergolong ringan.
- Migrasi harus dijalankan satu kali per skema tenant — perhitungkan hal tersebut dalam pipeline deployment Anda.

## RLS Bawaan PostgreSQL {#native-postgresql-rls}

Untuk pertahanan berlapis pada PostgreSQL, Anda dapat menerapkan kebijakan di dalam database itu sendiri, sehingga koneksi yang melewati aplikasi sekalipun (psql, alat BI) tetap dibatasi. Subpath `@kysera/rls/native` menghasilkan DDL dari objek skema yang sama.

Pembuatan DDL bawaan hanya mencakup kebijakan `allow` / `deny` yang memuat SQL mentah dalam `using` / `withCheck` — field tersebut hanya ada pada literal objek kebijakan biasa (fungsi builder tidak mengaturnya). Kebijakan `filter` dan `validate` hanya berlaku pada level ORM dan akan dilewati:

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

Saat runtime, cerminkan konteks aplikasi ke dalam pengaturan sesi PostgreSQL. `syncContextToPostgres` menggunakan `set_config(..., true)`, yang memiliki **cakupan transaksi** — panggil fungsi ini di dalam transaksi yang menjalankan kueri terproteksi. PostgreSQL menghapus pengaturan lokal ini saat commit atau rollback.

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## Hal yang Perlu Diwaspadai {#pitfalls}

:::warning

- **Jangan pernah menggunakan `getRawDb` dalam kode yang berhadapan dengan tenant.** Metode ini mengembalikan instance Kysely tanpa pembungkus dan melewati *semua* plugin, termasuk RLS. Metode ini ada untuk kebutuhan internal plugin. Jika Anda perlu mengecualikan perilaku satu plugin (misalnya menyertakan baris yang di-soft-delete), gunakan `withPluginMetadata(executor, {...})` — ini menjaga semua plugin lain tetap aktif.
- **`withPluginMetadata` tidak dapat menonaktifkan RLS.** Saluran metadata dapat diakses oleh pemanggil mana pun tanpa autentikasi, sehingga `@kysera/rls` sengaja mengabaikannya. Bypass yang diizinkan bersifat terikat pada konteks dan dapat diaudit: `ctx.auth.isSystem`, `bypassRoles` tingkat plugin, `skipFor` tingkat tabel, atau `repo.withoutRLS()`.
- **`requireContext` bernilai bawaan `true`.** Kueri tanpa konteks akan melempar `RLSContextError` — itu adalah pengaturan bawaan yang aman; jangan mematikannya untuk membungkam error di dalam background job, melainkan berikan konteks sistem pada job tersebut. Jika Anda tetap mengatur `requireContext: false` sambil mempertahankan `allowUnfilteredQueries: false`, pernyataan SELECT/UPDATE/DELETE tanpa konteks akan mendapatkan predikat yang mustahil terpenuhi dan tidak cocok dengan baris mana pun.
- **Kondisi filter bersifat sinkron.** Ambil data asinkron apa pun (misalnya pencarian tenant) *sebelum* membangun konteks, lalu baca dari `ctx.auth` di dalam filter.

:::

## Terkait {#related}

- [Plugin RLS](/id/docs/plugins/rls) — dokumentasi plugin lengkap
- [Referensi API @kysera/rls](/id/docs/api/rls)
- [Contoh Multi-Tenant SaaS](/id/docs/examples/multi-tenant-saas)
- [Konfigurasi Multi-Database](/id/docs/guides/multi-database)
