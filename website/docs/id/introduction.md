---
title: "Pengantar"
description: "Repositori type-safe, kueri fungsional, dan plugin untuk Kysely"
slug: "/id/docs/introduction"
locale: "id"
canonicalId: "introduction"
canonicalSha256: "40587aa011fd374a"
---

# Kysera {#kysera}

Gunakan repositori untuk penulisan tervalidasi dan kueri fungsional untuk pembacaan, dengan berbagi satu eksekutor Kysely.

## Apa itu Kysera? {#what-is-kysera}

Kysera dibangun di atas [Kysely](https://kysely.dev). Anda mendefinisikan tipe tabel serta memilih repositori, kueri, dan plugin yang ingin digunakan. Kysera menyerahkan pelacakan entitas, lazy loading, dan batas transaksi kepada aplikasi.

- **Lapisan Eksekusi Terpadu** (`@kysera/executor`) - Fondasi untuk intersepsi plugin di semua pola kueri
- **Pola Repositori** dengan desain yang agnostik terhadap validasi (Zod, Valibot, TypeBox, atau bawaan)
- **Functional DAL** untuk kueri dengan inferensi tipe dan transaksi berbasis konteks
- **Sistem Plugin** dengan interceptor kueri bersama dan ekstensi khusus repositori untuk soft delete, audit, timestamp, dan RLS
- **Utilitas Infrastruktur** (health check, retry, circuit breaker) sebagai paket opsional
- **Tanpa Dependensi Eksternal** di paket inti
- **TypeScript Penuh** dengan dukungan mode ketat (`strict`)
- **Kompatibilitas Lintas Runtime** - Node.js >=22.0.0, Bun >=1.0.0, Deno (eksperimental)

## Filosofi {#philosophy}

> "Mulai seminimal mungkin, kembangkan sesuai kebutuhan, tetap transparan."

### Prinsip Inti {#core-principles}

1. **Inti Minimal, Semuanya Opsional**
   - Paket inti hanya berisi utilitas esensial (~8KB): error, paginasi, tipe, logger
   - Infrastruktur (kesehatan, percobaan ulang, shutdown) adalah paket opsional terpisah
   - Pola repositori bersifat opsional
   - Semua fitur adalah plugin yang bersifat opt-in
   - Arsitektur ESM yang mendukung tree-shaking

2. **Eksplisit Daripada Implisit**
   - Setiap operasi dapat dilacak
   - Tidak ada propagasi konteks tersembunyi
   - Batas transaksi jelas
   - Tidak ada perilaku otomatis

3. **Desain Agnostik Validasi**
   - Gunakan pustaka validasi apa saja: Zod, Valibot, TypeBox, atau tanpa pustaka
   - Antarmuka adaptor `ValidationSchema` untuk independensi pustaka
   - Kompatibel ke belakang dengan skema Zod yang ada

4. **Pendekatan API Ganda**
   - **Pola Repositori**: Operasi CRUD dengan validasi untuk akses terstruktur
   - **Functional DAL**: Kueri dengan inferensi tipe dan penerusan konteks untuk operasi kompleks

5. **Desain Berorientasi Produksi**
   - Health check melalui `@kysera/infra` (opt-in)
   - Dukungan graceful shutdown
   - Logika circuit breaker dan retry
   - Penanganan error yang komprehensif

## Ringkasan Paket {#package-overview}

### Paket Inti {#core-packages}

| Paket                                         | Deskripsi                                            | Ukuran |
| --------------------------------------------- | ---------------------------------------------------- | ------ |
| [@kysera/core](/id/docs/api/core)             | Penanganan error, paginasi, tipe, logger             | ~8KB   |
| [@kysera/executor](/id/docs/api/executor)     | Lapisan Eksekusi Terpadu (fondasi plugin)            | ~9KB   |
| [@kysera/repository](/id/docs/api/repository) | Pola repositori dengan adaptor validasi              | ~22KB  |
| [@kysera/dal](/id/docs/api/dal)               | Functional Data Access Layer                         | ~4KB   |

### Paket Infrastruktur (Opsional) {#infrastructure-packages-opt-in}

| Paket                                         | Deskripsi                                           | Ukuran |
| --------------------------------------------- | --------------------------------------------------- | ------ |
| [@kysera/dialects](/id/docs/api/dialects)     | Adaptor basis data dan introspeksi skema            | ~22KB  |
| [@kysera/infra](/id/docs/api/infra)           | Health check, retry, circuit breaker, shutdown      | ~12KB  |
| [@kysera/debug](/id/docs/api/debug)           | Pencatatan kueri, profiling, pemformatan SQL        | ~5KB   |
| [@kysera/testing](/id/docs/api/testing)       | Utilitas pengujian (rollback transaksi, factory)    | ~6KB   |
| [@kysera/migrations](/id/docs/api/migrations) | Sistem migrasi dengan dukungan dry-run              | ~14KB  |

### Plugin {#plugins}

| Paket                                             | Deskripsi                   | Ukuran |
| ------------------------------------------------- | --------------------------- | ------ |
| [@kysera/soft-delete](/id/docs/plugins/soft-delete) | Plugin soft delete        | ~4KB   |
| [@kysera/audit](/id/docs/plugins/audit)           | Plugin pencatatan audit     | ~11KB  |
| [@kysera/timestamps](/id/docs/plugins/timestamps) | Plugin timestamp otomatis   | ~4KB   |
| [@kysera/rls](/id/docs/plugins/rls)               | Plugin row-level security   | ~53KB  |

## Arsitektur {#architecture}

```
Layer 5: Plugins (@kysera/soft-delete, @kysera/audit, @kysera/timestamps, @kysera/rls)
         ↓
Layer 4: Data Access (@kysera/repository OR @kysera/dal - choose your style)
         ↓
Layer 3: Unified Execution (@kysera/executor - plugin interception foundation)
         ↓
Layer 2: Infrastructure (@kysera/infra, @kysera/debug, @kysera/testing - opt-in)
         ↓
Layer 1: Core Utilities (@kysera/core - minimal)
         ↓
Layer 0: Kysely Foundation (Direct usage, no wrapper)
```

## Contoh Singkat {#quick-example}

### Pola Repositori dengan Plugin {#repository-pattern-with-plugins}

```typescript
import { Kysely, PostgresDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createExecutor } from '@kysera/executor'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

// Define schema
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}

// Create connection
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.DATABASE_URL }) })
})

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin(),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Keep the timestamp fields injected by the plugin during validation.
const userSchema = z.object({
  email: z.email(),
  name: z.string(),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>

// Use repository - plugins apply automatically
const user = await userRepo.create({ email: 'john@example.com', name: 'John' })
// created_at, updated_at set automatically by timestampsPlugin

await userRepo.softDelete(user.id)  // Sets deleted_at instead of hard delete
const activeUsers = await userRepo.findAll()  // Automatically excludes soft-deleted
```

### Functional DAL dengan Plugin {#functional-dal-with-plugins}

```typescript
import { createQuery, createContext, withTransaction, type DbContext } from '@kysera/dal'

// Define queries
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Create context with executor (plugins apply automatically)
const ctx = createContext(executor)

// Queries automatically filtered by soft-delete plugin
const visibleUser = await getUser(ctx, 1)  // undefined if missing or soft-deleted
const users = await listActiveUsers(ctx)  // Excludes soft-deleted records

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  const user = await getUser(txCtx, 1)
  // All queries in transaction have plugin filters
})
```

## Persyaratan {#requirements}

- **Runtime**: Node.js >=22.0.0, Bun >=1.0.0, atau Deno (eksperimental)
- **TypeScript**: ^6.0.3 (direkomendasikan untuk inferensi tipe terbaik)
- **Kysely**: >=0.29.0 (peer dependency)
- **Validasi repositori** bersifat opsional. Gunakan Zod ^4.3.6, Valibot, TypeBox, atau adaptor kustom. `@kysera/migrations` memerlukan Zod ^4.3.6.
- **Sistem Modul**: Khusus ESM (tanpa CommonJS)

## Dukungan Basis Data {#database-support}

- PostgreSQL
- MySQL
- SQLite
- MSSQL (SQL Server)

## Langkah Selanjutnya {#next-steps}

- [Memulai](/id/docs/getting-started) - Panduan penyiapan cepat 5 menit
- [Konsep Inti](/id/docs/core-concepts/overview) - Memahami arsitektur
- [Referensi API](/id/docs/api/overview) - Jelajahi semua paket
- [CLI](/id/docs/cli/overview) - Inisialisasi proyek dan jalankan migrasi
