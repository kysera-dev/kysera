---
title: "Thực hành tốt nhất (Best Practices)"
description: "Các mẫu thiết kế sẵn sàng cho môi trường production với Kysera"
slug: "/vi/docs/guides/best-practices"
locale: "vi"
canonicalId: "guides/best-practices"
canonicalSha256: "f483c6a870cdc96a"
---

# Thực hành tốt nhất (Best Practices) {#best-practices}

Các khuyến nghị để sử dụng Kysera hiệu quả trong các ứng dụng production.

## Lựa chọn mẫu truy cập dữ liệu {#choosing-data-access-pattern}

### Repository và Functional DAL {#repository-vs-functional-dal}

Chọn mẫu phù hợp cho trường hợp sử dụng của bạn:

| Trường hợp sử dụng                                                    | Khuyến nghị                               |
| --------------------------------------------------------------------- | ----------------------------------------- |
| Cần các plugin mở rộng repository (`audit.restore()`, timestamps)     | **Repository**                            |
| Cần các plugin chặn truy vấn (soft-delete, lọc RLS)                   | **Repository hoặc DAL với createExecutor** |
| Ứng dụng đa người thuê (multi-tenant) với RLS                         | **Repository hoặc DAL với createExecutor** |
| Truy vấn tùy chỉnh phức tạp, phân tích dữ liệu                        | **DAL**                                   |
| Kiến trúc lát cắt dọc (Vertical Slice Architecture)                   | **DAL**                                   |
| Đội ngũ ưa chuộng mẫu hướng đối tượng (OOP)                           | **Repository**                            |
| Đội ngũ ưa chuộng mẫu hướng hàm (Functional)                          | **DAL**                                   |

```typescript
// Repository: Full plugin support (interceptors + extensions)
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Plugin extension method works!

// DAL with createExecutor: Query interceptor plugins only
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const getUsers = createQuery(
  (ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute() // Soft-delete filter applied!
)
await getUsers(executor)

// DAL: Pure functional queries, no plugins
import { sql } from 'kysely'

const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql`count(*)`.as('total')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)
```

:::tip
Bạn có thể kết hợp cả hai mẫu bằng mô hình **CQRS-lite** thông qua `orm.transaction()`. Dùng Repository cho thao tác ghi (hỗ trợ đầy đủ plugin) và DAL cho thao tác đọc phức tạp (dùng chung các plugin đó). Xem [Hướng dẫn Repository vs DAL](/vi/docs/guides/dal-vs-repository) để so sánh chi tiết.
:::

## Mẫu Repository {#repository-pattern}

### Giữ Repository gọn nhẹ {#keep-repositories-thin}

Repository chỉ nên tập trung vào việc truy cập dữ liệu:

<!-- doc-snippet: skip -->
```typescript
// Good: Data access only
const user = await userRepo.findById(userId)

// Bad: Business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### Sử dụng mẫu Factory {#use-factory-pattern}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

class UserService {
  constructor(private readonly repos: Repositories) {}
  load(id: number) { return this.repos.users.findById(id) }
}

function userService(db: Kysely<Database>) {
  return new UserService(createRepos(db))
}
```

### Định nghĩa ranh giới lược đồ rõ ràng {#define-clear-schema-boundaries}

```typescript
// Separate schemas for different operations
const schemas = {
  entity: z.object({
    id: z.number(),
    email: z.string().email(),
    createdAt: z.date()
  }),
  create: z.object({
    email: z.string().email(),
    name: z.string().min(1)
  }),
  update: z.object({
    email: z.string().email().optional(),
    name: z.string().min(1).optional()
  })
}
```

## Transaction {#transactions}

### Luôn sử dụng transaction cho các thao tác liên quan {#always-use-transactions-for-related-operations}

<!-- doc-snippet: skip -->
```typescript
// Good: Atomic operations
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  const user = await repos.users.create({ ... })
  await repos.profiles.create({ userId: user.id, ... })
})

// Bad: Non-atomic operations
const user = await userRepo.create({ ... })
await profileRepo.create({ userId: user.id, ... })
// If second fails, first is committed!
```

### Giữ transaction ngắn gọn {#keep-transactions-short}

```typescript
// Good: Prepare outside, execute inside
const userData = await validateData(input)
const externalData = await fetchExternalService(input)

await db.transaction().execute(async trx => {
  // Quick DB operations only
  await trx.insertInto('users').values(userData).execute()
})

// Bad: External calls inside transaction
await db.transaction().execute(async trx => {
  await trx.insertInto('users').values(input).execute()
  await sendEmail(input.email) // External call holds lock!
})
```

## Kiểm tra hợp lệ (Validation) {#validation}

### Kiểm tra hợp lệ tại biên API {#validate-at-api-boundaries}

```typescript
// Good: Validate at API boundary
app.post('/users', async (req, res) => {
  const input = CreateUserSchema.parse(req.body)
  const user = await userRepo.create(input)
  res.json(user)
})

// Bad: Rely only on repository validation
app.post('/users', async (req, res) => {
  try {
    const user = await userRepo.create(req.body) // Unvalidated!
    res.json(user)
  } catch (error) {
    res.status(500).json({ error: String(error) })
  }
})
```

### Kiểm soát phạm vi kiểm tra hợp lệ {#control-validation-scope}

Việc kiểm tra hợp lệ của repository được cấu hình cho từng repository, không thông qua biến môi trường:

```typescript
const userRepo = factory.create({
  tableName: 'users',
  // Input validation: 'strict' (default) or 'none'
  validationStrategy: 'strict',
  // Result validation: defaults to NODE_ENV === 'development'
  validateDbResults: false
  // ...
})
```

Biến môi trường `KYSERA_VALIDATION_MODE` (`always` / `never` / `development` / `production`) chỉ ảnh hưởng đến các hàm trợ giúp kiểm tra hợp lệ độc lập (`getValidationMode()` / `shouldValidate()` từ `@kysera/repository`) — nó không làm thay đổi hành vi của repository.

## Xử lý lỗi {#error-handling}

### Sử dụng lỗi có kiểu (Typed Errors) {#use-typed-errors}

<!-- doc-snippet: skip -->
```typescript
import {
  UniqueConstraintError,
  ForeignKeyError,
  NotNullError,
  parseDatabaseError
} from '@kysera/core'
import { ZodError } from 'zod'

// ✅ Good: Specific error handling with type guards
try {
  await userRepo.create({ email: 'test@test.com' })
} catch (err) {
  // Validation failures surface as the validator's own error type
  // (ZodError when using zodAdapter) — handle them before DB errors
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Invalid input',
      issues: err.issues
    })
  }

  // Parse database-specific errors into typed errors
  const error = parseDatabaseError(err, 'postgres') // or 'mysql', 'sqlite'

  if (error instanceof UniqueConstraintError) {
    return res.status(409).json({
      error: 'Email already exists',
      constraint: error.constraint,
      columns: error.columns,
      table: error.table
    })
  }

  if (error instanceof ForeignKeyError) {
    return res.status(400).json({
      error: 'Referenced record does not exist',
      constraint: error.constraint,
      table: error.table
    })
  }

  if (error instanceof NotNullError) {
    return res.status(400).json({
      error: 'Required field is missing',
      column: error.column,
      table: error.table
    })
  }

  // Unknown error - log and return generic message
  logger.error('Unexpected error', { error })
  return res.status(500).json({ error: 'Internal server error' })
}

// ❌ Bad: Generic error handling
try {
  await userRepo.create(data)
} catch (error) {
  console.log(error) // No specific handling, poor UX
}
```

:::note
`@kysera/repository` xuất một **interface** `ValidationError` (cấu trúc lỗi bên trong kết quả `safeParse`: `{ success: false, error: ValidationError }`) — đây không phải là một class, vì vậy `instanceof ValidationError` sẽ không hoạt động. Để xử lý lỗi kiểm tra hợp lệ mà không cần try/catch, hãy gọi `schema.safeParse(data)` trên adapter của bạn và kiểm tra `result.success`.
:::

### Ghi log kèm ngữ cảnh {#log-with-context}

```typescript
import type { KyseraLogger } from '@kysera/core'

try {
  await userRepo.update(userId, data)
} catch (err) {
  logger.error('Failed to update user', {
    userId,
    data: { ...data, password: '[REDACTED]' }, // Redact sensitive fields
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined
  })
  throw err
}
```

### Giáng cấp duyên dáng (Graceful Degradation) {#graceful-degradation}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

async function createAppExecutor(db: Kysely<Database>) {
  try {
    // Attempt to create executor with plugins
    return await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])
  } catch (error) {
    logger.warn('Failed to initialize plugins, using base executor', { error })
    // Fallback to executor without plugins
    return await createExecutor(db, [])
  }
}
```

## Phân trang {#pagination}

### Sử dụng phân trang theo con trỏ (Cursor Pagination) cho tập dữ liệu lớn {#use-cursor-pagination-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Good: Cursor pagination for large datasets
const result = await paginateCursor(query, {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Bad: Offset pagination at high pages
const page = 10000 // Skip 200,000 rows!
const result = await paginate(query, { page, limit: 20 })
```

### Tạo các chỉ mục (Index) phù hợp {#create-appropriate-indexes}

```sql
-- Index for cursor pagination
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## Plugin {#plugins}

### Không sắp xếp thứ tự plugin thủ công {#dont-order-plugins-manually}

```typescript
import { createORM } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

// Array order does NOT matter — execution order is resolved from each
// plugin's priority (higher runs first):
// RLS (1000) → soft-delete (500) → timestamps (100) → audit (50)
const orm = await createORM(db, [
  auditPlugin(),
  timestampsPlugin(),
  softDeletePlugin()
])
```

### Không ghi audit cho chính bảng Audit {#dont-audit-the-audit-table}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### Dọn dẹp tài nguyên của plugin {#cleanup-plugin-resources}

Plugin có thể cấp phát tài nguyên (kết nối, bộ định thời, v.v.). Hãy luôn dọn dẹp khi hoàn tất:

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...

// Cleanup when shutting down
await destroyExecutor(executor) // Calls plugin.onDestroy() for each plugin that implements it
await db.destroy()              // Then close the underlying connection pool
```

Lưu ý: `executor.destroy()` chuyển tiếp tới hàm `destroy()` của Kysely — nó đóng connection pool nhưng **không** chạy các hook `onDestroy` của plugin. Hãy dùng `destroyExecutor()` để dọn dẹp plugin.

Đối với các plugin tùy chỉnh cần dọn dẹp tài nguyên:

```typescript example
import type { Plugin } from '@kysera/executor'

export function myPlugin(): Plugin {
  let interval: NodeJS.Timeout | undefined

  return {
    name: 'my-plugin',
    version: '1.0.0',

    async onInit() {
      // Start background task
      interval = setInterval(() => {
        // Periodic task...
      }, 60000)
    },

    async onDestroy() {
      // Cleanup resources
      if (interval) {
        clearInterval(interval)
      }
    }
  }
}
```

## Hiệu năng {#performance}

### Sử dụng thao tác hàng loạt (Bulk Operations) {#use-bulk-operations}

```typescript
// Good: Bulk operations (validates all inputs, consistent error behavior)
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } }
])
```

:::note
`bulkUpdate` thực thi các bản cập nhật tuần tự (từng cái một) để đảm bảo thứ tự nhất quán và hành vi lỗi dễ dự đoán. Để đảm bảo tính nguyên tử (atomicity), hãy bọc trong một transaction: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — hàm callback phải sử dụng repository gắn với transaction (gọi qua repository bên ngoài sẽ thoát khỏi transaction và, kể từ kysely 0.29, gây deadlock trên SQLite đơn kết nối). Để đạt hiệu năng xử lý hàng loạt thực sự với nhiều hàng, hãy cân nhắc dùng query builder thô của Kysely với một câu lệnh UPDATE duy nhất.
:::

### Giới hạn bộ nhớ cho plugin Debug {#limit-debug-plugin-memory}

```typescript
const debugDb = withDebug(db, {
  maxMetrics: 1000 // Circular buffer prevents memory leaks (default: 1000)
})
```

### Chỉ chọn các cột cần thiết {#select-only-needed-columns}

<!-- doc-snippet: skip -->
```typescript
// Good: Select only needed columns
const users = await db.selectFrom('users').select(['id', 'name']).execute()

// Bad: Select all when only need few
const users = await db.selectFrom('users').selectAll().execute()
const names = users.map(u => u.name)
```

## Bảo mật {#security}

### Làm sạch dữ liệu đầu vào của người dùng {#sanitize-user-input}

```typescript standalone
import { z } from 'zod'

const createUserSchema = z.object({
  email: z.string().email().toLowerCase(), // Sanitize
  name: z.string().min(1).max(100).trim(), // Limit
  role: z.enum(['user', 'admin']) // Restrict
})
```

### Sử dụng truy vấn tham số hóa (Phòng chống SQL Injection) {#use-parameterized-queries-sql-injection-prevention}

Kysera (thông qua Kysely) tự động sử dụng truy vấn tham số hóa để ngăn chặn SQL injection:

<!-- doc-snippet: skip -->
```typescript
import { sql } from 'kysely'

// ✅ SAFE: Parameterized query (Kysely default)
const users = await db
  .selectFrom('users')
  .where('email', '=', userInput) // Automatically parameterized
  .execute()

// ✅ SAFE: sql.ref() for dynamic column names
const sortColumn = userInput // e.g., 'created_at'
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(sql.ref(sortColumn)) // Safe dynamic column
  .execute()

// ❌ DANGEROUS: String interpolation in raw SQL
await sql`SELECT * FROM users WHERE email = '${userInput}'`.execute(db)
// SQL injection vulnerability!

// ✅ SAFE: Use sql.raw() with parameterized values
const users = await sql`
  SELECT * FROM users
  WHERE email = ${userInput}
`.execute(db) // Kysely automatically parameterizes ${userInput}

// ❌ DANGEROUS: Template literal with sql.raw()
const query = sql.raw(`SELECT * FROM users WHERE email = '${userInput}'`)
// Vulnerable to SQL injection!

// ✅ SAFE: Use sql.raw() only for SQL fragments, not values
const orderByClause = sql.raw('created_at DESC, id DESC')
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(orderByClause)
  .execute()
```

**Các quy tắc bảo mật chính:**
1. **Luôn sử dụng query builder của Kysely** cho dữ liệu đầu vào của người dùng (tự động tham số hóa)
2. **Không bao giờ dùng nội suy chuỗi** (`${userInput}`) trong `sql.raw()`
3. **Sử dụng `sql.ref()`** cho tên cột/bảng động
4. **Kiểm tra hợp lệ và làm sạch** mọi dữ liệu đầu vào của người dùng trước khi truy vấn
5. **Sử dụng danh sách cho phép (allowlist)** cho tên cột động thay vì nhận trực tiếp từ dữ liệu người dùng

```typescript
// Best practice: Allowlist for dynamic sorting
const ALLOWED_SORT_COLUMNS = ['created_at', 'name', 'email'] as const
type SortColumn = typeof ALLOWED_SORT_COLUMNS[number]

function getUsers(sortBy: string) {
  // Validate against allowlist
  if (!ALLOWED_SORT_COLUMNS.includes(sortBy as SortColumn)) {
    throw new Error('Invalid sort column')
  }

  return db
    .selectFrom('users')
    .selectAll()
    .orderBy(sql.ref(sortBy)) // Safe after validation
    .execute()
}
```

### Không ghi log dữ liệu nhạy cảm {#dont-log-sensitive-data}

```typescript
// ❌ Bad: Logs password
logger.info('User created', { password: user.password })

// ✅ Good: No sensitive data
logger.info('User created', { userId: user.id, email: user.email })

// ✅ Good: Redact sensitive fields
const { password, ...safeData } = userData
logger.info('User data', safeData)
```

## Kiểm thử {#testing}

### Sử dụng kiểm thử dựa trên transaction {#use-transaction-based-tests}

<!-- doc-snippet: skip -->
```typescript
it('creates user', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ ... })
    expect(user.id).toBeDefined()
    // Auto-rollback - no cleanup!
  })
})
```

### Sử dụng Factory cho dữ liệu kiểm thử {#use-factories-for-test-data}

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

// Sequence factories receive an auto-incrementing counter
const userFactory = createSequenceFactory(seq => ({
  email: `user${seq}@test.com`,
  name: `User ${seq}`
}))

const users = Array.from({ length: 10 }, () => userFactory())
```

Với `createFactory` thông thường, các hàm tạo giá trị mặc định **không nhận đối số** (ví dụ: `email: () => randomEmail()`) — hãy dùng `createSequenceFactory` khi bạn cần chuỗi đánh số thứ tự.
