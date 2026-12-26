---
title: "Tổng quan"
description: "Các khái niệm cốt lõi và kiến trúc của Kysera"
slug: "/vi/docs/core-concepts/overview"
locale: "vi"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Tổng quan các khái niệm cốt lõi {#core-concepts-overview}


Kysera là một **bộ công cụ truy cập dữ liệu an toàn kiểu (type-safe)** được xây dựng trên kiến trúc phân lớp, cho phép bạn chỉ sử dụng những gì mình cần mà vẫn đảm bảo an toàn kiểu hoàn toàn và sẵn sàng cho môi trường production.

:::info{title="Kysera KHÔNG phải là gì"}
Kysera **không phải là một ORM truyền thống**. Nó không có:

- Ánh xạ thực thể (Entity mapping) hay mẫu Active Record
- Unit of Work hay Identity Map
- Tải lười (Lazy loading) hay tự động tải quan hệ
- Quản lý trạng thái ẩn hay theo dõi thay đổi (change tracking)

Thay vào đó, Kysera cung cấp các mẫu gọn nhẹ (Repository, DAL) và các plugin trên nền tảng trình tạo truy vấn của Kysely.
:::

## Kiến trúc phân lớp {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

Các lớp là các mức độ áp dụng, không phải các phụ thuộc gói — mỗi lớp đều là tùy chọn, và các gói hạ tầng nằm bên cạnh ngăn xếp thay vì bên trong nó (không có thành phần nào khác phụ thuộc vào chúng). Xem [Kiến trúc](/vi/docs/core-concepts/architecture) để biết đồ thị phụ thuộc thực tế.

### Lớp 0: Nền tảng Kysely {#layer-0-kysely-foundation}

Bạn có thể sử dụng trực tiếp Kysely mà không cần bất kỳ lớp bọc Kysera nào:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Lớp 1: Tiện ích cốt lõi {#layer-1-core-utilities}

Gói cốt lõi tối giản (~8KB) cung cấp các tiện ích thiết yếu:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Lớp 2: Lớp nền tảng - Thực thi thống nhất {#layer-2-foundation-layer---unified-execution}

Gói `@kysera/executor` là **nền tảng** cho hệ thống plugin của Kysera, cung cấp một lớp bọc nhận biết plugin xung quanh Kysely:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Các tính năng chính:**

- **Chặn và xử lý truy vấn (Query Interception)** - Plugin có thể chỉnh sửa truy vấn trước khi thực thi
- **Không tốn chi phí phụ (Zero Overhead)** - Không ảnh hưởng hiệu năng khi không có plugin chặn truy vấn nào được đăng ký
- **An toàn kiểu (Type Safe)** - Hỗ trợ đầy đủ TypeScript và giữ nguyên các kiểu của Kysely
- **Lan truyền giao dịch (Transaction Propagation)** - Plugin tự động hoạt động bên trong các transaction
- **Kiểm tra hợp lệ Plugin** - Phát hiện xung đột, thiếu phụ thuộc và phụ thuộc vòng

**Tại sao `@kysera/executor` là nền tảng:**

- **Kích hoạt hệ thống Plugin thống nhất** - Plugin hoạt động với cả hai mẫu Repository và DAL
- **Chặn và xử lý truy vấn** - Tự động lọc dữ liệu (xóa mềm, RLS) mà không cần sửa code
- **Phụ thuộc tối thiểu** - Gói tập trung mà cả `@kysera/dal` và `@kysera/repository` đều phụ thuộc vào
- **Lan truyền giao dịch** - Plugin tự động hoạt động trong các transaction lồng nhau

### Lớp 1.5: Hạ tầng (Tùy chọn kích hoạt) {#layer-15-infrastructure-opt-in}

Bổ sung các tiện ích cho môi trường production từ các gói riêng biệt:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Lớp 3: Truy cập dữ liệu {#layer-3-data-access}

Chọn phong cách truy cập dữ liệu của bạn:

**Mẫu Repository** - CRUD có cấu trúc kèm kiểm tra hợp lệ và **hỗ trợ plugin đầy đủ**:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**DAL hướng hàm (Functional DAL)** - Truy vấn suy luận kiểu kèm **hỗ trợ chặn truy vấn** thông qua `KyseraExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Lựa chọn giữa Repository và DAL"}
Cả hai mẫu hiện đều hỗ trợ các plugin chặn truy vấn thông qua `@kysera/executor`:

- **Repository**: Các bộ chặn truy vấn + phương thức mở rộng (ví dụ: `repo.softDelete()`)
- **DAL với KyseraExecutor**: Chỉ hỗ trợ các bộ chặn truy vấn (tự động lọc)
- **DAL không có KyseraExecutor**: Không hỗ trợ plugin (tự xử lý mọi thứ thủ công)

Hãy dùng **Repository** khi bạn cần các phương thức mở rộng và xác thực dữ liệu.
Hãy dùng **DAL với KyseraExecutor** khi bạn cần tính năng lọc của plugin mà không muốn thêm tầng trừu tượng của repository.
Xem [Hướng dẫn so sánh Repository và DAL](/vi/docs/guides/dal-vs-repository) để có so sánh chi tiết.
:::

### Lớp 4: Plugin {#layer-4-plugins}

Mở rộng chức năng của repository bằng các plugin:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Các khái niệm chính {#key-concepts}

### Lớp thực thi thống nhất {#unified-execution-layer}

Gói `@kysera/executor` cung cấp `KyseraExecutor`, một lớp bọc nhận biết plugin xung quanh Kysely:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Điều này cho phép:

1. **Chặn và xử lý bởi plugin** - Chỉnh sửa truy vấn trước khi thực thi
2. **Lan truyền giao dịch** - Plugin tự động hoạt động bên trong các transaction
3. **Hệ thống plugin thống nhất** - Cùng một plugin hoạt động được với cả mẫu Repository và DAL

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Các loại Plugin:**

- **Bộ chặn truy vấn (Query Interceptors)** (`interceptQuery`) - Hoạt động với cả Repository và DAL
- **Phần mở rộng Repository (Repository Extensions)** (`extendRepository`) - Chỉ hoạt động với Repository

### Mẫu Executor (Cũ) {#executor-pattern-legacy}

Kiểu `Executor` cho phép các hàm factory hoạt động với cả Kysely và Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Mẫu này hiện được nâng cấp bởi `KyseraExecutor`, mở rộng nó với khả năng hỗ trợ plugin:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Xác thực thông minh {#smart-validation}

Kysera sử dụng chiến lược xác thực thông minh để đạt hiệu năng tối ưu:

- **Xác thực đầu vào**: Luôn bật (kiểm tra dữ liệu người dùng)
- **Xác thực đầu ra**: Có thể cấu hình (môi trường phát triển so với production)

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Ánh xạ kiểu dữ liệu {#type-mapping}

Kysera duy trì an toàn kiểu hoàn toàn thông qua hệ thống kiểu ba lớp:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Tiếp theo {#whats-next}

- [Kiến trúc](/vi/docs/core-concepts/architecture) - Tìm hiểu sâu về kiến trúc
- [Mẫu Repository](/vi/docs/core-concepts/repository-pattern) - Tìm hiểu về các repository
- [Repository và DAL](/vi/docs/guides/dal-vs-repository) - Chọn mẫu truy cập dữ liệu phù hợp
- [Giao dịch](/vi/docs/core-concepts/transactions) - Xử lý transaction
- [Xác thực dữ liệu](/vi/docs/core-concepts/validation) - Các chiến lược xác thực
- [Xử lý lỗi](/vi/docs/core-concepts/error-handling) - Các loại lỗi và cách phân tích
