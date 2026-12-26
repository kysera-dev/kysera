---
title: "Hướng dẫn Viết Plugin"
description: "Cách tạo các plugin tùy chỉnh cho Kysera"
slug: "/vi/docs/plugins/authoring-guide"
locale: "vi"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Hướng dẫn Viết Plugin {#plugin-authoring-guide}

Tìm hiểu cách tạo các plugin tùy chỉnh để mở rộng chức năng của Kysera bằng Tầng Thực thi Hợp nhất (Unified Execution Layer) của **@kysera/executor**.

## Kiến trúc Plugin {#plugin-architecture}

Các plugin của Kysera được vận hành bởi **@kysera/executor**, nơi cung cấp một tầng thực thi hợp nhất cho cả hai mẫu Repository và DAL. Kiến trúc này kết hợp:

- **Chặn Truy vấn (Query Interception)**: Sửa đổi các truy vấn trước khi thực thi (hoạt động ở cả hai mẫu)
- **Ghi đè Phương thức (Method Override)**: Thêm hoặc bọc các phương thức của repository (chỉ dành cho Repository)
- **Lifecycle Hooks**: Khởi tạo plugin bằng `onInit`
- **An toàn Kiểu dữ liệu (Type Safety)**: Hỗ trợ đầy đủ TypeScript xuyên suốt
- **Quản lý Phụ thuộc (Dependency Management)**: Tự động xác thực, sắp xếp thứ tự và phát hiện xung đột

Các plugin có thể sử dụng kết hợp cả cơ chế chặn truy vấn và ghi đè phương thức, mang lại sự linh hoạt trong khi vẫn duy trì tính nhất quán, dễ dự đoán.

## Interface của Plugin {#plugin-interface}

Chỉ có `name` và `version` là bắt buộc. Khai báo `dependencies` cho các plugin phải được tải trước và `conflictsWith` cho các plugin không tương thích. `onInit` nhận vào raw database. `extendRepository` có thể bọc các phương thức của repository. Plugin này đếm số lần **tạo builder** trong cả Repository và DAL, vì vậy ngay cả một truy vấn bạn không bao giờ thực thi cũng sẽ làm tăng bộ đếm.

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

**Các thuộc tính của Context:**

- **`schema`**: Được thiết lập khi người dùng gọi `executor.withSchema('schema_name')`. Sử dụng thuộc tính này để truy cập schema do người dùng chỉ định trong các ứng dụng multi-tenant.
- **`alias` / `tableExpression`**: Chỉ định rõ tên bảng cho điều kiện cột bằng `context.alias ?? context.table` — một khi bảng đã được đặt bí danh (alias), SQL chỉ hiển thị bí danh đó làm correlation name.
- **`metadata`**: Kênh giao tiếp giữa các plugin với nhau, và cũng có thể truyền vào từ mã ứng dụng thông qua `withPluginMetadata(executor, {...})`. Các plugin có thể tuân theo các tùy chọn bỏ qua *mang tính hành vi* từ kênh này (như khả năng hiển thị hàng dữ liệu, mức độ chi tiết log), nhưng KHÔNG được phép cho phép bỏ qua các cơ chế bảo mật — vì kênh này có thể được truy cập bởi bất kỳ caller nào đang giữ executor.

### Các Phương thức được Chặn {#intercepted-methods}

Executor sẽ chặn các phương thức Kysely sau đây để xử lý thông qua plugin:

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

## Tạo một Plugin {#creating-a-plugin}

### Bước 1: Định nghĩa Tùy chọn {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Bước 2: Tạo Factory cho Plugin {#step-2-create-plugin-factory}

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

### Bước 3: Export Plugin {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Các Mẫu Thiết kế Plugin {#plugin-patterns}

### 1. Chặn Truy vấn (Khuyến nghị cho việc lọc dữ liệu) {#1-query-interception-recommended-for-filtering}

Sửa đổi truy vấn trước khi thực thi. Hoạt động trên **cả hai mẫu Repository và DAL**:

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

**Các phương thức được chặn:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Mở rộng Repository (Khuyến nghị cho các phương thức mới) {#2-repository-extension-recommended-for-new-methods}

Thêm hoặc thay thế các phương thức của repository (chỉ dành cho mẫu Repository):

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

### 3. Bỏ qua theo Phạm vi với withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Các phương thức mở rộng đôi khi cần thấy những hàng dữ liệu mà bình thường chính plugin của chúng ẩn đi — ví dụ: `findWithDeleted()` phải bỏ qua bộ lọc soft-delete. **Không** được đi vòng qua executor cho việc này. Hãy tạo một executor có phạm vi metadata bằng `withPluginMetadata` và thiết lập để bộ chặn (interceptor) của bạn tuân theo cờ đó:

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

Kênh metadata được giới hạn theo phạm vi: chỉ những plugin đọc tường minh một key nào đó mới phản ứng với nó, và mọi bộ chặn khác vẫn tiếp tục chạy. Đây là cách các plugin chính thức như soft-delete và audit triển khai `findWithDeleted()`, `restore()`, và ghi nhận giá trị cũ. Các plugin có thể tuân theo các tùy chọn bỏ qua *mang tính hành vi* theo cách này (hiển thị hàng, mức độ chi tiết), nhưng không bao giờ được phép cho phép bỏ qua bảo mật — kênh này có thể bị truy cập bởi bất kỳ caller nào đang nắm giữ executor.

:::danger{title="getRawDb bỏ qua mọi plugin"}
`getRawDb(executor)` trả về instance Kysely gốc với **tất cả** cơ chế chặn bị vô hiệu hóa — bao gồm cả các plugin bảo mật. Triển khai `findWithDeleted()` bằng `getRawDb` chính là anti-pattern đã bị loại bỏ từ Kysera 0.9: khi kết hợp với RLS, nó đã làm rò rỉ dữ liệu của các tenant khác. Chỉ sử dụng `getRawDb` cho các tác vụ nội bộ thực sự không cần plugin (ví dụ: nhận diện dialect), tuyệt đối không dùng để bỏ qua bộ lọc hiển thị hàng dữ liệu.
:::

## Bộ công cụ Plugin (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` export một bộ công cụ nền tảng nhỏ dành cho plugin mà các plugin chính thức được xây dựng trên đó. Hãy sử dụng nó để có các tùy chọn, giá trị mặc định và bộ lọc bảng nhất quán:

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

| Export | Mục đích |
| ------ | -------- |
| `BasePluginOptions` | Các tùy chọn tiêu chuẩn mà mọi plugin nên chấp nhận: `logger` cùng với các trường của `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Bổ sung thêm `primaryKeyColumn` (mặc định là `'id'`) |
| `createPluginConfig(name, options)` | Chuyển đổi các tùy chọn thành đối tượng cấu hình với các giá trị mặc định đã được áp dụng |
| `createPluginMetadata(name, version, options?)` | Xây dựng khối `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Các mức độ ưu tiên: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Khớp whitelist/blacklist — danh sách trắng `tables` được ưu tiên hơn `excludeTables` |

## An toàn Kiểu dữ liệu {#type-safety}

### Định nghĩa Kiểu Repository Mở rộng {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Export Schema Tùy chọn {#export-options-schema}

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

## Kiểm thử Plugin {#testing-plugins}

### Kiểm thử Đơn vị (Unit Tests) {#unit-tests}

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

### Kiểm thử Tích hợp (Integration Tests) {#integration-tests}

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

## Các Thực hành Tốt nhất {#best-practices}

### 1. Sử dụng Semantic Versioning {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Tài liệu hóa các Giới hạn {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Xử lý Lỗi Khéo léo {#3-handle-errors-gracefully}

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

### 4. Hỗ trợ Cấu hình {#4-support-configuration}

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

### 5. Sử dụng Logging {#5-use-logging}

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

### 6. Khai báo Dependencies và Độ ưu tiên {#6-declare-dependencies-and-priority}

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

**Cơ chế phân giải thứ tự plugin:**

1. Sắp xếp topo (topological sort) theo dependencies
2. Sắp xếp theo độ ưu tiên (giá trị cao hơn xếp trước)
3. Sắp xếp theo thứ tự bảng chữ cái của tên (để đảm bảo tính ổn định)

**Xác thực (Validation):**

- Trùng tên → `PluginValidationError`
- Thiếu dependencies → `PluginValidationError`
- Phụ thuộc vòng (circular dependencies) → `PluginValidationError`
- Xung đột (conflicts) → `PluginValidationError`

## Ví dụ Hoàn chỉnh: Cache Plugin với Vòng đời {#complete-example-cache-plugin-with-lifecycle}

Plugin này lưu cache các giá trị chuỗi công khai theo key chỉ định tường minh. Đăng ký đối tượng trả về với `createExecutor`, sau đó sử dụng các phương thức `get`, `set` và `invalidate` của nó xung quanh các thao tác đọc và ghi. Không đưa các kết quả truy vấn riêng tư vào bộ nhớ cache dùng chung này. `destroyExecutor` sẽ dừng timer dọn dẹp và xóa sạch các mục đã lưu.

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

### Các Thực hành Tốt nhất về Vòng đời {#lifecycle-best-practices}

1. **onInit**: Thiết lập tài nguyên (kết nối, interval, cache)
2. **interceptQuery/extendRepository**: Triển khai chức năng của plugin
3. **onDestroy**: Dọn dẹp tài nguyên để tránh rò rỉ bộ nhớ (memory leaks)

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
