---
title: "插件概览"
description: "Kysera 插件系统概览"
slug: "/zh/docs/plugins/overview"
locale: "zh"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# 插件系统 {#plugin-system}

Kysera 的插件系统允许你在不修改核心代码的情况下扩展 Repository 功能。所有插件都通过 **@kysera/executor** 的统一执行层（Unified Execution Layer）运行，从而在 Repository 和 DAL 两种模式中提供一致的行为。

## 可用插件 {#available-plugins}

| 插件 | 包名 | 描述 |
| ---------------------------------------- | --------------------- | ---------------------------------------- |
| [软删除](/zh/docs/plugins/soft-delete) | `@kysera/soft-delete` | 标记记录为已删除而不实际移除 |
| [审计](/zh/docs/plugins/audit) | `@kysera/audit` | 记录所有数据库变更的历史轨迹 |
| [时间戳](/zh/docs/plugins/timestamps) | `@kysera/timestamps` | 自动维护 created_at/updated_at |
| [RLS](/zh/docs/plugins/rls) | `@kysera/rls` | 面向多租户应用的行级安全性 |

## 使用插件 {#using-plugins}

### Repository 模式基础配置 {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### DAL 模式基础配置 {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## 插件架构 {#plugin-architecture}

Kysera 的插件系统构建在 **@kysera/executor** 之上，后者为 Repository 和 DAL 模式提供统一执行层。插件会经过校验，按依赖关系和优先级排序，并可通过多种方式扩展功能：

### 1. 查询拦截 {#1-query-interception}

在执行前修改查询构建器。同时适用于 **Repository 和 DAL 两种模式**：

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**被拦截的操作：**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'`（MySQL REPLACE）
- `mergeInto` → `'merge'`（SQL MERGE，Kysely 0.28+）

### 2. Repository 扩展（仅限 Repository 模式） {#2-repository-extension-repository-only}

向 Repository 添加新方法：

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### 插件生命周期 {#plugin-lifecycle}

插件会经历由 executor 管理的完整生命周期：

1. **校验（Validation）**：检查插件的依赖项、冲突以及循环引用
2. **排序（Ordering）**：通过结合优先级的拓扑排序确定插件执行顺序
3. **初始化（Initialization）**：按顺序为每个插件调用 `onInit()`
4. **执行（Execution）**：应用查询拦截和 Repository 扩展
5. **清理（Cleanup）**：在 executor 销毁时调用 `onDestroy()`（如果已实现）

### 工作原理 {#how-it-works}

1. **createORM** 或 **createExecutor** 校验并初始化插件
2. **Executor** 使用 Proxy 包装 Kysely，以拦截查询构建方法
3. **查询拦截**作用于：`selectFrom`、`insertInto`、`updateTable`、`deleteFrom`、`replaceInto`、`mergeInto`
4. **Repository 扩展**通过 `extendRepository()` 添加方法
5. **事务包装**确保事务中依然保留插件行为
6. **清理**在 executor 销毁时通过 `onDestroy()` 完成

**被拦截的方法：**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## 插件接口 {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="带别名的表"}
在 `interceptQuery` 中添加列条件时，请使用 `context.alias ?? context.table` 进行限定——一旦表设置了别名，SQL 中就只会以该别名作为关联名称暴露。
:::

## 插件顺序 {#plugin-order}

插件顺序由 `resolvePluginOrder` 算法决定：

1. **拓扑排序**：具有依赖关系的插件**必须**在其依赖项之后运行
2. **优先级**：在同一层级内，`priority` 越高的插件越先运行（默认值为 0）
3. **平局决胜**：按插件名称的字母顺序排序以保证稳定性

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="优先级指南"}

- **1100**：上下文插件（Schema 路由、请求作用域）——在安全插件之前运行，以便安全插件能够读取已解析的上下文；`@kysera/executor` 内置的 `schemaPlugin` 即在此优先级运行
- **1000**：安全插件（RLS）——必须在其他任何插件之前强制执行访问策略
- **500**：过滤插件（软删除）——在安全检查之后过滤记录
- **100**：转换插件（时间戳）——修改数据
- **50**：审计插件——在所有转换完成后捕获最终状态
- **0**：默认优先级
- **-100**：调试插件——日志记录、性能分析（最后运行）

这些优先级层级以 `PLUGIN_PRIORITIES`（`CONTEXT`、`SECURITY`、`FILTER`、`TRANSFORM`、`AUDIT`、`DEFAULT`、`DEBUG`）的形式从 `@kysera/core` 导出。
:::

## 插件校验 {#plugin-validation}

**@kysera/executor** 包会在初始化期间对插件进行校验，以确保正确性：

**校验检查项：**

- ✅ 无重复的插件名称
- ✅ 所有依赖项均已提供
- ✅ 无循环依赖（通过 DFS 检测）
- ✅ 无相互冲突的插件

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**校验会自动在以下时机触发：**

- 调用 `createORM(db, plugins)` 时（通过 `createExecutor`）
- 直接调用 `createExecutor(db, plugins)` 时

如果插件的 `onInit()` 在创建 executor 期间抛出异常，该失败会以类型为 `'INITIALIZATION_FAILED'` 的 `PluginValidationError` 形式抛出。

## 创建自定义插件 {#creating-custom-plugins}

有关创建自定义插件的详细说明，请参阅[插件开发指南](/zh/docs/plugins/authoring-guide)。

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
