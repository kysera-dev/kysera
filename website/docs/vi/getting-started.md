---
title: "Bắt đầu"
description: "Cài đặt Kysera, cấu hình driver và chạy truy vấn PostgreSQL đầu tiên của bạn"
slug: "/vi/docs/getting-started"
locale: "vi"
canonicalId: "getting-started"
canonicalSha256: "0ce78d73cdd96e50"
---

# Bắt đầu {#getting-started}

Cài đặt Kysera 0.10.7 và chạy truy vấn PostgreSQL đầu tiên bằng mẫu Repository hoặc tầng truy cập dữ liệu hàm (functional DAL).

## Cài đặt {#installation}

### Yêu cầu hệ thống {#prerequisites}

- **Runtime**: Node.js >=22.0.0 cho các thư viện và >=22.18.0 cho CLI và các starter. Xem [hỗ trợ runtime](/vi/docs/guides/runtimes) cho Bun và Deno.
- **TypeScript**: ^6.0.3 (khuyến nghị)
- **Hệ thống module**: Chỉ hỗ trợ ESM (không hỗ trợ CommonJS)

Registry Omnitron phân phối `@kysera/*`, `@xec-sh/*` và `@omnitron-dev/*` và làm proxy cho các gói bên thứ ba công khai. Việc cài đặt không yêu cầu tài khoản hay token. Hãy giữ các scope riêng tư không liên quan được gán tới registry được ủy quyền của chúng trước khi đổi registry mặc định. Gộp các thiết lập sau vào cấu hình dự án.

Với npm, hãy dùng tệp `.npmrc` của dự án.

```ini
registry=https://registry.omnitron.dev/
```

Với pnpm 12, hãy cấu hình registry mặc định và theo scope trong `pnpm-workspace.yaml`.

```yaml
registries:
  https://registry.omnitron.dev/:
    scopes: ["@", "@omnitron-dev", "@xec-sh", "@kysera"]
```

Giữ tất cả các gói Kysera ở cùng một bản phát hành. Commit lockfile của bạn. Nếu trình quản lý gói áp dụng thời gian phát hành tối thiểu, hãy đợi phiên bản đủ điều kiện trước khi cài đặt.

### Bước 1: Cài đặt các dependency cốt lõi {#step-1-install-core-dependencies}

```bash
# PostgreSQL
npm install kysely@^0.29.10 pg@^8.23.1
npm install -D @types/pg@^8.23.1

# MySQL
# npm install kysely@^0.29.10 mysql2@^3.27.0

# SQLite
# npm install kysely@^0.29.10 better-sqlite3@^13.2.0
# npm install -D @types/better-sqlite3@^9.6.0
```

### Bước 2: Cài đặt nền tảng Kysera {#step-2-install-kysera-foundation}

```bash
npm install --save-exact @kysera/core@0.10.7 @kysera/executor@0.10.7
```

### Bước 3: Chọn mô hình của bạn (hoặc dùng cả hai) {#step-3-choose-your-pattern-or-use-both}

```bash
# Repository pattern (structured CRUD with validation)
npm install --save-exact @kysera/repository@0.10.7

# Functional DAL (type-inferred queries with context)
npm install --save-exact @kysera/dal@0.10.7

# Or install both for CQRS-lite pattern
```

### Bước 4: Thêm xác thực dữ liệu (Tùy chọn) {#step-4-add-validation-optional}

```bash
# Choose one validation library or none
npm install zod@^4.6.7                     # Popular schema validation (recommended)
# OR: npm install valibot                  # Lightweight alternative
# OR: npm install @sinclair/typebox        # JSON Schema based
```

### Bước 5: Thêm Plugin (Tùy chọn) {#step-5-add-plugins-optional}

```bash
npm install --save-exact @kysera/soft-delete@0.10.7
npm install --save-exact @kysera/audit@0.10.7
npm install --save-exact @kysera/timestamps@0.10.7
npm install --save-exact @kysera/rls@0.10.7
```

### Bước 6: Thêm hạ tầng (Tùy chọn) {#step-6-add-infrastructure-optional}

```bash
npm install --save-exact @kysera/infra@0.10.7
npm install --save-exact @kysera/debug@0.10.7
npm install --save-exact @kysera/dialects@0.10.7       # Adapter and introspection helpers
npm install --save-dev --save-exact @kysera/testing@0.10.7  # Test utilities
npm install --save-exact @kysera/migrations@0.10.7 zod@4.6.7  # Zod is a required peer for migrations
```

## Khởi động nhanh {#quick-start}

Các ví dụ sử dụng PostgreSQL, `@kysera/soft-delete` và `@kysera/timestamps`. Ví dụ repository cũng sử dụng Zod. Đặt `DATABASE_URL` thành chuỗi kết nối cơ sở dữ liệu của bạn.

### 1. Định nghĩa lược đồ cơ sở dữ liệu {#1-define-your-database-schema}

Các interface này mô tả các bảng đã có sẵn. Hãy tạo chúng trước với khóa chính tự sinh, ràng buộc duy nhất trên `users.email`, khóa ngoại từ `posts.user_id` tới `users.id`, giá trị mặc định dấu thời gian cho `created_at` và `updated_at`, cùng các cột `deleted_at` có thể null.

```typescript
import type { Generated } from 'kysely'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

### 2. Tạo kết nối cơ sở dữ liệu {#2-create-database-connection}

```typescript
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
```

### 3. Tạo Executor với các Plugin {#3-create-executor-with-plugins}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])
```

Soft delete lọc các lời gọi `selectFrom`, `updateTable` và `deleteFrom` hợp lệ thông qua executor. Plugin timestamps mở rộng các thao tác ghi của repository. Các lệnh chèn trực tiếp bằng DAL bên dưới dựa vào giá trị mặc định của cơ sở dữ liệu.

### 4. Lựa chọn A: Mô hình Repository {#4-option-a-repository-pattern}

```typescript
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { z } from 'zod'

// Define validation schemas
const userSchema = z.object({
  email: z.email(),
  name: z.string().min(1),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Create repository
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users' as const,
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>
```

### 4. Lựa chọn B: Mô hình Functional DAL {#4-option-b-functional-dal-pattern}

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define queries with type inference
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listUsers = createQuery((ctx: DbContext<Database>, limit: number = 10) =>
  ctx.db.selectFrom('users').selectAll().orderBy('id').limit(limit).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

const createPost = createQuery((
  ctx: DbContext<Database>,
  data: { user_id: number; title: string; content: string }
) => ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow())

// Share the executor's query interceptors.
const ctx = createContext(executor)
```

### 5. Sử dụng mô hình bạn đã chọn {#5-use-your-chosen-pattern}

#### Sử dụng mô hình Repository {#using-repository-pattern}

```typescript
// Create a user (timestamps added automatically)
const user = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})
// Result: { id: 1, email: '...', name: '...', created_at: Date, updated_at: Date, deleted_at: null }

// Find user by ID
const foundUser = await userRepo.findById(user.id)

// Update user (updated_at set automatically)
const updated = await userRepo.update(user.id, {
  name: 'John Smith'
})

// List all users (soft-deleted automatically excluded)
const users = await userRepo.findAll()

// Paginated listing — compose paginate() from @kysera/core with any query
import { paginate } from '@kysera/core'
const page = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), {
  page: 1,
  limit: 10
})
// page: { data, pagination: { page, limit, total, totalPages, hasNext, hasPrev } }

// Soft delete user (sets deleted_at instead of removing)
await userRepo.softDelete(user.id)

// Include soft-deleted records
const allUsers = await userRepo.findAllWithDeleted()

// Restore soft-deleted user
await userRepo.restore(user.id)
```

#### Sử dụng mô hình Functional DAL {#using-functional-dal-pattern}

```typescript
// Use a different address if you ran the repository example too.
const user = await createUser(ctx, {
  email: 'john.dal@example.com',
  name: 'John Doe'
})
// PostgreSQL supplies the timestamp defaults.

const foundUser = await getUser(ctx, user.id)
// executeTakeFirst() returns undefined if the row is missing or soft-deleted.

const users = await listUsers(ctx, 20)
// Automatically excludes soft-deleted records
```

## Sử dụng giao dịch (Transaction) {#using-transactions}

### Mô hình Repository với Transaction {#repository-pattern-with-transactions}

Sử dụng transaction của hàm callback cho mọi thao tác. Việc gọi `orm.createRepository()` trên ORM bên ngoài ở trong callback sẽ vẫn gắn nó với executor bên ngoài.

```typescript
await executor.transaction().execute(async trx => {
  const txUsers = userRepo.withTransaction(trx)
  const user = await txUsers.create({ email: 'jane@example.com', name: 'Jane Doe' })
  await trx.insertInto('posts').values({
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  }).execute()
  // An exception rolls back both writes.
})
```

### Functional DAL với Transaction {#functional-dal-with-transactions}

```typescript
import { withTransaction } from '@kysera/dal'

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  // All queries use the same transaction
  const user = await createUser(txCtx, {
    email: 'jane.dal@example.com',
    name: 'Jane Doe'
  })

  const post = await createPost(txCtx, {
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  })

  // If error occurs, both operations roll back
})
```

## Kết hợp nhiều Plugin {#combining-multiple-plugins}

Executor dùng chung các bộ chặn truy vấn (query interceptor) với cả hai mô hình. Các phần mở rộng repository chạy khi bạn tạo repository thông qua ORM. Trước khi bật audit, hãy [tạo bảng audit](/vi/docs/plugins/audit).

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'
import { createORM } from '@kysera/repository'
import { createContext } from '@kysera/dal'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at'
  }),
  auditPlugin({
    getUserId: () => currentUser ? String(currentUser.id) : null,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Now use with Repository pattern
const orm = await createORM<Database>(executor)
const userRepo = orm.createRepository(createUserRepository)

// OR use with DAL pattern
const ctx = createContext(executor)

// Both paths filter soft-deleted rows.
// Only the repository applies timestamp and audit extensions.
```

### Các phương thức riêng của Plugin {#plugin-specific-methods}

Một số plugin bổ sung các phương thức cho repository:

```typescript
// Soft delete methods (Repository pattern only)
await userRepo.softDelete(userId)        // Sets deleted_at timestamp
await userRepo.restore(userId)           // Clears deleted_at
await userRepo.findAllWithDeleted()      // Include soft-deleted records
await userRepo.findDeleted()             // Only soft-deleted records

// Audit methods (Repository pattern only)
const history = await userRepo.getAuditHistory(userId)
const entry = await userRepo.getAuditLog(auditId)
await userRepo.restoreFromAudit(auditId) // Restore old values

// Query filtering (works in both Repository and DAL)
const users = await listUsers(ctx)        // Automatically excludes soft-deleted
```

## Kiểm tra sức khỏe {#health-checks}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

// Monitor the same pool that the Kysely dialect uses.
const metricsPool = createMetricsPool(pool)

const health = await checkDatabaseHealth(db, metricsPool)
console.log(health)
// {
//   status: 'healthy',
//   checks: [{ name: 'database', status: 'pass', message: '...' }],
//   metrics: {
//     checkLatency: 12,
//     poolMetrics: {
//       totalConnections: 10, activeConnections: 2,
//       idleConnections: 8, waitingRequests: 0
//     }
//   },
//   timestamp: Date
// }
```

## Xử lý lỗi {#error-handling}

```typescript
import { DatabaseError, UniqueConstraintError, ForeignKeyError, NotFoundError } from '@kysera/core'
import { ZodError } from 'zod'

try {
  await userRepo.create({ email: 'duplicate@example.com', name: 'User' })
} catch (error) {
  if (error instanceof ZodError) {
    // Validation error from Zod schema
    console.error('Invalid input:', error.issues)
  } else if (error instanceof UniqueConstraintError) {
    console.error('Email already exists:', error.constraint)
  } else if (error instanceof ForeignKeyError) {
    console.error('Referenced record not found:', error.constraint)
  } else if (error instanceof NotFoundError) {
    console.error('Record not found')
  } else if (error instanceof DatabaseError) {
    console.error('Database error:', error.code, error.detail)
  } else {
    throw error
  }
}
```

## Phân trang {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset-based pagination
const page1 = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), { page: 1, limit: 20 })

// Cursor-based pagination (more efficient for large datasets)
const activeUsers = executor.selectFrom('users').selectAll()
const orderBy = [
  { column: 'created_at' as const, direction: 'desc' as const },
  { column: 'id' as const, direction: 'desc' as const }
]
const result = await paginateCursor(activeUsers, { orderBy, limit: 20 })
if (result.pagination.nextCursor) {
  const nextPage = await paginateCursor(activeUsers, {
    orderBy,
    limit: 20,
    cursor: result.pagination.nextCursor
  })
  console.log(nextPage.data)
}
```

## Mô hình CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

Tái sử dụng executor và repository từ ví dụ PostgreSQL trước đó. Áp dụng điều kiện soft-delete của bảng được join ngay trong phép join để những người dùng không có bài viết hiển thị nào vẫn được giữ lại trong kết quả.

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define complex read queries with DAL
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', join =>
      join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null)
    )
    .select(({ fn }) => [
      'users.id',
      'users.name',
      fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Both the write and the read use the same transaction.
await executor.transaction().execute(async trx => {
  const user = await userRepo.withTransaction(trx).create({ email: 'test@example.com', name: 'Test' })
  const stats = await getDashboardStats(createContext(trx), user.id)
  console.log(stats)
})
```

## Các bước tiếp theo {#next-steps}

- [Khái niệm cốt lõi](/vi/docs/core-concepts/overview) - Tìm hiểu kiến trúc
- [Tầng thực thi thống nhất](/vi/docs/api/executor) - Tìm hiểu về @kysera/executor
- [Mô hình Repository](/vi/docs/core-concepts/repository-pattern) - Đi sâu vào các repository
- [Functional DAL](/vi/docs/api/dal) - Truy vấn hàm an toàn kiểu
- [Plugin](/vi/docs/plugins/overview) - Khám phá các plugin có sẵn
- [Thực hành tốt nhất](/vi/docs/guides/best-practices) - Các mô hình sẵn sàng cho production
- [Tham chiếu API](/vi/docs/api/overview) - Duyệt tất cả các gói
- [CLI](/vi/docs/cli/overview) - Khởi tạo dự án và chạy migration
