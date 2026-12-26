---
title: "外掛開發指南"
description: "如何為 Kysera 建立自訂外掛"
slug: "/zh-tw/docs/plugins/authoring-guide"
locale: "zh-tw"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# 外掛開發指南 {#plugin-authoring-guide}

了解如何使用 **@kysera/executor** 的統一執行層（Unified Execution Layer）來建立自訂外掛，以擴充 Kysera 的功能。

## 外掛架構 {#plugin-architecture}

Kysera 外掛由 **@kysera/executor** 驅動，該層同時為 Repository 和 DAL 模式提供統一的執行層。其架構結合了以下特性：

- **查詢攔截（Query Interception）**：在執行前修改查詢（適用於兩種模式）
- **方法覆寫（Method Override）**：新增或包裝 Repository 方法（僅限 Repository 模式）
- **生命週期鉤子（Lifecycle Hooks）**：透過 `onInit` 初始化外掛
- **型別安全（Type Safety）**：全程提供完整的 TypeScript 支援
- **相依性管理（Dependency Management）**：自動進行驗證、排序與衝突偵測

外掛可以同時使用攔截與方法覆寫，在保持可預測性的同時提供高度彈性。

## 外掛介面 {#plugin-interface}

只有 `name` 和 `version` 是必填欄位。可宣告 `dependencies` 來指定必須先載入的外掛，並宣告 `conflictsWith` 來標記不相容的外掛。`onInit` 會接收原始資料庫實例。`extendRepository` 則可包裝 Repository 方法。此外掛會在 Repository 和 DAL 中計算**建構器建立次數**，因此即使您建立了一個從未執行的查詢，計數器仍會遞增。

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

**Context 屬性：**

- **`schema`**：當使用者呼叫 `executor.withSchema('schema_name')` 時設定。在多租戶應用程式中，可用此屬性存取使用者指定的 schema。
- **`alias` / `tableExpression`**：請使用 `context.alias ?? context.table` 來限定欄位條件——一旦資料表設定了別名，SQL 就只會公開該別名作為關聯名稱。
- **`metadata`**：用於外掛之間的通訊，也可透過 `withPluginMetadata(executor, {...})` 從應用程式碼注入資料。外掛可以遵從其中的*行為性*排除選項（如資料列可見性、日誌詳細程度），但絕不可遵從安全性繞過——任何持有該 executor 的呼叫端都能接觸到此通道。

### 攔截的方法 {#intercepted-methods}

Executor 會攔截下列 Kysely 方法以進行外掛處理：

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

## 建立外掛 {#creating-a-plugin}

### 步驟 1：定義選項 {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### 步驟 2：建立外掛工廠函式 {#step-2-create-plugin-factory}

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

### 步驟 3：匯出外掛 {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## 外掛模式 {#plugin-patterns}

### 1. 查詢攔截（推薦用於過濾） {#1-query-interception-recommended-for-filtering}

在執行前修改查詢，**同時適用於 Repository 與 DAL 模式**：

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

**攔截的方法：**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Repository 擴充（推薦用於新增方法） {#2-repository-extension-recommended-for-new-methods}

新增或取代 Repository 方法（僅限 Repository 模式）：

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

### 3. 使用 withPluginMetadata 進行作用域排除 {#3-scoped-opt-outs-with-withpluginmetadata}

擴充方法有時需要查看其自身外掛通常會隱藏的資料列——例如 `findWithDeleted()` 必須跳過軟刪除過濾條件。請**不要**為此繞過 executor。請改用 `withPluginMetadata` 衍生一個具備 metadata 作用域的 executor，並讓您的攔截器遵從該旗標：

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

metadata 通道具有作用域特性：只有明確讀取某個 key 的外掛才會對其做出反應，其餘所有攔截器仍會正常執行。第一方的 soft-delete 與 audit 外掛正是透過這種方式實作 `findWithDeleted()`、`restore()` 以及舊值擷取功能。外掛可以透過這種方式遵從*行為性*排除選項（如資料列可見性、日誌詳細程度），但絕不可遵從安全性繞過——任何持有該 executor 的呼叫端都能接觸到此通道。

:::danger{title="getRawDb 會繞過所有外掛"}
`getRawDb(executor)` 會回傳停用**所有**攔截（包含安全性外掛）的原始 Kysely 實例。使用 `getRawDb` 來實作 `findWithDeleted()` 正是 Kysera 0.9 已移除的反模式：當與 RLS 併用時，這會洩漏其他租戶的資料列。請將 `getRawDb` 保留給真正不需要外掛的內部作業（例如方言偵測），絕不要用於資料列可見性的排除操作。
:::

## 外掛工具組（@kysera/core） {#plugin-toolkit-kyseracore}

`@kysera/core` 匯出了一個小型的外掛基礎工具組，第一方外掛皆建構於其上。使用它可取得一致的選項、預設值與資料表過濾功能：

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

| 匯出項目 | 用途 |
| ------ | ------- |
| `BasePluginOptions` | 每個外掛都應接受的標準選項：`logger` 以及 `TableFilterConfig` 欄位（`tables`、`excludeTables`） |
| `BasePluginOptionsWithPrimaryKey` | 新增 `primaryKeyColumn`（預設為 `'id'`） |
| `createPluginConfig(name, options)` | 將選項解析為套用預設值後的設定物件 |
| `createPluginMetadata(name, version, options?)` | 建立 `name`/`version`/`priority`/`dependencies`/`conflictsWith` 區塊 |
| `PLUGIN_PRIORITIES` | 優先權層級：`CONTEXT` 1100、`SECURITY` 1000、`FILTER` 500、`TRANSFORM` 100、`AUDIT` 50、`DEFAULT` 0、`DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | 白名單／黑名單比對——`tables` 白名單優先於 `excludeTables` |

## 型別安全 {#type-safety}

### 定義擴充後的 Repository 型別 {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### 匯出選項 Schema {#export-options-schema}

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

## 測試外掛 {#testing-plugins}

### 單元測試 {#unit-tests}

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

### 整合測試 {#integration-tests}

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

## 最佳實踐 {#best-practices}

### 1. 使用語意化版本控制 {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. 記錄限制 {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. 妥善處理錯誤 {#3-handle-errors-gracefully}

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

### 4. 支援設定選項 {#4-support-configuration}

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

### 5. 使用日誌記錄 {#5-use-logging}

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

### 6. 宣告相依性與優先權 {#6-declare-dependencies-and-priority}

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

**外掛順序解析：**

1. 依據相依性進行拓撲排序
2. 依優先權排序（高者優先）
3. 依名稱按字母順序排序（以確保穩定性）

**驗證規則：**

- 名稱重複 → `PluginValidationError`
- 缺少相依外掛 → `PluginValidationError`
- 循環相依 → `PluginValidationError`
- 外掛衝突 → `PluginValidationError`

## 完整範例：具備生命週期的快取外掛 {#complete-example-cache-plugin-with-lifecycle}

此外掛會依據明確的鍵值快取公開的字串值。將回傳的物件註冊到 `createExecutor`，接著在讀寫前後使用其 `get`、`set` 與 `invalidate` 方法。請勿將私密查詢結果放入此共用快取中。`destroyExecutor` 會停止清理計時器並清空快取項目。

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

### 生命週期最佳實踐 {#lifecycle-best-practices}

1. **onInit**：設定資源（連線、計時器、快取）
2. **interceptQuery/extendRepository**：實作外掛功能
3. **onDestroy**：清理資源以防止記憶體洩漏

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
