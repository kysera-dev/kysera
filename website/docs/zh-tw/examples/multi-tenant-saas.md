---
title: "多租戶 SaaS"
description: "多租戶架構模式"
slug: "/zh-tw/docs/examples/multi-tenant-saas"
locale: "zh-tw"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# 多租戶 SaaS {#multi-tenant-saas}

展示使用 RLS 外掛程式實現自動租戶隔離的企業級多租戶架構。

> **注意**：這是一個使用 `@kysera/rls` 外掛程式展示自動租戶隔離的 CLI 示範範例。它實作了：
>
> - ✅ 用於自動租戶篩選的 RLS 外掛程式（無需手動編寫 WHERE 子句）
> - ✅ 使用 `rlsContext.runAsync()` 進行 RLS 上下文管理
> - ✅ 具備自動租戶隔離的完整 CRUD 操作
> - ✅ 支援跨租戶操作的系統上下文
> - ❌ 尚未實作稽核日誌（僅定義結構描述）
> - ❌ 僅實作 users Repository（projects/tasks 僅定義結構描述）
>
> **注意**：雖然程式碼庫中存在 `TenantContext` 類別，但實際實作並未使用它。此範例改為使用來自 `@kysera/rls` 的 `rlsContext`。

## 本範例展示內容 {#what-this-example-demonstrates}

此範例展示了使用 RLS 外掛程式進行租戶隔離的**正式環境就緒模式**：

- **鑑別欄位模式** - 使用 `tenant_id` 欄位進行資料列層級隔離
- **自動租戶篩選** - `filter` 會限縮查詢可讀取或變更的資料列範圍
- **RLS 上下文管理** - 使用 `rlsContext.runAsync()` 設定租戶範圍
- **跨租戶防護** - 租戶之間完全隔離，並經測試驗證
- **系統上下文支援** - 能夠在管理員／系統操作時繞過 RLS
- **型別安全 Repository** - 搭配 Kysely 提供完整的 TypeScript 支援

這是正式環境應用程式的建議作法，因為它消除了手動新增租戶篩選條件時可能遺漏的風險。

## 資料庫結構描述 {#database-schema}

實際實作使用此 TypeScript 結構描述（請參閱 `src/db/schema.ts`）：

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

**實作狀態**：

- ✅ Users Repository - 已完整實作並具備租戶隔離
- 📋 Projects、tasks、audit_logs - 已定義結構描述，但尚未實作 Repository

## RLS 上下文管理 {#rls-context-management}

### 使用 rlsContext 設定上下文 {#context-setup-with-rlscontext}

實際實作使用來自 `@kysera/rls` 的 RLS 上下文（請參閱 `src/index.ts`）。
此處僅顯示 `users` 資料表——範例的完整結構描述亦將相同的租戶篩選條件套用至 `projects`、`tasks` 和 `audit_logs`：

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

### 請求中介軟體（建議用於 Web 應用程式） {#request-middleware-recommended-for-web-apps}

> **注意**：實際範例是一個 CLI 應用程式。以下 Express 中介軟體是使用 RLS 外掛程式的正式環境 Web 應用程式建議模式。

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

## 搭配 RLS 外掛程式的租戶範圍 Repository {#tenant-scoped-repository-with-rls-plugin}

實際實作（請參閱 `src/repositories/user.repository.ts`）使用 RLS 外掛程式進行自動租戶篩選：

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

**重點說明**：

- **無需手動租戶篩選** - RLS 外掛程式會自動加上 `WHERE tenant_id = ctx.auth.tenantId`
- **僅需傳入 `Executor`** - 不需要傳遞 `TenantContext` 或租戶 ID
- **自動安全性** - 所有 SELECT、UPDATE 與 DELETE 查詢都會依租戶進行篩選
- **明確的 INSERT** - 執行 INSERT 操作時，必須從 `rlsContext` 明確設定 `tenant_id`
- **驗證為可選** - 取決於環境變數
- **消除安全性漏洞** - 不會有忘記加上租戶篩選條件的風險

## 替代模式：手動租戶篩選（範例中未使用） {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **重要**：`examples/multi-tenant-saas` 中的實際範例實作確實使用了如上所示的 `@kysera/rls` 外掛程式。不過，如果您偏好更明確的控制，也可以透過手動篩選來實作租戶隔離。本節僅供教學參考說明手動方式，但該方式更容易出錯，因為您可能會不小心忘記加上租戶篩選條件。

### 使用 TenantContext 進行手動篩選 {#manual-filtering-with-tenantcontext}

雖然程式碼庫中的 `src/middleware/tenant-context.ts` 存在 `TenantContext` 類別，但實際實作並未使用它。以下示範如何使用它進行手動篩選：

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

**手動篩選的缺點**：

- **容易出錯** - 很容易忘記加上 `.where('tenant_id', '=', getTenantId())`
- **程式碼冗長** - 必須在每個查詢中都加上篩選條件
- **安全性風險** - 只要遺漏一個篩選條件就可能造成跨租戶資料外洩
- **難以稽核** - 需要手動驗證每一個查詢

**RLS 外掛程式的優點（範例所採用）**：

- **自動化** - 針對已設定的資料表自動限制讀取、更新與刪除的範圍
- **更安全** - 在 Repository 與 DAL 讀取中套用單一租戶原則
- **程式碼更簡潔** - 不再有重複的 WHERE 子句
- **系統上下文** - 需要時可輕鬆在管理操作中繞過限制

### 使用 ORM 模式（目前實作的替代方案） {#with-orm-pattern-alternative-to-current-implementation}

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

### 使用 DAL 模式 {#with-dal-pattern}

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

**使用 @kysera/rls 的優點：**

- SQL 篩選條件會限縮 SELECT、UPDATE 與 DELETE。執行 INSERT 時則需明確提供租戶。
- 集中式的原則定義
- 透過 `rlsContext.asSystemAsync()` 支援系統上下文
- 資料列層級存取驗證
- 降低因遺漏篩選條件而導致安全性漏洞的風險

## 替代模式：使用 @kysera/audit 外掛程式 {#alternative-pattern-using-kyseraaudit-plugin}

> **重要**：`examples/multi-tenant-saas` 中的實際範例並未實作稽核日誌功能。雖然結構描述包含 `audit_logs` 資料表結構（其中 old_values/new_values 使用 `string` 欄位，而非 JSONB），但並未為其設定 Repository 實作或外掛程式。本節示範如何在您自己的應用程式中使用 `@kysera/audit` 套件來加入稽核日誌。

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

**注意**：如果您在應用程式中實作稽核日誌，請記住範例中的 audit_logs 結構描述針對 old_values/new_values 使用的是 `string` 欄位。在儲存資料前您需要使用 JSON.stringify 轉換資料，或者若您的資料庫支援，可將結構描述修改為使用 JSONB。

## 關鍵模式 {#key-patterns}

1. **鑑別欄位** - 在每個租戶範圍的資料表上設定 `tenant_id`
2. **自動 RLS 篩選** - `filter` 會限縮查詢可讀取或變更的資料列範圍
3. **RLS 上下文管理** - 使用 `rlsContext.runAsync()` 為每個請求／操作設定租戶範圍
4. **明確的 INSERT tenant_id** - 執行 INSERT 操作時，會明確從 `rlsContext.getTenantId()` 取得 `tenant_id`
5. **系統上下文支援** - 在 RLS 上下文中使用 `isSystem: true`，以便在管理操作時繞過租戶篩選條件
6. **租戶隔離** - 測試缺少上下文、錯誤租戶的情況，以及讀取與寫入兩種路徑。原生 Kysely 呼叫會繞過應用程式原則。
7. **型別安全** - 搭配 Kysely 提供完整的 TypeScript 支援

## 安全性考量 {#security-considerations}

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

## 執行範例 {#running-the-example}

完整的可執行應用程式位於儲存庫中的
[examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas)。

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

請參閱該應用程式的 [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) 以取得完整導覽。
