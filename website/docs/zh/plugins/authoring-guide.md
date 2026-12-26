---
title: "插件编写指南"
description: "如何为 Kysera 创建自定义插件"
slug: "/zh/docs/plugins/authoring-guide"
locale: "zh"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# 插件编写指南 {#plugin-authoring-guide}

了解如何使用 **@kysera/executor** 的统一执行层创建自定义插件，以扩展 Kysera 的功能。

## 插件架构 {#plugin-architecture}

Kysera 插件由 **@kysera/executor** 提供支持，它为 Repository 和 DAL 两种模式提供了统一执行层。该架构结合了以下能力：

- **查询拦截**：在查询执行前对其进行修改（在两种模式下均适用）
- **方法覆盖**：添加或包装 Repository 方法（仅限 Repository 模式）
- **生命周期钩子**：使用 `onInit` 初始化插件
- **类型安全**：全链路提供完整的 TypeScript 支持
- **依赖管理**：自动验证、排序和冲突检测

插件可以同时使用拦截和方法覆盖，在保持可预测性的同时提供灵活性。

## 插件接口 {#plugin-interface}

只有 `name` 和 `version` 是必需的。使用 `dependencies` 声明必须先加载的插件，使用 `conflictsWith` 声明不兼容的插件。`onInit` 会接收原始数据库实例。`extendRepository` 可以包装 Repository 方法。此插件在 Repository 和 DAL 中都会统计**构建器创建**次数，因此即使你从未实际执行该查询，计数器也会递增。

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**上下文属性：**

- **`schema`**：当用户调用 `executor.withSchema('schema_name')` 时设置。在多租户应用中可用于访问用户指定的 schema。
- **`alias` / `tableExpression`**：使用 `context.alias ?? context.table` 限定列条件——一旦表被设置了别名，SQL 中就只会将该别名作为关联名称暴露出来。
- **`metadata`**：用于插件间通信，也可通过 `withPluginMetadata(executor, {...})` 从应用代码注入初始值。插件可以通过它响应*行为层面的*选择性退出（如行可见性、日志详略程度），但绝不能响应安全绕过——任何持有 executor 的调用方都能访问该通道。

### 被拦截的方法 {#intercepted-methods}

executor 会拦截以下 Kysely 方法以进行插件处理：

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## 创建插件 {#creating-a-plugin}

### 第 1 步：定义选项 {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### 第 2 步：创建插件工厂 {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### 第 3 步：导出插件 {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## 插件模式 {#plugin-patterns}

### 1. 查询拦截（推荐用于过滤） {#1-query-interception-recommended-for-filtering}

在查询执行前修改查询。在 **Repository 和 DAL 两种模式**下均适用：

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**被拦截的方法：**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Repository 扩展（推荐用于新增方法） {#2-repository-extension-recommended-for-new-methods}

添加或替换 Repository 方法（仅限 Repository 模式）：

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. 使用 withPluginMetadata 实现作用域内选择性退出 {#3-scoped-opt-outs-with-withpluginmetadata}

扩展方法有时需要看到其所属插件通常会隐藏的行——例如，`findWithDeleted()` 必须跳过软删除过滤。请**不要**为此绕过 executor。应使用 `withPluginMetadata` 派生一个带元数据作用域的 executor，并让你的拦截器响应这个标志：

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

元数据通道是作用域隔离的：只有显式读取某个键的插件才会对它做出响应，其他所有拦截器仍会正常运行。官方的软删除（soft-delete）和审计（audit）插件正是以此方式实现 `findWithDeleted()`、`restore()` 以及旧值捕获的。插件可以通过这种方式响应*行为层面的*选择性退出（如行可见性、日志详略程度），但绝不能响应安全绕过——任何持有 executor 的调用方都能访问该通道。

:::danger{title="getRawDb 会绕过所有插件"}
`getRawDb(executor)` 返回禁用**所有**拦截（包括安全插件）的原始 Kysely 实例。使用 `getRawDb` 实现 `findWithDeleted()` 正是 Kysera 0.9 中移除的反模式：与 RLS 结合使用时，它曾导致其他租户的行数据泄漏。仅将 `getRawDb` 保留给真正不需要插件参与的内部操作（例如方言检测），绝不要用于行可见性的选择性退出。
:::

## 插件工具包（@kysera/core） {#plugin-toolkit-kyseracore}

`@kysera/core` 导出了一个小型插件基础工具包，官方插件均基于它构建。使用它可以获得一致的选项、默认值和表过滤能力：

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| 导出项 | 用途 |
| ------ | ------- |
| `BasePluginOptions` | 每个插件都应接受的标准选项：`logger` 以及 `TableFilterConfig` 字段（`tables`、`excludeTables`） |
| `BasePluginOptionsWithPrimaryKey` | 添加 `primaryKeyColumn`（默认为 `'id'`） |
| `createPluginConfig(name, options)` | 将选项解析为已应用默认值的配置 |
| `createPluginMetadata(name, version, options?)` | 构建 `name`/`version`/`priority`/`dependencies`/`conflictsWith` 信息块 |
| `PLUGIN_PRIORITIES` | 优先级分层：`CONTEXT` 1100、`SECURITY` 1000、`FILTER` 500、`TRANSFORM` 100、`AUDIT` 50、`DEFAULT` 0、`DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | 白名单/黑名单匹配——`tables` 白名单的优先级高于 `excludeTables` |

## 类型安全 {#type-safety}

### 定义扩展的 Repository 类型 {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### 导出选项 Schema {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## 测试插件 {#testing-plugins}

### 单元测试 {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### 集成测试 {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## 最佳实践 {#best-practices}

### 1. 使用语义化版本控制 {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. 记录限制说明 {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. 优雅地处理错误 {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. 支持配置选项 {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. 使用日志记录 {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. 声明依赖与优先级 {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**插件顺序解析：**

1. 按依赖关系进行拓扑排序
2. 按优先级排序（高优先级在前）
3. 按名称字母顺序排序（确保稳定性）

**验证：**

- 重复名称 → `PluginValidationError`
- 缺少依赖 → `PluginValidationError`
- 循环依赖 → `PluginValidationError`
- 存在冲突 → `PluginValidationError`

## 完整示例：带生命周期的缓存插件 {#complete-example-cache-plugin-with-lifecycle}

此插件按显式键缓存公开的字符串值。将返回的对象注册到 `createExecutor`，然后在读写操作前后使用其 `get`、`set` 和 `invalidate` 方法。请勿将私有查询结果放入此共享缓存中。`destroyExecutor` 会停止清理定时器并清空所有缓存条目。

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### 生命周期最佳实践 {#lifecycle-best-practices}

1. **onInit**：初始化资源（连接、定时器、缓存）
2. **interceptQuery/extendRepository**：实现插件核心功能
3. **onDestroy**：清理资源以防止内存泄漏

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
