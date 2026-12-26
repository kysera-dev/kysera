---
title: "行级安全性"
description: "适用于多租户应用程序的行级安全性插件"
slug: "/zh/docs/plugins/rls"
locale: "zh"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# 行级安全性（RLS）插件 {#row-level-security-rls-plugin}

使用 `AsyncLocalStorage` 进行上下文传播，通过自动查询转换，为多租户应用程序实现声明式授权策略。

RLS 插件使用统一的 `@kysera/executor` Plugin 接口，并通过查询拦截同时支持 **Repository** 和 **DAL** 模式。

:::caution{title="v0.8.0 中的破坏性变更"}
**安全性：`requireContext` 现在默认为 `true`（默认安全）**

从 v0.8.0 开始，RLS 插件默认要求提供 RLS 上下文。如果您正在从早期版本升级，且您的应用程序允许在没有 RLS 上下文的情况下执行查询（例如后台任务、系统操作），则需要显式配置该插件：

```typescript
// Option 1: Use system context for privileged operations (recommended)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // Runs with full access
})

// Option 2: Disable requireContext and allow unfiltered queries (use with caution)
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,      // Don't throw on missing context
  allowUnfilteredQueries: true // Allow unfiltered access (SECURITY RISK)
})
```

**此变更通过确保所有查询都具有正确的 RLS 上下文来防止意外的数据泄露。**

详情请参阅[从 v0.7 迁移](#migration-from-v07)。
:::


## 安装 {#installation}

```bash
npm install @kysera/rls
```

`kysely` 和 `@kysera/executor` 是**必需的**对等依赖（peer dependencies）。`@kysera/repository` 是可选的对等依赖——当您使用 Repository 模式（`createORM`）时请安装它，这将解锁下文介绍的值级策略检查和仓库扩展功能。`zod` 是可选的，仅在使用 `@kysera/rls/schema` 验证子路径时需要。

## 基本用法 {#basic-usage}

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
      filter('read', ctx => ctx.auth.roles.includes('admin') ? {} : { status: 'published' }),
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

## 配置 {#configuration}

### 插件选项 {#plugin-options}

```typescript
interface RLSPluginOptions<DB = unknown> {
  schema: RLSSchema<DB> // RLS policy schema (required)

  // Table selection
  tables?: string[]        // Whitelist: only these tables get RLS (takes precedence over excludeTables)
  excludeTables?: string[] // Tables to exclude from RLS

  // Security settings
  requireContext?: boolean          // Require RLS context (default: true)
  allowUnfilteredQueries?: boolean  // Allow queries without context (default: false)

  // Bypass options
  bypassRoles?: string[]  // Roles that bypass RLS for all tables

  // Logging & debugging
  logger?: KyseraLogger                          // Logger instance
  auditDecisions?: boolean                       // Log policy decisions
  onViolation?: (violation: RLSPolicyViolation) => void // Custom violation handler

  // Configuration
  primaryKeyColumn?: string  // Primary key column name (default: 'id')
  maxBulkRowChecks?: number  // Per-row policy evaluation bound for bulk mutations (default: 1000)

  // Conditional policy activation (see "Conditional Policy Activation")
  activation?: {
    environment?: string // Environment for whenEnvironment gates (default: NODE_ENV)
    features?: Set<string> | string[] | Record<string, unknown> // Feature flags for whenFeature gates
    meta?: Record<string, unknown> // Static activation metadata; per-request ctx.meta overrides on conflict
  }
}
```

要在运行时验证这些选项，可选的 `@kysera/rls/schema` 子路径（需要 `zod`）导出了 `RLSPluginOptionsSchema` 及其类型 `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`。

### 安全配置（v0.8.0+） {#security-configuration-v080}

RLS 插件提供多种安全模式，以在安全性与灵活性之间取得平衡：

#### 安全模式（默认 - 推荐） {#secure-mode-default---recommended}

**配置：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**行为：**
- **缺少上下文时抛出 `RLSContextError`** —— 防止未经过滤的数据库访问
- 确保所有查询都具有正确的用户上下文
- **推荐用于生产环境应用程序**

**适用场景：** 多租户 SaaS、面向用户的应用程序以及任何对数据隔离至关重要的系统。

#### 系统操作模式 {#system-operations-mode}

**配置：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**行为：**
- 缺少上下文时允许未经过滤的访问
- 不抛出错误
- **请谨慎使用** —— 可能会跨租户边界暴露数据

**适用场景：** 没有用户上下文的后台任务、系统维护任务、数据迁移和定时任务。

**更好的替代方案：** 改用系统上下文：
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### 防御模式 {#defensive-mode}

**配置：**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**行为：**
- 缺少上下文时记录警告并**返回空结果** —— 读取操作返回空结果，UPDATE/DELETE 会被收窄为匹配零行
- 安全且不会抛出错误
- 在 RLS 迁移期间非常有用

**适用场景：** 将遗留应用程序过渡到 RLS、逐步推广的混合代码路径。

#### 安全矩阵 {#security-matrix}

| requireContext | allowUnfilteredQueries | 缺少上下文时的行为 | 使用场景 |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true`（默认） | 不适用 | **抛出 `RLSContextError`**（安全） | 生产环境应用（默认） |
| `false` | `false`（默认） | **返回空结果；UPDATE/DELETE 匹配零行**（安全） | RLS 迁移、防御性保护 |
| `false` | `true` | **允许未经过滤的访问**（⚠️ 不安全） | 后台任务、数据迁移 |

:::danger{title="安全警告"}
仅当满足以下所有条件时才使用 `allowUnfilteredQueries: true`：
1. 您充分了解其安全影响
2. 已部署其他安全控制措施（例如网络隔离）
3. 正在运行没有用户上下文的后台任务或系统操作
4. 无法使用 `rlsContext.asSystemAsync()` 进行显式绕过

**此设置可能会跨租户边界暴露敏感数据。请尽可能改用系统上下文。**
:::

#### 示例 {#examples}

**生产环境 SaaS 应用程序：**
```typescript
// Secure by default
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])

// All requests must have context
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles
      },
      timestamp: new Date()
    },
    next
  )
})
```

**后台任务（方案 1 - 推荐）：**
```typescript
// Use system context explicitly
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }) // Keep secure defaults
])
const postRepo = orm.createRepository(createPostRepository)

// In your cron job
async function cleanupExpiredPosts() {
  await rlsContext.runAsync(
    {
      auth: {
        userId: 'system',
        roles: [],
        isSystem: true // Explicit bypass
      },
      timestamp: new Date()
    },
    async () => {
      // Full access with clear intent
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**后台任务（方案 2 - 安全性较低）：**
```typescript
// Allow unfiltered queries (use with caution)
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,
    allowUnfilteredQueries: true
  })
])
const postRepo = orm.createRepository(createPostRepository)

// No context needed but less explicit
async function cleanupExpiredPosts() {
  // Runs without RLS filtering
  const expired = await postRepo.findAll()
  // ... cleanup logic
}
```

### 表 Schema 选项 {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

`policies` 的每个元素都是一个 `PolicyDefinition` —— 所有策略类型共用这一个接口（没有按类型区分的独立接口）：

```typescript
interface PolicyDefinition {
  type: PolicyType // 'allow' | 'deny' | 'filter' | 'validate'
  operation: Operation | Operation[] // 'read' | 'create' | 'update' | 'delete' | 'all'
  condition: PolicyCondition // returns boolean for allow/deny/validate, a conditions object for filter
  name?: string // Used in error messages, audit logs, and overridePolicy()
  priority?: number // Higher runs first (default 0; deny defaults to 100)
  using?: string // Native RLS only: SQL for the USING clause
  withCheck?: string // Native RLS only: SQL for the WITH CHECK clause
  role?: string // Native RLS only: target database role
  hints?: PolicyHints // Performance optimization hints
}
```

您很少需要手写这些对象 —— 下文的[策略构建器](#policy-builders)会返回它们。

### 绕过选项对比 {#bypass-options-comparison}

**插件级绕过**（`excludeTables`、`bypassRoles`）：

- 全局应用于**所有表**
- 在插件初始化时设置
- 适用于排除系统表或超级管理员角色

**表级绕过**（`skipFor`）：

- 仅应用于**特定表**
- 在表的 Schema 定义中设置
- 适用于特定表的管理员访问权限

<!-- doc-snippet: skip -->
```typescript
// Example: Using both levels
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['migrations', 'system_config'],  // Global: Skip these tables entirely
    bypassRoles: ['superadmin'],                      // Global: Superadmins bypass all RLS
  })
])

const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [...],
    skipFor: ['hr_admin'],  // Table-specific: HR admins bypass RLS on users table only
  },
  posts: {
    policies: [...],
    skipFor: ['content_admin'],  // Content admins bypass RLS on posts table only
  },
})
```

## 策略构建器 {#policy-builders}

所有四个构建器都接受一个可选的最后一个参数 `options?: PolicyOptions`，并返回一个 `ConditionalPolicyDefinition`（即一个可能额外带有激活条件的 `PolicyDefinition`）：

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

根据条件授予权限。返回 `true` 表示允许访问，`false` 表示拒绝。

```typescript standalone
import { allow } from '@kysera/rls'

// Authors can update their own posts
allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId)

// Admins can do anything
allow(['read', 'create', 'update', 'delete'], ctx => ctx.auth.roles.includes('admin'))

// Multiple operations with options
allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
  name: 'ownership-policy',
  priority: 10
})
```

**操作：** `'read'`、`'create'`、`'update'`、`'delete'`、`'all'` 或操作数组。

### deny {#deny}

显式拒绝访问。优先级高于 allow 策略。返回 `true` 表示拒绝访问。

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Prevent banned users from any access
deny('all', ctx => ctx.auth.attributes?.banned === true, {
  name: 'block-banned-users',
  priority: 200 // High priority for deny policies
})

// Deny all access (no condition defaults to always deny)
deny('all')
```

**优先级：** Deny 策略的默认优先级为 `100`（高于 allow 策略）。

### filter {#filter}

向查询添加 WHERE 条件。返回一个包含列-值对的对象。过滤谓词会应用于 SELECT 查询**以及 UPDATE 和 DELETE 语句的行作用域** —— 策略注册表在收集过滤器时会忽略声明的操作类型，因此 `filter('read', ...)` 也会收窄 UPDATE 或 DELETE 可触及的行范围。

:::warning{title="仅支持同步"}
**过滤条件必须是同步函数。** 不支持异步过滤策略，因为过滤器是在查询构建阶段直接应用到查询构建器上的。如果您需要异步操作，请使用 `allow()` 或 `validate()` 策略。
:::

```typescript
// Tenant isolation
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))

// Status-based filtering
filter('read', ctx =>
  ctx.auth.roles?.includes('admin')
    ? {} // Admins see everything
    : { status: 'active', visibility: 'public' }
)

// Multiple conditions
filter('read', ctx => ({
  tenant_id: ctx.auth.tenantId ?? [],
  deleted_at: null,
  status: 'published'
}))

// Arrays become IN (...) clauses — there is no $in operator
filter('read', ctx => ({ organization_id: ctx.auth.organizationIds ?? [] }))
```

**操作：** 仅支持 `'read'` 或 `'all'`（后者会转换为 `'read'`）。

**条件值：** 普通值会编译为 `=` 比较，`null` 会编译为 `IS NULL`。直接传入数组可生成 SQL `IN` 子句 —— 空数组会产生永假条件，从而使查询不匹配任何行。值为 `undefined` 的条件不会匹配任何行。当策略有意允许更宽泛的作用域时，请显式省略该键。返回 `{}` 则不从该过滤器添加任何限制。

### validate {#validate}

在 create/update 操作之前验证输入数据。如果数据有效则返回 `true`，否则返回 `false`。

```typescript standalone
import { validate } from '@kysera/rls'

// Users can only create posts for themselves
validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId)

// Validate tenant_id matches user's tenant
validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)

// Validate status transitions
validate('update', ctx => {
  if (typeof ctx.data !== 'object' || ctx.data === null) return false
  if (!('status' in ctx.data)) return true
  const validStatuses = ['draft', 'published', 'archived']
  return typeof ctx.data.status === 'string' && validStatuses.includes(ctx.data.status)
})
```

**操作：** `'create'`、`'update'` 或 `'all'`（展开为 create 和 update 两者）。

## Schema 定义 {#schema-definition}

```typescript standalone
import { defineRLSSchema, filter, allow, mergeRLSSchemas } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number; author_id: number }
  audit_logs: { id: number; tenant_id: number }
  public_content: { id: number }
}

const rlsSchema = defineRLSSchema<Database>({
  // Table-specific policies
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true // Deny operations not explicitly allowed
  },

  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(
        ['update', 'delete'],
        ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId ||
          auth.roles.includes('admin')
      )
    ]
  },

  // Admin table with role-based bypass
  audit_logs: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))],
    skipFor: ['admin', 'superuser'], // Admins can see all audit logs
    defaultDeny: true
  },

  // To leave a table without RLS, omit it from the schema entirely
  // (or list it in excludeTables). To keep it listed with full access:
  public_content: { policies: [], defaultDeny: false }
})

// Merge multiple schemas
const readAccess = defineRLSSchema<Database>({
  posts: { policies: [allow('read', ctx => ctx.auth.roles.includes('member'))] }
})
const fullSchema = mergeRLSSchemas<Database>(rlsSchema, readAccess)
```

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` 会验证 Schema 并将其返回；表的键受限于 `DB` 中的表类型。每个列出的表都必须将 `policies` 提供为**数组** —— 任何其他形式（例如 `public_content: {}`）都会抛出 `RLSSchemaError`。仅使用空的 `policies: []` 数组也并不代表完全访问权限：在默认的 `defaultDeny: true` 下，对该表的变更操作会被拒绝，因为没有任何 allow 策略可以匹配。要表示完全且未经过滤的访问权限，可以从 Schema 中省略该表（或通过 `excludeTables` 配置），或者 —— 为了保留在 Schema 中的显式列出 —— 使用 `{ policies: [], defaultDeny: false }`，这不会应用任何过滤器并允许所有变更操作。

## 上下文管理 {#context-management}

RLS 使用 Node.js 的 `AsyncLocalStorage`，在异步操作中自动传播上下文，无需手动传递参数。

### 设置上下文 {#setting-context}

```typescript
import { rlsContext, createRLSContext } from '@kysera/rls'

// Express middleware
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles,
        isSystem: false,
        permissions: user.permissions
      },
      timestamp: new Date()
    },
    async () => {
      next()
    }
  )
})

// Or use the convenience function
import { withRLSContextAsync } from '@kysera/rls'

await withRLSContextAsync(
  { auth: { userId: 1, roles: ['user'], tenantId: 'acme' }, timestamp: new Date() },
  async () => {
    // Your code here
  }
)
```

### RLS 上下文结构 {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### 认证上下文结构 {#auth-context-structure}

```typescript
interface RLSAuthContext<TUser = unknown> {
  userId: string | number // Required: Unique user identifier
  roles: string[] // Required: User roles array
  tenantId?: string | number // Optional: Tenant ID for multi-tenancy
  organizationIds?: (string | number)[] // Optional: For multi-org scenarios
  permissions?: string[] // Optional: Granular permissions
  attributes?: Record<string, unknown> // Optional: Custom attributes
  user?: TUser // Optional: Full user object
  isSystem?: boolean // Optional: Bypass all policies (default: false)
}
```

### 上下文辅助方法 {#context-helper-methods}

<!-- doc-snippet: skip -->
```typescript
// Get current context (throws if not set)
const ctx = rlsContext.getContext()

// Get current context or null (safe)
const ctx = rlsContext.getContextOrNull()

// Check if context exists
if (rlsContext.hasContext()) {
  // Context is available
}

// Get auth context
const auth = rlsContext.getAuth() // Throws if no context

// Get specific auth properties
const userId = rlsContext.getUserId() // Throws if no context
const tenantId = rlsContext.getTenantId() // Returns undefined if no tenant

// Check roles and permissions
if (rlsContext.hasRole('admin')) {
  // User has admin role
}

if (rlsContext.hasPermission('posts:delete')) {
  // User has specific permission
}

// Check if system context
if (rlsContext.isSystem()) {
  // Running in system/bypass mode
}
```

### 系统上下文（绕过 RLS） {#system-context-bypass-rls}

```typescript
// Create system context from existing context
await rlsContext.asSystemAsync(async () => {
  // All policies bypassed - full data access
  const allPosts = await postRepo.findAll()
})

// Synchronous version
const result = rlsContext.asSystem(() => {
  // System operations
  return someValue
})

// Or set isSystem: true directly
await rlsContext.runAsync(
  { auth: { userId: 'system', roles: [], isSystem: true }, timestamp: new Date() },
  async () => {
    // Full access to all data
    const allPosts = await postRepo.findAll()
  }
)
```

**注意：** `asSystem()` 和 `asSystemAsync()` 需要已存在一个 RLS 上下文，如果不存在则会抛出 `RLSContextError`。

## 策略评估 {#policy-evaluation}

### 策略中可用的上下文 {#context-available-in-policies}

```typescript
interface PolicyEvaluationContext {
  auth: RLSAuthContext // Authentication context
  row?: Record<string, unknown> // Current row (for update/delete)
  data?: Record<string, unknown> // Input data (for create/update)
  request?: RLSRequestContext // Request context (optional)
  db?: Kysely<DB> // Database instance for complex policies
  meta?: Record<string, unknown> // Custom metadata
  table?: string // Table name
  operation?: string // Operation being performed
}
```

### 策略评估流程 {#policy-evaluation-flow}

在初始化时，插件会将 Schema 编译为一个 `PolicyRegistry`（该类也已导出供高级用法使用），它将每张表的策略分组为 allows、denies、filters 和 validates。随后，根据操作类型的不同，策略会按不同方式进行评估：

**对于 SELECT、UPDATE 和 DELETE 语句（`interceptQuery`）：**

```mermaid
flowchart TD
    Q["Query enters interceptQuery"] --> EX{"Table excluded?"}
    EX -->|Yes| PASS["Query unchanged"]
    EX -->|No| CTX{"RLS context present?"}
    CTX -->|No| MISS["Blocked: RLSContextError or zero-row predicate"]
    CTX -->|Yes| BYP{"System user or bypass role?"}
    BYP -->|Yes| PASS
    BYP -->|No| OP{"Operation"}
    OP -->|INSERT| INS["Unchanged (value checks run in repository guard)"]
    OP -->|SELECT / UPDATE / DELETE| ACT["Resolve activation gates"]
    ACT --> FIL{"Active filter policies?"}
    FIL -->|None| PASS
    FIL -->|Some| COND["Evaluate each filter's getConditions"]
    COND --> WHERE["AND conditions into WHERE clause"]
    WHERE --> OUT["Transformed query"]
```

查询路径仅应用 **filter** 策略。过滤器来自 `registry.getFilters(table)`，此时激活开关（activation gates）已解析完毕 —— 在当前上下文中未激活的条件过滤器会被视为不存在。每个已激活过滤器的 `getConditions(ctx)` 结果（例如 `{ tenant_id: 1, status: 'active' }`）会以 AND 逻辑组合到语句的 `WHERE` 子句中：对于 SELECT，这会限定读取范围；对于 UPDATE/DELETE（v0.9+），相同的谓词会确保调用方行作用域之外的行通过任何路径（包括 DAL）都无法被触及。INSERT 没有可收窄的 `WHERE` 子句 —— 其值级检查在下方的仓库守卫（repository guard）中运行。当缺少上下文时，插件会抛出 `RLSContextError`（默认 `requireContext: true`），或者在 `requireContext: false` 且未设置 `allowUnfilteredQueries` 时附加一个永假谓词，使语句匹配零行。表级的 `skipFor` 角色与插件级的 `bypassRoles` 一样，会绕过查询转换器。

**对于变更操作（通过 `extendRepository` 进行的 create/update/delete）：**

```mermaid
flowchart TD
    M["Repository create / update / delete"] --> CTX{"RLS context present?"}
    CTX -->|No| DENIED["RLSPolicyViolation"]
    CTX -->|Yes| BYP{"System user or bypass / skipFor role?"}
    BYP -->|Yes| OK["Mutation allowed"]
    BYP -->|No| ACT["Resolve activation gates"]
    ACT --> DENY{"Any deny policy true?"}
    DENY -->|Yes| DENIED
    DENY -->|No| VAL{"All validate policies pass? (create / update)"}
    VAL -->|No| DENIED
    VAL -->|Yes| HAS{"Any allow policies active?"}
    HAS -->|No| DD{"defaultDeny?"}
    DD -->|Yes| DENIED
    DD -->|No| OK
    HAS -->|Yes| ANY{"At least one allow true?"}
    ANY -->|No| DENIED
    ANY -->|Yes| OK
```

Deny 策略会最先被评估并覆盖其他一切策略 —— 只要有一个返回 `true`，就会抛出 `RLSPolicyViolation`。Validate 策略（仅限 create 和 update）必须全部通过。随后，Allow 策略需要至少匹配一个，而 `defaultDeny: true` 会拒绝在没有任何已激活 allow 策略的表上的所有变更操作。激活开关在每次检查时解析一次，未激活的 allow 策略会被视为不存在 —— 这在 `defaultDeny` 下仍会导致拒绝访问。

### 策略类型摘要 {#policy-type-summary}

| 类型         | 操作           | 评估阶段                | 行为                  |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + UPDATE/DELETE 行作用域 | `interceptQuery`        | 添加 WHERE 条件 |
| **deny**     | 所有变更操作   | 变更守卫中最先评估 | 若为 true → 抛出异常 |
| **validate** | create、update | 在 deny 之后            | 必须全部为 true |
| **allow**    | 所有变更操作   | 最后评估                | 至少 1 个必须为 true |
## Repository 扩展 {#repository-extensions}

在 Repository 模式中使用 RLS 时，该插件会自动为 Repository 扩展支持 RLS 的方法。

### withoutRLS {#withoutrls}

绕过 RLS 执行操作（需要已存在上下文）：

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**等价于：** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

检查当前用户是否可以对某行执行操作：

```typescript
const post = await postRepo.findById(1)

// Check permissions before attempting operation
const canUpdate = await postRepo.canAccess('update', post)
if (canUpdate) {
  await postRepo.update(1, { title: 'New title' })
} else {
  throw new Error('Permission denied')
}

// Check multiple operations
const canDelete = await postRepo.canAccess('delete', post)
const canRead = await postRepo.canAccess('read', post)
```

**操作类型：** `'read'`、`'create'`、`'update'`、`'delete'`

**返回值：** 若允许访问则返回 `true`，否则返回 `false`。绝不抛出异常。

### 批量变更 {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` 会强制执行与 N 次单行调用相同的基于值的策略——批量变更绝不会绕过策略：

- **bulkCreate** 会对每条输入执行 `validate('create')` / `allow('create')` 评估（不涉及行查询，因此不受数量上限限制）。
- **bulkUpdate / bulkDelete** 会通过单次批量 SELECT 查询获取受影响的行（经由按操作共享的行缓存，因此 audit 插件为捕获旧值而查询过的行会被复用），并逐行评估 `allow`/`deny`/`validate`。未匹配到任何行的 ID 会交由基础方法的未找到处理逻辑，与单行调用完全一致。
- 对于该操作仅配置了**纯过滤**策略（且非默认拒绝）的表，会完全跳过行查询——`filter()` 策略已经在 `SELECT`、`UPDATE` 和 `DELETE` 语句的 SQL 层面强制执行。

逐行评估受 `maxBulkRowChecks`（默认 `1000`）限制。更大的批次会抛出 `RLSPolicyEvaluationError`，而不会静默降级：

```typescript standalone
import type { Repository } from '@kysera/repository'

interface User { id: number; active: boolean }
interface Database { users: User }

function deactivate(repo: Repository<User, Database>, ids: number[]) {
  // Use the configured row-check budget and keep the whole operation atomic.
  const batchSize = 1000
  return repo.transaction(async trx => {
    const current = repo.withTransaction(trx)
    for (let offset = 0; offset < ids.length; offset += batchSize) {
      const batch = ids.slice(offset, offset + batchSize)
      await current.bulkUpdate(batch.map(id => ({ id, data: { active: false } })))
    }
  })
}
```

:::caution{title="软删除批量方法"}
软删除插件自身的方法（`softDelete`、`restore`、`softDeleteMany`、`restoreMany`、`hardDelete`、`hardDeleteMany`）在 SQL 层面受 `filter()` 策略的作用域约束，但基于值的 `allow`/`deny` 策略**不会**为其执行（软删除插件在 RLS 之后扩展 Repository，因此 RLS 无法包装尚未存在的方法）。请将软删除访问规则表达为 `filter()` 策略，或在调用前使用 `canAccess()` 进行校验。
:::

与单行包装器一样，批量检查属于“先检查后执行（check-then-act）”模式：当并发写入可能在检查与变更之间改变行归属（TOCTOU）时，请在事务中运行它们。

## 多租户模式 {#multi-tenant-patterns}

### 判别列 {#discriminator-column}

```typescript standalone
import { defineRLSSchema, filter, allow, validate } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number }
}

const tenantSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('create', ctx => ctx.auth.roles.includes('admin')),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)
    ]
  },
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

### 子域名提取 {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## 错误处理 {#error-handling}

```typescript
import {
  RLSError,
  RLSPolicyViolation,
  RLSPolicyEvaluationError,
  RLSContextError
} from '@kysera/rls'

try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    // User doesn't have permission (legitimate access denial)
    res.status(403).json({ error: 'Permission denied' })
  }
  if (error instanceof RLSPolicyEvaluationError) {
    // Bug in policy code - should be investigated
    logger.error('Policy evaluation error:', {
      operation: error.operation,
      table: error.table,
      policyName: error.policyName,
      originalError: error.originalError
    })
    res.status(500).json({ error: 'Internal server error' })
  }
  if (error instanceof RLSContextError) {
    // No RLS context set
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### 错误类型 {#error-types}

所有 RLS 错误都继承自 `RLSError`，而 `RLSError` 本身继承自 `@kysera/core` 中的 `DatabaseError`——因此现有的 `instanceof DatabaseError` 处理逻辑可以将其与其他 Kysera 数据库错误一并捕获。

**`RLSPolicyViolation`**

- 当访问被策略合法拒绝时抛出
- 用户没有执行该操作的权限
- 包含 `operation`、`table`、`reason` 以及可选的 `policyName`（不含用户信息）
- 应返回 403 响应

**`RLSPolicyEvaluationError`**

- 当策略条件在评估过程中抛出错误时抛出
- 表明策略代码本身存在缺陷
- 保留原始堆栈跟踪以便调试
- 应返回 500 响应并进行排查

**示例：**

```typescript standalone
import { allow } from '@kysera/rls'

// A broken policy. Do not register it in production.
const broken = allow('update', () => {
  throw new TypeError('Cannot evaluate owner')
}, { name: 'owner-check' })

// During a repository update, the plugin wraps the thrown error in
// RLSPolicyEvaluationError with operation, table, policyName and originalError.
```

**`RLSContextError`**

- 当缺少 RLS 上下文时抛出
- 操作需要身份认证，但未设置任何上下文
- 默认消息：`"No RLS context found. Ensure code runs within withRLSContext()"`（可传入自定义消息）
- 应返回 401 响应

## DAL 模式支持 {#dal-pattern-support}

通过 `@kysera/executor` 的查询拦截机制，RLS 过滤会自动适用于 DAL 模式。

### 在 DAL 中使用 {#usage-with-dal}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

// Define schema
const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getAllPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

const getPostById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('id', '=', id).executeTakeFirst()
)

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    // RLS filter automatically applied
    const posts = await getAllPosts(createContext(executor))

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const post = await getPostById(txCtx, 1)
      // RLS filtering still active in transaction
    })
  }
)
```

### DAL 中支持的功能 {#what-works-with-dal}

| 功能 | 在 DAL 中可用？ | 说明 |
| --- | --- | --- |
| `rlsContext.runAsync()` | ✅ 支持 | 上下文管理 |
| `rlsContext.getContextOrNull()` | ✅ 支持 | 上下文访问 |
| `rlsContext.asSystemAsync()` | ✅ 支持 | 系统绕过 |
| **自动 SELECT 过滤** | ✅ **支持** | 通过 `interceptQuery` |
| **UPDATE/DELETE 行作用域过滤** | ✅ **支持** | 过滤谓词附加到 WHERE |
| 基于值的变更校验 | ❌ 不支持 | 仅限 Repository（`extendRepository`） |
| INSERT 策略检查 | ❌ 不支持 | 没有可收窄的 WHERE 子句 — 请使用 Repository |
| `repo.withoutRLS()` | ❌ 不支持 | 仅限 Repository 方法 |
| `repo.canAccess()` | ❌ 不支持 | 仅限 Repository 方法 |

:::warning{title="通过 DAL 执行的 INSERT 不会进行策略检查"}
INSERT 语句没有可供 RLS 收窄的 WHERE 子句，且构建器层面的拦截无法看到后续传给 `.values()` 的值。请将插入操作路由到 Repository（会执行 `allow`/`validate`/`deny` 策略），或添加数据库原生 RLS 作为兜底保障。
:::

### 过滤策略与校验策略 {#filter-vs-validation-policies}

- **过滤策略**（`filter()`）在 **Repository 和 DAL 中均适用** — 通过 `interceptQuery()` 应用于 SELECT **以及自 v0.9 起应用于 UPDATE/DELETE 行作用域**
- **校验策略**（`allow()`、`deny()`、`validate()`）**仅在 Repository 中适用** — 通过 `extendRepository()` 应用

完整对比请参阅 [Repository 与 DAL 指南](/zh/docs/guides/dal-vs-repository)。

## RLS 工作原理 {#how-rls-works}

RLS 插件借助 `@kysera/executor` 进行查询转换，在**应用层**实现行级安全控制：

### 架构 {#architecture}

1. **createORM** 或 **createExecutor** 创建支持插件的执行器
2. 执行器使用 Proxy 包装 Kysely 以拦截查询方法
3. 每次查询操作都会调用 RLS 插件的 `interceptQuery` 钩子
4. 对于 SELECT 查询，过滤策略会添加 WHERE 条件
5. 对于 UPDATE/DELETE 语句，过滤谓词会在 `interceptQuery` 中附加到 WHERE 子句（v0.9），因此变更只能作用于当前上下文有权查看的行
6. 基于值的变更策略（`allow`/`deny`/`validate`）仍然仅限 Repository，在 `extendRepository` 中应用
7. 通过统一的 Plugin 接口，**同时兼容 Repository 和 DAL 模式**

### 查询拦截 {#query-interception}

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
interceptQuery(qb, context) {
  const rlsCtx = rlsContext.getContextOrNull()

  if (!rlsCtx && requireContext) {
    throw new RLSContextError()
  }

  // Check bypass rules
  if (rlsCtx?.auth.isSystem) {
    return qb  // No filtering
  }

  // Apply filter policies
  for (const policy of filterPolicies) {
    if (policy.operations.includes(context.operation)) {
      const filter = policy.getFilter({ auth: rlsCtx.auth, ...context })
      qb = qb.where(filter)
    }
  }

  return qb
}
```

**被拦截的操作：**

- `selectFrom` → 通过 `interceptQuery` 自动过滤（在 Repository 和 DAL 中均可用）
- `insertInto` → 上下文可用；基于值的策略检查在 `extendRepository` 中执行（仅限 Repository）
- `updateTable` → 过滤谓词在 `interceptQuery` 中附加到 WHERE（v0.9）；基于值的 allow/validate 策略仍然仅限 Repository
- `deleteFrom` → 过滤谓词在 `interceptQuery` 中附加到 WHERE（v0.9）；基于值的 allow/validate 策略仍然仅限 Repository

### 使用 getRawDb() 执行内部查询 {#getrawdb-for-internal-queries}

当实现需要查询现有行（例如用于更新/删除校验）的 RLS 策略时，插件会使用 `@kysera/executor` 中的 `getRawDb()` 来绕过 RLS 过滤，防止无限递归：

```typescript standalone
import { getRawDb, type KyseraExecutor } from '@kysera/executor'

interface Database {
  posts: { id: number; author_id: number; tenant_id: number }
}

// Private to the plugin. Never return an unfiltered row to a caller.
async function isAuthor(
  executor: KyseraExecutor<Database>,
  id: number,
  userId: number,
  tenantId: number
) {
  const row = await getRawDb<Database>(executor)
    .selectFrom('posts')
    .select('author_id')
    .where('id', '=', id)
    .where('tenant_id', '=', tenantId)
    .executeTakeFirst()
  return row?.author_id === userId
}
```

这确保了用于策略评估的内部查询本身不会再次触发 RLS 过滤。

:::tip{title="PostgreSQL 原生 RLS"}
若要在数据库层面强制执行——实现纵深防御，或覆盖完全绕过执行器的代码路径——请将此插件与 PostgreSQL 原生 RLS 结合使用。你无需手写 `CREATE POLICY` SQL：[`@kysera/rls/native` 子路径](#database-native-rls-kyserarlsnative) 会根据同一份 schema 生成语句，并将 RLS 上下文同步到 `current_setting()` 值。
:::

## 最佳实践 {#best-practices}

### 1. 始终设置带时间戳的上下文 {#1-always-set-context-with-timestamp}

```typescript
// Every request should have RLS context
app.use(async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user.id,
        roles: req.user.roles,
        tenantId: req.user.tenantId,
        isSystem: false
      },
      timestamp: new Date() // Always include timestamp
    },
    next
  )
})
```

### 2. 谨慎使用系统上下文 {#2-use-system-context-sparingly}

```typescript
// Only for background jobs, migrations, etc.
await rlsContext.runAsync(
  {
    auth: { userId: 'system', roles: [], isSystem: true },
    timestamp: new Date()
  },
  async () => {
    // Full access - use carefully!
    await runMigration()
  }
)
```

### 3. 校验上下文要求 {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` 接收 `{ auth, request?, meta? }`，校验认证上下文，并为你自动设置 `timestamp`：

```typescript
// Use createRLSContext for validation
import { createRLSContext } from '@kysera/rls'

try {
  const ctx = createRLSContext({
    auth: {
      userId: user.id,
      roles: user.roles, // Required array
      tenantId: user.tenantId
    }
  })
  // Context is valid, timestamp added automatically
} catch (error) {
  // Will throw RLSContextValidationError if invalid
  console.error('Invalid RLS context:', error)
}
```

### 4. 充分测试策略 {#4-test-policies-thoroughly}

```typescript
describe('Post RLS Policies', () => {
  it('should filter by tenant', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await postRepo.findAll()
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })

  it('should enforce ownership policies', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 2, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const post = await postRepo.findById(1) // Owned by user 1
        const canUpdate = await postRepo.canAccess('update', post)
        expect(canUpdate).toBe(false)
      }
    )
  })

  it('should work with DAL queries', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await getAllPosts(createContext(executor))
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })
})
```

### 5. 使用命名策略便于调试 {#5-use-named-policies-for-debugging}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

const rlsSchema = defineRLSSchema({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
        name: 'tenant-isolation',
        priority: 1000
      }),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
        name: 'author-ownership'
      }),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published', {
        name: 'prevent-delete-published',
        priority: 200
      })
    ]
  }
})
```

命名策略能提供更清晰的错误消息和审计日志。

## 完整使用示例 {#complete-usage-examples}

### 多租户 SaaS 应用 {#multi-tenant-saas-application}

只需构建一次服务。在为每个请求构造主体之前，先在服务端对调用方进行身份认证。仅将经过校验的文章 ID 和标题传给 `rename`，避免在请求载荷中传入作者和租户信息。在 HTTP 层将 `RLSPolicyViolation` 转换为禁止访问响应。

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import {
  createTenantIsolationPolicy, defineRLSSchema, allow, deny, rlsPlugin, rlsContext, createRLSContext
} from '@kysera/rls'

interface Database {
  users: { id: number; email: string; tenant_id: number; role: string }
  resources: { id: number; name: string; owner_id: number; tenant_id: number; is_archived: boolean }
  posts: { id: number; title: string; user_id: number; tenant_id: number; status: string }
}

const tenant = createTenantIsolationPolicy()
const schema = defineRLSSchema<Database>({
  users: {
    policies: [
      ...tenant.policies,
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny('delete', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true
  },
  resources: {
    policies: [
      ...tenant.policies,
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'is_archived' in row &&
        row.is_archived === true && !auth.roles.includes('admin'))
    ],
    defaultDeny: true
  },
  posts: {
    policies: [
      ...tenant.policies,
      allow('create', ({ auth, data }) =>
        typeof data === 'object' && data !== null && 'user_id' in data && data.user_id === auth.userId),
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'user_id' in row && row.user_id === auth.userId),
      allow('update', ({ auth }) => auth.roles.includes('editor')),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})

interface Principal { userId: number; tenantId: number; roles: string[] }

async function postService(db: Kysely<Database>) {
  const orm = await createORM(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  return (principal: Principal) => {
    const { userId, tenantId, roles } = principal
    const context = createRLSContext({ auth: { userId, tenantId, roles, isSystem: false } })
    return {
      list: () => rlsContext.runAsync(context, () => posts.findAll()),
      rename: (id: number, title: string) => rlsContext.runAsync(context, () =>
        posts.update(id, { title })
      )
    }
  }
}
```

### 基于角色的访问控制（RBAC） {#role-based-access-control-rbac}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

interface Database {
  documents: { id: number; author_id: number; status: string }
}

const rbacSchema = defineRLSSchema<Database>({
  documents: {
    policies: [
      // Admins see everything
      allow('all', ctx => ctx.auth.roles.includes('admin')),

      // Editors can read and update
      allow(['read', 'update'], ctx => ctx.auth.roles.includes('editor')),

      // Viewers can only read
      allow('read', ctx => ctx.auth.roles.includes('viewer')),

      // Authors may update or delete their documents
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId),

      // Hide draft documents from viewers
      filter('read', ctx => (ctx.auth.roles.includes('viewer') && !ctx.auth.roles.includes('admin') ? { status: 'published' } : {})),

      // Prevent deletion of published documents
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})
```

### 结合 DAL 模式使用 {#using-with-dal-pattern}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, rlsContext } from '@kysera/rls'

// Create executor with RLS
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getUserPosts = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', userId).selectAll().execute()
)

const getDashboardStats = createQuery(async (ctx: DbContext<Database>, userId: number) => {
  // All queries automatically get RLS filtering
  const posts = await ctx.db.selectFrom('posts').selectAll().execute()
  const resources = await ctx.db.selectFrom('resources').selectAll().execute()

  return {
    totalPosts: posts.length,
    totalResources: resources.length,
    userPosts: posts.filter(p => p.user_id === userId).length
  }
})

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const ctx = createContext(executor)

    // RLS filtering applied automatically
    const posts = await getUserPosts(ctx, 1)
    const stats = await getDashboardStats(ctx, 1)

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const newPost = await txCtx.db
        .insertInto('posts')
        .values({ title: 'New Post', user_id: 1, tenant_id: 'acme' })
        .returningAll()
        .executeTakeFirst()

      // RLS filtering still active
      const allPosts = await getUserPosts(txCtx, 1)
    })
  }
)
```

### 轻量级 CQRS 模式（Repository + DAL） {#cqrs-lite-pattern-repository--dal}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, createContext } from '@kysera/dal'
import { rlsPlugin, rlsContext } from '@kysera/rls'

const orm = await createORM(db, [rlsPlugin({ schema: rlsSchema })])

// DAL for complex reads
const getPostAnalytics = createQuery(async (ctx: DbContext<Database>, postId: number) => {
  const post = await ctx.db
    .selectFrom('posts')
    .where('id', '=', postId)
    .selectAll()
    .executeTakeFirst()

  const comments = await ctx.db
    .selectFrom('comments')
    .where('post_id', '=', postId)
    .selectAll()
    .execute()

  return {
    post,
    commentCount: comments.length,
    authors: [...new Set(comments.map(c => c.author_id))]
  }
})

// Use both patterns in same transaction
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    await orm.transaction(async ctx => {
      // Keep the write in the same transaction as the DAL read.
      const postRepo = orm.createRepository(createPostRepository)
        .withTransaction(ctx.db as import('kysely').Transaction<Database>)
      const post = await postRepo.create({
        title: 'New Post',
        user_id: 1,
        tenant_id: 'acme',
        status: 'draft'
      })

      // DAL for complex reads (same transaction, same RLS context)
      const analytics = await getPostAnalytics(ctx, post.id)

      console.log(`Created post with ${analytics.commentCount} comments`)
    })
  }
)
```
## 从 v0.7 迁移 {#migration-from-v07}

### 破坏性变更：`requireContext` 默认值 {#breaking-change-requirecontext-default}

**变更内容：**
- v0.7.x：`requireContext` 默认为 `false`（宽松模式）
- v0.8.0+：`requireContext` 默认为 `true`（默认安全）

**变更原因：**
此前的默认值允许在没有 RLS 上下文的情况下执行查询，这在多租户应用中可能会导致意外的数据泄漏。新的默认值可确保所有查询都具备正确的上下文。

**迁移策略：**

#### 策略 1：在所有位置添加 RLS 上下文（推荐） {#strategy-1-add-rls-context-everywhere-recommended}

更新您的应用，始终提供 RLS 上下文：

```typescript
// Before v0.8.0 (worked without context)
const posts = await postRepo.findAll()

// After v0.8.0 (requires context)
await rlsContext.runAsync(
  {
    auth: {
      userId: user.id,
      tenantId: user.tenantId,
      roles: user.roles
    },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
  }
)
```

**优点：** 安全性最高，上下文显式明确，可在运行时捕获缺失的上下文
**缺点：** 需要在整个应用中修改代码

#### 策略 2：为后台任务使用系统上下文 {#strategy-2-use-system-context-for-background-jobs}

保留安全默认设置，但为特权操作使用系统上下文：

```typescript
// Plugin config (secure defaults)
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])
const postRepo = orm.createRepository(createPostRepository)

// User requests (require context)
app.get('/api/posts', async (req, res) => {
  await rlsContext.runAsync(userContext, async () => {
    const posts = await postRepo.findAll()
    res.json(posts)
  })
})

// Background jobs (explicit system context)
async function cleanupJob() {
  await rlsContext.runAsync(
    {
      auth: { userId: 'system', roles: [], isSystem: true },
      timestamp: new Date()
    },
    async () => {
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**优点：** 默认安全，特权访问意图明确
**缺点：** 需要使用系统上下文包裹后台任务

#### 策略 3：关闭安全默认行为（不推荐） {#strategy-3-opt-out-of-secure-defaults-not-recommended}

通过显式设置 `requireContext: false` 来恢复旧行为：

```typescript
// ⚠️ Not recommended - only for temporary migration
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,      // Restore old behavior
    allowUnfilteredQueries: true // Allow queries without context
  })
])
```

**优点：** 无需修改代码
**缺点：** 不安全，可能泄漏数据，违背了 RLS 的初衷

**请仅将其作为迁移期间的临时措施，随后切换到策略 1 或策略 2。**

### 破坏性变更：移除 `skipTables` {#breaking-change-skiptables-removed}

**v0.8.0 变更内容：**
- 已移除弃用的 `skipTables` 选项
- 请改用 `excludeTables` 来排除表

**迁移方法：**

<!-- doc-snippet: skip -->
```typescript
// ❌ No longer supported (removed in v0.8.0)
rlsPlugin({
  schema: rlsSchema,
  skipTables: ['migrations', 'audit_logs', 'system_config']
})

// ✅ Use excludeTables instead
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

**迁移检查清单：**

1. 在代码库中搜索 `skipTables`
2. 将所有用法替换为 `excludeTables`
3. 测试被排除的表是否仍能绕过 RLS

### 测试迁移结果 {#testing-your-migration}

升级到 v0.8.0 后，请测试以下场景：

**1. 用户查询需要上下文**
```typescript
// Should throw RLSContextError (if requireContext: true)
try {
  await postRepo.findAll() // ❌ No context
} catch (error) {
  if (error instanceof RLSContextError) {
    console.log('✅ Correctly requires context')
  }
}
```

**2. 系统上下文绕过 RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. 被排除的表绕过 RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. 用户上下文过滤正确**
```typescript
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
    // Should only return posts for tenant 'acme'
    console.log('✅ RLS filtering works', posts.every(p => p.tenant_id === 'acme'))
  }
)
```
## 高级特性 {#advanced-features}

RLS 插件包含面向复杂授权场景的企业级特性。以下小节涵盖主要功能接口；完整的辅助类型和工具集请参见该包的入口导出。

### 上下文解析器 {#context-resolvers}

在策略求值之前预先获取并缓存异步数据（例如组织成员关系），从而保持策略逻辑同步且高效。

```typescript
import {
  createResolverManager,
  createResolver,
  type EnhancedRLSContext
} from '@kysera/rls'

const orgResolver = createResolver({
  name: 'org-memberships',
  resolve: async (ctx) => {
    const memberships = await db
      .selectFrom('organization_members')
      .where('user_id', '=', ctx.auth.userId)
      .select(['organization_id', 'role'])
      .execute()
    return {
      resolvedAt: new Date(),
      organizationIds: memberships.map(m => m.organization_id)
    }
  },
  cacheKey: (ctx) => `rls:org:${ctx.auth.userId}`,
  cacheTtl: 300
})

const manager = createResolverManager({ parallelResolution: true })
manager.register(orgResolver)

// Resolve context before using RLS
const enhancedCtx = await manager.resolve(baseCtx)

await rlsContext.runAsync(enhancedCtx, async () => {
  // Policies can access ctx.auth.resolved.organizationIds synchronously
  const posts = await postRepo.findAll()
})
```

`cacheKey` 可以返回 `undefined` 以针对给定上下文禁用缓存；`cacheTtl` 的单位为秒（默认 300）。

### 字段级访问控制 {#field-level-access-control}

控制对单个列的访问，并支持数据脱敏。

:::caution{title="独立 API"}
字段级访问控制**未接入 `rlsPlugin()`**——查询不会自动对列进行脱敏。请自行创建注册表和处理器，并在查询结果上手动调用 `maskRows()`。
:::

```typescript standalone
import {
  createFieldAccessRegistry,
  createFieldAccessProcessor,
  ownerOnly,
  rolesOnly,
  maskedField,
  rlsContext
} from '@kysera/rls'

const fieldSchema = {
  users: {
    fields: {
      email: ownerOnly('id'),
      salary: rolesOnly(['hr', 'admin']),
      // maskedField takes a masking FUNCTION and a read condition
      ssn: maskedField(
        () => '***-**-****',
        ({ row, auth }) => typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId
      )
    }
  }
}

const registry = createFieldAccessRegistry(fieldSchema)
// Optional second argument: defaultMaskValue used for inaccessible fields (default: null)
const processor = createFieldAccessProcessor(registry)

// Reads the active RLS context — call inside rlsContext.runAsync(...)
const rows = [{ id: 42, email: 'person@example.org', salary: 50000, ssn: 'private' }]
const masked = await rlsContext.runAsync(
  { auth: { userId: 42, roles: ['user'] } },
  () => processor.maskRows('users', rows, { includeMetadata: true })
)
// Each entry is a MaskedRow wrapper:
// { data: { ...row with masking applied }, maskedFields: ['ssn'], omittedFields: [] }
const safeRows = masked.map(m => m.data)
```

字段级配置为 `{ read?, write?, maskedValue?, omitWhenHidden? }`（条件可以是异步的）；表级配置支持使用 `default: 'allow' | 'deny'` 指定未配置字段的默认策略，以及通过 `skipFor` 指定绕过检查的角色。

**处理器方法**（上下文始终来自 AsyncLocalStorage，绝不作为参数传入）：

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>`（或其数组）
- `validateWrite(table, data, existingRow?)` — 如果 `data` 中有任何字段不可写，则抛出 `RLSPolicyViolation`
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — 剔除不可写字段而不抛出异常
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

注册表暴露了 `canReadField(table, field, ctx)` 和 `canWriteField(table, field, ctx)`（两者均为异步方法，接收 `PolicyEvaluationContext` 并返回 `Promise<boolean>`），以及 `getFieldConfig`、`getTableConfig`、`getConfiguredFields` 和 `clear()`。

**预定义模式：**

- `ownerOnly(ownerField = 'id')` - 仅行所有者可读写
- `ownerOrRoles(roles, ownerField = 'id')` - 所有者或所列角色
- `rolesOnly(roles)` - 仅指定角色
- `readOnly(readCondition?)` - 可读（可选条件限制），始终不可写
- `neverAccessible()` - 始终不可读也不可写（字段从结果中省略）
- `maskedField(maskFn, readCondition)` - 除非读取条件通过，否则应用 `maskFn(value)`
- `publicReadRestrictedWrite(writeCondition)` - 任何人均可读取，写入受该条件限制

### 基于关系的访问控制（ReBAC） {#relationship-based-access-control-rebac}

使用 EXISTS 子查询基于关系定义访问权限。

:::caution{title="独立 API"}
ReBAC **未接入 `rlsPlugin()`**——关系策略不会应用于被拦截的查询。请自行创建注册表和转换器，并手动通过 `transform()` 运行查询。
:::

```typescript
import {
  createReBAcRegistry,
  createReBAcTransformer,
  shopOrgMembershipPath,
  allowRelation
} from '@kysera/rls'

const rebacSchema = {
  products: {
    relationships: [
      shopOrgMembershipPath('products', 'shop_id')
    ],
    policies: [
      allowRelation('read', 'products_shop_org_membership', ctx => ({
        user_id: ctx.auth.userId,
        status: 'active'
      }))
    ]
  }
}

const registry = createReBAcRegistry(rebacSchema)
const transformer = createReBAcTransformer(registry) // options?: { dialect?, qualifyColumns?, mainTableAlias? }

// Adds an EXISTS subquery for the relationship check
// (reads the RLS context from AsyncLocalStorage)
const products = await transformer
  .transform(db.selectFrom('products').selectAll(), 'products', 'read')
  .execute()
```

`transform(qb, table, operation = 'read')` 会将所有匹配的关系策略应用到查询构建器上。如需调试或手动拼接 SQL，`generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` 会返回单个策略的 EXISTS 条件对应的原始 `{ sql, params }`。

`allowRelation(operation, relationshipPath, endCondition, options?)` 和 `denyRelation(...)` 接收的终端条件既可以是普通对象，也可以是函数 `(ctx) => Record<string, unknown>`（没有专用的终端条件类型），并可选接收 `{ name?, priority? }`。拒绝策略默认优先级为 100，并生成 `NOT EXISTS`。

### 策略组合 {#policy-composition}

创建可复用的策略模板。

```typescript
import {
  createTenantIsolationPolicy,
  createOwnershipPolicy,
  createSoftDeletePolicy,
  composePolicies
} from '@kysera/rls'

const tenantPolicy = createTenantIsolationPolicy({ tenantColumn: 'tenant_id' })
const ownerPolicy = createOwnershipPolicy({ ownerColumn: 'user_id' })
const softDeletePolicy = createSoftDeletePolicy({ deletedColumn: 'deleted_at' })

const combinedPolicy = composePolicies('post-access', [tenantPolicy, ownerPolicy, softDeletePolicy])

const schema = defineRLSSchema({
  posts: {
    policies: combinedPolicy.policies,
    defaultDeny: true
  }
})
```

**预置模板**（每个模板返回一个 `ReusablePolicy`，其 `policies` 数组可直接接入 schema）：

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — 按 `tenantColumn`（默认 `'tenant_id'`）过滤读取；当 `validateOnMutation: true`（默认）时，还会校验创建操作是否设置了调用方的租户，且更新操作不会更改该租户
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — 当行的 `ownerColumn`（默认 `'owner_id'`）与调用方匹配时，允许执行 `ownerOperations`（默认 `['read', 'update', 'delete']`）；`canDelete: false`（默认 `true`）会添加一条显式的删除拒绝策略
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — 当 `filterOnRead: true`（默认）时，过滤读取结果为 `deletedColumn`（默认 `'deleted_at'`）为 null 的行；`preventHardDelete: true`（默认）会拒绝删除操作
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — 允许对 `publicStatuses` 进行公开读取，并拒绝在 `statusColumn`（默认 `'status'`）上针对 `editableStatuses`/`deletableStatuses` 之外状态的更新/删除操作
- `createAdminPolicy(roles: string[])` — 允许给定角色执行所有操作

**构建自定义模板：**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — 将原始策略定义封装为具名的 `ReusablePolicy`
- `defineFilterPolicy(name, filterFn, options?)`、`defineAllowPolicy(name, operation, condition, options?)`、`defineDenyPolicy(name, operation, condition?, options?)`、`defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — 在一次调用中定义多种策略类型；`allow`/`deny` 接收按操作键控的条件映射，`validate` 接收 `{ create?, update? }`

**组合与适配：**

- `composePolicies(name: string, policies: ReusablePolicy[])` — 将多个模板的策略按新名称拼接在一起
- `extendPolicy(base, additional: PolicyDefinition[])` — 向模板追加策略
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — 按 `name` 替换模板中的策略

### 审计日志 {#audit-trail}

记录所有策略决策，支持缓冲与采样。

```typescript standalone
import {
  createAuditLogger,
  ConsoleAuditAdapter
} from '@kysera/rls'

const auditLogger = createAuditLogger({
  adapter: new ConsoleAuditAdapter({ format: 'json' }),
  bufferSize: 100,
  flushInterval: 5000,
  defaults: {
    logAllowed: false,
    logDenied: true
  },
  tables: {
    sensitive_data: { logAllowed: true }
  }
})

await auditLogger.logAllow('read', 'posts', 'ownership-allow')
await auditLogger.logDeny('delete', 'posts', 'status-check', {
  reason: 'Cannot delete published posts'
})
```

### 策略测试 {#policy-testing}

无需数据库即可对策略进行单元测试。

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  createTestRow,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

it('should allow owner to update', async () => {
  const result = await tester.evaluate('posts', 'update', {
    auth: createTestAuthContext({ userId: 'user-1', roles: ['user'] }),
    row: createTestRow({ author_id: 'user-1' })
  })

  policyAssertions.assertAllowed(result)
})

it('should apply tenant filter', () => {
  const filters = tester.getFilters('posts', 'read', {
    auth: createTestAuthContext({ userId: 'user-1', tenantId: 'tenant-1' })
  })

  policyAssertions.assertFiltersInclude(filters, { tenant_id: 'tenant-1' })
})
```

### 条件化策略激活 {#conditional-policy-activation}

为策略附加激活条件，以实现基于环境、特性开关或时间窗口的行为控制。

```typescript standalone
import {
  allow, deny, filter, defineRLSSchema,
  whenEnvironment,
  whenFeature,
  whenTimeRange,
  whenCondition
} from '@kysera/rls'

const schema = defineRLSSchema({
  posts: {
    policies: [
      // Only in these environments (takes an ARRAY of environment names)
      whenEnvironment(['production'], () =>
        filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
      ),

      // Feature flag controlled (features can be a Set, array, or object map)
      whenFeature('strict-rls', () =>
        deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
      ),

      // Time window: start hour inclusive, end hour exclusive;
      // supports overnight ranges (e.g. 22 → 6)
      whenTimeRange(9, 18, () =>
        allow('create', ctx => ctx.auth.roles.includes('user'))
      ),

      // Arbitrary activation condition
      whenCondition(ctx => ctx.meta?.['betaUser'] === true, () =>
        allow('read', () => true)
      )
    ]
  }
})
```

每个辅助函数都会包装 `policyFn` 返回的策略并设置其 `activationCondition`——与构建器通过 `options.condition` 直接接收的字段相同：

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

激活条件接收一个 `PolicyActivationContext`，这是一个独立类型（它**不**继承自 `PolicyEvaluationContext`）：

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` 会在执行策略时的每次策略解析调用中对激活条件求值。对于该次调用，条件返回 `false` 的策略将被视为**不存在**：在 `defaultDeny` 模式下，不存在的 `allow` 策略仍会触发拒绝，而不存在的 `deny`/`filter`/`validate` 策略则简单地不施加限制。

激活上下文在每次调用时从以下来源组装：

- `environment` — 插件的 `activation.environment` 选项，未设置时回退到 `NODE_ENV` 环境变量
- `features` — 插件的 `activation.features` 选项（特性开关没有环境变量回退）
- `timestamp` — 查询/变更执行时的当前时间（因此 `whenTimeRange` 限制会跟随系统时钟，而非上下文创建时间）
- `auth` / `meta` — 当前生效的 RLS 上下文；`meta` 会将插件静态的 `activation.meta` 与上下文按请求的 `meta` 合并（发生冲突时以上下文为准）

```typescript
const orm = await createORM(db, [
  rlsPlugin({
    schema,
    activation: {
      environment: config.env,          // default: NODE_ENV
      features: { 'strict-rls': true }, // Set, array, or object map
      meta: { region: 'eu' }
    }
  })
])
```

:::info{title="仅限同步，出错时默认激活"}
激活条件必须是**同步的**——它们在查询转换阶段运行。异步条件会在插件初始化时被拒绝并抛出 `RLSSchemaError`（如果非 `async` 函数返回了 Promise，则会在首次使用时报错）。**抛出异常**的条件会采用故障安全关闭（fail-closed）机制：该策略将被视为**处于激活状态**——即最严格的解释，确保损坏的条件门控绝不会静默放宽访问权限——并通过插件日志记录器记录该错误。请在定义策略之前预先解析异步输入（如开关服务、配置存储），并通过闭包捕获结果。
:::

### 数据库原生 RLS（`@kysera/rls/native`） {#database-native-rls-kyserarlsnative}

`@kysera/rls/native` 子路径可根据同一个 schema 生成 PostgreSQL 原生 RLS，从而即使连接绕过了执行器，数据库也能强制执行隔离：

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` 会生成 `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` 以及 `CREATE POLICY` 语句；`generateDropStatements(schema, options?)` 会生成对应的清理语句。只有包含 `using` / `withCheck` SQL 的 `allow`/`deny` 策略才会被转换（`deny` 会转为 `AS RESTRICTIVE`，`role` 会转为 `TO` 子句）——`filter`/`validate` 策略仍保留在应用层。选项：`{ force?, schemaName?, policyPrefix? }`。
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` 将生成器封装为完整的 up/down 迁移脚本。
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — 通过 `set_config(..., true)`（事务作用域）设置 `app.user_id`、`app.tenant_id`、`app.roles`、`app.permissions` 和 `app.is_system`，以便原生策略通过 `current_setting()` 读取它们。
- `clearPostgresContext(db)` — 重置上述设置。

```typescript standalone
import type { Kysely } from 'kysely'
import { defineRLSSchema } from '@kysera/rls'
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  posts: { id: number; tenant_id: string; title: string }
}

// The built-in tenant helper expects a UUID. Set role to your application role.
const nativeSchema = defineRLSSchema<Database>({
  posts: {
    policies: [{
      type: 'allow',
      operation: 'read',
      condition: '',
      role: 'app_reader',
      using: 'tenant_id = rls_current_tenant_id()'
    }]
  }
})
const generator = new PostgresRLSGenerator()
const statements = [
  generator.generateContextFunctions(),
  ...generator.generateStatements(nativeSchema, { schemaName: 'public' })
]

// After installing the policies, set context on the transaction that reads the rows.
function readPosts(db: Kysely<Database>, userId: number, tenantId: string) {
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, { userId, tenantId })
    return trx.selectFrom('posts').selectAll().execute()
  })
}
```

## 另请参阅 {#see-also}

- [插件概览](/zh/docs/plugins/overview)
- [插件编写指南](/zh/docs/plugins/authoring-guide)
- [@kysera/rls API 参考](/zh/docs/api/rls)
- [@kysera/executor API 参考](/zh/docs/api/executor)
- [@kysera/dal API 参考](/zh/docs/api/dal)
- [Repository 与 DAL 对比指南](/zh/docs/guides/dal-vs-repository)
