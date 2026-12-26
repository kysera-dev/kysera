---
title: "Aplikasi Blog"
description: "Contoh CRUD dasar dengan Kysera"
slug: "/id/docs/examples/blog-app"
locale: "id"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Aplikasi Blog {#blog-application}

Contoh dasar yang mendemonstrasikan pola inti Kysera untuk sebuah platform blog.

## Fitur {#features}

- Pola repositori dengan validasi Zod
- Soft delete dengan kemampuan pemulihan
- Paginasi (berbasis offset dan kursor)
- Integrasi pemeriksaan kesehatan
- Manajemen transaksi
- Penanganan galat

## Skema Database {#database-schema}

Aplikasi blog menggunakan tipe TypeScript untuk definisi skema (bukan pernyataan SQL CREATE TABLE):

```typescript
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## Koneksi Database {#database-connection}

Contoh ini menggunakan `@kysera/infra` dan `@kysera/debug` untuk penyiapan database yang siap produksi:

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### Alternatif: Dengan Plugin {#alternative-with-plugins}

Untuk penyaringan soft-delete otomatis dan fitur plugin lainnya:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## Implementasi Repositori {#repository-implementation}

Contoh ini mendemonstrasikan **repositori buatan tangan** (*hand-rolled repositories*) dengan kueri Kysely eksplisit. Contoh ini menampilkan penyaringan soft-delete manual, tetapi Anda juga dapat menggunakan plugin untuk penyaringan otomatis (lihat Pola Alternatif di bawah):

### Repositori Pengguna {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### Pola Alternatif: Dengan Plugin {#alternative-pattern-with-plugins}

Untuk penyaringan soft-delete otomatis menggunakan `@kysera/executor`:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**Manfaat Utama:**

- Penyaringan `deleted_at IS NULL` otomatis pada semua kueri SELECT
- Tidak ada risiko lupa menambahkan filter pada kueri baru
- Perilaku yang konsisten di semua kueri
- Tetap dapat mengakses db mentah melalui `getRawDb(executor)` untuk kueri internal

## Penggunaan CLI {#cli-usage}

Aplikasi blog ini adalah sebuah **demonstrasi CLI**. Varian mandiri ini menggunakan repositori dengan plugin soft-delete. Berikan instans database khusus CLI ke `main`. Aplikasi akan menutup instans tersebut saat keluar.

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## Pola Utama yang Didemonstrasikan {#key-patterns-demonstrated}

1. **Repositori buatan tangan** - Kueri Kysely langsung tanpa abstraksi pembungkus
2. **Pola factory** - `createUserRepository(executor)` untuk injeksi dependensi yang mudah
3. **Soft delete manual** - Penyaringan `deleted_at` secara eksplisit di dalam kueri
4. **Validasi Zod** - Validasi input/output yang type-safe dengan `.parse()`
5. **Fungsi mapper** - Pemetaan data terpisah dari baris database ke tipe domain
6. **Validasi berbasis lingkungan** - Validasi hasil database khusus lingkungan pengembangan
7. **Paginasi** - Paginasi offset bawaan dengan `paginate()` dari `@kysera/core`
8. **Pemeriksaan kesehatan** - Pemantauan siap produksi dengan `checkDatabaseHealth()` dari `@kysera/infra`
9. **Instrumentasi debug** - Pencatatan log kueri dan pelacakan performa dengan `@kysera/debug`
10. **Penghentian terkendali** - Pembersihan koneksi yang tepat dengan `@kysera/infra`

## Menjalankan Contoh {#running-the-example}

Aplikasi lengkap yang dapat dijalankan tersedia di repositori pada
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app).

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

Contoh ini akan:

1. Memeriksa kesehatan database
2. Membuat pengguna
3. Mencari pengguna berdasarkan email
4. Memperbarui pengguna
5. Menampilkan daftar pengguna dengan paginasi
6. Melakukan soft delete dan memulihkan pengguna

## Struktur Proyek {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## Apa Bedanya dengan ORM Tradisional? {#whats-different-from-traditional-orms}

Kysera bukanlah ORM tradisional. Tidak seperti ORM dengan pemetaan entitas, Unit of Work, dan Identity Map, Kysera menyediakan:

- **Tanpa keajaiban tersembunyi** - Kueri Kysely eksplisit, bukan metode yang dibuat otomatis
- **Type-safe** - Inferensi TypeScript penuh tanpa dekorator
- **Kontrol manual** - Anda menulis kuerinya, Kysera menyediakan utilitasnya
- **Ringan** - Tanpa overhead runtime, hanya helper yang type-safe
- **Fleksibel** - Gunakan sebanyak atau sesedikit yang Anda butuhkan
