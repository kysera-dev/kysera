---
title: "Tổng quan về Plugin"
description: "Tổng quan về hệ thống plugin của Kysera"
slug: "/vi/docs/plugins/overview"
locale: "vi"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Hệ thống Plugin {#plugin-system}

Hệ thống plugin của Kysera cho phép bạn mở rộng chức năng của repository mà không cần chỉnh sửa mã nguồn lõi. Tất cả các plugin đều hoạt động thông qua Lớp Thực thi Hợp nhất (Unified Execution Layer) của **@kysera/executor**, mang lại hành vi nhất quán trên cả hai mẫu Repository và DAL.

## Các Plugin hiện có {#available-plugins}

| Plugin                                   | Gói (Package)         | Mô tả                                    |
| ---------------------------------------- | --------------------- | ---------------------------------------- |
| [Soft Delete](/vi/docs/plugins/soft-delete) | `@kysera/soft-delete` | Đánh dấu bản ghi là đã xóa mà không xóa khỏi DB |
| [Audit](/vi/docs/plugins/audit)             | `@kysera/audit`       | Theo dõi mọi thay đổi cơ sở dữ liệu kèm lịch sử |
| [Timestamps](/vi/docs/plugins/timestamps)   | `@kysera/timestamps`  | Tự động quản lý `created_at`/`updated_at` |
| [RLS](/vi/docs/plugins/rls)                 | `@kysera/rls`         | Bảo mật cấp hàng cho ứng dụng multi-tenant |

## Sử dụng Plugin {#using-plugins}

### Thiết lập cơ bản với mẫu Repository {#basic-setup-with-repository-pattern}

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

### Thiết lập cơ bản với mẫu DAL {#basic-setup-with-dal-pattern}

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

## Kiến trúc Plugin {#plugin-architecture}

Hệ thống plugin của Kysera được xây dựng trên **@kysera/executor**, cung cấp một lớp thực thi hợp nhất cho cả mẫu Repository và DAL. Các plugin được kiểm tra tính hợp lệ, sắp xếp theo các phụ thuộc và mức độ ưu tiên, và có thể mở rộng chức năng theo nhiều cách:

### 1. Chặn và sửa đổi truy vấn {#1-query-interception}

Sửa đổi các query builder trước khi thực thi. Hoạt động trong **cả mẫu Repository và DAL**:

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

**Các thao tác bị chặn:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Mở rộng Repository (chỉ dành cho Repository) {#2-repository-extension-repository-only}

Thêm các phương thức mới vào repository:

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

### Vòng đời của Plugin {#plugin-lifecycle}

Các plugin trải qua một vòng đời hoàn chỉnh do executor quản lý:

1. **Kiểm tra tính hợp lệ (Validation)**: Các plugin được kiểm tra các phụ thuộc, xung đột và tham chiếu vòng
2. **Sắp xếp thứ tự (Ordering)**: Thứ tự plugin được giải quyết thông qua sắp xếp topo (topological sort) kết hợp độ ưu tiên
3. **Khởi tạo (Initialization)**: `onInit()` được gọi cho từng plugin theo thứ tự
4. **Thực thi (Execution)**: Áp dụng chặn truy vấn và các phần mở rộng repository
5. **Dọn dẹp (Cleanup)**: `onDestroy()` được gọi khi executor bị hủy (nếu được triển khai)

### Cách hoạt động {#how-it-works}

1. **createORM** hoặc **createExecutor** kiểm tra tính hợp lệ và khởi tạo các plugin
2. **Executor** bọc Kysely bằng một Proxy để chặn các phương thức dựng truy vấn
3. **Chặn truy vấn** áp dụng cho: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Phần mở rộng Repository** thêm các phương thức thông qua `extendRepository()`
5. **Bọc Transaction** duy trì hành vi của plugin bên trong các transaction
6. **Dọn dẹp** diễn ra thông qua `onDestroy()` khi executor bị hủy

**Các phương thức bị chặn:**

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

## Giao diện Plugin {#plugin-interface}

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

:::note{title="Bảng có bí danh (alias)"}
Khi thêm các điều kiện cột trong `interceptQuery`, hãy chỉ định rõ tên bảng bằng `context.alias ?? context.table` — một khi bảng đã được đặt bí danh, SQL chỉ nhận diện bí danh đó làm tên tham chiếu (correlation name).
:::

## Thứ tự thực thi Plugin {#plugin-order}

Thứ tự của plugin được xác định bởi thuật toán `resolvePluginOrder`:

1. **Sắp xếp topo**: Các plugin có phụ thuộc BẮT BUỘC phải chạy sau các plugin mà chúng phụ thuộc vào
2. **Độ ưu tiên (Priority)**: Trong cùng một cấp, `priority` cao hơn sẽ chạy trước (mặc định: 0)
3. **Phân định đồng hạng**: Theo thứ tự bảng chữ cái của tên để đảm bảo tính ổn định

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

:::tip{title="Hướng dẫn về mức độ ưu tiên"}

- **1100**: Các plugin ngữ cảnh (định tuyến schema, giới hạn phạm vi request) - chạy trước các plugin bảo mật để plugin bảo mật có thể đọc được ngữ cảnh đã giải quyết; `schemaPlugin` tích hợp sẵn từ `@kysera/executor` chạy ở mức này
- **1000**: Các plugin bảo mật (RLS) - phải thực thi các chính sách truy cập trước mọi thứ khác
- **500**: Các plugin bộ lọc (soft-delete) - lọc bản ghi sau bước bảo mật
- **100**: Các plugin biến đổi (timestamps) - chỉnh sửa dữ liệu
- **50**: Các plugin kiểm toán (Audit) - ghi nhận trạng thái cuối cùng sau mọi phép biến đổi
- **0**: Độ ưu tiên mặc định
- **-100**: Các plugin gỡ lỗi (Debug) - ghi log, đo hiệu năng (chạy cuối cùng)

Các tầng này được export dưới dạng `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) từ `@kysera/core`.
:::

## Kiểm tra tính hợp lệ của Plugin {#plugin-validation}

Gói **@kysera/executor** kiểm tra tính hợp lệ của các plugin trong quá trình khởi tạo để đảm bảo tính đúng đắn:

**Các bước kiểm tra tính hợp lệ:**

- ✅ Không có tên plugin trùng lặp
- ✅ Tất cả các phụ thuộc đều hiện diện
- ✅ Không có phụ thuộc vòng (được phát hiện qua DFS)
- ✅ Không có các plugin xung đột với nhau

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

**Việc kiểm tra tính hợp lệ diễn ra tự động:**

- Khi gọi `createORM(db, plugins)` (thông qua `createExecutor`)
- Khi gọi trực tiếp `createExecutor(db, plugins)`

Nếu `onInit()` của một plugin ném ra lỗi trong quá trình tạo executor, lỗi đó sẽ được trả về dưới dạng `PluginValidationError` với kiểu `'INITIALIZATION_FAILED'`.

## Tạo Plugin tùy chỉnh {#creating-custom-plugins}

Xem [Hướng dẫn viết Plugin](/vi/docs/plugins/authoring-guide) để biết hướng dẫn chi tiết về cách tự tạo plugin của riêng bạn.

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
