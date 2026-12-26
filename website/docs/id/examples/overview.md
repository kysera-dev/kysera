---
title: "Ringkasan Contoh"
description: "Contoh aplikasi siap produksi"
slug: "/id/docs/examples/overview"
locale: "id"
canonicalId: "examples/overview"
canonicalSha256: "b1788e92fd4fd9e9"
---

# Contoh {#examples}

Contoh aplikasi siap produksi yang mendemonstrasikan pola-pola Kysera.

:::info{title="Dokumentasi vs Kode Sumber"}
Dokumentasi ini menampilkan **pola produksi yang direkomendasikan** menggunakan API Kysera lengkap termasuk plugin. Contoh aplikasi aktual di `/examples/` adalah **demonstrasi yang disederhanakan** yang mungkin tidak menggunakan semua fitur yang ditampilkan di sini. Gunakan dokumentasi ini sebagai panduan untuk membangun aplikasi produksi.
:::

## Contoh yang Tersedia {#available-examples}

### [Aplikasi Blog](/id/docs/examples/blog-app) {#blog-application}

Contoh dasar yang mendemonstrasikan fitur-fitur inti Kysera.

**Fitur:**

- Pola repositori dengan validasi Zod
- Soft delete dengan pemulihan (restore)
- Paginasi (offset dan cursor)
- Integrasi pemeriksaan kesehatan (health check)
- Manajemen transaksi

**Terbaik untuk:** Mempelajari dasar-dasar, aplikasi CRUD sederhana.

### [Aplikasi E-Commerce](/id/docs/examples/e-commerce) {#e-commerce-application}

Pola lanjutan untuk sistem e-commerce produksi.

**Fitur:**

- Transaksi ACID kompleks
- Manajemen inventaris dengan penguncian (locking)
- Operasi keranjang belanja
- Siklus hidup pesanan (state machine)
- Validasi stok

**Terbaik untuk:** Memahami transaksi, logika bisnis kompleks.

### [SaaS Multi-Tenant](/id/docs/examples/multi-tenant-saas) {#multi-tenant-saas}

Pola arsitektur multi-tenant perusahaan.

**Fitur:**

- Isolasi tenant (kolom diskriminator)
- Pemfilteran tenant otomatis
- Konteks bercakupan permintaan (request-scoped context)
- Perlindungan lintas-tenant
- Pencatatan audit per-tenant

**Terbaik untuk:** Aplikasi SaaS, sistem perusahaan.

## Alur Pembelajaran {#learning-path}

1. **Mulai dengan Aplikasi Blog** - Pelajari pola repositori, validasi, CRUD dasar
2. **Lanjut ke E-Commerce** - Pahami transaksi, state machine, penguncian
3. **Jelajahi Multi-Tenant** - Kuasai isolasi tenant, RLS, manajemen konteks

## Pola Umum {#common-patterns}

### Factory Repositori {#repository-factory}

Semua contoh menggunakan pola factory repositori yang ditulis manual:

```typescript example
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'
import { z } from 'zod'

// Validation schemas
export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Repository factory function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number) {
      // ... implementation
    },
    async create(input: unknown) {
      const validated = CreateUserSchema.parse(input)
      // ... implementation
    }
    // ... other methods
  }
}
```

### Penggunaan Transaksi {#transaction-usage}

```typescript
await db.transaction().execute(async trx => {
  // Create repositories with transaction executor
  const userRepo = createUserRepository(trx)
  const postRepo = createPostRepository(trx)

  const user = await userRepo.create({
    email: 'user@example.com',
    name: 'John Doe'
  })

  await postRepo.create({
    user_id: user.id,
    title: 'My First Post',
    content: 'Hello World'
  })

  // Both succeed or both fail
})
```

### Strategi Validasi {#validation-strategy}

```typescript standalone
import { z } from 'zod'
import type { Generated, Selectable } from 'kysely'

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
type Input = z.infer<typeof CreateUserSchema>
type UsersTable = Input & { id: Generated<number>; created_at: Generated<Date> }
type User = Input & { id: number; createdAt: Date }

// Row mapper for domain types
const mapUserRow = (row: Selectable<UsersTable>): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  createdAt: row.created_at
})
```

## Menjalankan Contoh {#running-examples}

```bash
# Clone repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera

# Install dependencies
pnpm install

# Navigate to example
cd examples/blog-app

# Set up database
createdb blog_example
cp .env.example .env

# Run migrations
pnpm migrate

# Start example
pnpm dev
```
