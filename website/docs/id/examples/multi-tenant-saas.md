---
title: "SaaS Multi-Tenant"
description: "Pola arsitektur multi-tenant"
slug: "/id/docs/examples/multi-tenant-saas"
locale: "id"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# SaaS Multi-Tenant {#multi-tenant-saas}

Arsitektur multi-tenant tingkat enterprise yang mendemonstrasikan isolasi tenant otomatis menggunakan plugin RLS.

> **Catatan**: Ini adalah contoh demonstrasi CLI yang menampilkan isolasi tenant otomatis menggunakan plugin `@kysera/rls`. Contoh ini mengimplementasikan:
>
> - ✅ Plugin RLS untuk penyaringan tenant otomatis (tidak memerlukan klausa WHERE manual)
> - ✅ Manajemen konteks RLS dengan `rlsContext.runAsync()`
> - ✅ Operasi CRUD lengkap dengan isolasi tenant otomatis
> - ✅ Dukungan konteks sistem untuk operasi lintas-tenant
> - ❌ TIDAK mengimplementasikan audit logging (hanya skema)
> - ❌ Hanya repository users yang diimplementasikan (projects/tasks hanya berupa skema)
>
> **Catatan**: Meskipun kelas `TenantContext` ada di dalam codebase, kelas tersebut TIDAK digunakan oleh implementasi sebenarnya. Contoh ini menggunakan `rlsContext` dari `@kysera/rls` sebagai gantinya.

## Apa yang Didemonstrasikan Contoh Ini {#what-this-example-demonstrates}

Contoh ini menunjukkan **pola siap produksi** untuk isolasi tenant menggunakan plugin RLS:

- **Pola Kolom Diskriminator** - Menggunakan kolom `tenant_id` untuk isolasi tingkat baris
- **Penyaringan Tenant Otomatis** - `filter` mempersempit baris yang dapat dibaca atau diubah oleh query
- **Manajemen Konteks RLS** - Menggunakan `rlsContext.runAsync()` untuk menetapkan cakupan tenant
- **Perlindungan Lintas-Tenant** - Isolasi penuh antar tenant, terverifikasi dengan pengujian
- **Dukungan Konteks Sistem** - Kemampuan untuk melewati RLS guna operasi admin/sistem
- **Repository Type-Safe** - Dukungan TypeScript penuh dengan Kysely

Ini adalah pendekatan yang direkomendasikan untuk aplikasi produksi karena menghilangkan risiko lupa menambahkan filter tenant secara manual.

## Skema Database {#database-schema}

Implementasi sebenarnya menggunakan skema TypeScript berikut (lihat `src/db/schema.ts`):

```typescript
interface Database {
  tenants: {
    id: Generated<number>
    name: string
    slug: string // unique identifier (e.g., 'acme-corp')
    plan: 'free' | 'pro' | 'enterprise'
    max_users: number
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  users: {
    id: Generated<number>
    tenant_id: number
    email: string
    name: string
    role: 'owner' | 'admin' | 'member'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  projects: {
    id: Generated<number>
    tenant_id: number
    name: string
    description: string | null
    status: 'active' | 'archived'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  tasks: {
    id: Generated<number>
    tenant_id: number
    project_id: number
    title: string
    description: string | null
    status: 'todo' | 'in_progress' | 'done'
    assigned_to: number | null
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  audit_logs: {
    id: Generated<number>
    tenant_id: number
    table_name: string
    entity_id: string
    operation: 'INSERT' | 'UPDATE' | 'DELETE'
    old_values: string | null // Note: string, not JSONB
    new_values: string | null // Note: string, not JSONB
    user_id: number | null
    created_at: Generated<Date>
  }
}
```

**Status Implementasi**:

- ✅ Repository users - Diimplementasikan sepenuhnya dengan isolasi tenant
- 📋 Projects, tasks, audit_logs - Skema sudah didefinisikan tetapi repository-nya belum diimplementasikan

## Manajemen Konteks RLS {#rls-context-management}

### Pengaturan Konteks dengan rlsContext {#context-setup-with-rlscontext}

Implementasi sebenarnya menggunakan konteks RLS dari `@kysera/rls` (lihat `src/index.ts`).
Yang ditampilkan di sini hanyalah tabel `users` — skema lengkap contoh ini menerapkan
filter tenant yang sama ke `projects`, `tasks`, dan `audit_logs` juga:

```typescript
import { rlsContext, rlsPlugin, defineRLSSchema, filter } from '@kysera/rls'
import { createExecutor } from '@kysera/executor'

// Define RLS schema with automatic tenant filtering (excerpt: users table;
// the example also covers projects, tasks, and audit_logs)
const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId }))
    ],
    defaultDeny: false
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true,
    allowUnfilteredQueries: false
  })
])

// Usage in CLI example - wrap operations in rlsContext.runAsync():
await rlsContext.runAsync(
  {
    auth: {
      userId: 1,
      roles: ['admin'],
      tenantId: 1, // Acme Corporation
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    const userRepo = createUserRepository(executor)

    // All queries automatically filtered by tenant_id = 1
    const users = await userRepo.findAll()
    // SELECT * FROM users WHERE tenant_id = 1 (automatic!)
  }
)
```

### Middleware Permintaan (Direkomendasikan untuk Aplikasi Web) {#request-middleware-recommended-for-web-apps}

> **Catatan**: Contoh sebenarnya adalah aplikasi CLI. Middleware Express berikut adalah pola yang direkomendasikan untuk aplikasi web produksi yang menggunakan plugin RLS.

```typescript example
// Recommended pattern for Express applications
import { Request, Response, NextFunction } from 'express'
import { rlsContext } from '@kysera/rls'

export async function tenantMiddleware(req: Request, res: Response, next: NextFunction) {
  // Extract tenant from subdomain
  const subdomain = extractSubdomain(req.hostname)

  if (!subdomain) {
    return res.status(400).json({ error: 'Tenant not specified' })
  }

  // Look up tenant
  const tenant = await db
    .selectFrom('tenants')
    .where('slug', '=', subdomain)
    .selectAll()
    .executeTakeFirst()

  if (!tenant) {
    return res.status(404).json({ error: 'Tenant not found' })
  }

  // Set RLS context for this request
  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user?.id || 0,
        tenantId: tenant.id,
        roles: req.user?.roles || [],
        isSystem: false
      },
      timestamp: new Date()
    },
    next
  )
}

function extractSubdomain(hostname: string): string | null {
  // acme.app.com → acme
  const parts = hostname.split('.')
  if (parts.length >= 3) {
    return parts[0] ?? null
  }
  return null
}
```

## Repository Berbasis Tenant dengan Plugin RLS {#tenant-scoped-repository-with-rls-plugin}

Implementasi sebenarnya (lihat `src/repositories/user.repository.ts`) menggunakan plugin RLS untuk penyaringan tenant otomatis:

```typescript example
import { rlsContext } from '@kysera/rls'
import type { Executor } from '@kysera/core'

export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      // Get tenant_id from RLS context
      const ctx = rlsContext.getContextOrNull()
      if (typeof ctx?.auth?.tenantId !== 'number') {
        throw new Error('RLS context with tenantId is required for create operations')
      }

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: ctx.auth.tenantId, // Use the verified numeric ID
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .updateTable('users')
        .set({
          ...validated,
          updated_at: new Date()
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async delete(id: number): Promise<void> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      await executor
        .deleteFrom('users')
        .where('id', '=', id)
        .execute()
    }
  }
}
```

**Poin Utama**:

- **Tidak perlu penyaringan tenant manual** - Plugin RLS secara otomatis menambahkan `WHERE tenant_id = ctx.auth.tenantId`
- **Hanya menerima `Executor`** - Tidak perlu meneruskan `TenantContext` atau ID tenant
- **Keamanan otomatis** - Semua query SELECT, UPDATE, dan DELETE disaring berdasarkan tenant
- **INSERT eksplisit** - `tenant_id` harus ditetapkan secara eksplisit dari `rlsContext` untuk operasi INSERT
- **Validasi bersifat opsional** - Berdasarkan variabel lingkungan
- **Menghilangkan bug keamanan** - Tidak ada risiko lupa menambahkan filter tenant

## Pola Alternatif: Penyaringan Tenant Manual (Tidak Digunakan dalam Contoh) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Penting**: Implementasi contoh sebenarnya di `examples/multi-tenant-saas` MEMANG menggunakan plugin `@kysera/rls` seperti yang ditunjukkan di atas. Namun, Anda juga dapat mengimplementasikan isolasi tenant menggunakan penyaringan manual jika lebih memilih kontrol yang lebih eksplisit. Bagian ini menampilkan pendekatan manual untuk tujuan edukasi, meskipun lebih rentan terhadap kesalahan karena Anda dapat tidak sengaja lupa menambahkan filter tenant.

### Penyaringan Manual dengan TenantContext {#manual-filtering-with-tenantcontext}

Meskipun kelas `TenantContext` ada di codebase pada `src/middleware/tenant-context.ts`, kelas ini TIDAK digunakan oleh implementasi sebenarnya. Berikut cara menggunakannya untuk penyaringan manual:

```typescript example
import { TenantContext } from './middleware/tenant-context.js'

export function createUserRepository(executor: Executor<Database>, tenantContext: TenantContext) {
  const getTenantId = () => tenantContext.getTenantId()

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Manual filter - easy to forget!
        .executeTakeFirst()

      return row ? mapUserRow(row) : null
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: getTenantId(), // Manual injection
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set({ ...validated, updated_at: new Date() })
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Critical for security!
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    }
  }
}
```

**Kekurangan Penyaringan Manual**:

- **Rentan kesalahan** - Mudah lupa menambahkan `.where('tenant_id', '=', getTenantId())`
- **Bertele-tele** - Harus menambahkan filter ke setiap query
- **Risiko keamanan** - Satu filter yang terlupakan dapat membocorkan data antar tenant
- **Sulit diaudit** - Perlu memverifikasi setiap query secara manual

**Keunggulan Plugin RLS (Digunakan dalam Contoh)**:

- **Otomatis** - Filter membatasi cakupan pembacaan, pembaruan, dan penghapusan pada tabel yang dikonfigurasi
- **Lebih aman** - Gunakan satu kebijakan tenant di seluruh pembacaan repository dan DAL
- **Kode lebih bersih** - Tidak ada klausa WHERE yang berulang
- **Konteks sistem** - Mudah dilewati untuk operasi admin saat diperlukan

### Dengan Pola ORM (Alternatif untuk Implementasi Saat Ini) {#with-orm-pattern-alternative-to-current-implementation}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

async function createUserReader(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const users = orm.createRepository(executor =>
    createSimpleRepository(executor, 'users', row => row)
  )

  // Call from the request handler after authentication and tenant resolution.
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => users.findAll())
}
```

### Dengan Pola DAL {#with-dal-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').select(['id', 'email']).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, email: string) => {
  const tenantId = rlsContext.getTenantId()
  if (typeof tenantId !== 'number') throw new Error('Missing numeric tenant')
  // A SQL filter cannot supply INSERT values. Do not accept tenant_id from the body.
  return ctx.db.insertInto('users')
    .values({ email, tenant_id: tenantId })
    .returning(['id', 'email'])
    .executeTakeFirstOrThrow()
})

async function createUserAccess(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema })])
  return {
    list(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        getUsers(executor)
      )
    },
    // Invoke only after checking the caller may add users to this tenant.
    add(userId: number, tenantId: number, email: string) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        createUser(executor, email)
      )
    }
  }
}
```

**Keunggulan menggunakan @kysera/rls:**

- Filter SQL mempersempit SELECT, UPDATE, dan DELETE. Pada INSERT, berikan tenant secara eksplisit.
- Definisi kebijakan terpusat
- Dukungan konteks sistem melalui `rlsContext.asSystemAsync()`
- Validasi akses tingkat baris
- Mengurangi risiko bug keamanan akibat filter yang terlupakan

## Pola Alternatif: Menggunakan Plugin @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Penting**: Contoh sebenarnya di `examples/multi-tenant-saas` TIDAK mengimplementasikan fungsionalitas audit logging. Meskipun skemanya menyertakan struktur tabel `audit_logs` (dengan kolom `string` untuk old_values/new_values, bukan JSONB), tidak ada implementasi repository atau plugin yang dikonfigurasi untuknya. Bagian ini mendemonstrasikan bagaimana Anda dapat menambahkan audit logging menggunakan paket `@kysera/audit` di aplikasi Anda sendiri.

```typescript
import { auditPlugin } from '@kysera/audit'

const audit = auditPlugin({
  getUserId: () => getCurrentUserId(),
  metadata: () => ({
    tenant_id: tenantContext.getTenantId(),
    ip: getCurrentRequest().ip
  })
})

const orm = await createORM(db, [audit])

// All changes logged with tenant context
```

**Catatan**: Jika Anda mengimplementasikan audit logging di aplikasi Anda, ingatlah bahwa skema audit_logs pada contoh ini menggunakan kolom `string` untuk old_values/new_values. Anda perlu melakukan JSON.stringify terhadap data Anda sebelum menyimpannya, atau memodifikasi skema untuk menggunakan JSONB jika database Anda mendukungnya.

## Pola Utama {#key-patterns}

1. **Kolom Diskriminator** - `tenant_id` pada setiap tabel berbasis tenant
2. **Penyaringan RLS Otomatis** - `filter` mempersempit baris yang dapat dibaca atau diubah oleh query
3. **Manajemen Konteks RLS** - Menggunakan `rlsContext.runAsync()` untuk menetapkan cakupan tenant bagi setiap permintaan/operasi
4. **tenant_id INSERT Eksplisit** - Untuk operasi INSERT, `tenant_id` diambil secara eksplisit dari `rlsContext.getTenantId()`
5. **Dukungan Konteks Sistem** - Gunakan `isSystem: true` di dalam konteks RLS untuk melewati filter tenant bagi operasi admin
6. **Isolasi tenant** - Uji konteks yang hilang, tenant yang salah, serta jalur baca maupun tulis. Pemanggilan Kysely mentah akan melewati kebijakan aplikasi.
7. **Type Safety** - Dukungan TypeScript penuh dengan Kysely

## Pertimbangan Keamanan {#security-considerations}

```typescript
// With RLS plugin, tenant filtering is automatic and enforced
await rlsContext.runAsync(
  {
    auth: {
      userId: req.user.id,
      tenantId: req.tenant.id, // From server-side tenant resolution, NEVER from client
      roles: req.user.roles,
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    // All queries automatically filtered - no way to forget!
    await executor
      .updateTable('users')
      .set(data)
      .where('id', '=', id)
      .execute()
    // WHERE tenant_id = req.tenant.id is added automatically by RLS plugin
  }
)

// CRITICAL: Never trust client-provided tenant ID
// Always resolve tenant server-side from:
// - Subdomain (acme.app.com → tenant lookup)
// - Verified JWT token
// - Session data
// - Database lookup

// For admin/system operations that need cross-tenant access
await rlsContext.runAsync(
  {
    auth: {
      userId: adminUserId,
      tenantId: 0,
      roles: ['system'],
      isSystem: true // Bypasses RLS filters
    },
    timestamp: new Date()
  },
  async () => {
    // Can access all tenants' data
    const allUsers = await executor.selectFrom('users').selectAll().execute()
  }
)
```

## Menjalankan Contoh {#running-the-example}

Aplikasi lengkap yang dapat dijalankan tersedia di repositori pada
[examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas).

```bash
# Clone the repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera/examples/multi-tenant-saas

# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb multitenant_example
export DATABASE_URL="postgresql://localhost/multitenant_example"

# Run migrations and seed test data (2 tenants with users, projects, tasks)
pnpm migrate
pnpm seed

# Run the example
pnpm dev
```

Lihat [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) aplikasi tersebut untuk panduan lengkapnya.
