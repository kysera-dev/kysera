---
title: "@kysera/executor"
description: "统一执行层 API 参考"
slug: "/zh/docs/api/executor"
locale: "zh"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Kysera 统一执行层——支持插件的 Kysely 包装器，使插件能够无缝适配 Repository 和 DAL 模式。

## 安装 {#installation}

```bash
npm install @kysera/executor kysely
```

## 概述 {#overview}

**依赖：** 无（peer 依赖：`kysely >=0.29.0`）

`@kysera/executor` 提供了一个统一的插件系统，能够无缝适配 Repository 和 DAL 模式。它为 Kysely 实例包装了插件拦截能力，同时保持完整的类型安全性，并在未启用插件时实现零开销。

## 核心特性 {#key-features}

- **统一插件系统** - 一套插件架构同时支持 Repository 和 DAL
- **零开销** - 未注册拦截器插件时不会产生任何性能损耗
- **类型安全** - 完整保留 Kysely 类型的 TypeScript 支持
- **事务支持** - 插件会自动在事务中传播
- **插件校验** - 检测冲突、缺失依赖和循环依赖
- **跨运行时** - 支持 Node.js、Bun 和 Deno

## 快速开始 {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**拦截的方法：**

executor 会拦截以下 Kysely 方法以应用插件：

- `selectFrom(table)` - SELECT 查询
- `insertInto(table)` - INSERT 查询
- `updateTable(table)` - UPDATE 查询
- `deleteFrom(table)` - DELETE 查询
- `replaceInto(table)` - MySQL REPLACE 查询
- `mergeInto(table)` - SQL MERGE 查询（Kysely 0.28+）

**表引用形式：**

Kysely 接受的所有字符串形式都能被正确解析——插件始终会收到*基础*表名以确保允许列表继续匹配，同时还会收到别名以进行正确的列限定：

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`，`context.alias = 'u'`
- `'auth.users as u'` → 额外提供 `context.schema = 'auth'`
- `['users as u', 'posts']`（交叉连接）→ 插件会针对每一项分别运行一次
- 子查询 / 动态构建器参数会直接透传而不进行拦截

添加列条件的插件必须使用 `context.alias ?? context.table` 进行限定（一旦表设置了别名，SQL 只会将别名暴露为相关名称）。原始表达式可通过 `context.tableExpression` 获取，同时还导出了 `parseTableReference(expression)` 供自定义工具使用。

**派生实例（Kysely 0.29 覆盖范围）：**

返回派生实例的 Kysely API 会被重新包装，因此插件拦截绝不会静默丢失：

- `withSchema()` — 携带 schema 上下文重新代理（LRU 缓存）
- `with()` / `withRecursive()` — CTE 回调会收到支持插件的 creator；Kysely 0.29 的直接表达式形式（`with(name, query)`）会直接透传
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — 重新代理
- `withPlugin()` / `withoutPlugins()` 会保留 Kysera 拦截器。`withoutPlugins()` 会移除 Kysely 插件，包括由 `withSchema()` 设置的 schema。在执行特定 schema 的查询之前请重新应用该作用域。
- `transaction()` — 完整的构建器接口，包括 `setIsolationLevel()` 和 `setAccessMode()`；回调会收到支持插件的事务实例
- `startTransaction()` — 受控事务支持插件，包括由 `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()` 命令返回的事务
- `connection()` — 回调会收到支持插件的单连接实例

所有其他 Kysely 方法均原样透传（原生 `#private` getter 如 `db.schema`、`db.fn`、`db.dynamic` 可通过代理正常工作）。

## 核心函数 {#core-functions}

### createExecutor {#createexecutor}

创建一个支持异步插件初始化的插件感知 executor。

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**参数：**

- `db` - Kysely 数据库实例
- `plugins` - 要应用的插件数组（默认：`[]`）
- `config.enabled` - 在运行时启用/禁用插件拦截（默认：`true`）

**返回值：** `KyseraExecutor<DB>` - 支持插件的 Kysely 包装器

**示例：**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**插件初始化：**

插件会经历以下过程：

1. 校验是否存在冲突和依赖问题
2. 按优先级和依赖关系排序（拓扑排序）
3. 通过 `onInit` 生命周期钩子进行初始化（异步）
4. 缓存以实现高效拦截

**性能：**

- **无插件 / 无拦截器：** 返回一个轻量级 Proxy，仅添加 `__kysera*` 标记属性并完全跳过查询拦截（接近零开销）。派生实例 API（`transaction()`、`connection()`、`withSchema()`、`with()`）仍会返回重新包装的实例，以保留标记和插件
- **包含拦截器：** 使用带方法缓存的优化 Proxy

### destroyExecutor {#destroyexecutor}

销毁 executor 并为所有插件调用清理钩子。

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**参数：**

- `executor` - 要销毁的 KyseraExecutor 实例

**返回值：** `Promise<void>` - 在所有插件的 `onDestroy` 钩子完成后 resolve

**示例：**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**使用场景：**

- 应用关闭 - 清理插件资源（连接、定时器等）
- 测试 - 确保测试之间状态干净
- 热重载 - 在创建新 executor 之前销毁旧的 executor
- 资源管理 - 显式释放插件资源

**行为：**

- 按逆序为每个插件调用 `onDestroy()` 钩子（依赖项最后销毁）
- 忽略没有 `onDestroy` 钩子的插件
- `onDestroy` 钩子中的错误会被收集——每个钩子仍会继续执行，最后统一抛出一个聚合错误
- 多次调用会再次触发 `onDestroy` 钩子——请确保仅调用一次

### createExecutorSync {#createexecutorsync}

`createExecutor` 的同步版本，跳过异步插件初始化。

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**参数：**

- `db` - Kysely 数据库实例
- `plugins` - 要应用的插件数组（默认：`[]`）
- `config.enabled` - 启用/禁用插件拦截（默认：`true`）

**返回值：** `KyseraExecutor<DB>` - 支持插件的 Kysely 包装器

**示例：**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**使用场景：**

- 没有 `onInit` 钩子的插件
- 对初始化性能要求极高的路径
- 不需要初始化的测试场景

**限制：**

- 不会调用 `plugin.onInit()` 钩子
- 需要异步初始化的插件将无法正常工作

### isKyseraExecutor {#iskyseraexecutor}

用于检查值是否为 `KyseraExecutor` 的类型守卫。

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**参数：**

- `value` - 要检查的 Kysely 或 KyseraExecutor 实例

**返回值：** 如果值是 KyseraExecutor 则返回 `true`，否则返回 `false`

**示例：**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

从 KyseraExecutor 获取插件列表。

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**参数：**

- `executor` - KyseraExecutor 实例

**返回值：** 按执行顺序排列的插件数组

**示例：**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

从 executor 获取原始 Kysely 实例，绕过插件拦截器。

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**参数：**

- `executor` - Kysely 或 KyseraExecutor 实例

**返回值：** 不带插件拦截的原始 Kysely 实例

**示例：**

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**使用场景：**

- 不应触发拦截器的插件内部查询
- 避免双重过滤（例如，软删除插件检查自身的记录）
- 需要完整数据库访问权限的管理操作
- 必须避免插件开销的性能关键型查询

**安全性：**

请谨慎使用——绕过插件可能会暴露已删除的记录、违反 RLS 策略等。
**当你只需要选择性退出某一个插件的行为时，优先使用 `withPluginMetadata`**——`getRawDb` 会一次性禁用所有插件。

### withPluginMetadata {#withpluginmetadata}

派生一个以给定元数据作为插件上下文初始值的 executor——这是 `getRawDb` 的安全、作用域受限的替代方案。

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**参数：**

- `executor` - Kysely 或 KyseraExecutor 实例（如果不是 KyseraExecutor 则原样返回）
- `metadata` - 合并到每个 `QueryBuilderContext.metadata` 中的基础元数据

**示例：**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**使用场景：**

- 必须仅跳过该插件自身谓词的插件内部查询（软删除插件的 `findAllWithDeleted`/`restore`/`hardDelete` 正是使用了此机制）
- 传递插件从 `context.metadata` 中读取的按次调用*行为*标志

:::danger{title="插件作者的安全契约"}
任何持有该 executor 的调用方都可以访问此通道，**无需任何身份验证上下文**。插件可以在此处响应行为类选择性退出（如软删除行的可见性、日志详略程度），但**绝不能**响应安全绕过。`@kysera/rls` 刻意完全忽略此通道——其唯一的绕过方式是绑定上下文且可审计的（`ctx.auth.isSystem`、`bypassRoles`、`repo.withoutRLS()`）。
:::

### wrapTransaction {#wraptransaction}

使用 executor 中的插件包装一个事务。

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**参数：**

- `trx` - Kysely 事务实例
- `plugins` - 要应用的插件数组

**返回值：** `KyseraTransaction<DB>` - 支持插件的事务

**示例：**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**注意：** 通常不需要手动调用——`executor.transaction()` 会自动包装事务。

### applyPlugins {#applyplugins}

手动将插件应用到查询构建器。

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**参数：**

- `qb` - 查询构建器实例
- `plugins` - 要应用的插件数组
- `context` - 查询上下文（operation、table、metadata）

**返回值：** 修改后的查询构建器

**示例：**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**使用场景：**

- 自动拦截无法生效的动态查询构建
- 自定义查询构建器模式
- 隔离测试插件行为

### validatePlugins {#validateplugins}

校验插件是否存在冲突、缺失依赖和循环依赖。

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**参数：**

- `plugins` - 要校验的插件数组

**抛出：** 如果校验失败则抛出 `PluginValidationError`

**示例：**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**校验检查项：**

1. **重复名称** - 每个插件必须具有唯一名称
2. **缺失依赖** - 所有依赖项都必须已注册
3. **冲突** - 相互冲突的插件不能同时加载
4. **循环依赖** - 依赖图必须是无环的

**错误类型：**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

使用带优先级的拓扑排序解析插件执行顺序。

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**参数：**

- `plugins` - 要排序的插件数组

**返回值：** 按执行顺序排列的插件数组

**示例：**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**排序算法：**

1. **拓扑排序** - 有依赖的插件在其依赖项之后运行
2. **优先级** - 在同一层级内，优先级更高的先运行（默认：`0`）
3. **平局决胜** - 按名称字母顺序排序以确保稳定性

**优先级指南：**

- **1100**：Schema/上下文插件 - 在其他任何插件运行前建立上下文
- **1000**：安全插件（RLS）- 必须在其他插件看到数据之前进行过滤
- **500**：过滤插件（软删除）- 行可见性控制
- **100**：转换插件（时间戳）- 修改值
- **50**：审计插件 - 捕获最终状态
- **0**：标准插件（默认）

### parseTableReference {#parsetablereference}

以与 Kysely 完全相同的方式解析表表达式字符串。对于需要从表达式中解析基础表名的自定义插件和工具非常有用。

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**示例：**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

遵循 Kysely 自身的语法（`parseAliasedTable`），别名分隔符是字面**小写**字符串 `' as '`——`'users AS u'` 不会被拆分——而 schema 分隔符是 `.`。
## 类型 {#types}

### Plugin {#plugin}

用于扩展 Kysera 功能的插件接口。

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**interceptQuery 中的错误包装：**

如果插件的 `interceptQuery` 抛出错误，executor 会将其包装在带有上下文信息的通用 `Error` 中；原始错误会保留在 `error.cause` 中：

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

这既适用于自动拦截（通过 Proxy），也适用于手动调用 `applyPlugins()`。由于存在这种包装，针对插件自身错误类的 `instanceof` 检查必须在 `error.cause` 上进行，而不能在捕获到的错误本身上进行。（从 `onInit` 抛出的错误会以不同的方式包装——包装为类型为 `INITIALIZATION_FAILED` 的 `PluginValidationError`。）

**插件钩子：**

| 钩子               | 调用时机                                     | 使用场景                           |
| ------------------ | -------------------------------------------- | ---------------------------------- |
| `onInit`           | 在 `createExecutor` 期间调用一次             | 初始化设置、验证、Schema 检查      |
| `onDestroy`        | 在清理期间（手动或关闭时）                   | 关闭连接、释放资源                 |
| `interceptQuery`   | 在查询执行前                                 | 添加 WHERE 子句、修改查询          |
| `extendRepository` | 创建 Repository 时（仅 Repository 模式）     | 添加自定义方法                     |

**示例：**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

传递给 `interceptQuery` 钩子的上下文。

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Schema 上下文：**

当使用 `executor.withSchema()` 时，`schema` 属性包含当前的 Schema 名称。这使插件能够根据 Schema 上下文调整其行为：

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**示例：**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Metadata 用法：**

`metadata` 对象有两个用途：插件可以写入值以供链中的其他插件读取，应用代码也可以通过 `withPluginMetadata(executor, {...})` 注入值以选择退出特定插件的行为（例如为软删除设置 `{ includeDeleted: true }`）。

:::note{title="安全契约"}
任何持有 executor 的调用方都可以访问 metadata 通道，且无需任何身份验证上下文。插件可以响应其中的*行为性*选择退出（行可见性、详细程度等），但绝不能响应安全绕过——`@kysera/rls` 会刻意完全忽略此通道。
:::

插件可以使用 `context.metadata` 进行通信：

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

具有插件感知能力的 Kysely 包装类型。

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**属性：**

- `__kysera` - 类型标记（始终为 `true`）
- `__plugins` - 按执行顺序排列的已注册插件
- `__rawDb` - 绕过拦截器的原始 Kysely 实例
- `__schema` - 当前 Schema 上下文（使用 `withSchema()` 时）

**示例：**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

具有插件感知能力的 Transaction 包装类型。

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

从 `KyseraExecutor` 创建的事务会自动继承插件：

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

用于创建 executor 的配置。

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**示例：**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

当插件验证失败时抛出的错误。

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**示例：**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

可由插件扩展的类 Repository 对象的基础接口。

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

该接口表示类 Repository 对象为了能被插件扩展而必须满足的最小契约。它旨在同时兼容 `@kysera/repository` 模式和自定义 Repository 实现。

### isRepositoryLike {#isrepositorylike}

用于检查对象是否为类 Repository 对象的类型守卫。

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**参数：**

- `obj` - 要检查的对象

**返回值：** 如果对象是类 Repository 对象则返回 `true`，否则返回 `false`

**示例：**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## 拦截的方法 {#intercepted-methods}

executor 会拦截以下 Kysely 方法以应用插件：

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

方法到操作的映射在内部处理：

| 方法             | 操作        |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**方法拦截：**

| Kysely 方法          | 操作类型   | 是否应用插件                     |
| -------------------- | ---------- | -------------------------------- |
| `selectFrom(table)`  | `'select'` | ✅ 是                            |
| `insertInto(table)`  | `'insert'` | ✅ 是                            |
| `updateTable(table)` | `'update'` | ✅ 是                            |
| `deleteFrom(table)`  | `'delete'` | ✅ 是                            |
| `replaceInto(table)` | `'replace'` | ✅ 是                           |
| `mergeInto(table)`   | `'merge'`  | ✅ 是                            |
| 上述未列出的方法     | N/A        | ❌ 直接透传（绑定到目标实例）    |

**这意味着：**

- 只有以表为起点的方法会触发插件拦截
- 构建器方法（`.where()`、`.select()`、`.join()` 等）会原样透传
- 执行方法（`.execute()`、`.executeTakeFirst()`）会原样透传
- Schema 方法（`.schema`、`.introspection`）会原样透传
- 派生实例方法（`withSchema()`、`transaction()`、`with()` 等）会重新进行包装，因此拦截绝不会静默丢失——请参阅[快速开始](#quick-start)中的派生实例列表

**示例：**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## 限制 {#limitations}

虽然 executor 提供了强大的插件能力，但仍有一些需要注意的限制：

### 1. SQL 模板字符串 {#1-sql-template-strings-sql}

原始 SQL 模板字符串会完全绕过插件拦截：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**变通方法：** 当需要插件时，请使用 Kysely 的查询构建器方法，而不是原始 SQL。

### 2. CTE（公共表表达式） {#2-ctes-common-table-expressions}

使用 `.with()` 和 `.withRecursive()` 的 CTE **会**被拦截。executor 会包装回调，使 CTE 定义内部的查询经过插件 Proxy，并且 `.with()` 的结果也会被包装：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. 动态查询构建 {#3-dynamic-query-building}

在 executor 上下文之外构建的查询不会获得插件拦截：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**变通方法：** 始终从 executor 启动查询，而不是从原始数据库实例启动。

### 4. 子查询 {#4-subqueries}

在表达式内部使用 `.selectFrom()` 创建的子查询不会触发拦截：

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**变通方法：** 使用 join 代替子查询，或手动应用插件过滤条件。

### 5. Schema 内省 {#5-schema-introspection}

Kysely 的 Schema 内省方法会绕过插件：

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**注意：** 这是预期行为——内省仅涉及元数据，不应被过滤。

## 使用模式 {#usage-patterns}

### 配合 Repository 模式 {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### 配合 DAL 模式 {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### 事务传播 {#transaction-propagation}

插件会自动通过事务传播：

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### 绕过插件 {#bypassing-plugins}

使用 `getRawDb` 绕过插件拦截器：

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

### 自定义插件示例 {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## 架构 {#architecture}

### 工作原理 {#how-it-works}

executor 会根据插件配置采用不同的策略：

**1. 仅标记路径**（无插件，或没有任何插件包含 `interceptQuery`）：

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

实例绝不会通过 `Object.assign` 进行修改——Kysely 依赖 `#private` 字段，修改调用方的实例会将标记泄漏到其上。`__plugins` 始终反映你传入的插件（即使没有拦截器，它们仍可能提供 `extendRepository` 或生命周期钩子）。

即使在此路径上，也并非所有内容都原样转发：派生实例 API（`transaction()`、`connection()`、`withSchema()`、`with()` 等）仍会返回重新包装的实例，以便标记和插件在派生过程中得以保留。普通的查询方法则会绑定到底层 Kysely 实例并直接透传。

**2. Proxy 路径**（包含拦截器）：

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### 拦截的方法 {#intercepted-methods-1}

以下方法会触发插件拦截：

| 方法                 | 操作        | 上下文                  |
| -------------------- | ----------- | ----------------------- |
| `selectFrom(table)`  | `'select'`  | 用于 SELECT 的查询构建器  |
| `insertInto(table)`  | `'insert'`  | 用于 INSERT 的查询构建器  |
| `updateTable(table)` | `'update'`  | 用于 UPDATE 的查询构建器  |
| `deleteFrom(table)`  | `'delete'`  | 用于 DELETE 的查询构建器  |
| `replaceInto(table)` | `'replace'` | 用于 REPLACE 的查询构建器 |
| `mergeInto(table)`   | `'merge'`   | 用于 MERGE 的查询构建器   |

未在上方列出的方法会不经拦截直接透传（绑定到目标实例）；派生实例方法（`withSchema()`、`transaction()`、`with()` 等）会返回重新包装的实例，因此插件绝不会静默丢失。

:::note{title="公共表表达式（CTE）内的拦截"}
在 `with()` 和 `withRecursive()` 中，回调会接收一个具有插件感知能力的查询创建器。在该回调内部读取物理表（例如 `qb.selectFrom('users')`）时，会运行查询拦截器。随后对 CTE 名称进行的未限定（unqualified）读取则会跳过拦截器，因此 executor 绝不会向 CTE 结果添加额外的过滤条件。

即使存在同名的 CTE，带有 Schema 限定的物理表或写入目标仍然会受到拦截。直接传递给 `with()` 的预构建表达式会保留创建它的构建器的规则。请通过 executor 构建该表达式以应用 Kysera 过滤条件。
:::

### 插件生命周期 {#plugin-lifecycle}

1. **验证** - `validatePlugins()` 检查冲突、依赖项以及循环依赖
2. **排序** - `resolvePluginOrder()` 根据优先级执行拓扑排序
3. **初始化** - 按顺序调用每个插件的 `onInit()`（异步）
4. **过滤** - 仅将包含 `interceptQuery` 的插件缓存为拦截器
5. **执行** - 在每次调用被拦截的方法时应用拦截器

### 事务处理 {#transaction-handling}

事务会自动继承插件：

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

也支持通过 `wrapTransaction(trx, plugins)` 进行手动包装。

请注意，包装后的事务和连接构建器在结构上与 Kysely 的构建器兼容，但它们并**不是**其 `instanceof` 实例；当某个库坚持要求原生类时，`__rawDb` 就是逃生舱口（escape hatch）。它们的类型导出为 `WrappedTransactionBuilder<DB>`（来自 `executor.transaction()`，包含 `setAccessMode` / `setIsolationLevel` / `execute`）和 `WrappedControlledTransactionBuilder<DB>`（来自 `executor.startTransaction()`），以便在你自己的类型签名中使用。

## 性能 {#performance}

### 零开销快速路径 {#zero-overhead-fast-paths}

executor 使用了多种优化策略：

1. **无插件 / 无拦截器：** 返回仅标记的 Proxy（接近零开销）
2. **包含拦截器：** 使用经过优化的 Proxy，包括：
   - 方法缓存（避免重复调用 `.bind()`）
   - 基于 Set 的查找（O(1) 复杂度，而非 O(n)）
   - 缓存的被拦截方法
   - 缓存的事务包装器

### 基准测试 {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Schema 插件 {#schema-plugin}

executor 包内置了一个 Schema 插件，用于在所有查询中统一管理 schema。

### schemaPlugin {#schemaplugin}

创建一个具备校验和解析能力的 schema 管理插件。

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### 使用示例 {#usage-examples}

**使用默认 schema 的基本用法：**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="仅执行校验与元数据记录 — 不重写查询"}
`schemaPlugin` **不会**将查询重写到其他 schema。其 `interceptQuery` 仅（根据 `allowedSchemas`）校验 schema，并将解析后的 schema 记录到 `context.metadata.__resolvedSchema` 中供下游插件使用。要真正将查询路由到指定 schema，请使用 `executor.withSchema('...')`——如下方的多租户示例所示。
:::

**配置允许的 schema 白名单：**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**带 schema 白名单的多租户用法：**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**动态 schema 解析（单次查询元数据）：**

使用 `resolveSchema` 为每次查询计算*解析后的 schema*，用于校验以及供下游插件读取。它不会改变 SQL 实际执行的目标 schema：

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

解析后的值会根据 `allowedSchemas` 进行校验（依据 `strictValidation` 抛出错误或回退），并存储在 `context.metadata.__resolvedSchema` 中，安全或过滤插件可通过 `getResolvedSchema()` 读取。若要实现实际的 schema 路由，请结合 `executor.withSchema()` 使用。

**启用 schema 校验：**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

用于从查询上下文元数据中获取解析后的 schema 的工具函数。

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

其他插件可通过它访问解析后的 schema：

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

当 schema 校验失败时抛出的错误。

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**示例：**

当从 `interceptQuery` 抛出时，executor 会将该错误包装在一个通用的 `Error` 中，原始错误可通过 `error.cause` 获取（参见 [interceptQuery 中的错误包装](#plugin)）——因此请检查 `error.cause`：

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

在 `createExecutor()` 期间（即从 `onInit` 抛出时，例如无效的 `defaultSchema`），该错误则会表现为类型为 `INITIALIZATION_FAILED` 的 `PluginValidationError`。

### 插件详情 {#plugin-details}

- **名称：** `@kysera/schema`
- **版本：** `1.0.0`
- **优先级：** `1100`（CONTEXT 层级——刻意高于 1000 的 SECURITY/RLS 层级）

CONTEXT 层级的优先级确保在 RLS（优先级 1000）等安全插件以及软删除（优先级 500）等过滤插件处理查询之前，schema 上下文已经解析完成，从而使它们能够读取 `metadata.__resolvedSchema`。

## 另请参阅 {#see-also}

- [Repository API](/zh/docs/api/repository) - Repository 模式参考
- [DAL API](/zh/docs/api/dal) - 函数式数据访问层参考
- [插件概览](/zh/docs/plugins/overview) - 插件系统概览
- [插件编写指南](/zh/docs/plugins/authoring-guide) - 创建自定义插件
- [软删除插件](/zh/docs/api/soft-delete) - 软删除功能
- [RLS 插件](/zh/docs/api/rls) - 行级安全性（Row-Level Security）
