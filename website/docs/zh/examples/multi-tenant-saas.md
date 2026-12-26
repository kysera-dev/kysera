---
title: "多租户 SaaS"
description: "多租户架构模式"
slug: "/zh/docs/examples/multi-tenant-saas"
locale: "zh"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# 多租户 SaaS {#multi-tenant-saas}

展示使用 RLS 插件实现自动租户隔离的企业级多租户架构。

> **注意**：这是一个 CLI 演示示例，展示如何使用 `@kysera/rls` 插件实现自动租户隔离。它实现了：
>
> - ✅ 使用 RLS 插件自动进行租户过滤（无需手动编写 WHERE 子句）
> - ✅ 使用 `rlsContext.runAsync()` 进行 RLS 上下文管理
> - ✅ 具备自动租户隔离的完整 CRUD 操作
> - ✅ 支持用于跨租户操作的系统上下文
> - ❌ 未实现审计日志（仅包含表结构定义）
> - ❌ 仅实现了 users repository（projects/tasks 仅包含表结构定义）
>
> **注意**：虽然代码库中存在一个 `TenantContext` 类，但实际实现中并未使用它。该示例转而使用来自 `@kysera/rls` 的 `rlsContext`。

## 本示例演示的内容 {#what-this-example-demonstrates}

此示例展示了使用 RLS 插件实现租户隔离的**生产就绪模式**：

- **鉴别列模式（Discriminator Column Pattern）** - 使用 `tenant_id` 列实现行级隔离
- **自动租户过滤** - `filter` 会限制查询可以读取或修改的行
- **RLS 上下文管理** - 使用 `rlsContext.runAsync()` 设置租户作用域
- **跨租户保护** - 租户之间完全隔离，并通过测试验证
- **系统上下文支持** - 支持在管理员或系统操作中绕过 RLS
- **类型安全的 Repository** - 基于 Kysely 提供完整的 TypeScript 支持

这是生产应用的推荐方式，因为它消除了忘记手动添加租户过滤条件的风险。

## 数据库 Schema {#database-schema}

实际实现使用了以下 TypeScript schema（见 `src/db/schema.ts`）：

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

**实现状态**：

- ✅ Users repository - 已完整实现租户隔离
- 📋 Projects、tasks、audit_logs - 已定义 Schema，但尚未实现对应的 repository

## RLS 上下文管理 {#rls-context-management}

### 使用 rlsContext 配置上下文 {#context-setup-with-rlscontext}

实际实现使用了来自 `@kysera/rls` 的 RLS 上下文（见 `src/index.ts`）。
此处仅展示 `users` 表——该示例的完整 schema 也将相同的租户过滤器应用到了 `projects`、`tasks` 和 `audit_logs`：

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

### 请求中间件（推荐用于 Web 应用） {#request-middleware-recommended-for-web-apps}

> **注意**：实际示例是一个 CLI 应用程序。以下 Express 中间件是在生产 Web 应用中使用 RLS 插件的推荐模式。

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

## 使用 RLS 插件的租户作用域 Repository {#tenant-scoped-repository-with-rls-plugin}

实际实现（见 `src/repositories/user.repository.ts`）使用 RLS 插件进行自动租户过滤：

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

**要点**：

- **无需手动租户过滤** - RLS 插件会自动添加 `WHERE tenant_id = ctx.auth.tenantId`
- **仅接收 `Executor`** - 无需传递 `TenantContext` 或租户 ID
- **自动安全保障** - 所有 SELECT、UPDATE 和 DELETE 查询都会按租户过滤
- **显式 INSERT** - 执行 INSERT 操作时，必须从 `rlsContext` 中显式设置 `tenant_id`
- **校验是可选的** - 基于环境变量决定
- **消除安全漏洞** - 不会出现忘记添加租户过滤器的风险

## 替代模式：手动租户过滤（示例中未使用） {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **重要提示**：`examples/multi-tenant-saas` 中的实际示例实现确实使用了如上所示的 `@kysera/rls` 插件。不过，如果您希望获得更显式的控制权，也可以通过手动过滤来实现租户隔离。本节出于教学目的介绍手动方式，但这种方式更容易出错，因为您可能会不小心忘记添加租户过滤条件。

### 使用 TenantContext 手动过滤 {#manual-filtering-with-tenantcontext}

虽然代码库中的 `src/middleware/tenant-context.ts` 存在一个 `TenantContext` 类，但实际实现中并未使用它。以下是使用它进行手动过滤的方式：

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

**手动过滤的缺点**：

- **容易出错** - 很容易忘记编写 `.where('tenant_id', '=', getTenantId())`
- **代码冗长** - 必须在每个查询中都添加过滤条件
- **安全风险** - 只要漏掉一次过滤条件，就可能导致跨租户数据泄露
- **难以审计** - 需要人工逐一核查每个查询

**RLS 插件的优势（本示例采用）**：

- **自动化** - 过滤器会自动限制已配置表上的读取、更新和删除操作
- **更安全** - 在 repository 和 DAL 读取中统一使用同一套租户策略
- **代码更简洁** - 无需重复编写 WHERE 子句
- **系统上下文** - 需要在管理员操作中绕过限制时非常方便

### 使用 ORM 模式（当前实现的替代方案） {#with-orm-pattern-alternative-to-current-implementation}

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

**使用 `@kysera/rls` 的优势：**

- SQL 过滤器会限制 SELECT、UPDATE 和 DELETE 操作。在 INSERT 时则显式提供租户信息。
- 集中化的策略定义
- 通过 `rlsContext.asSystemAsync()` 支持系统上下文
- 行级访问验证
- 降低因遗漏过滤条件而引发安全漏洞的风险

## 替代模式：使用 @kysera/audit 插件 {#alternative-pattern-using-kyseraaudit-plugin}

> **重要提示**：`examples/multi-tenant-saas` 中的实际示例并未实现审计日志功能。虽然 schema 中包含一个 `audit_logs` 表结构（其中的 `old_values`/`new_values` 为 `string` 列，而非 JSONB），但并未为其实现 repository 或配置插件。本节演示如何在您自己的应用中使用 `@kysera/audit` 包添加审计日志功能。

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

**注意**：如果您在自己的应用中实现审计日志，请记住示例中的 `audit_logs` schema 对 `old_values`/`new_values` 使用了 `string` 列。在存储之前您需要对数据执行 `JSON.stringify`，或者在数据库支持的情况下修改 schema 以使用 JSONB。

## 核心模式 {#key-patterns}

1. **鉴别列（Discriminator Column）** - 在每个租户作用域表上都包含 `tenant_id`
2. **自动 RLS 过滤** - `filter` 会限制查询可以读取或修改的行
3. **RLS 上下文管理** - 使用 `rlsContext.runAsync()` 为每个请求或操作设置租户作用域
4. **显式 INSERT `tenant_id`** - 对于 INSERT 操作，从 `rlsContext.getTenantId()` 中显式获取 `tenant_id`
5. **系统上下文支持** - 在 RLS 上下文中设置 `isSystem: true`，以便在管理员操作中绕过租户过滤
6. **租户隔离** - 测试缺失上下文、错误租户以及读写两条路径。原始 Kysely 调用会绕过应用策略。
7. **类型安全** - 基于 Kysely 提供完整的 TypeScript 支持

## 安全注意事项 {#security-considerations}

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

## 运行示例 {#running-the-example}

完整的可运行应用位于仓库中的 [examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas)。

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

完整演练请参阅该应用的 [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme)。
