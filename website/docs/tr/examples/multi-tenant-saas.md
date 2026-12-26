---
title: "Çoklu Kiracılı SaaS"
description: "Çoklu kiracılı mimari desenleri"
slug: "/tr/docs/examples/multi-tenant-saas"
locale: "tr"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# Çoklu Kiracılı SaaS {#multi-tenant-saas}

RLS eklentisini kullanarak otomatik kiracı izolasyonunu gösteren kurumsal çoklu kiracılı mimari.

> **Not**: Bu, `@kysera/rls` eklentisini kullanarak otomatik kiracı izolasyonunu gösteren bir CLI tanıtım örneğidir. Şunları uygular:
>
> - ✅ Otomatik kiracı filtreleme için RLS eklentisi (manuel WHERE ifadelerine gerek yoktur)
> - ✅ `rlsContext.runAsync()` ile RLS bağlam yönetimi
> - ✅ Otomatik kiracı izolasyonuna sahip eksiksiz CRUD işlemleri
> - ✅ Kiracılar arası işlemler için sistem bağlamı desteği
> - ❌ Denetim günlüğü (audit logging) UYGULAMAZ (yalnızca şema mevcuttur)
> - ❌ Yalnızca kullanıcılar repository'si uygulanmıştır (projeler/görevler yalnızca şema düzeyindedir)
>
> **Not**: Kod tabanında bir `TenantContext` sınıfı mevcut olsa da gerçek uygulama tarafından KULLANILMAZ. Örnek bunun yerine `@kysera/rls` içindeki `rlsContext` yapısını kullanır.

## Bu Örneğin Gösterdikleri {#what-this-example-demonstrates}

Bu örnek, RLS eklentisini kullanarak kiracı izolasyonu için **üretime hazır deseni** gösterir:

- **Ayırıcı Sütun Deseni (Discriminator Column Pattern)** - Satır düzeyinde izolasyon için `tenant_id` sütununu kullanma
- **Otomatik Kiracı Filtreleme** - `filter`, bir sorgunun okuyabileceği veya değiştirebileceği satırları daraltır
- **RLS Bağlam Yönetimi** - Kiracı kapsamını ayarlamak için `rlsContext.runAsync()` kullanma
- **Kiracılar Arası Koruma** - Testlerle doğrulanmış, kiracılar arasında tam izolasyon
- **Sistem Bağlamı Desteği** - Yönetici/sistem işlemleri için RLS'yi atlama yeteneği
- **Tip Güvenli Repository'ler** - Kysely ile tam TypeScript desteği

Manuel kiracı filtreleri eklemeyi unutma riskini ortadan kaldırdığı için üretim uygulamaları için önerilen yaklaşım budur.

## Veritabanı Şeması {#database-schema}

Gerçek uygulama bu TypeScript şemasını kullanır (bkz. `src/db/schema.ts`):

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

**Uygulama Durumu**:

- ✅ Kullanıcılar repository'si - Kiracı izolasyonu ile tam olarak uygulanmıştır
- 📋 Projeler, görevler, denetim günlükleri (audit_logs) - Şeması tanımlanmış ancak repository'leri henüz uygulanmamıştır

## RLS Bağlam Yönetimi {#rls-context-management}

### rlsContext ile Bağlam Kurulumu {#context-setup-with-rlscontext}

Gerçek uygulama `@kysera/rls` içindeki RLS bağlamını kullanır (bkz. `src/index.ts`).
Burada yalnızca `users` tablosu gösterilmektedir — örneğin tam şeması aynı kiracı
filtresini `projects`, `tasks` ve `audit_logs` tablolarına da uygular:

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

### İstek Ara Yazılımı (Web Uygulamaları İçin Önerilen) {#request-middleware-recommended-for-web-apps}

> **Not**: Gerçek örnek bir CLI uygulamasıdır. Aşağıdaki Express ara yazılımı (middleware), RLS eklentisini kullanan üretim web uygulamaları için önerilen bir desendir.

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

## RLS Eklentisi ile Kiracı Kapsamlı Repository {#tenant-scoped-repository-with-rls-plugin}

Gerçek uygulama (bkz. `src/repositories/user.repository.ts`), otomatik kiracı filtreleme için RLS eklentisini kullanır:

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

**Önemli Noktalar**:

- **Manuel kiracı filtrelemesi gerekmez** - RLS eklentisi otomatik olarak `WHERE tenant_id = ctx.auth.tenantId` ekler
- **Yalnızca `Executor` alır** - `TenantContext` veya kiracı kimliği (tenant ID) geçirmeye gerek yoktur
- **Otomatik güvenlik** - Tüm SELECT, UPDATE ve DELETE sorguları kiracıya göre filtrelenir
- **Açık INSERT** - INSERT işlemleri için `tenant_id` değeri `rlsContext` üzerinden açıkça ayarlanmalıdır
- **Doğrulama isteğe bağlıdır** - Ortam değişkenine dayalıdır
- **Güvenlik hatalarını ortadan kaldırır** - Kiracı filtreleri eklemeyi unutma riski yoktur

## Alternatif Desen: Manuel Kiracı Filtreleme (Örnekte Kullanılmamıştır) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Önemli**: `examples/multi-tenant-saas` içindeki gerçek örnek uygulama yukarıda gösterildiği gibi `@kysera/rls` eklentisini KULLANIR. Ancak daha açık bir kontrol tercih ederseniz manuel filtreleme kullanarak da kiracı izolasyonu uygulayabilirsiniz. Bu bölüm eğitim amaçlı olarak manuel yaklaşımı göstermektedir; ancak kiracı filtreleri eklemeyi yanlışlıkla unutabileceğiniz için hataya daha açıktır.

### TenantContext ile Manuel Filtreleme {#manual-filtering-with-tenantcontext}

Kod tabanında `src/middleware/tenant-context.ts` konumunda bir `TenantContext` sınıfı bulunsa da gerçek uygulama tarafından KULLANILMAZ. Manuel filtreleme için bunu nasıl kullanacağınız aşağıda gösterilmiştir:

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

**Manuel Filtrelemenin Dezavantajları**:

- **Hataya açıktır** - `.where('tenant_id', '=', getTenantId())` eklemeyi unutmak kolaydır
- **Uzundur** - Filtreyi her sorguya eklemek gerekir
- **Güvenlik riski** - Unutulan tek bir filtre kiracılar arasında veri sızıntısına yol açabilir
- **Denetlemesi zordur** - Her sorguyu manuel olarak doğrulamak gerekir

**RLS Eklentisinin Avantajları (Örnekte Kullanılan)**:

- **Otomatik** - Filtreler yapılandırılan tablolardaki okuma, güncelleme ve silme işlemlerinin kapsamını daraltır
- **Daha güvenli** - Repository ve DAL okumalarında tek bir kiracı politikası kullanın
- **Daha temiz kod** - Tekrarlayan WHERE ifadeleri yoktur
- **Sistem bağlamı** - Gerektiğinde yönetici işlemleri için kolayca atlanabilir

### ORM Deseni ile (Mevcut Uygulamaya Alternatif) {#with-orm-pattern-alternative-to-current-implementation}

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

### DAL Deseni ile {#with-dal-pattern}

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

**@kysera/rls kullanmanın avantajları:**

- SQL filtresi SELECT, UPDATE ve DELETE işlemlerini daraltır. INSERT işleminde kiracıyı açıkça belirtin.
- Merkezi politika tanımları
- `rlsContext.asSystemAsync()` aracılığıyla sistem bağlamı desteği
- Satır düzeyinde erişim doğrulaması
- Unutulan filtrelerden kaynaklanan güvenlik hatası riskinin azalması

## Alternatif Desen: @kysera/audit Eklentisini Kullanma {#alternative-pattern-using-kyseraaudit-plugin}

> **Önemli**: `examples/multi-tenant-saas` içindeki gerçek örnek denetim günlüğü (audit logging) işlevselliğini UYGULAMAZ. Şema bir `audit_logs` tablo yapısı içerse de (old_values/new_values için JSONB değil `string` sütunlarıyla), bunun için yapılandırılmış bir repository uygulaması veya eklenti yoktur. Bu bölüm kendi uygulamanızda `@kysera/audit` paketini kullanarak denetim günlüğünü nasıl ekleyebileceğinizi gösterir.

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

**Not**: Uygulamanızda denetim günlüğü uygularsanız, örneğin `audit_logs` şemasının old_values/new_values için `string` sütunları kullandığını unutmayın. Verilerinizi saklamadan önce `JSON.stringify` ile dönüştürmeniz veya veritabanınız destekliyorsa şemayı JSONB kullanacak şekilde değiştirmeniz gerekir.

## Temel Desenler {#key-patterns}

1. **Ayırıcı Sütun** - Kiracı kapsamlı her tabloda `tenant_id`
2. **Otomatik RLS Filtreleme** - `filter`, bir sorgunun okuyabileceği veya değiştirebileceği satırları daraltır
3. **RLS Bağlam Yönetimi** - Her istek/işlem için kiracı kapsamını ayarlamada `rlsContext.runAsync()` kullanımı
4. **Açık INSERT tenant_id** - INSERT işlemleri için `tenant_id` açıkça `rlsContext.getTenantId()` üzerinden alınır
5. **Sistem Bağlamı Desteği** - Yönetici işlemleri için kiracı filtrelerini atlamak üzere RLS bağlamında `isSystem: true` kullanın
6. **Kiracı izolasyonu** - Eksik bağlamı, yanlış kiracıları ve hem okuma hem yazma yollarını test edin. Ham Kysely çağrıları uygulama politikalarını atlar.
7. **Tip Güvenliği** - Kysely ile tam TypeScript desteği

## Güvenlik Değerlendirmeleri {#security-considerations}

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

## Örneği Çalıştırma {#running-the-example}

Çalıştırılabilir tam uygulama depoda [examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas) konumunda yer almaktadır.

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

Adım adım tam anlatım için uygulamanın [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) dosyasına bakın.
