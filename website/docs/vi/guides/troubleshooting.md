---
title: "Khắc phục sự cố & Câu hỏi thường gặp"
description: "Các vấn đề thường gặp, giải pháp và câu hỏi thường gặp cho Kysera"
slug: "/vi/docs/guides/troubleshooting"
locale: "vi"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Khắc phục sự cố & Câu hỏi thường gặp {#troubleshooting-faq}

Hướng dẫn này đề cập đến các vấn đề thường gặp bạn có thể gặp phải khi sử dụng Kysera, đồng thời cung cấp các giải pháp và cách khắc phục tạm thời.

## Khắc phục sự cố {#troubleshooting}

### Các lỗi thường gặp {#common-errors}

#### Lỗi "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Nguyên nhân:** Microsoft SQL Server yêu cầu mệnh đề `ORDER BY` khi sử dụng phân trang theo offset.

**Giải pháp:** Luôn thêm `.orderBy()` trước khi gọi các phương thức phân trang:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Khi sử dụng các hàm trợ giúp phân trang:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Lỗi "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Nguyên nhân:** Cursor đến từ một truy vấn khác hoặc đã bị hỏng/chỉnh sửa.

**Giải pháp:** Đảm bảo cursor khớp với các cột được chỉ định trong `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Quan trọng:** Cursor gắn với từng truy vấn cụ thể và không thể tái sử dụng giữa các truy vấn hoặc thứ tự cột khác nhau.

---

#### Lỗi "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Nguyên nhân:** Thiếu dependency. Gói executor là bắt buộc để sử dụng chức năng plugin.

**Giải pháp:** Cài đặt gói executor:

```bash
pnpm add @kysera/executor
```

Đảm bảo tất cả các gói đều được cập nhật:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### Plugin không chặn được truy vấn {#plugin-not-intercepting-queries}

**Nguyên nhân:** Đang dùng thực thể Kysely gốc thay vì executor.

**Giải pháp:** Tạo và sử dụng một executor cùng với các plugin của bạn:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Đối với mẫu Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Đối với mẫu DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Lỗi kiểu dữ liệu với mã nguồn đặc thù theo dialect {#type-errors-with-dialect-specific-code}

**Nguyên nhân:** Cách xử lý kiểu boolean và kiểu dữ liệu khác nhau giữa các cơ sở dữ liệu.

**Giải pháp:** Sử dụng các giá trị hoặc tiện ích đặc thù theo từng dialect:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Quá thời gian chờ kết nối với MSSQL {#connection-timeout-with-mssql}

**Nguyên nhân:** Cơ sở dữ liệu không tồn tại, chuỗi kết nối không chính xác hoặc sự cố mạng.

**Giải pháp:** Kiểm tra lại cấu hình Tedious của bạn và đảm bảo cơ sở dữ liệu đã tồn tại:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Tạo cơ sở dữ liệu nếu nó chưa tồn tại:

```sql
CREATE DATABASE kysera_test;
```

---

### Vấn đề hiệu năng {#performance-issues}

#### Phân trang theo offset chậm trên tập dữ liệu lớn {#slow-offset-pagination-on-large-datasets}

**Vấn đề:** Phân trang theo offset trở nên chậm hơn khi offset tăng lên vì cơ sở dữ liệu phải quét và bỏ qua các dòng trước đó.

**Giải pháp:** Sử dụng phân trang dựa trên cursor cho các tập dữ liệu lớn:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Đo lường hiệu năng:** Phân trang theo cursor duy trì thời gian truy vấn khoảng ~1-2ms bất kể vị trí trang, trong khi phân trang theo offset có thể chậm xuống 100ms+ ở các offset lớn.

---

#### Vấn đề bộ nhớ với tập kết quả lớn {#memory-issues-with-large-result-sets}

**Vấn đề:** Tải hàng nghìn dòng vào bộ nhớ gây ra lỗi tràn bộ nhớ (out-of-memory).

**Giải pháp:** Sử dụng cơ chế streaming có sẵn của Kysely hoặc giới hạn kích thước trang:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Lưu ý:** Kysera không cung cấp tiện ích `executeStream` riêng. Hãy sử dụng trực tiếp phương thức `.stream()` tích hợp sẵn của Kysely để stream các tập dữ liệu lớn.

---

#### Truy vấn chậm khi dùng plugin {#slow-queries-with-plugins}

**Vấn đề:** Nhiều plugin được nối chuỗi cùng nhau làm chậm truy vấn.

**Giải pháp:** Thứ tự thực thi plugin được cố định theo `priority` (giá trị cao chạy trước: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50) — thứ tự mảng bạn truyền vào không ảnh hưởng. Hãy tối ưu bằng cách:

1. Sử dụng chỉ mục (index) cơ sở dữ liệu trên các cột được lọc bởi plugin
2. Phân tích hiệu năng bằng `withDebug` từ `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## Câu hỏi thường gặp {#faq}

### Câu hỏi chung {#general-questions}

#### Hỏi: Tôi có thể dùng Kysera mà không cần executor không? {#q-can-i-use-kysera-without-the-executor}

**Đáp:** Có, nhưng các plugin sẽ không chặn được truy vấn. Các tiện ích cốt lõi (phân trang, phân tích lỗi, ghi log) vẫn hoạt động với Kysely gốc:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Để sử dụng đầy đủ chức năng plugin (soft-delete, RLS, audit, v.v.), hãy dùng `createExecutor()`.

---

#### Hỏi: Những cơ sở dữ liệu nào được hỗ trợ? {#q-which-databases-are-supported}

**Đáp:** Kysera hỗ trợ tất cả các cơ sở dữ liệu mà Kysely hỗ trợ:

| Cơ sở dữ liệu     | Đã kiểm thử | Ghi chú                               |
| ------------------ | ----------- | ------------------------------------- |
| PostgreSQL         | ✅          | Mục tiêu phát triển chính             |
| MySQL              | ✅          | Hỗ trợ đầy đủ                         |
| SQLite             | ✅          | Giá trị boolean dùng 1/0              |
| MSSQL (SQL Server) | ✅          | Yêu cầu ORDER BY cho OFFSET           |
| PlanetScale        | ⚠️          | Tương thích MySQL                     |
| CockroachDB        | ⚠️          | Tương thích PostgreSQL                |
| Oracle             | ❓          | Chưa kiểm thử, nên hoạt động qua Kysely |

---

#### Hỏi: Làm thế nào để xử lý các kiểu boolean khác nhau giữa các cơ sở dữ liệu? {#q-how-do-i-handle-different-boolean-types-across-databases}

**Đáp:** Sử dụng các giá trị đặc thù theo dialect hoặc tạo các tiện ích trừu tượng hóa:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### Hỏi: Tôi có thể dùng nhiều plugin cùng nhau không? {#q-can-i-use-multiple-plugins-together}

**Đáp:** Có, hãy truyền một mảng vào `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Lưu ý rằng `timestampsPlugin` và `auditPlugin` chỉ hoạt động thông qua `extendRepository` — chúng không có tác dụng trên các truy vấn trực tiếp qua executor hoặc DAL. Để có timestamps tự động và ghi audit log, hãy sử dụng `createORM()` và các repository được tạo bằng `orm.createRepository()`.

Thứ tự trong mảng không quan trọng: thứ tự thực thi được xác định dựa trên `priority` của từng plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### Hỏi: Làm thế nào để chạy kiểm thử trên nhiều cơ sở dữ liệu? {#q-how-do-i-run-tests-against-multiple-databases}

Chạy các lệnh sau tại thư mục gốc của mã nguồn Kysera cùng với Docker engine và Compose cục bộ. Chế độ xem trước liệt kê các bước mà không kết nối tới Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

Script `test:docker` gọi `xec test-docker`. Nó khởi chạy một project PostgreSQL và MySQL dùng một lần, chờ sẵn sàng, chạy bộ kiểm thử tuần tự rồi dọn dẹp. Tùy chọn `--mssql` bổ sung SQL Server thử nghiệm. Xem [Thiết lập Docker](/vi/docs/guides/multi-database#docker-setup) để biết chi tiết.

Đối với các dịch vụ kiểm thử chuyên dụng có sẵn, hãy thiết lập host và port của chúng trước. Dùng `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db` để chọn PostgreSQL và tắt tính năng tự động dò tìm các dịch vụ mạng khác. Một cờ không được thiết lập có thể kích hoạt việc dò port cục bộ.

Trong bộ kiểm thử ứng dụng riêng biệt, hãy dùng các cờ bật rõ ràng cho từng dịch vụ.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### Hỏi: Kích thước trang tối đa là bao nhiêu? {#q-whats-the-maximum-page-size}

**Đáp:** Mức tối đa là **10.000 mục mỗi trang**. Các giới hạn lớn hơn sẽ bị kẹp lại ở bên trong — mức trần này mang tính nội bộ ở cấp module, nên không thể import hay cấu hình:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**Tại sao có giới hạn này?**

- Ngăn chặn các sự cố bộ nhớ ngoài ý muốn
- Bảo vệ cơ sở dữ liệu khỏi các truy vấn tốn kém
- Khuyến khích phân trang theo cursor cho các tập dữ liệu lớn

**Để ghi đè (không khuyến nghị):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Câu hỏi về Repository & DAL {#repository--dal-questions}

#### Hỏi: Tôi nên dùng Repository hay DAL? {#q-should-i-use-repository-or-dal}

**Đáp:** Hãy kết hợp cả hai (mẫu CQRS-lite):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Dùng Repository khi:**
- Các thao tác CRUD
- Cần xác thực với Zod
- Các thao tác ghi dữ liệu an toàn kiểu (type-safe)
- Làm việc với các thực thể đơn lẻ

**Dùng DAL khi:**
- Join phức tạp
- Tổng hợp dữ liệu (Aggregation)
- Truy vấn tùy chỉnh
- Các thao tác chỉ đọc

---

#### Hỏi: Làm thế nào để chia sẻ plugin giữa Repository và DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**Đáp:** Executor cho phép chia sẻ plugin:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### Hỏi: Tôi có thể tắt plugin cho các truy vấn cụ thể không? {#q-can-i-disable-plugins-for-specific-queries}

**Đáp:** Có — bỏ qua mọi plugin bằng thực thể Kysely gốc, hoặc tắt hành vi của một plugin riêng lẻ bằng metadata theo từng truy vấn:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Hoặc sử dụng metadata plugin theo từng truy vấn — soft-delete sẽ bỏ qua bộ lọc của nó khi `includeDeleted` được bật:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Câu hỏi về Plugin {#plugin-questions}

#### Hỏi: Làm thế nào để tạo plugin tùy chỉnh? {#q-how-do-i-create-custom-plugins}

**Đáp:** Triển khai interface `Plugin` từ `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Các plugin của Kysera chặn **query builder** (`interceptQuery`), không phải AST của truy vấn. Hook `transformQuery` thuộc về API `KyselyPlugin` của riêng Kysely — nếu bạn cần biến đổi ở cấp AST, hãy viết một Kysely plugin và gắn nó bằng `db.withPlugin()`.

Xem các plugin có sẵn để tham khảo ví dụ:
- `@kysera/soft-delete` - Chèn mệnh đề WHERE đơn giản
- `@kysera/rls` - Lọc theo tenant
- `@kysera/audit` - Các phương thức mở rộng Repository (ghi audit log + khôi phục)

---

#### Hỏi: Plugin có hoạt động với transaction không? {#q-do-plugins-work-with-transactions}

**Đáp:** Có, các plugin được giữ nguyên trong transaction:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Đối với Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Tài nguyên bổ sung {#additional-resources}

- [Khái niệm cốt lõi](/vi/docs/core-concepts/overview)
- [Hướng dẫn phân trang](/vi/docs/guides/pagination)
- [Hướng dẫn xử lý lỗi](/vi/docs/core-concepts/error-handling)
- [Phát triển Plugin](/vi/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**Vẫn gặp sự cố?** [Mở một issue trên GitHub](https://github.com/kysera-dev/kysera/issues/new) kèm theo:
- Phiên bản Kysera (`@kysera/core`, `@kysera/executor`, v.v.)
- Loại và phiên bản cơ sở dữ liệu
- Đoạn mã tái hiện tối giản
- Thông báo lỗi và stack trace
