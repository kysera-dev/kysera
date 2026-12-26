---
title: "@kysera/dal"
description: "Tài liệu tham khảo API cho Tầng Truy cập Dữ liệu Hàm (Functional Data Access Layer)"
slug: "/vi/docs/api/dal"
locale: "vi"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Tầng Truy cập Dữ liệu Hàm (Functional Data Access Layer) cho Kysera - Các hàm truy vấn, truyền ngữ cảnh, hỗ trợ plugin và các tiện ích kết hợp hàm.

## Cài đặt {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Tổng quan {#overview}

**Dependencies:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal` cung cấp cách tiếp cận lập trình hàm để truy cập cơ sở dữ liệu, thay thế cho các mẫu repository truyền thống. Thay vì viết các class và phương thức, bạn viết các **hàm truy vấn** có khả năng kết hợp (composable), an toàn kiểu (type-safe) và dễ kiểm thử.

:::info
Truyền vào một Kysera executor để dùng chung các trình chặn truy vấn (query interceptor) như bộ lọc xóa mềm (soft-delete) và các chính sách RLS. Việc chèn timestamp và ghi log kiểm toán (audit logging) là các phần mở rộng của repository. Các thao tác ghi trực tiếp qua DAL cần tự xử lý những tính năng đó.
:::

## Tính năng chính {#key-features}

- **Hàm truy vấn** - Các hàm thuần túy thay cho phương thức repository
- **Suy luận kiểu** - Kiểu trả về được tự động suy luận từ truy vấn
- **Truyền ngữ cảnh** - Ngữ cảnh cơ sở dữ liệu tường minh (không cần container dependency injection)
- **Hỗ trợ plugin** - Tự động chặn và xử lý plugin thông qua tích hợp `@kysera/executor`
- **Hỗ trợ transaction** - Xử lý transaction hạng nhất với cơ chế tự động lan truyền plugin
- **Tiện ích kết hợp** - Kết hợp các truy vấn với `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Dependencies gọn nhẹ** - Chỉ phụ thuộc runtime vào `@kysera/core` và `@kysera/executor` (peer: Kysely)
- **Định kiểu đầy đủ** - Hỗ trợ TypeScript hoàn chỉnh với chế độ strict được bật

## Bắt đầu nhanh {#quick-start}

### Sử dụng cơ bản (không có plugin) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### Với Plugin (thông qua KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Các khái niệm cốt lõi {#core-concepts}

### Hàm truy vấn {#query-functions}

Hàm truy vấn là các khối xây dựng nền tảng của Functional DAL. Chúng nhận vào một ngữ cảnh cơ sở dữ liệu cùng các đối số, và trả về một Promise chứa kết quả:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Suy luận kiểu trả về:** TypeScript tự động suy luận kiểu trả về từ truy vấn của bạn:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Ngữ cảnh cơ sở dữ liệu {#database-context}

`DbContext` bọc một instance Kysely, một Transaction hoặc một KyseraExecutor, cung cấp siêu dữ liệu về ngữ cảnh thực thi:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Transactions {#transactions}

`withTransaction()` giữ nguyên chuỗi executor đang hoạt động, siêu dữ liệu plugin và schema. Một trình chặn (interceptor) đã bị tắt sẽ vẫn ở trạng thái tắt. Hãy truyền ngữ cảnh callback vào mọi truy vấn thuộc về transaction đó. Khi kết hợp với repository, hãy sử dụng [gắn lại transaction](/vi/docs/core-concepts/transactions).

Thực thi nhiều truy vấn một cách nguyên tử (atomically) trong một transaction:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Lan truyền plugin trong transaction:** Khi sử dụng `KyseraExecutor`, các plugin sẽ tự động được lan truyền sang ngữ cảnh transaction:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Các tiện ích kết hợp {#composition-utilities}

### compose {#compose}

Kết hợp tuần tự hai truy vấn:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Nối chuỗi nhiều phép biến đổi:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Thực thi đồng thời nhiều truy vấn:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Thực thi có điều kiện:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Biến đổi kết quả dạng mảng:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Tài liệu tham khảo API {#api-reference}

### Quản lý ngữ cảnh {#context-management}

#### createContext {#createcontext}

Tạo một ngữ cảnh cơ sở dữ liệu từ bất kỳ instance cơ sở dữ liệu nào.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Tham số:**

- `db` - Instance cơ sở dữ liệu (Kysely, Transaction, KyseraExecutor hoặc KyseraTransaction)
- `options` - Đối tượng cấu hình tùy chọn hoặc giá trị boolean (boolean để tương thích ngược với `isTransaction`)

**Giá trị trả về:** `DbContext<DB>` với các thuộc tính sau:

- `db` - Instance cơ sở dữ liệu (được bọc kèm schema nếu có chỉ định)
- `isTransaction` - Giá trị boolean cho biết ngữ cảnh có đang nằm trong một transaction hay không
- `schema` - Schema PostgreSQL (nếu có chỉ định)

**Lưu ý:**

- Hỗ trợ cả instance Kysely thuần túy và KyseraExecutor có nhận biết plugin
- Khi sử dụng KyseraExecutor, các plugin tự động được bảo toàn trong ngữ cảnh
- Trạng thái transaction được phát hiện thông qua thuộc tính `isTransaction` trên instance cơ sở dữ liệu
- Ngữ cảnh là bất biến (immutable) - mọi sửa đổi đều trả về một ngữ cảnh mới
- Khi `schema` được chỉ định, instance db sẽ được bọc bằng `.withSchema(schema)`

**Tích hợp với @kysera/executor:**

Khi bạn truyền một `KyseraExecutor` vào `createContext()`, các trình chặn plugin của executor sẽ tự động khả dụng cho tất cả các truy vấn sử dụng ngữ cảnh đó. Điều này giúp các truy vấn DAL hưởng lợi từ việc lọc tự động (soft-delete, RLS) mà không cần thêm cấu hình nào.

**Ví dụ:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Hàm tiện ích để tạo một ngữ cảnh có phạm vi theo schema.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Tham số:**

- `db` - Instance cơ sở dữ liệu hoặc executor (không phải transaction - hãy dùng `createContext` cho transaction)
- `schema` - Tên schema PostgreSQL để giới hạn phạm vi cho tất cả các truy vấn

**Giá trị trả về:** `DbContext<DB>` đã được áp dụng schema

**Lưu ý:**

- API đơn giản hơn `createContext` khi chỉ cần chỉ định schema
- Không chấp nhận `Transaction<DB>` hoặc `KyseraTransaction<DB>` (chỉ dùng ở cấp cao nhất)
- Bên trong gọi `createContext(db, { schema })`

**Các trường hợp sử dụng:**

1. **Ứng dụng đa khách hàng (mô hình schema-per-tenant):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Phân tách theo miền nghiệp vụ:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Thực thi một hàm với ngữ cảnh cơ sở dữ liệu.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Tạo một ngữ cảnh không có transaction. Hỗ trợ cả instance Kysely và KyseraExecutor.

**Ví dụ:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Kiểm tra xem ngữ cảnh có đang nằm trong một transaction hay không.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Ví dụ:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Chuẩn hóa bất kỳ đầu vào hợp lệ nào thành một `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Trả về nguyên vẹn đầu vào nếu nó đã là một `DbContext` (được phát hiện qua `isDbContext()`); nếu không, sẽ bọc nó bằng `createContext()`. Đây chính là bộ chuẩn hóa mà các tiện ích kết hợp tích hợp sẵn (`compose`, `chain`, `parallel`, ...) sử dụng ở bên trong — hãy dùng nó khi viết các bộ kết hợp (combinator) của riêng bạn để chúng chấp nhận linh hoạt cả ngữ cảnh lẫn instance cơ sở dữ liệu thuần túy:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Tạo truy vấn {#query-creation}

#### createQuery {#createquery}

Tạo một hàm truy vấn được định kiểu.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Các hàm truy vấn là khối xây dựng cốt lõi của Functional DAL. Chúng nhận một ngữ cảnh cơ sở dữ liệu cùng các đối số và trả về một Promise. Kiểu kết quả được tự động suy luận từ truy vấn. Hỗ trợ cả instance Kysely thuần túy và KyseraExecutor có nhận biết plugin.

**Ví dụ:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Tạo một hàm truy vấn yêu cầu phải chạy trong transaction.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Ném ra lỗi nếu được gọi bên ngoài ngữ cảnh transaction.

**Ví dụ:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Thực thi một hàm bên trong một transaction.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Tham số:**

- `db` - Instance cơ sở dữ liệu (Kysely hoặc KyseraExecutor) hoặc một `DbContext` hiện có (truyền ngữ cảnh vào để bảo toàn schema của nó và cho phép lồng savepoint)
- `fn` - Hàm cần thực thi trong ngữ cảnh transaction
- `options` - Tùy chọn transaction (mức cô lập, logger, xử lý lỗi rollback - xem bên dưới)

**Giá trị trả về:** `Promise<T>` - Kết quả của hàm

**Lưu ý:**

- Nếu cơ sở dữ liệu là một `KyseraExecutor`, các plugin sẽ tự động được lan truyền sang ngữ cảnh transaction bằng `wrapTransaction()`
- Đối với các instance Kysely thông thường, tạo một transaction Kysely tiêu chuẩn không có plugin
- Hàm nhận vào một `DbContext<DB>` với `isTransaction: true`
- Tuân theo ngữ nghĩa transaction của Kysely (tự động commit khi thành công, tự động rollback khi có lỗi)
- Truyền một `DbContext` hiện có (ví dụ từ `createSchemaContext`) sẽ bảo toàn schema của nó trong ngữ cảnh transaction

**Transaction lồng nhau (Savepoints):**

`withTransaction()` hỗ trợ lồng nhau. Khi được gọi bên trong một transaction đang có sẵn, nó không mở một transaction cấp cao nhất mới — thay vào đó, nó tự động tạo một savepoint (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` trên MSSQL). Khi thành công, savepoint được giải phóng; nếu hàm lồng nhau ném lỗi, chỉ savepoint đó được rollback và transaction bên ngoài vẫn được giữ nguyên:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

Không **được** gọi `ctx.db.transaction().execute()` bên trong một transaction để tạo savepoint — làm vậy sẽ cố mở một transaction cấp cao nhất lồng nhau, điều mà Kysely 0.29 từ chối. Thay vào đó, hãy sử dụng các lệnh gọi `withTransaction()` lồng nhau.

**Tùy chọn Transaction:**

Tham số `options` cho phép chỉ định mức cô lập (isolation level):

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Lưu ý:** Tùy chọn `isolationLevel` được truyền cho Kysely nhưng có thể không được tất cả các driver cơ sở dữ liệu hỗ trợ. Hãy kiểm tra tài liệu của cơ sở dữ liệu và driver bạn dùng để biết thông tin hỗ trợ mức cô lập.

**Ví dụ:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Với KyseraExecutor (plugin được lan truyền):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Các tiện ích kết hợp {#composition-utilities-1}

#### compose {#compose-1}

Kết hợp tuần tự hai hàm truy vấn. Kết quả của truy vấn đầu tiên được truyền vào truy vấn thứ hai.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Ví dụ:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Nối chuỗi nhiều thao tác trên một kết quả truy vấn.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

Cần nhiều hơn 7 phép biến đổi? Hãy nối chuỗi chính truy vấn đã nối chuỗi: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Ví dụ:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Thực thi song song nhiều truy vấn. Tất cả các truy vấn nhận cùng một bộ đối số và được thực thi đồng thời.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Ví dụ:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Thực thi một truy vấn có điều kiện.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Ví dụ:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Ánh xạ qua các kết quả truy vấn.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Ví dụ:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Các kiểu TypeScript {#typescript-types}

### DbContext {#dbcontext}

Database context cho các hàm truy vấn. Hỗ trợ cả instance Kysely thuần và KyseraExecutor có nhận biết plugin.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Luôn tạo context thông qua API"}
`DbContext` bao gồm thuộc tính đánh dấu `[DB_CONTEXT_SYMBOL]: true`. Các object literal tự tạo thủ công như `{ db, isTransaction: false }` thiếu dấu đánh dấu này và sẽ thất bại khi kiểm tra bằng `isDbContext()` — các hàm DAL sẽ coi chúng là các database instance thuần (làm mất khả năng bảo toàn schema, cùng nhiều thứ khác). Luôn tạo context bằng `createContext()`, `createSchemaContext()`, hoặc `toContext()`.
:::

**Thuộc tính Schema:**

Khi `schema` được thiết lập, tất cả các truy vấn thực thi thông qua `ctx.db` sẽ sử dụng PostgreSQL schema đã chỉ định thay vì schema mặc định (thường là 'public'). Schema được áp dụng thông qua phương thức `.withSchema()` của Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Chữ ký hàm truy vấn. Một hàm truy vấn nhận vào database context hoặc bất kỳ database instance nào cùng các tham số, và trả về một Promise chứa kết quả.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Các tùy chọn để thực thi transaction.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Lưu ý:** Tùy chọn `isolationLevel` chỉ áp dụng cho các transaction cấp cao nhất — nó được thiết lập thông qua `transactionBuilder.setIsolationLevel()` của Kysely trước khi transaction bắt đầu. Tùy chọn này bị bỏ qua đối với các lời gọi lồng nhau (savepoint), và mức độ hỗ trợ tùy thuộc vào driver; hãy kiểm tra tài liệu của cơ sở dữ liệu và driver của bạn để biết mức độ hỗ trợ isolation level.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Các tùy chọn transaction mở rộng với hỗ trợ logger và xử lý lỗi rollback.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Ví dụ:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Lỗi được ném ra khi một truy vấn yêu cầu transaction được thực thi bên ngoài một transaction context.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Kế thừa `DatabaseError` từ `@kysera/core` để có hệ thống phân cấp lỗi nhất quán — lỗi này mang `code: 'DB_TRANSACTION_FAILED'` và hỗ trợ `.toJSON()`.

**Thông báo mặc định:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Khi nào bị ném ra:** Bởi các truy vấn được tạo bằng `createTransactionalQuery()` khi được gọi bên ngoài một transaction.

**Ví dụ:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Các tiện ích suy luận kiểu {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Kiểu kết quả cho việc thực thi truy vấn song song.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Lưu ý:** Kiểu này có 3 tham số kiểu: `DB` (database schema), `TArgs` (tham số truy vấn), và `T` (đối tượng các truy vấn).

### Các Symbol và tiện ích nâng cao {#advanced-symbols-and-utilities}

Đối với các trường hợp sử dụng nâng cao (kiểm thử, phát hiện context tùy chỉnh, gỡ lỗi), DAL xuất ra các symbol nội bộ:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Các Symbol được xuất:**

- **`DB_CONTEXT_SYMBOL`** - Symbol dùng để nhận diện các đối tượng `DbContext`. Kiểm tra xem một đối tượng có phải là context hay không: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Symbol đánh dấu được thiết lập trên các database instance trong quá trình chạy `withTransaction()`. Dùng để phát hiện transaction lồng nhau.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Symbol phản ánh ID savepoint cuối cùng được cấp cho một database instance. Bản thân bộ đếm có phạm vi toàn tiến trình (process-global) và tăng đơn điệu — tên savepoint (`kysera_sp_N`) là duy nhất trên toàn bộ tiến trình, không đánh số `1..n` theo từng transaction. Điều này đảm bảo tên không bị xung đột ngay cả khi có các instance dẫn xuất (`withSchema()`, đóng gói lại executor).

**Type Guard:**

- **`isDbContext<DB>(obj)`** - Type guard trả về `true` nếu `obj` là một đối tượng `DbContext` hợp lệ

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Các Symbol nội bộ"}
Các symbol này được xuất ra cho những trường hợp sử dụng nâng cao nhưng được coi là API nội bộ. Chỉ sử dụng chúng khi cần thiết (ví dụ: kiểm thử, gỡ lỗi, quản lý context tùy chỉnh). Giá trị của các symbol có thể thay đổi giữa các phiên bản.
:::

### Các kiểu Executor được xuất lại {#re-exported-executor-types}

Để thuận tiện, `@kysera/dal` xuất lại (re-export) các kiểu từ `@kysera/executor`:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Các kiểu được xuất lại:**

- **`Plugin`** - Interface plugin để tạo các plugin tùy chỉnh
- **`KyseraExecutor<DB>`** - Kiểu wrapper Kysely có nhận biết plugin
- **`KyseraTransaction<DB>`** - Kiểu wrapper Transaction có nhận biết plugin
- **`AnyKyseraExecutor<DB>`** - Union của KyseraExecutor hoặc KyseraTransaction
- **`QueryBuilderContext`** - Context được truyền vào các hook `interceptQuery`
- **`ExecutorConfig`** - Cấu hình để tạo executor
- **`KyseraExecutorMarker<DB>`** - Interface đánh dấu để nhận diện các executor
- **`PluginValidationDetails`** - Chi tiết cho các lỗi xác thực plugin
- **`PluginValidationErrorType`** - Loại lỗi xác thực plugin

**Các lớp được xuất lại:**

- **`PluginValidationError`** - Lỗi được ném ra khi quá trình xác thực plugin thất bại

:::note{title="Các hàm Executor không được xuất lại"}
Các hàm như `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()`, và `wrapTransaction()` **không** được xuất lại từ `@kysera/dal`. Hãy import chúng trực tiếp từ `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Các hàm liên quan đến Schema (thuộc DAL):**

- **`createSchemaContext()`** - Tạo một context giới hạn theo schema (xem ở trên)
- **`CreateContextOptions`** - Interface tùy chọn với thuộc tính `schema`

Xem [tài liệu @kysera/executor](/vi/docs/api/executor) để biết chi tiết đầy đủ về các kiểu và hàm của executor.

### Bảo toàn Schema trong Transaction {#schema-preservation-in-transactions}

Khi sử dụng `withTransaction()` với một context có bật schema, hãy truyền **chính context đó** (không phải `ctx.db`) và schema sẽ được tự động bảo toàn:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Cách hoạt động:**

1. `withTransaction()` kiểm tra tham số đầu tiên bằng `isDbContext()` — chỉ một `DbContext` thực sự (mang dấu đánh dấu `DB_CONTEXT_SYMBOL`) mới cung cấp `schema` của context cha
2. Transaction được bọc bằng `.withSchema()` sử dụng schema của context cha
3. Context kết quả có cả `isTransaction: true` và `schema` được thiết lập
4. Các savepoint lồng nhau cũng bảo toàn schema

:::caution{title="Truyền context, không truyền ctx.db"}
Nếu bạn truyền `ctx.db` (hoặc một executor thuần) thay vì context, `isDbContext()` sẽ trả về `false` và `txCtx.schema` sẽ là `undefined` — đảm bảo `txCtx.schema === 'tenant_123'` chỉ đúng khi chính `DbContext` được truyền vào `withTransaction()`.
:::

## Tích hợp Plugin {#plugin-integration}

:::tip{title="Tích hợp KyseraExecutor"}
**DAL tích hợp liền mạch với `@kysera/executor` để hỗ trợ plugin!** Khi bạn truyền một `KyseraExecutor` vào các truy vấn DAL, các plugin chặn truy vấn như `@kysera/soft-delete` và `@kysera/rls` sẽ được tự động áp dụng.
:::

### Cơ chế hỗ trợ Plugin {#how-plugin-support-works}

DAL tích hợp với `@kysera/executor` để kích hoạt tính năng hỗ trợ plugin. Việc tích hợp hoạt động thông qua hai cơ chế của hệ thống plugin:

1. **`interceptQuery`** - Chỉnh sửa các query builder (thêm mệnh đề WHERE, bộ lọc, chính sách) - **✅ Được hỗ trợ đầy đủ trong DAL thông qua KyseraExecutor**
2. **`extendRepository`** - Thêm các phương thức vào repository (softDelete, restore, v.v.) - **⚠️ Chỉ dành cho Repository (không áp dụng cho DAL)**

### Sử dụng Plugin với DAL {#using-plugins-with-dal}

Để sử dụng plugin với DAL, hãy tạo một `KyseraExecutor` với các plugin của bạn và truyền nó vào các hàm truy vấn:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**Những gì bạn nhận được với DAL + KyseraExecutor:**

- ✅ **Bộ chặn truy vấn** (`interceptQuery`) - Tự động lọc và áp dụng chính sách RLS (ghi log kiểm toán dựa trên `extendRepository` và không được áp dụng trên đường dẫn DAL — xem ma trận bên dưới)
- ✅ **Truyền tải Plugin trong Transaction** - Các plugin tự động hoạt động trong `withTransaction()`
- ✅ **An toàn kiểu** - Hỗ trợ TypeScript đầy đủ với database schema được bảo toàn
- ⚠️ **Không có phần mở rộng Repository** (`extendRepository`) - Các phương thức tiện ích như `repo.softDelete()` không khả dụng

DAL có được khả năng tự động lọc và áp dụng chính sách, nhưng không có các phương thức tiện ích. Điều này lý tưởng cho các tác vụ thiên về đọc và các truy vấn phức tạp nơi bạn muốn có hành vi của plugin mà không cần mã mẫu (boilerplate) của repository.

### Ma trận tương thích Plugin {#plugin-compatibility-matrix}

| Plugin                | Repository                   | DAL với KyseraExecutor          | DAL không có KyseraExecutor       |
| --------------------- | ---------------------------- | ------------------------------- | --------------------------------- |
| `@kysera/soft-delete` | Tự động lọc + phương thức    | Tự động lọc ✅                  | Cần lọc thủ công                  |
| `@kysera/timestamps`  | Tự động cập nhật timestamps  | N/A (dùng extendRepository)     | Cần xử lý timestamps thủ công     |
| `@kysera/audit`       | Tự động ghi log + phương thức| N/A (dùng extendRepository)     | Cần ghi log thủ công              |
| `@kysera/rls`         | Tự động lọc + xác thực       | Tự động lọc ✅                  | Có sẵn context, cần lọc thủ công  |

### Ví dụ về Plugin {#plugin-examples}

#### Sử dụng Plugin cơ bản {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Transaction với truyền tải Plugin {#transactions-with-plugin-propagation}

Khi sử dụng `withTransaction()` với một `KyseraExecutor`, các plugin sẽ tự động được truyền vào transaction context:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Cách transaction context được bảo toàn**

Transaction builder cấp cao nhất được tạo từ database hoặc context được cung cấp. Một Kysera executor sẽ truyền các interceptor đang hoạt động và metadata của nó vào transaction. DAL đánh dấu nó là mang tính chất transaction, giữ lại schema cha và truyền vào callback. Việc dựng lại chuỗi từ toàn bộ danh sách plugin đã cấu hình sẽ kích hoạt lại các interceptor đã bị tắt. Một instance Kysely thuần không có chuỗi Kysera nào để kế thừa.

### Các mẫu tích hợp thủ công (Không dùng KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Nếu bạn không sử dụng `KyseraExecutor`, bạn vẫn có thể tự triển khai hành vi tương tự plugin theo cách thủ công:

#### Soft Delete trong DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Timestamps trong DAL {#timestamps-in-dal}

Sử dụng `formatTimestampForDb` từ `@kysera/core` để có chuỗi timestamp chuẩn theo dialect (MySQL/MSSQL từ chối dấu phân cách `T` và hậu tố `Z` của ISO 8601):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### RLS Context trong DAL {#rls-context-in-dal}

RLS context (`rlsContext`) có thể được truy cập trong DAL, nhưng bạn phải áp dụng các bộ lọc theo cách thủ công:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Tạo Middleware tái sử dụng {#creating-reusable-middleware}

Để có hành vi giống plugin nhất quán trên các truy vấn DAL:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Khi nào nên dùng DAL vs Repository {#when-to-use-dal-vs-repository}

| Tình huống                                       | Repository    | DAL với KyseraExecutor | DAL không dùng KyseraExecutor |
| ------------------------------------------------ | ------------- | ---------------------- | ----------------------------- |
| Các thao tác CRUD có xác thực (validation)       | ✅ Tốt hơn    | ⚠️ Xác thực thủ công   | ⚠️ Xác thực thủ công          |
| Truy vấn tùy chỉnh phức tạp                      | ⚠️ Hạn chế    | ✅ Xuất sắc            | ✅ Xuất sắc                   |
| Transaction nhiều bảng                           | ⚠️ Dài dòng   | ✅ Tốt hơn             | ✅ Tốt hơn                    |
| Vertical Slice Architecture                      | ⚠️ Không lý tưởng | ✅ Lý tưởng        | ✅ Lý tưởng                   |
| Suy luận kiểu tối đa (Type inference)            | ⚠️ Trung bình | ✅ Xuất sắc            | ✅ Xuất sắc                   |
| Tree-shaking                                     | ⚠️ Trung bình | ✅ Xuất sắc            | ✅ Xuất sắc                   |
| Plugin chặn truy vấn (soft-delete, RLS)          | ✅ Hỗ trợ sẵn | ✅ Hỗ trợ sẵn          | ❌ Thủ công                   |
| Plugin mở rộng Repository (audit, timestamps)    | ✅ Hỗ trợ sẵn | ❌ Không hỗ trợ        | ❌ Không hỗ trợ               |
| Multi-tenant với RLS                             | ✅ Hỗ trợ sẵn | ✅ Hỗ trợ sẵn          | ⚠️ Lọc thủ công               |
| Kích thước bundle                                | ~12 KB        | ~7 KB                  | ~7 KB                         |

## Kết hợp DAL và Repository (Mô hình CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

Bạn có thể sử dụng cả hai mô hình trong cùng một ứng dụng cho các mục đích khác nhau. Đây gọi là **mô hình CQRS-lite**: Repository cho thao tác ghi (Commands), DAL cho thao tác đọc (Queries).

### Cách tiếp cận 1: Dùng chung KyseraExecutor (Khuyên dùng) {#approach-1-shared-kyseraexecutor-recommended}

Sử dụng một `KyseraExecutor` duy nhất cho cả truy vấn DAL và mô hình Repository. Điều này đảm bảo hành vi plugin nhất quán:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Cách tiếp cận 2: Ngữ cảnh Transaction của createORM (Đơn giản hơn) {#approach-2-createorm-transaction-context-simpler}

Sử dụng trực tiếp ngữ cảnh transaction của repository manager cho cả truy vấn Repository và DAL. Ngữ cảnh transaction là một `DbContext`, mà các truy vấn DAL có thể tiếp nhận:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Ngữ cảnh plugin dùng chung"}
Cả hai cách tiếp cận đều đảm bảo hành vi plugin nhất quán giữa Repository và DAL:

- **Các query interceptor** (`interceptQuery`) được dùng chung - cả hai mô hình đều tự động áp dụng bộ lọc và chính sách
- **Các repository extension** (`extendRepository`) chỉ dành cho Repository - các phương thức như `softDelete()` và `restore()`
- **Ngữ cảnh transaction** - Plugin tự động lan truyền đến các truy vấn trong transaction ở cả hai mô hình
  :::

**Lợi ích của mô hình CQRS-lite:**

- ✅ **Repository cho thao tác ghi** - Xác thực dữ liệu, các phương thức mở rộng (softDelete, restore, audit)
- ✅ **DAL cho thao tác đọc phức tạp** - Join nhiều bảng, tổng hợp dữ liệu (aggregation), truy vấn tùy chỉnh
- ✅ **Dùng chung bộ lọc soft-delete** - Hành vi nhất quán giữa cả hai mô hình
- ✅ **Dùng chung chính sách RLS** - Cùng quy tắc bảo mật cho cả đọc và ghi
- ✅ **Transaction nhất quán** - Cả hai mô hình hoạt động mượt mà trong cùng một transaction
- ✅ **Kết hợp an toàn kiểu (Type-safe)** - Hỗ trợ đầy đủ TypeScript trên cả hai mô hình

## Ví dụ hoàn chỉnh {#complete-example}

Truyền một instance Kysely có sẵn vào `createDashboard` một lần khi khởi động. Với mỗi request, cung cấp ID dạng số của người dùng và tenant từ tầng xác thực của bạn. Cả hai truy vấn đều sử dụng cùng một transaction và loại trừ các hàng đã bị xóa. Nếu người dùng không tồn tại hoặc không thuộc tenant đó, truy vấn thứ hai sẽ không bao giờ chạy. Gọi `close` trước khi hủy database pool.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## Xem thêm {#see-also}

- [API Executor](/vi/docs/api/executor) - Tài liệu tham khảo về hệ thống plugin và KyseraExecutor
- [Hướng dẫn Repository vs DAL](/vi/docs/guides/dal-vs-repository) - So sánh chi tiết và hướng dẫn lựa chọn
- [API Repository](/vi/docs/api/repository) - Tài liệu tham khảo về mô hình Repository
- [Plugin Soft Delete](/vi/docs/plugins/soft-delete) - Tài liệu về plugin soft delete
- [Plugin RLS](/vi/docs/plugins/rls) - Tài liệu về plugin Row-Level Security
