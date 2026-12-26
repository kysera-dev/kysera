---
title: "Ikhtisar API"
description: "Ikhtisar referensi API untuk semua paket Kysera"
slug: "/id/docs/api/overview"
locale: "id"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Referensi API {#api-reference}

Dokumentasi API lengkap untuk semua paket Kysera.

:::info{title="Apa itu Kysera?"}
Kysera adalah **toolkit akses data yang type-safe** yang dibangun di atas Kysely, bukan ORM tradisional. Kysera menyediakan pola yang dapat dikomposisikan (Repository, DAL) serta plugin untuk fitur database umum, sambil mempertahankan filosofi ringan Kysely dan kontrol SQL penuh.
:::

:::tip{title="Lapisan Eksekusi Terpadu"}
Kysera kini dilengkapi **Lapisan Eksekusi Terpadu** yang ditenagai oleh `@kysera/executor`. Paket fondasi ini memungkinkan plugin bekerja secara mulus dengan pola Repository maupun DAL melalui intersepsi kueri. [Pelajari lebih lanjut tentang arsitekturnya](#architecture-overview).
:::

## Ikhtisar Arsitektur {#architecture-overview}

Kysera mengikuti arsitektur berlapis dengan `@kysera/executor` sebagai fondasinya:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Konsep Utama:**

- **@kysera/executor** membungkus instance Kysely dengan kemampuan intersepsi plugin
- **Interseptor kueri** (misalnya filter soft-delete, kebijakan RLS) diterapkan pada pemanggilan builder yang didukung melalui executor baik di kode Repository maupun DAL. Lihat [batasan intersepsi](/id/docs/api/executor#limitations).
- **Ekstensi repository** menyediakan metode seperti `repo.softDelete()` dan `repo.restore()` serta membungkus operasi tulis repository untuk timestamp dan audit logging.

## Indeks Paket {#package-index}

### Paket Inti {#core-packages}

| Paket | Deskripsi | Ukuran Bundel |
| ------------------------------------------ | -------------------------------------------------- | ----------- |
| [@kysera/core](/id/docs/api/core) | Utilitas inti - error, paginasi, logger, tipe | ~8 KB |
| [@kysera/executor](/id/docs/api/executor) | **Fondasi**: Lapisan eksekusi plugin terpadu | ~8 KB |
| [@kysera/repository](/id/docs/api/repository) | Pola Repository dengan validasi | ~22 KB |
| [@kysera/dal](/id/docs/api/dal) | Data Access Layer Fungsional | ~4 KB |

### Paket Infrastruktur {#infrastructure-packages}

| Paket | Deskripsi | Ukuran Bundel |
| ------------------------------------------ | ------------------------------------------------------ | ----------- |
| [@kysera/infra](/id/docs/api/infra) | Pemeriksaan kesehatan, coba ulang, circuit breaker, shutdown | ~12 KB |
| [@kysera/dialects](/id/docs/api/dialects) | Utilitas khusus dialek - PostgreSQL, MySQL, SQLite, MSSQL | ~22 KB |
| [@kysera/debug](/id/docs/api/debug) | Pencatatan kueri, profiling, pemformatan SQL | ~5 KB |
| [@kysera/testing](/id/docs/api/testing) | Utilitas dan factory pengujian | ~6 KB |
| [@kysera/migrations](/id/docs/api/migrations) | Sistem migrasi database | ~12 KB |

### Paket Plugin {#plugin-packages}

| Paket | Deskripsi | Ukuran Bundel |
| -------------------------------------------- | ------------------------------------ | ----------- |
| [@kysera/soft-delete](/id/docs/api/soft-delete) | Fungsionalitas soft delete | ~4 KB |
| [@kysera/timestamps](/id/docs/api/timestamps) | Manajemen timestamp otomatis | ~4 KB |
| [@kysera/audit](/id/docs/api/audit) | Audit logging komprehensif | ~12 KB |
| [@kysera/rls](/id/docs/api/rls) | Row-Level Security untuk multi-tenancy | ~53 KB |

## @kysera/core {#kyseracore}

Utilitas inti termasuk penanganan error, paginasi, dan logging.

| Modul | Deskripsi |
| --------------------------------------- | ------------------------------ |
| [Errors](/id/docs/api/core/errors) | Penguraian error multi-database |
| [Pagination](/id/docs/api/core/pagination) | Paginasi offset dan kursor |
| [Logger](/id/docs/api/core/logger) | Antarmuka logging yang dapat dikonfigurasi |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Dependensi Paket {#package-dependencies}

Memahami hierarki dependensi membantu Anda memilih paket yang tepat. Panah solid adalah dependensi runtime; panah putus-putus adalah peer dependency atau impor khusus tipe:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Keempat paket plugin bergantung pada `@kysera/core` saat runtime dan mendeklarasikan `@kysera/executor` sebagai peer yang wajib untuk antarmuka `Plugin`; `@kysera/audit`, `@kysera/rls`, dan `@kysera/timestamps` juga mendeklarasikan `@kysera/repository` sebagai peer untuk ekstensi repository-nya. Pada lapisan infrastruktur, setiap paket bergantung pada `@kysera/core`, dan `@kysera/testing` juga mendeklarasikan `@kysera/executor` serta `better-sqlite3` sebagai peer.

:::note
`@kysera/core` mencantumkan `@kysera/executor` dalam `dependencies` npm-nya, tetapi hanya mengimpor tipe darinya — tidak ada kode runtime executor yang ditarik ke dalam bundel inti.
:::

**Kemampuan Plugin:**

| Fitur Plugin | Bekerja dengan Repository | Bekerja dengan DAL |
| ------------------------------------------ | --------------------- | --------------------- |
| Interseptor Kueri (`interceptQuery`) | ✅ Ya | ✅ Ya (melalui executor) |
| Ekstensi Repository (`extendRepository`) | ✅ Ya | ❌ Tidak |

**Contoh:**

- `@kysera/soft-delete`: Pemfilteran otomatis bekerja di keduanya; metode `repo.softDelete()` hanya di Repository
- `@kysera/rls`: Kebijakan RLS bekerja di keduanya; metode validasi hanya di Repository
- `@kysera/timestamps`: Hanya Repository (tidak diperlukan intersepsi kueri)
- `@kysera/audit`: Hanya Repository (tidak diperlukan intersepsi kueri)

## @kysera/executor {#kyseraexecutor}

**Paket fondasi** - Lapisan eksekusi plugin terpadu yang memungkinkan plugin bekerja dengan pola Repository maupun DAL. [Dokumentasi Lengkap →](/id/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Konsep Utama:** Membungkus instance Kysely dengan intersepsi plugin, memungkinkan modifikasi kueri otomatis (pemfilteran, kebijakan) sebelum eksekusi sambil tetap mempertahankan type safety penuh.

**Fitur Utama:**

- Tanpa overhead saat tidak ada plugin interseptor yang terdaftar
- Validasi plugin otomatis (konflik, dependensi, dependensi sirkular)
- Propagasi transaksi - plugin bekerja secara otomatis di dalam transaksi
- Prioritas plugin dan resolusi dependensi
- `getRawDb()` untuk melewati interseptor saat diperlukan

**Contoh Cepat:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Implementasi pola repository yang type-safe dengan dukungan plugin penuh. [Dokumentasi Lengkap →](/id/docs/api/repository)

| Modul | Deskripsi |
| --------------------------------------------- | ---------------------------- |
| [Factory](/id/docs/api/repository/factory) | Fungsi factory repository |
| [Validation](/id/docs/api/repository/validation) | Utilitas validasi |
| [Types](/id/docs/api/repository/types) | Definisi tipe |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Integrasi Plugin:** Menggunakan `@kysera/executor` secara internal, mendukung interseptor kueri (`interceptQuery`) maupun ekstensi repository (`extendRepository`).

## @kysera/dal {#kyseradal}

Data Access Layer fungsional untuk kueri yang dapat dikomposisikan dengan dukungan interseptor kueri melalui `KyseraExecutor`. [Dokumentasi Lengkap →](/id/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Integrasi Plugin:** Bekerja dengan `@kysera/executor` untuk mendukung plugin interseptor kueri (soft-delete, RLS, dll.). Plugin ekstensi repository tidak tersedia di DAL.

## @kysera/dialects {#kyseradialects}

Utilitas khusus dialek untuk PostgreSQL, MySQL, SQLite, dan MSSQL. [Dokumentasi Lengkap →](/id/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Konsep Utama:** Menyediakan antarmuka adaptor terpadu untuk operasi khusus dialek, memungkinkan kode portabel yang bekerja di PostgreSQL, MySQL, SQLite, dan MSSQL.

**Fitur Utama:**

- Antarmuka adaptor terpadu untuk semua dialek yang didukung
- Penguraian dan pembuatan URL koneksi
- Introspeksi database (tableExists, getTableColumns, getTables)
- Deteksi error (constraint unique, foreign key, not-null)
- Helper SQL khusus dialek (escapeIdentifier, getCurrentTimestamp, formatDate)
- Utilitas pengujian (truncateAllTables, getDatabaseSize)

**Contoh Cepat:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Utilitas infrastruktur untuk aplikasi produksi.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Utilitas debug dan profiling.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Utilitas pengujian untuk aplikasi Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Sistem migrasi database.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Paket Plugin {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Menandai rekaman sebagai terhapus tanpa menghapusnya.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Manajemen timestamp otomatis.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Audit logging komprehensif.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Row-Level Security untuk aplikasi multi-tenant.

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Referensi Cepat {#quick-reference}

### Membuat Repository {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Skema Zod mentah tidak memenuhi antarmuka `ValidationSchema` yang diharapkan oleh `schemas` — bungkuslah dengan `zodAdapter()` (atau `valibotAdapter()` / `typeboxAdapter()` untuk validator lainnya).

### Menggunakan Plugin (Pendekatan Terpadu) {#using-plugins-unified-approach}

Dengan Lapisan Eksekusi Terpadu, buatlah executor dengan plugin yang bekerja di Repository maupun DAL:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Poin Utama:**

- **Plugin interseptor kueri** (soft-delete, RLS) → Tambahkan ke executor
- **Plugin ekstensi repository** (timestamps, audit) → Tambahkan ke `createORM` (wadah plugin)
- Kedua pola berbagi interseptor kueri yang sama untuk perilaku yang konsisten
- `createORM` adalah wadah plugin/pengelola repository, bukan ORM tradisional

### Penanganan Error {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Pemeriksaan Kesehatan {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Paginasi {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Transaksi dengan Plugin {#transactions-with-plugins}

Gunakan handle transaksi untuk setiap operasi tulis dan konteks callback untuk setiap pembacaan DAL.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Kompatibilitas Versi {#version-compatibility}

| Paket | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Semua 13 pustaka | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` dependensi runtime | `>=22.18.0` | `>=1.0` |

Workspace ini menggunakan Kysely 0.29.10. Zod `^4.3.6` diwajibkan oleh `@kysera/migrations` dan bersifat opsional untuk `@kysera/repository`. Lihat [Node.js, Bun, dan Deno](/id/docs/guides/runtimes) untuk matriks pengujian driver dan runtime.
## Dukungan Basis Data {#database-support}

Tabel ini merangkum fitur-fitur basis data. Dukungan untuk masing-masing helper bervariasi. Secara khusus, [helper upsert repositori](/id/docs/api/repository#upsert-helpers) memerlukan target `ON CONFLICT` secara eksplisit, dan repositori tidak menerjemahkan `RETURNING` ke `OUTPUT` SQL Server.

| Fitur                  | PostgreSQL        | MySQL            | SQLite           | MSSQL            |
| ---------------------- | ----------------- | ---------------- | ---------------- | ---------------- |
| Klausa RETURNING       | Bawaan            | Diemulasi        | Bawaan           | OUTPUT           |
| Kolom JSONB            | Bawaan            | Tipe JSON        | TEXT             | NVARCHAR         |
| Indeks parsial         | Didukung          | Terbatas         | Didukung         | Terfilter        |
| Keamanan tingkat baris | Bawaan + Aplikasi | Tingkat aplikasi | Tingkat aplikasi | Tingkat aplikasi |
| Tipe boolean           | true/false        | 1/0              | 1/0              | BIT (1/0)        |
| Paginasi               | LIMIT/OFFSET      | LIMIT/OFFSET     | LIMIT/OFFSET     | OFFSET/FETCH     |
