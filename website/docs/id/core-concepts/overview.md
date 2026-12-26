---
title: "Ikhtisar"
description: "Konsep inti dan arsitektur Kysera"
slug: "/id/docs/core-concepts/overview"
locale: "id"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Ikhtisar Konsep Inti {#core-concepts-overview}


Kysera adalah **toolkit akses data yang type-safe** yang dibangun di atas arsitektur berlapis, memungkinkan Anda menggunakan hanya bagian yang dibutuhkan sambil tetap menjaga keamanan tipe penuh dan kesiapan produksi.

:::info{title="Apa yang BUKAN Kysera"}
Kysera **bukanlah ORM tradisional**. Kysera tidak memiliki:

- Pemetaan entitas atau pola Active Record
- Unit of Work atau Identity Map
- Lazy loading atau pemuatan relasi otomatis
- Pengelolaan state tersembunyi atau pelacakan perubahan

Sebaliknya, Kysera menyediakan pola yang ringan (Repository, DAL) dan plugin di atas query builder Kysely.
:::

## Arsitektur Berlapis {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

Lapisan merupakan tingkat adopsi, bukan dependensi paket — setiap lapisan bersifat opsional, dan paket infrastruktur berada di samping tumpukan, bukan di dalamnya (tidak ada paket lain yang bergantung padanya). Lihat [Arsitektur](/id/docs/core-concepts/architecture) untuk graf dependensi yang sebenarnya.

### Lapisan 0: Fondasi Kysely {#layer-0-kysely-foundation}

Anda dapat menggunakan Kysely secara langsung tanpa pembungkus Kysera apa pun:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Lapisan 1: Utilitas Inti {#layer-1-core-utilities}

Paket inti yang minimal (~8KB) menyediakan utilitas penting:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Lapisan 2: Lapisan Fondasi - Eksekusi Terpadu {#layer-2-foundation-layer---unified-execution}

Paket `@kysera/executor` adalah **fondasi** untuk sistem plugin Kysera, yang menyediakan pembungkus sadar-plugin di sekitar Kysely:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Fitur Utama:**

- **Intersepsi Kueri** - Plugin dapat memodifikasi kueri sebelum dieksekusi
- **Tanpa Overhead** - Tidak ada penalti performa saat tidak ada plugin interceptor yang terdaftar
- **Type Safe** - Dukungan TypeScript penuh dengan tipe Kysely tetap terjaga
- **Propagasi Transaksi** - Plugin otomatis bekerja di dalam transaksi
- **Validasi Plugin** - Mendeteksi konflik, dependensi yang hilang, dan dependensi sirkular

**Mengapa `@kysera/executor` Menjadi Fondasi:**

- **Memungkinkan Sistem Plugin Terpadu** - Plugin bekerja dengan pola Repository maupun DAL
- **Intersepsi Kueri** - Pemfilteran otomatis (soft-delete, RLS) tanpa perubahan kode
- **Dependensi Minimal** - Paket terfokus yang menjadi dependensi bagi `@kysera/dal` dan `@kysera/repository`
- **Propagasi Transaksi** - Plugin otomatis bekerja di dalam transaksi bersarang

### Lapisan 1.5: Infrastruktur (Opt-in) {#layer-15-infrastructure-opt-in}

Tambahkan utilitas produksi dari paket terpisah:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Lapisan 3: Akses Data {#layer-3-data-access}

Pilih gaya akses data Anda:

**Pola Repository** - CRUD terstruktur dengan validasi dan **dukungan plugin penuh**:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**DAL Fungsional** - Kueri dengan inferensi tipe beserta **dukungan query interceptor** melalui `KyseraExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Memilih Antara Repository dan DAL"}
Kedua pola kini mendukung plugin query interceptor melalui `@kysera/executor`:

- **Repository**: Query interceptor + metode ekstensi (misalnya, `repo.softDelete()`)
- **DAL dengan KyseraExecutor**: Hanya query interceptor (pemfilteran otomatis)
- **DAL tanpa KyseraExecutor**: Tanpa dukungan plugin (semuanya manual)

Gunakan **Repository** saat Anda memerlukan metode ekstensi dan validasi.
Gunakan **DAL dengan KyseraExecutor** saat Anda memerlukan pemfilteran plugin tanpa overhead repository.
Lihat [Panduan Repository vs DAL](/id/docs/guides/dal-vs-repository) untuk perbandingan terperinci.
:::

### Lapisan 4: Plugin {#layer-4-plugins}

Perluas fungsionalitas repository dengan plugin:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Konsep Utama {#key-concepts}

### Lapisan Eksekusi Terpadu {#unified-execution-layer}

Paket `@kysera/executor` menyediakan `KyseraExecutor`, sebuah pembungkus sadar-plugin di sekitar Kysely:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Hal ini memungkinkan:

1. **Intersepsi plugin** - Memodifikasi kueri sebelum eksekusi
2. **Propagasi transaksi** - Plugin otomatis bekerja dalam transaksi
3. **Sistem plugin terpadu** - Plugin yang sama bekerja dengan pola Repository dan DAL

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Jenis Plugin:**

- **Query Interceptor** (`interceptQuery`) - Bekerja dengan Repository maupun DAL
- **Ekstensi Repository** (`extendRepository`) - Hanya bekerja dengan Repository

### Pola Executor (Legacy) {#executor-pattern-legacy}

Tipe `Executor` memungkinkan factory bekerja dengan Kysely maupun Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Pola ini kini ditingkatkan oleh `KyseraExecutor`, yang memperluasnya dengan dukungan plugin:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Validasi Cerdas {#smart-validation}

Kysera menggunakan strategi validasi cerdas untuk performa optimal:

- **Validasi input**: Selalu aktif (memvalidasi data pengguna)
- **Validasi output**: Dapat dikonfigurasi (development vs production)

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Pemetaan Tipe {#type-mapping}

Kysera mempertahankan keamanan tipe penuh melalui sistem tipe tiga lapis:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Selanjutnya {#whats-next}

- [Arsitektur](/id/docs/core-concepts/architecture) - Pembahasan mendalam tentang arsitektur
- [Pola Repository](/id/docs/core-concepts/repository-pattern) - Pelajari tentang repository
- [Repository vs DAL](/id/docs/guides/dal-vs-repository) - Pilih pola akses data yang tepat
- [Transaksi](/id/docs/core-concepts/transactions) - Penanganan transaksi
- [Validasi](/id/docs/core-concepts/validation) - Strategi validasi
- [Penanganan Error](/id/docs/core-concepts/error-handling) - Jenis error dan penguraiannya
