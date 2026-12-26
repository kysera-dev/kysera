---
title: "Tổng quan API"
description: "Tổng quan tài liệu tham chiếu API cho tất cả các gói Kysera"
slug: "/vi/docs/api/overview"
locale: "vi"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Tài liệu tham chiếu API {#api-reference}

Tài liệu API đầy đủ cho tất cả các gói Kysera.

:::info{title="Kysera là gì?"}
Kysera là một **bộ công cụ truy cập dữ liệu an toàn kiểu (type-safe)** được xây dựng trên Kysely, không phải là một ORM truyền thống. Nó cung cấp các mẫu có thể kết hợp (Repository, DAL) và các plugin cho các tính năng cơ sở dữ liệu phổ biến, đồng thời vẫn duy trì triết lý gọn nhẹ và khả năng kiểm soát SQL toàn diện của Kysely.
:::

:::tip{title="Lớp thực thi hợp nhất"}
Kysera hiện có **Lớp thực thi hợp nhất (Unified Execution Layer)** được hỗ trợ bởi `@kysera/executor`. Gói nền tảng này cho phép các plugin hoạt động liền mạch với cả hai mẫu Repository và DAL thông qua cơ chế chặn truy vấn (query interception). [Tìm hiểu thêm về kiến trúc](#architecture-overview).
:::

## Tổng quan kiến trúc {#architecture-overview}

Kysera tuân theo kiến trúc phân lớp với `@kysera/executor` làm nền tảng:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Các khái niệm chính:**

- **@kysera/executor** bao bọc các thực thể Kysely với khả năng chặn (interception) của plugin
- **Bộ chặn truy vấn (Query interceptors)** (ví dụ: bộ lọc xóa mềm, chính sách RLS) áp dụng cho các lệnh gọi builder được hỗ trợ thông qua executor trong cả mã Repository và DAL. Xem [giới hạn chặn truy vấn](/vi/docs/api/executor#limitations).
- **Phần mở rộng Repository** cung cấp các phương thức như `repo.softDelete()` và `repo.restore()`, đồng thời bao bọc các thao tác ghi của repository để quản lý dấu thời gian và ghi nhật ký kiểm toán (audit logging).

## Danh mục gói {#package-index}

### Các gói cốt lõi {#core-packages}

| Gói                                           | Mô tả                                                             | Kích thước gói |
| --------------------------------------------- | ----------------------------------------------------------------- | -------------- |
| [@kysera/core](/vi/docs/api/core)             | Các tiện ích cốt lõi - lỗi, phân trang, logger, kiểu dữ liệu      | ~8 KB          |
| [@kysera/executor](/vi/docs/api/executor)     | **Nền tảng**: Lớp thực thi plugin hợp nhất                        | ~8 KB          |
| [@kysera/repository](/vi/docs/api/repository) | Mẫu Repository tích hợp kiểm tra tính hợp lệ (validation)         | ~22 KB         |
| [@kysera/dal](/vi/docs/api/dal)               | Lớp truy cập dữ liệu theo hướng hàm (Functional Data Access Layer) | ~4 KB          |

### Các gói hạ tầng {#infrastructure-packages}

| Gói                                           | Mô tả                                                                   | Kích thước gói |
| --------------------------------------------- | ----------------------------------------------------------------------- | -------------- |
| [@kysera/infra](/vi/docs/api/infra)           | Kiểm tra tình trạng (health check), thử lại, circuit breaker, tắt an toàn | ~12 KB         |
| [@kysera/dialects](/vi/docs/api/dialects)     | Tiện ích theo từng dialect - PostgreSQL, MySQL, SQLite, MSSQL           | ~22 KB         |
| [@kysera/debug](/vi/docs/api/debug)           | Ghi log truy vấn, phân tích hiệu năng, định dạng SQL                    | ~5 KB          |
| [@kysera/testing](/vi/docs/api/testing)       | Tiện ích kiểm thử và factory                                            | ~6 KB          |
| [@kysera/migrations](/vi/docs/api/migrations) | Hệ thống migration cơ sở dữ liệu                                        | ~12 KB         |

### Các gói plugin {#plugin-packages}

| Gói                                             | Mô tả                                                                    | Kích thước gói |
| ----------------------------------------------- | ------------------------------------------------------------------------ | -------------- |
| [@kysera/soft-delete](/vi/docs/api/soft-delete) | Chức năng xóa mềm (soft delete)                                          | ~4 KB          |
| [@kysera/timestamps](/vi/docs/api/timestamps)   | Quản lý dấu thời gian tự động                                            | ~4 KB          |
| [@kysera/audit](/vi/docs/api/audit)             | Ghi nhật ký kiểm toán toàn diện                                          | ~12 KB         |
| [@kysera/rls](/vi/docs/api/rls)                 | Bảo mật cấp dòng (Row-Level Security) cho đa khách hàng (multi-tenancy)  | ~53 KB         |

## @kysera/core {#kyseracore}

Các tiện ích cốt lõi bao gồm xử lý lỗi, phân trang và ghi log.

| Mô-đun                                                  | Mô tả                            |
| ------------------------------------------------------- | -------------------------------- |
| [Lỗi (Errors)](/vi/docs/api/core/errors)                | Phân tích lỗi đa cơ sở dữ liệu   |
| [Phân trang (Pagination)](/vi/docs/api/core/pagination) | Phân trang theo offset và cursor |
| [Logger](/vi/docs/api/core/logger)                      | Giao diện ghi log có thể cấu hình |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Quan hệ phụ thuộc giữa các gói {#package-dependencies}

Hiểu rõ hệ thống phân cấp phụ thuộc giúp bạn chọn đúng gói cần dùng. Mũi tên nét liền là phụ thuộc lúc chạy (runtime dependencies); mũi tên nét đứt là phụ thuộc ngang hàng (peer dependencies) hoặc import chỉ dùng kiểu:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Cả bốn gói plugin đều phụ thuộc vào `@kysera/core` lúc chạy và khai báo `@kysera/executor` là peer dependency bắt buộc cho giao diện `Plugin`; `@kysera/audit`, `@kysera/rls` và `@kysera/timestamps` cũng khai báo `@kysera/repository` là peer cho các phần mở rộng repository của chúng. Ở lớp hạ tầng, mọi gói đều phụ thuộc vào `@kysera/core`, và `@kysera/testing` còn khai báo thêm `@kysera/executor` và `better-sqlite3` làm peer.

:::note
`@kysera/core` liệt kê `@kysera/executor` trong `dependencies` của npm, nhưng chỉ import kiểu từ đó — không có mã thực thi nào của executor được đưa vào các bundle cốt lõi.
:::

**Khả năng của plugin:**

| Tính năng plugin                            | Hoạt động với Repository | Hoạt động với DAL    |
| ------------------------------------------- | ------------------------ | -------------------- |
| Bộ chặn truy vấn (`interceptQuery`)         | ✅ Có                    | ✅ Có (qua executor) |
| Phần mở rộng Repository (`extendRepository`) | ✅ Có                    | ❌ Không             |

**Ví dụ:**

- `@kysera/soft-delete`: Tự động lọc hoạt động trong cả hai; phương thức `repo.softDelete()` chỉ có trong Repository
- `@kysera/rls`: Các chính sách RLS hoạt động trong cả hai; các phương thức kiểm tra hợp lệ chỉ có trong Repository
- `@kysera/timestamps`: Chỉ dành cho Repository (không cần chặn truy vấn)
- `@kysera/audit`: Chỉ dành cho Repository (không cần chặn truy vấn)

## @kysera/executor {#kyseraexecutor}

**Gói nền tảng** - Lớp thực thi plugin hợp nhất cho phép plugin hoạt động với cả hai mẫu Repository và DAL. [Tài liệu đầy đủ →](/vi/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Khái niệm cốt lõi:** Bao bọc các thực thể Kysely với cơ chế chặn của plugin, cho phép tự động sửa đổi truy vấn (lọc, áp dụng chính sách) trước khi thực thi trong khi vẫn giữ nguyên toàn bộ tính an toàn kiểu.

**Tính năng chính:**

- Không phát sinh chi phí phụ (zero overhead) khi không có plugin chặn nào được đăng ký
- Tự động kiểm tra tính hợp lệ của plugin (xung đột, phụ thuộc, phụ thuộc vòng)
- Lan truyền giao dịch (transaction propagation) - các plugin tự động hoạt động trong giao dịch
- Thứ tự ưu tiên của plugin và phân giải phụ thuộc
- `getRawDb()` để bỏ qua các bộ chặn khi cần thiết

**Ví dụ nhanh:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Triển khai mẫu repository an toàn kiểu với hỗ trợ plugin đầy đủ. [Tài liệu đầy đủ →](/vi/docs/api/repository)

| Mô-đun                                                            | Mô tả                          |
| ----------------------------------------------------------------- | ------------------------------ |
| [Factory](/vi/docs/api/repository/factory)                        | Các hàm factory tạo repository |
| [Kiểm tra hợp lệ (Validation)](/vi/docs/api/repository/validation) | Các tiện ích kiểm tra hợp lệ   |
| [Kiểu (Types)](/vi/docs/api/repository/types)                     | Các định nghĩa kiểu            |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Tích hợp plugin:** Sử dụng `@kysera/executor` ở tầng nội bộ, hỗ trợ cả bộ chặn truy vấn (`interceptQuery`) và phần mở rộng repository (`extendRepository`).

## @kysera/dal {#kyseradal}

Lớp truy cập dữ liệu theo hướng hàm (Functional Data Access Layer) cho các truy vấn có thể kết hợp với hỗ trợ bộ chặn truy vấn thông qua `KyseraExecutor`. [Tài liệu đầy đủ →](/vi/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Tích hợp plugin:** Hoạt động cùng `@kysera/executor` để hỗ trợ các plugin chặn truy vấn (xóa mềm, RLS, v.v.). Các plugin mở rộng repository không khả dụng trong DAL.

## @kysera/dialects {#kyseradialects}

Các tiện ích theo từng dialect cho PostgreSQL, MySQL, SQLite và MSSQL. [Tài liệu đầy đủ →](/vi/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Khái niệm cốt lõi:** Cung cấp một giao diện adapter hợp nhất cho các thao tác theo từng dialect, giúp viết mã có tính di động và hoạt động trên PostgreSQL, MySQL, SQLite và MSSQL.

**Tính năng chính:**

- Giao diện adapter hợp nhất cho tất cả các dialect được hỗ trợ
- Phân tích và tạo URL kết nối
- Kiểm tra cấu trúc cơ sở dữ liệu (tableExists, getTableColumns, getTables)
- Phát hiện lỗi (ràng buộc unique, khóa ngoại, not-null)
- Trình trợ giúp SQL theo từng dialect (escapeIdentifier, getCurrentTimestamp, formatDate)
- Tiện ích kiểm thử (truncateAllTables, getDatabaseSize)

**Ví dụ nhanh:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Các tiện ích hạ tầng cho ứng dụng production.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Các tiện ích gỡ lỗi và phân tích hiệu năng.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Các tiện ích kiểm thử cho ứng dụng Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Hệ thống migration cơ sở dữ liệu.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Các gói plugin {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Đánh dấu bản ghi là đã xóa mà không xóa khỏi cơ sở dữ liệu.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Quản lý dấu thời gian tự động.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Ghi nhật ký kiểm toán toàn diện.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Bảo mật cấp dòng (Row-Level Security) cho các ứng dụng đa khách hàng (multi-tenant).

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

## Tham chiếu nhanh {#quick-reference}

### Tạo Repository {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Các schema Zod thuần không đáp ứng giao diện `ValidationSchema` mà `schemas` yêu cầu — hãy bao bọc chúng bằng `zodAdapter()` (hoặc `valibotAdapter()` / `typeboxAdapter()` cho các trình kiểm tra hợp lệ khác).

### Sử dụng plugin (Cách tiếp cận hợp nhất) {#using-plugins-unified-approach}

Với Lớp thực thi hợp nhất, hãy tạo một executor cùng các plugin hoạt động xuyên suốt cả Repository và DAL:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Các điểm chính:**

- **Các plugin chặn truy vấn** (soft-delete, RLS) → Thêm vào executor
- **Các plugin mở rộng repository** (timestamps, audit) → Thêm vào `createORM` (bộ chứa plugin)
- Cả hai mẫu đều dùng chung các bộ chặn truy vấn để đảm bảo hành vi nhất quán
- `createORM` là một bộ chứa plugin / trình quản lý repository, không phải là một ORM truyền thống

### Xử lý lỗi {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Kiểm tra tình trạng (Health Checks) {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Phân trang {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Giao dịch với plugin {#transactions-with-plugins}

Sử dụng đối tượng quản lý giao dịch (transaction handle) cho mọi thao tác ghi và ngữ cảnh callback cho mọi thao tác đọc của DAL.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Tương thích phiên bản {#version-compatibility}

| Gói                   | Kysely                       | Node.js    | Bun     |
| --------------------- | ---------------------------- | ---------- | ------- |
| Tất cả 13 thư viện    | `>=0.29.0` (peer)            | `>=22`     | `>=1.0` |
| `@kysera/cli` 0.10.7  | `^0.29.10` (phụ thuộc lúc chạy) | `>=22.18.0` | `>=1.0` |

Workspace sử dụng Kysely 0.29.10. Zod `^4.3.6` là bắt buộc đối với `@kysera/migrations` và tùy chọn đối với `@kysera/repository`. Xem [Node.js, Bun và Deno](/vi/docs/guides/runtimes) để biết ma trận kiểm thử driver và runtime.
## Hỗ trợ cơ sở dữ liệu {#database-support}

Bảng sau tóm tắt các tính năng của cơ sở dữ liệu. Mức độ hỗ trợ ở từng helper sẽ khác nhau. Cụ thể, các [helper upsert của repository](/vi/docs/api/repository#upsert-helpers) yêu cầu chỉ định rõ đích `ON CONFLICT`, và repository không chuyển đổi `RETURNING` sang `OUTPUT` của SQL Server.

| Tính năng          | PostgreSQL              | MySQL        | SQLite       | MSSQL             |
| ------------------ | ----------------------- | ------------ | ------------ | ----------------- |
| Mệnh đề RETURNING  | Hỗ trợ gốc              | Mô phỏng     | Hỗ trợ gốc   | OUTPUT            |
| Cột JSONB          | Hỗ trợ gốc              | Kiểu JSON    | TEXT         | NVARCHAR          |
| Chỉ mục một phần   | Hỗ trợ                  | Hạn chế      | Hỗ trợ       | Có lọc (Filtered) |
| Bảo mật cấp hàng   | Hỗ trợ gốc + Ứng dụng   | Cấp ứng dụng | Cấp ứng dụng | Cấp ứng dụng      |
| Kiểu Boolean       | true/false              | 1/0          | 1/0          | BIT (1/0)         |
| Phân trang         | LIMIT/OFFSET            | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH      |
