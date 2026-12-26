---
title: "Hướng dẫn nâng cấp v0.6 → v0.7"
description: "Nâng cấp từ Kysera v0.6 lên v0.7"
slug: "/vi/docs/guides/migration-v07"
locale: "vi"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Hướng dẫn nâng cấp: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Hướng dẫn này trình bày quá trình nâng cấp từ Kysera v0.6 lên v0.7 — phiên bản giới thiệu **Lớp Thực thi Thống nhất (Unified Execution Layer)**, một cải tiến kiến trúc quan trọng giúp các plugin hoạt động liền mạch với cả hai mô hình Repository và DAL.

## Tổng quan {#overview}

**Phiên bản 0.7** là một bản phát hành lớn, giới thiệu:

- **@kysera/executor** - Gói nền tảng mới cho việc thực thi truy vấn có nhận thức plugin
- **Hệ thống Plugin thống nhất** - Các plugin giờ đây hoạt động với cả mô hình Repository và DAL
- **Hỗ trợ MSSQL (SQL Server)** - Hỗ trợ đầy đủ cho Microsoft SQL Server
- **Phân trang theo từng Dialect** - Tối ưu hóa phân trang cho từng loại cơ sở dữ liệu
- **Kiến trúc Plugin cải tiến** - Hiệu năng tốt hơn và linh hoạt hơn

:::tip{title="Không có thay đổi không tương thích ngược cho hầu hết người dùng"}
Nếu bạn đang sử dụng Repository hoặc DAL mà không dùng plugin, **không cần thay đổi mã nguồn nào**. API của v0.7 tương thích ngược. Hướng dẫn này tập trung vào những người dùng muốn tận dụng các khả năng plugin mới.
:::

## Có gì mới trong v0.7 {#whats-new-in-v07}

### 1. Lớp Thực thi Thống nhất (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

Thay đổi lớn nhất trong v0.7 là sự ra mắt của `@kysera/executor`, một gói nền tảng mới nằm giữa Kysely và lớp truy cập dữ liệu của bạn:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

Ở v0.6, mỗi mô hình giao tiếp trực tiếp với Kysely, nên hành vi plugin chỉ tồn tại (và dừng lại) bên trong Repository. Ở v0.7, cả hai mô hình dùng chung một executor, áp dụng cùng một cơ chế chặn (interception) plugin cho mọi truy vấn bất kể mô hình nào đã phát sinh truy vấn đó.

**Lợi ích chính:**

- **Một hệ thống Plugin duy nhất** - Viết plugin một lần, dùng cho cả Repository và DAL
- **Không tốn chi phí phụ trội (Zero Overhead)** - Không ảnh hưởng hiệu năng khi không kích hoạt plugin
- **An toàn kiểu (Type Safety)** - Hỗ trợ đầy đủ TypeScript và giữ nguyên các kiểu của Kysely
- **Lan truyền Transaction** - Plugin tự động hoạt động bên trong các transaction

### 2. Cải tiến hệ thống Plugin {#2-plugin-system-improvements}

**Kiến trúc Plugin v0.6:**
- Bộ chặn truy vấn (query interceptor) chỉ hoạt động với mô hình Repository
- DAL không hỗ trợ plugin
- Mỗi mô hình có cơ chế nạp plugin riêng

**Kiến trúc Plugin v0.7:**
- `createExecutor` cung cấp cơ chế chặn truy vấn thống nhất cho plugin
- Cả Repository và DAL đều có thể sử dụng các plugin chặn truy vấn
- Repository hỗ trợ thêm các plugin mở rộng (`restore()`, `softDelete()`, v.v.)
- Hành vi plugin nhất quán trên tất cả các mô hình

### 3. Hỗ trợ MSSQL (SQL Server) {#3-mssql-sql-server-support}

Đã bổ sung hỗ trợ đầy đủ cho Microsoft SQL Server:

- Phân trang chuyên biệt cho MSSQL sử dụng `OFFSET/FETCH NEXT`
- Phân trang theo con trỏ (cursor pagination) với tối ưu hóa mệnh đề `TOP`
- Nhận diện dialect và sinh SQL chính xác
- Mọi hàm phân trang đều chấp nhận tham số tùy chọn `dialect: 'mssql'`

### 4. Phân trang theo từng Dialect {#4-dialect-aware-pagination}

Các hàm phân trang hiện đã được tối ưu hóa cho từng cơ sở dữ liệu:

| Cơ sở dữ liệu | Phân trang theo Offset | Phân trang theo Cursor    |
| ------------- | ---------------------- | ------------------------- |
| PostgreSQL    | `LIMIT/OFFSET`         | Mệnh đề WHERE tiêu chuẩn  |
| MySQL         | `LIMIT/OFFSET`         | Mệnh đề WHERE tiêu chuẩn  |
| SQLite        | `LIMIT/OFFSET`         | Mệnh đề WHERE tiêu chuẩn  |
| MSSQL         | `OFFSET/FETCH NEXT`    | Mệnh đề `TOP`             |

## Các thay đổi không tương thích ngược {#breaking-changes}

:::warning{title="Thay đổi không tương thích ngược"}
Mặc dù v0.7 phần lớn tương thích ngược, vẫn có một vài thay đổi không tương thích ngược bạn cần lưu ý.
:::

### 1. Phụ thuộc gói (Package Dependencies) {#1-package-dependencies}

`@kysera/executor` hiện là nền tảng của hệ thống plugin:

- `@kysera/repository` và `@kysera/dal` khai báo nó như một **regular dependency** — gói này được cài đặt tự động cùng với chúng
- Các gói plugin (`@kysera/soft-delete`, `@kysera/rls`, v.v.) khai báo nó như một **peer dependency**

**Hành động cần thiết:** Chỉ cần thêm `@kysera/executor` một cách tường minh nếu bạn import trực tiếp từ nó (ví dụ `createExecutor`), hoặc nếu trình quản lý gói của bạn không tự động cài đặt peer dependency:

```bash
pnpm add @kysera/executor
```

### 2. Thay đổi kiến trúc Plugin {#2-plugin-architecture-changes}

**v0.6:** Các plugin được truyền trực tiếp vào `createORM()` hoặc các repository factory.

**v0.7:** Các plugin được nạp qua `createExecutor()` trước, sau đó executor được truyền vào `createORM()`.

**Trước (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Sau (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="API đơn giản hóa"}
Thực tế, ở v0.7, `createORM()` vẫn nhận trực tiếp plugins để tiện sử dụng! Cả hai cách tiếp cận đều hoạt động:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Hãy dùng **Cách 2** nếu bạn đang sử dụng cả hai mô hình Repository và DAL với các plugin dùng chung.
:::

### 3. Hỗ trợ Plugin cho DAL {#3-dal-plugin-support}

**v0.6:** Các truy vấn DAL **không hỗ trợ plugin**. Mọi việc lọc dữ liệu đều phải làm thủ công.

**v0.7:** Các truy vấn DAL hỗ trợ plugin thông qua `createExecutor()`.

**Trước (v0.6) - Lọc thủ công:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Sau (v0.7) - Lọc tự động:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. Phân trang MSSQL yêu cầu ORDER BY {#4-mssql-pagination-requires-order-by}

Cú pháp `OFFSET/FETCH NEXT` của MSSQL **bắt buộc** phải có mệnh đề `ORDER BY`:

**Trước (v0.6) - Có thể chạy không cần ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Sau (v0.7) - MSSQL yêu cầu ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Chỉ định Dialect"}
Tham số `dialect` **không** được tự động nhận diện — `paginate` và `paginateCursor` sẽ phát sinh SQL dạng `LIMIT/OFFSET` tiêu chuẩn trừ khi bạn truyền nó vào. PostgreSQL, MySQL và SQLite hoạt động mà không cần tham số này; trên MSSQL, bạn bắt buộc phải truyền `dialect: 'mssql'`. Để xác định dialect tại runtime, hãy dùng `detectDialect(db)` từ `@kysera/core`.
:::

## Các bước nâng cấp {#migration-steps}

### Bước 1: Cập nhật các gói phụ thuộc {#step-1-update-dependencies}

Cập nhật toàn bộ các gói Kysera lên v0.7.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Điểm mới trong v0.7:**
- Hiện cần có `@kysera/executor` nếu sử dụng plugin

### Bước 2: Cập nhật câu lệnh Import {#step-2-update-imports}

Không cần thay đổi import cho các cách dùng cơ bản. Nếu bạn đang sử dụng plugin, bạn có thể muốn import `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Bước 3: Cập nhật mô hình Repository (Nếu dùng Plugin) {#step-3-update-repository-pattern-if-using-plugins}

Nếu bạn đang sử dụng mô hình Repository cùng với plugin:

**Trước (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Sau (v0.7) - Phương án 1 (Tương thích ngược):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Sau (v0.7) - Phương án 2 (Khuyên dùng cho DAL + Repository):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Tại sao chọn Phương án 2?** Nếu bạn sử dụng cả hai mô hình Repository và DAL, Phương án 2 cho phép bạn **dùng chung cùng một executor và các plugin** trên cả hai mô hình.

### Bước 4: Cập nhật mô hình DAL (Hỗ trợ Plugin MỚI) {#step-4-update-dal-pattern-new-plugin-support}

Mô hình DAL hiện đã hỗ trợ plugin thông qua `createExecutor`:

**Trước (v0.6) - Không có Plugin:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Sau (v0.7) - Có Plugin:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Transaction cũng hoạt động:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Bước 5: Cập nhật phân trang cho MSSQL (Nếu áp dụng) {#step-5-update-pagination-for-mssql-if-applicable}

Nếu bạn đang dùng MSSQL, hãy đảm bảo mọi truy vấn phân trang theo offset đều có mệnh đề `ORDER BY`:

**Trước (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Sau (v0.7) - MSSQL yêu cầu ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Phân trang theo Cursor (Tối ưu cho MSSQL):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Bước 6: Cập nhật các bài kiểm thử {#step-6-update-tests}

Nếu bạn đang kiểm thử với plugin, hãy cập nhật phần thiết lập kiểm thử của mình:

**Trước (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Sau (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Dọn dẹp tài nguyên"}
Luôn gọi `destroyExecutor(executor)` trong các bài kiểm thử hoặc khi tắt ứng dụng để dọn dẹp tài nguyên của plugin (kết nối, bộ định thời, v.v.). `executor.destroy()` chỉ hủy thực thể Kysely bên dưới — nó **không** chạy các hook `onDestroy` của plugin.
:::

## Các tính năng mới trong v0.7 {#new-features-in-v07}

### 1. Mô hình CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Giờ đây bạn có thể sử dụng cả hai mô hình Repository và DAL trong cùng một ứng dụng với **các plugin dùng chung**:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Lợi ích:**
- Repository cho các thao tác ghi (với các phương thức mở rộng như `softDelete()`, `restore()`)
- DAL cho các thao tác đọc phức tạp (suy luận kiểu tốt hơn, chi phí phụ trội thấp hơn)
- Plugin dùng chung giữa cả hai mô hình
- Một transaction duy nhất trải dài qua cả hai mô hình

### 2. Cấu hình Executor {#2-executor-configuration}

Cấu hình hành vi plugin tại runtime:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Các Hook vòng đời của Plugin {#3-plugin-lifecycle-hooks}

Plugin hiện hỗ trợ các hook vòng đời `onInit` và `onDestroy`:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Kiểm tra hợp lệ Plugin {#4-plugin-validation}

Cơ chế kiểm tra hợp lệ tự động cho plugin giúp phát hiện xung đột và các phụ thuộc bị thiếu:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Các bước kiểm tra:**
- Trùng tên plugin
- Thiếu phụ thuộc
- Các plugin xung đột nhau
- Phụ thuộc vòng tròn (circular dependencies)

### 5. Truy cập cơ sở dữ liệu thô {#5-raw-database-access}

Bỏ qua các bộ chặn plugin khi cần thiết:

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

**Trường hợp sử dụng:**
- Các thao tác quản trị cần quyền truy cập toàn bộ cơ sở dữ liệu
- Các truy vấn nội bộ của plugin (tránh lọc hai lần)
- Các truy vấn đòi hỏi hiệu năng tối đa

### 6. Kiểm thử đa cơ sở dữ liệu {#6-multi-database-testing}

Khi kiểm tra quá trình nâng cấp trên mã nguồn Kysera hiện tại, hãy chạy bộ
kiểm thử đa cơ sở dữ liệu trên các dịch vụ dùng một lần. Lệnh gốc ủy quyền cho
`xec test-docker`. Docker Compose cung cấp sẵn PostgreSQL và MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Nếu CI đã khởi tạo sẵn các dịch vụ kiểm thử chuyên dụng, hãy cấu hình host và
port, chờ dịch vụ sẵn sàng rồi chạy trực tiếp bộ kiểm thử.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Thông báo ngừng hỗ trợ (Deprecation) {#deprecation-notices}

### 1. Truyền trực tiếp thực thể Kysely khi dùng Plugin (Khuyến cáo nhẹ) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Nội dung sắp ngừng hỗ trợ:**
Truyền thực thể Kysely thô vào Repository hoặc DAL khi đang sử dụng plugin.

**Hành vi hiện tại (v0.7):**
Vẫn hoạt động, nhưng các plugin sẽ không chặn các truy vấn trong DAL.

**Cách tiếp cận khuyến nghị:**
Sử dụng `createExecutor()` để được hỗ trợ plugin:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Lộ trình:**
- v0.7: Khuyến cáo nhẹ (cảnh báo trong tài liệu)
- v0.8: Cảnh báo deprecation trên console
- v1.0: Có thể bắt buộc dùng executor cho plugin

### 2. Các hàm trợ giúp trong @kysera/dialects (Khuyến cáo nhẹ) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Nội dung sắp ngừng hỗ trợ:**
Các hàm trợ giúp như `tableExists(db, table, dialect)`.

**Cách tiếp cận khuyến nghị:**
Sử dụng mô hình adapter:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Lộ trình:**
- v0.7: Khuyến cáo nhẹ (đề xuất trong tài liệu)
- Các phiên bản tương lai: Có thể bị loại bỏ để chuyển sang mô hình adapter

## Khắc phục sự cố {#troubleshooting}

### Sự cố: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Nguyên nhân:** Thiếu peer dependency.

**Giải pháp:** Cài đặt `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Sự cố: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Nguyên nhân:** Cú pháp `OFFSET/FETCH NEXT` của MSSQL yêu cầu phải có mệnh đề ORDER BY.

**Giải pháp:** Thêm `.orderBy()` vào truy vấn của bạn:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Sự cố: Plugin không được áp dụng trong các truy vấn DAL {#issue-plugins-not-applying-in-dal-queries}

**Nguyên nhân:** Đang truyền thực thể Kysely thô thay vì executor.

**Giải pháp:** Tạo executor và truyền vào các truy vấn DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Sự cố: Rò rỉ bộ nhớ trong kiểm thử {#issue-memory-leak-in-tests}

**Nguyên nhân:** Không hủy executor sau khi kiểm thử xong.

**Giải pháp:** Gọi `destroyExecutor(executor)` trong phần dọn dẹp:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Sự cố: Lỗi kiểu dữ liệu sau khi nâng cấp {#issue-type-errors-after-upgrade}

**Nguyên nhân:** Định nghĩa kiểu đã lỗi thời.

**Giải pháp:** Xóa bộ nhớ đệm và build lại:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Các lưu ý về hiệu năng {#performance-considerations}

### Không có chi phí phụ trội khi không dùng Plugin {#zero-overhead-when-no-plugins}

Executor có **chi phí phụ trội bằng 0** khi không có plugin nào được đăng ký hoặc khi các plugin không sử dụng interceptor:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Chi phí phụ trội khi chặn bằng Plugin {#plugin-interception-overhead}

Kết quả benchmark (so với Kysely thuần):

| Kịch bản                 | Chi phí phụ trội |
| ------------------------ | ---------------- |
| Kysely thuần             | 1.0x             |
| Executor không có plugin | ~1.0x            |
| Executor với 1 plugin    | ~1.1x            |
| Executor với 3 plugin    | ~1.2x            |
| Executor với 5 plugin    | ~1.3x            |

**Tối ưu hóa:** Chỉ sử dụng các plugin cụ thể ở những nơi cần thiết, không áp dụng toàn cục.

### Hiệu năng Transaction {#transaction-performance}

Các transaction kế thừa plugin với chi phí phụ trội tối thiểu:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Cập nhật về kiểm thử {#testing-updates}

### Kiểm thử đa cơ sở dữ liệu {#multi-database-testing}

Để đưa SQL Server thử nghiệm vào cùng với PostgreSQL và MySQL trong
bản checkout Kysera hiện tại, hãy sử dụng cùng [thiết lập Docker](/vi/docs/guides/multi-database#docker-setup)
với `--mssql`. Xec đảm nhiệm việc khởi động, thực thi kiểm thử và dọn dẹp.

```bash
pnpm test:docker --mssql
```

### Tiện ích kiểm thử {#test-utilities}

Các tiện ích kiểm thử mới trong phiên bản v0.7:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Các bước tiếp theo {#next-steps}

Sau khi nâng cấp lên v0.7:

1. **Đọc tài liệu về Executor:** [Tài liệu tham khảo API](/vi/docs/api/executor)
2. **Khám phá khả năng của Plugin:** [Tổng quan về Plugin](/vi/docs/plugins/overview)
3. **Xem lại các thực hành tốt nhất:** [Hướng dẫn thực hành tốt nhất](/vi/docs/guides/best-practices)
4. **Thử nghiệm mẫu CQRS-lite:** [Hướng dẫn Repository so với DAL](/vi/docs/guides/dal-vs-repository)
5. **Kiểm tra hỗ trợ MSSQL:** [Dialects API](/vi/docs/api/dialects)

## Nhận trợ giúp {#getting-help}

Nếu bạn gặp sự cố trong quá trình nâng cấp:

- **Tài liệu:** Xem [Tài liệu tham khảo API](/vi/docs/api/overview)
- **GitHub Issues:** [Báo lỗi hoặc đặt câu hỏi](https://github.com/kysera-dev/kysera/issues)

## Xem thêm {#see-also}

- [Executor API](/vi/docs/api/executor) - Tài liệu tham khảo đầy đủ về executor
- [Repository API](/vi/docs/api/repository) - Tài liệu tham khảo về mẫu Repository
- [DAL API](/vi/docs/api/dal) - Tài liệu tham khảo về DAL theo hướng hàm (functional DAL)
- [Thực hành tốt nhất](/vi/docs/guides/best-practices) - Các mẫu thiết kế cho môi trường production
- [Repository so với DAL](/vi/docs/guides/dal-vs-repository) - So sánh hai mẫu thiết kế
- [Hướng dẫn phân trang](/vi/docs/guides/pagination) - Hỗ trợ phân trang cho MSSQL
- [Dialects API](/vi/docs/api/dialects) - Hỗ trợ đa cơ sở dữ liệu
