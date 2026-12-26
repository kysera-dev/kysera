---
title: "SaaS Đa người thuê (Multi-Tenant)"
description: "Các mẫu kiến trúc đa người thuê (multi-tenant)"
slug: "/vi/docs/examples/multi-tenant-saas"
locale: "vi"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# SaaS đa người thuê (Multi-Tenant) {#multi-tenant-saas}

Kiến trúc đa người thuê (multi-tenant) cấp doanh nghiệp minh họa khả năng cô lập tenant tự động bằng plugin RLS.

> **Lưu ý**: Đây là ví dụ minh họa dạng CLI cho thấy khả năng cô lập tenant tự động khi dùng plugin `@kysera/rls`. Ví dụ này triển khai:
>
> - ✅ Plugin RLS để lọc tenant tự động (không cần viết mệnh đề WHERE thủ công)
> - ✅ Quản lý ngữ cảnh RLS với `rlsContext.runAsync()`
> - ✅ Đầy đủ các thao tác CRUD với cô lập tenant tự động
> - ✅ Hỗ trợ ngữ cảnh hệ thống (system context) cho các thao tác liên tenant
> - ❌ KHÔNG triển khai ghi log audit (chỉ có lược đồ)
> - ❌ Chỉ triển khai repository cho users (projects/tasks chỉ có lược đồ)
>
> **Lưu ý**: Mặc dù trong codebase có lớp `TenantContext`, triển khai thực tế KHÔNG sử dụng lớp này. Thay vào đó, ví dụ sử dụng `rlsContext` từ `@kysera/rls`.

## Ví dụ này minh họa điều gì {#what-this-example-demonstrates}

Ví dụ này trình bày **mẫu thiết kế sẵn sàng cho production** để cô lập tenant bằng plugin RLS:

- **Mẫu cột phân biệt (Discriminator Column Pattern)** - Sử dụng cột `tenant_id` để cô lập ở cấp độ hàng
- **Lọc Tenant tự động** - `filter` thu hẹp các hàng mà một truy vấn có thể đọc hoặc thay đổi
- **Quản lý ngữ cảnh RLS** - Sử dụng `rlsContext.runAsync()` để thiết lập phạm vi tenant
- **Bảo vệ liên Tenant** - Cô lập hoàn toàn giữa các tenant, được xác minh bằng kiểm thử
- **Hỗ trợ ngữ cảnh hệ thống** - Khả năng bỏ qua RLS cho các thao tác quản trị/hệ thống
- **Repository an toàn kiểu (Type-Safe)** - Hỗ trợ đầy đủ TypeScript với Kysely

Đây là cách tiếp cận được khuyến nghị cho các ứng dụng production vì nó loại bỏ nguy cơ quên thêm bộ lọc tenant thủ công.

## Lược đồ cơ sở dữ liệu {#database-schema}

Triển khai thực tế sử dụng lược đồ TypeScript sau (xem `src/db/schema.ts`):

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

**Trạng thái triển khai**:

- ✅ Repository cho users - Đã triển khai đầy đủ với cơ chế cô lập tenant
- 📋 Projects, tasks, audit_logs - Đã định nghĩa lược đồ nhưng chưa triển khai repository

## Quản lý ngữ cảnh RLS {#rls-context-management}

### Thiết lập ngữ cảnh với rlsContext {#context-setup-with-rlscontext}

Triển khai thực tế sử dụng ngữ cảnh RLS từ `@kysera/rls` (xem `src/index.ts`).
Ở đây chỉ hiển thị bảng `users` — lược đồ đầy đủ của ví dụ áp dụng cùng bộ lọc tenant cho cả `projects`, `tasks` và `audit_logs`:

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

### Middleware cho Request (Khuyến nghị cho ứng dụng Web) {#request-middleware-recommended-for-web-apps}

> **Lưu ý**: Ví dụ thực tế là một ứng dụng CLI. Đoạn middleware Express dưới đây là mẫu được khuyến nghị cho các ứng dụng web production sử dụng plugin RLS.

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

## Repository theo phạm vi Tenant với Plugin RLS {#tenant-scoped-repository-with-rls-plugin}

Triển khai thực tế (xem `src/repositories/user.repository.ts`) sử dụng plugin RLS để lọc tenant tự động:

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

**Điểm chính**:

- **Không cần lọc tenant thủ công** - Plugin RLS tự động thêm `WHERE tenant_id = ctx.auth.tenantId`
- **Chỉ nhận `Executor`** - Không cần truyền `TenantContext` hay ID của tenant
- **Bảo mật tự động** - Mọi truy vấn SELECT, UPDATE và DELETE đều được lọc theo tenant
- **INSERT tường minh** - Phải gán tường minh `tenant_id` từ `rlsContext` cho các thao tác INSERT
- **Kiểm tra hợp lệ là tùy chọn** - Dựa trên biến môi trường
- **Loại bỏ lỗi bảo mật** - Không có rủi ro quên thêm bộ lọc tenant

## Mẫu thay thế: Lọc Tenant thủ công (Không dùng trong ví dụ) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Quan trọng**: Triển khai ví dụ thực tế trong `examples/multi-tenant-saas` CÓ sử dụng plugin `@kysera/rls` như đã trình bày ở trên. Tuy nhiên, bạn vẫn có thể triển khai cô lập tenant bằng cách lọc thủ công nếu muốn kiểm soát tường minh hơn. Phần này trình bày cách tiếp cận thủ công nhằm mục đích tham khảo, dù dễ phát sinh lỗi hơn vì bạn có thể vô tình quên thêm bộ lọc tenant.

### Lọc thủ công với TenantContext {#manual-filtering-with-tenantcontext}

Mặc dù lớp `TenantContext` tồn tại trong codebase tại `src/middleware/tenant-context.ts`, triển khai thực tế KHÔNG sử dụng nó. Dưới đây là cách bạn sẽ dùng lớp này nếu lọc thủ công:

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

**Nhược điểm của lọc thủ công**:

- **Dễ mắc lỗi** - Dễ quên `.where('tenant_id', '=', getTenantId())`
- **Dài dòng** - Phải thêm bộ lọc vào mọi truy vấn
- **Rủi ro bảo mật** - Chỉ một bộ lọc bị bỏ sót cũng có thể làm rò rỉ dữ liệu giữa các tenant
- **Khó kiểm tra** - Cần rà soát thủ công từng truy vấn

**Lợi ích của Plugin RLS (Được dùng trong ví dụ)**:

- **Tự động** - Bộ lọc giới hạn phạm vi đọc, cập nhật và xóa trên các bảng đã cấu hình
- **An toàn hơn** - Dùng chung một chính sách tenant trên cả repository và DAL khi đọc
- **Code gọn hơn** - Không còn các mệnh đề WHERE lặp đi lặp lại
- **Ngữ cảnh hệ thống** - Dễ dàng bỏ qua khi cần thực hiện các thao tác quản trị

### Với mẫu ORM (Thay thế cho triển khai hiện tại) {#with-orm-pattern-alternative-to-current-implementation}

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

### Với mẫu DAL {#with-dal-pattern}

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

**Lợi ích khi dùng @kysera/rls:**

- Bộ lọc SQL thu hẹp phạm vi SELECT, UPDATE và DELETE. Với INSERT, hãy cung cấp tenant một cách tường minh.
- Định nghĩa chính sách tập trung
- Hỗ trợ ngữ cảnh hệ thống qua `rlsContext.asSystemAsync()`
- Kiểm tra quyền truy cập cấp hàng
- Giảm thiểu rủi ro lỗi bảo mật do quên bộ lọc

## Mẫu thay thế: Sử dụng Plugin @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Quan trọng**: Ví dụ thực tế trong `examples/multi-tenant-saas` KHÔNG triển khai tính năng ghi log audit. Mặc dù lược đồ có bao gồm cấu trúc bảng `audit_logs` (với các cột kiểu `string` cho old_values/new_values, không phải JSONB), không có repository hay plugin nào được cấu hình cho bảng này. Phần này minh họa cách bạn có thể tự thêm ghi log audit bằng gói `@kysera/audit` trong ứng dụng của mình.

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

**Lưu ý**: Nếu triển khai ghi log audit trong ứng dụng của bạn, hãy nhớ rằng lược đồ `audit_logs` của ví dụ sử dụng cột kiểu `string` cho old_values/new_values. Bạn cần gọi `JSON.stringify` trên dữ liệu trước khi lưu, hoặc sửa lược đồ sang JSONB nếu cơ sở dữ liệu hỗ trợ.

## Các mẫu chính {#key-patterns}

1. **Cột phân biệt (Discriminator Column)** - `tenant_id` trên mọi bảng theo phạm vi tenant
2. **Lọc RLS tự động** - `filter` thu hẹp các hàng mà một truy vấn có thể đọc hoặc thay đổi
3. **Quản lý ngữ cảnh RLS** - Sử dụng `rlsContext.runAsync()` để đặt phạm vi tenant cho từng request/thao tác
4. **Truyền tường minh `tenant_id` khi INSERT** - Với thao tác INSERT, `tenant_id` được lấy tường minh từ `rlsContext.getTenantId()`
5. **Hỗ trợ ngữ cảnh hệ thống** - Dùng `isSystem: true` trong ngữ cảnh RLS để bỏ qua bộ lọc tenant cho các thao tác quản trị
6. **Cô lập tenant** - Kiểm thử các trường hợp thiếu ngữ cảnh, sai tenant, và cả luồng đọc lẫn ghi. Các lời gọi Kysely thô sẽ bỏ qua chính sách ở tầng ứng dụng.
7. **An toàn kiểu (Type Safety)** - Hỗ trợ đầy đủ TypeScript với Kysely

## Lưu ý về bảo mật {#security-considerations}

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

## Chạy ví dụ {#running-the-example}

Ứng dụng đầy đủ có thể chạy ngay nằm trong repository tại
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

Xem [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) của ứng dụng để theo dõi hướng dẫn chi tiết.
