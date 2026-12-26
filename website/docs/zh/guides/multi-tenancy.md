---
title: "使用 RLS 实现多租户"
description: "使用 RLS 插件实现租户隔离、按 Schema 隔离的租户作用域以及原生 PostgreSQL RLS"
slug: "/zh/docs/guides/multi-tenancy"
locale: "zh"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# 使用 RLS 实现多租户 {#multi-tenancy-with-rls}

本指南将带你使用 Kysera 构建多租户应用：选择隔离架构、通过 `@kysera/rls` 强制执行行级隔离、通过 `@kysera/executor` 按 Schema 划分作用域，以及按需生成原生 PostgreSQL RLS 策略。

## 选择隔离架构 {#choosing-an-architecture}

**行级隔离（Row-based isolation）**——所有租户共享同一批数据表；归属于租户的每一行都包含一个 `tenant_id` 列，[RLS 插件](/zh/docs/plugins/rls)会自动向查询中注入 `WHERE tenant_id = ...`。只需一个 Schema、一条迁移路径和一个连接池。对于拥有大量小型租户的 SaaS 应用而言，这是最合适的默认方案。

**每租户独立 Schema（Schema-per-tenant）**——每个租户拥有各自独立的 PostgreSQL Schema（内部表结构相同）；查询通过 `executor.withSchema('tenant_x')` 限定作用域。它提供更强的物理隔离，且便于按租户导出或删除数据，但代价是需要为每个租户单独执行一次迁移。当租户数量较少、体量较大，或隔离合规要求必须使用独立命名空间时，可选择此方案。

这两种方案也可以组合使用：你可以在若干个共享 Schema 内部再实施行级隔离。

## 端到端行级隔离 {#row-based-isolation-end-to-end}

以下示例均使用该 Schema：

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. 定义策略 {#1-define-policies}

`defineRLSSchema` 会校验并返回一个按表划分的策略映射表。策略通过以下构建函数创建：

- `filter(operation, condition, options?)`——添加 WHERE 条件；`operation` 可为 `'read'` 或 `'all'`。该条件函数**必须是同步的**，并返回一个列名/值键值对的对象。
- `allow(operation | operations[], condition, options?)`——当条件为真时授予访问权限（对于 update/delete 操作，会针对受影响的行进行求值）。
- `deny(operation, condition?, options?)`——当条件为真时阻止访问；会在 allow 之前执行（默认优先级为 100）。若未提供条件，则始终拒绝。
- `validate('create' | 'update' | 'all', condition, options?)`——在执行前校验变更数据。

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Repository 变更操作默认启用 `defaultDeny: true`。校验器（validator）可以拒绝写入，但仍需存在匹配的 `allow` 策略才能放行。缺失 `tenantId` 绝不能移除租户过滤条件。上述空数组将不会匹配任何行。

### 2. 创建 Executor {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

实用的 `rlsPlugin` 选项（除 `schema` 外均为可选）：`tables` / `excludeTables` 用于限定插件生效的表范围；`bypassRoles` 用于指定在**所有**表上跳过 RLS 的角色；`auditDecisions: true` 用于记录每次策略决策日志；`onViolation` 用于指定违规回调；`primaryKeyColumn`（默认为 `'id'`）用于变更守卫执行行查找时使用的主键列。

### 3. 建立请求级上下文 {#3-establish-request-scoped-context}

插件会从基于 `AsyncLocalStorage` 的上下文中读取租户身份。使用 `rlsContext.run` / `rlsContext.runAsync` 包裹每个请求，这样处理函数内部的每一条查询——无论是通过 Repository、DAL 还是直接通过 executor 发起——都会自动进行过滤，无需四处传递租户 ID：

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` 会校验 `userId` 是否存在以及 `roles` 是否为数组。该认证对象还支持 `organizationIds`、`permissions`、`attributes` 和 `isSystem` 字段。

### 4. 各层级的执行边界（0.9） {#4-what-is-enforced-where-09}

从 v0.9 起，过滤策略在 **SQL 层面对 UPDATE、DELETE 以及 SELECT 同样生效**——无论通过何种路径（Repository、DAL 或原始 executor）发起变更，都无法触及调用方过滤范围之外的行，因为相同的谓词会被追加到语句的 WHERE 子句中。

INSERT 语句没有可收窄范围的 WHERE 子句，因此值级别检查（`validate` 和 `allow` 策略）会在 Repository 方法包装器中执行（即通过 `createORM` 创建的 Repository 上的 `create` / `update` / `delete`）。如果你直接通过 DAL 或 executor 插入数据，请将创建操作路由到 Repository，或者以[原生 PostgreSQL RLS](#native-postgresql-rls) 作为兜底，以确保持续的值级校验。

被该插件扩展的 Repository 还会获得两个辅助方法：

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. 系统任务 {#5-system-jobs}

两种不同的场景：

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` 会绕过所有策略；与使用原始连接的逃生通道不同，它绑定于上下文并且会在审计日志中留下记录。

### 6. 无需数据库测试策略 {#6-test-policies-without-a-database}

测试工具从 `@kysera/rls` 主入口导出：

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` 还提供 `testPolicy(table, policyName, context)`、`listPolicies(table)` 和 `getTables()` 方法。

## 每租户独立 Schema {#schema-per-tenant}

对于基于 Schema 的隔离，可使用 `withSchema` 限定查询作用域（返回的实例仍保留完整的插件拦截能力），并使用 `@kysera/executor` 内置的 `schemaPlugin` 集中校验和设置默认 Schema：

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

注意事项：

- `schemaPlugin` 运行在 CONTEXT 层级（优先级 1100，在安全插件之前执行），同时支持通过 `resolveSchema(context)` 函数进行动态路由，以及在初始化时检查异步 `validateSchema` 钩子。其他插件可以通过 `getResolvedSchema(context)` 读取解析结果。
- 每个 executor 都会将 `withSchema` 代理缓存在一个上限为 **100 个 Schema** 的 LRU 缓存中；超出上限时，最近最少使用的代理会在需要时按需重建。因此按请求调用 `withSchema` 的开销极低。
- 数据库迁移必须为每个租户 Schema 分别执行一次——请在你的部署流水线中为此预留处理时间。

## 原生 PostgreSQL RLS {#native-postgresql-rls}

为了在 PostgreSQL 上实现纵深防御，你可以在数据库层面直接强制执行策略，这样即使是绕过应用的连接（psql、BI 工具）也会受到约束。`@kysera/rls/native` 子路径可以根据同一份 Schema 对象生成相应的 DDL。

原生 DDL 生成仅涵盖在 `using` / `withCheck` 中携带原始 SQL 的 `allow` / `deny` 策略——这些字段存在于纯策略对象字面量中（构建函数不会设置它们）。`filter` 和 `validate` 策略仅作用于 ORM 层，在生成时会被跳过：

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

在运行时，将应用上下文同步到 PostgreSQL 会话设置中。`syncContextToPostgres` 使用 `set_config(..., true)`，它是**事务级作用域**的——请务必在执行受保护查询的事务内部调用它。PostgreSQL 会在事务提交或回滚时清除这些局部设置。

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## 常见陷阱 {#pitfalls}

:::warning

- **切勿在面向租户的代码中使用 `getRawDb`。** 它会返回未经包装的 Kysely 实例，从而绕过包括 RLS 在内的*所有*插件。该方法仅供插件内部使用。如果你需要跳过某一个插件的行为（例如包含已软删除的行），请使用 `withPluginMetadata(executor, {...})`——它会保留其他所有插件的激活状态。
- **`withPluginMetadata` 无法禁用 RLS。** 任何调用方都可以在未认证的情况下访问元数据通道，因此 `@kysera/rls` 有意忽略了它。官方允许的绕过方式均绑定于上下文且可审计：`ctx.auth.isSystem`、插件级的 `bypassRoles`、表级的 `skipFor` 或 `repo.withoutRLS()`。
- **`requireContext` 默认为 `true`。** 在没有上下文的情况下执行查询会抛出 `RLSContextError`——这是安全的默认行为；不要为了消除后台任务中的报错而将其关闭，而应为任务提供系统上下文。如果你确实设置了 `requireContext: false` 且保持 `allowUnfilteredQueries: false`，那么无上下文的 SELECT/UPDATE/DELETE 语句将会附加一个永假谓词，从而匹配零行。
- **过滤条件必须是同步的。** 请在构建上下文*之前*完成所有异步数据获取（例如查询租户信息），然后在过滤函数内部从 `ctx.auth` 中读取。

:::

## 相关阅读 {#related}

- [RLS 插件](/zh/docs/plugins/rls) — 完整插件文档
- [@kysera/rls API 参考](/zh/docs/api/rls)
- [多租户 SaaS 示例](/zh/docs/examples/multi-tenant-saas)
- [多数据库配置](/zh/docs/guides/multi-database)
