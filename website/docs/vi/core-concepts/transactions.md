---
title: "Giao dịch (Transactions)"
description: "Quản lý giao dịch toàn diện trong Kysera"
slug: "/vi/docs/core-concepts/transactions"
locale: "vi"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Giao dịch (Transactions) {#transactions}

Kysera cung cấp **ba mẫu giao dịch** cho các trường hợp sử dụng khác nhau, được xây dựng trên nền tảng **@kysera/executor**. Điều này đảm bảo các plugin tự động hoạt động trong giao dịch thông qua cơ chế truyền dẫn plugin nhất quán.

## Tổng quan về các mẫu giao dịch {#transaction-patterns-overview}

| Mẫu | Gói | Phù hợp nhất cho | Savepoint | Plugin |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Truy vấn hàm, giao dịch lồng nhau | ✅ Có | ✅ Có |
| **Repository ORM `transaction()`** | `@kysera/repository` | Nhiều repository, luồng xử lý phức tạp | ✅ Có (qua DAL) | ✅ Có |
| **Base Repository `transaction()`** | `@kysera/repository` | Thao tác trên một repository đơn lẻ | ✅ Có (qua DAL) | ✅ Có (qua DAL) |

:::tip{title="Khuyến nghị"}
Hãy sử dụng **Mẫu 1** (DAL `withTransaction`) hoặc **Mẫu 2** (ORM `transaction()`) cho hầu hết các trường hợp. Chúng cung cấp hỗ trợ savepoint, truyền dẫn plugin và khả năng kết hợp tốt hơn.
:::

## Mẫu 1: DAL `withTransaction` (Khuyên dùng) {#pattern-1-dal-withtransaction-recommended}

**API giao dịch chính với hỗ trợ savepoint và truyền dẫn plugin.**

### Khi nào nên dùng {#use-when}

- Làm việc với các truy vấn DAL dạng hàm
- Cần giao dịch lồng nhau (savepoint tự động)
- Cần bộ lọc plugin bên trong giao dịch
- Yêu cầu tính linh hoạt và quyền kiểm soát tối đa

### Tính năng {#features}

✅ Tự động xử lý savepoint cho các lời gọi lồng nhau
✅ Bảo toàn cơ chế chặn (interception) của plugin
✅ Hoạt động với `KyseraExecutor`
✅ Kiểm soát mức độ cô lập (isolation level)
✅ Rollback khi có lỗi với tùy chọn truyền lỗi ra ngoài

### Ví dụ cơ bản {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Giao dịch lồng nhau với Savepoint {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### Với mức độ cô lập (Isolation Level) {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Các mức độ cô lập khả dụng:**
- `read uncommitted`
- `read committed` (mặc định cho hầu hết cơ sở dữ liệu)
- `repeatable read`
- `serializable`

## Mẫu 2: Repository ORM `transaction()` (Khuyên dùng cho mẫu Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**API giao dịch bậc cao để làm việc với nhiều repository.**

### Khi nào nên dùng {#use-when-1}

- Sử dụng mẫu Repository (`createORM`)
- Cần điều phối nhiều repository
- Muốn API repository gọn gàng (không cần truyền executor)
- Cần dùng plugin cùng với repository

### Tính năng {#features-1}

✅ Sử dụng `withTransaction` bên dưới (savepoint + plugin)
✅ API gọn gàng - không cần truyền executor
✅ Hoạt động với các repository mở rộng bằng plugin
✅ Truyền dẫn ngữ cảnh an toàn kiểu (type-safe)

### Ví dụ {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Repository không tự động tham gia vào giao dịch"}
Các repository được tạo bằng `orm.createRepository()` vẫn gắn với executor gốc. Gọi trực tiếp `userRepo.create()` bên trong `orm.transaction()` sẽ chạy **bên ngoài** giao dịch — thao tác ghi đó sẽ không được rollback cùng giao dịch. Luôn gắn lại bằng `repo.withTransaction(trx)` bên trong callback; repository được gắn lại vẫn giữ nguyên tất cả plugin.
:::

### Mẫu CQRS-lite {#cqrs-lite-pattern}

Kết hợp Repository (thao tác ghi) với DAL (truy vấn đọc phức tạp) trong cùng một giao dịch:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Mẫu 3: Base Repository `transaction()` (Trường hợp đơn giản với một repo) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**API giao dịch tiện lợi cho các thao tác trên một repository đơn lẻ. Bên dưới sẽ ủy quyền cho `withTransaction` của DAL.**

### Khi nào nên dùng {#use-when-2}

- Thao tác trên một repository đơn lẻ
- Cần API đơn giản, gọn gàng
- Muốn hỗ trợ savepoint và plugin tự động

### Tính năng {#features-2}

✅ Hỗ trợ savepoint (thông qua ủy quyền cho DAL)
✅ Truyền dẫn plugin (thông qua ủy quyền cho DAL)
✅ Giao diện callback đơn giản

:::info{title="Chi tiết triển khai"}
Từ phiên bản v0.7.3, `BaseRepository.transaction()` ủy quyền nội bộ cho `withTransaction()` của `@kysera/dal`, cung cấp hỗ trợ savepoint và plugin đầy đủ. Callback nhận một `Transaction<DB>` thô để đảm bảo tương thích ngược.
:::

### Ví dụ {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Khi nào nên dùng Mẫu 1/2 thay thế {#when-to-use-pattern-12-instead}

Sử dụng Mẫu 1 (DAL) hoặc Mẫu 2 (ORM) khi bạn cần:

- Điều phối nhiều repository trong một giao dịch
- Truy cập đầy đủ `DbContext` kèm metadata
- Kiểm soát tường minh các mức độ cô lập

## Mẫu Executor {#the-executor-pattern}

Chìa khóa cho khả năng hỗ trợ giao dịch của Kysera là kiểu `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Điều này cho phép các factory của repository hoạt động với cả thực thể cơ sở dữ liệu thông thường và giao dịch:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Các phương thức giao dịch của Repository {#repository-transaction-methods}

### Phương thức 1: Repository Bundle {#method-1-repository-bundles}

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

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Phương thức 2: Mẫu ContextAwareRepository {#method-2-contextawarerepository-pattern}

Cách tiếp cận gọn gàng nhất sử dụng lớp trừu tượng `ContextAwareRepository`:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Lợi ích:**
- Không cần tham số `executor` trong mọi phương thức
- An toàn kiểu: `withExecutor()` trả về cùng một kiểu
- Bảo toàn các thuộc tính tùy chỉnh

## Giao dịch lồng nhau và Savepoint {#nested-transactions-and-savepoints}

### Savepoint tự động (Mẫu 1 & 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### Mẫu 3 cũng hỗ trợ Savepoint {#pattern-3-also-supports-savepoints}

`transaction` ủy quyền cho `withTransaction` của DAL. Hãy gắn repository vào giao dịch bên ngoài trước khi lồng nhau. Gọi lại `transaction` trên repository gốc sẽ mở một giao dịch độc lập. Nếu một lời gọi lồng nhau thất bại, ngoại lệ sẽ được truyền ra ngoài. Chỉ bắt lỗi có thể khôi phục bên trong callback bên ngoài sau khi rollback savepoint thành công.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Kiểm tra tính hợp lệ của Savepoint {#savepoint-validation}

- Tên savepoint được tạo theo dạng `kysera_sp_<N>`, trong đó `N` đến từ bộ đếm đơn điệu toàn cục theo tiến trình trong `@kysera/dal` — đảm bảo tính duy nhất giữa các cấp lồng nhau theo cấu trúc
- `@kysera/dal` xác thực rằng bộ đếm là số nguyên dương trước khi tạo tên savepoint, và ném ra lỗi mô tả chi tiết nếu không hợp lệ
- Lỗi rollback được ghi log với đầy đủ ngữ cảnh để phục vụ gỡ lỗi

### Cú pháp Savepoint theo từng Dialect {#dialect-specific-savepoint-syntax}

Chỉ MSSQL sử dụng cú pháp khác — PostgreSQL, MySQL và SQLite đều dùng các câu lệnh giống nhau:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera tự động xử lý những khác biệt này dựa trên dialect.

## Hành vi của Plugin trong giao dịch {#plugin-behavior-in-transactions}

### Với `withTransaction` hoặc ORM `transaction()` {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Với Base Repository `transaction()` {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Lối thoát giao dịch (Escape Hatch) {#transaction-escape-hatch}

Đôi khi bạn cần bỏ qua cơ chế chặn của plugin trong một giao dịch:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**Khi nào nên dùng `getRawDb()`:**
- Các thao tác quản trị cần xem toàn bộ dữ liệu (bao gồm cả dữ liệu đã xóa mềm)
- Kịch bản gỡ lỗi và di chuyển dữ liệu (migration)
- Các truy vấn kiểm toán (audit) cần nhìn thấy đầy đủ dữ liệu

## Thực hành tốt nhất với giao dịch {#transaction-best-practices}

### 1. Giữ giao dịch ngắn gọn {#1-keep-transactions-short}

Giảm thiểu thời gian tồn tại của giao dịch để tránh tranh chấp khóa (lock contention):

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Không trộn lẫn các Executor {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Xử lý Rollback một cách tường minh {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. Sử dụng mức độ cô lập phù hợp {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Xử lý lỗi lồng nhau một cách tường minh {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Tránh trộn lẫn các mẫu {#6-avoid-mixing-patterns}

Chọn một mẫu cho mỗi phạm vi giao dịch:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Quản lý ngữ cảnh giao dịch {#transaction-context-management}

Khi sử dụng mẫu DAL hoặc ORM, ngữ cảnh giao dịch (`DbContext`) mang theo executor cơ sở dữ liệu và trạng thái giao dịch:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Điều này cho phép bạn:
- Truyền trạng thái giao dịch qua các truy vấn DAL dạng hàm
- Duy trì cơ chế chặn của plugin xuyên suốt các lời gọi lồng nhau

Cấu trúc này là cố định và chỉ đọc (readonly) — `DbContext` không mang metadata tùy chỉnh. Đối với tùy chọn plugin theo từng truy vấn, hãy dùng `withPluginMetadata()` từ `@kysera/executor`; đối với ngữ cảnh người dùng/tenant, hãy dùng ngữ cảnh RLS (`rlsContext` từ `@kysera/rls`).

## Xử lý lỗi và Rollback {#error-handling-and-rollbacks}

### Rollback tự động {#automatic-rollback}

Tất cả các mẫu giao dịch đều tự động rollback khi xảy ra lỗi:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Rollback một phần với Savepoint {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Lưu ý riêng cho từng Dialect {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Hỗ trợ đầy đủ tất cả các mức độ cô lập
- Hỗ trợ savepoint rất tốt
- Mức cô lập `SERIALIZABLE` sử dụng SSI (Serializable Snapshot Isolation)
- Xử lý tốt mức độ đồng thời cao

### MySQL {#mysql}

- Yêu cầu engine InnoDB cho giao dịch
- `READ UNCOMMITTED` và `SERIALIZABLE` hoạt động khác với PostgreSQL
- Savepoint được hỗ trợ trong InnoDB
- Engine MyISAM KHÔNG hỗ trợ giao dịch

### SQLite {#sqlite}

- Hỗ trợ mức độ cô lập hạn chế (chỉ `SERIALIZABLE` và `READ UNCOMMITTED`)
- Hỗ trợ đầy đủ savepoint
- Mô hình một trình ghi (đọc đồng thời, ghi độc quyền)
- Cân nhắc dùng chế độ WAL để cải thiện khả năng đồng thời

### MSSQL (SQL Server) {#mssql-sql-server}

- Hỗ trợ đầy đủ giao dịch với tất cả các mức độ cô lập
- Sử dụng `SAVE TRANSACTION` thay vì `SAVEPOINT`
- Hỗ trợ snapshot isolation (tương tự MVCC của PostgreSQL)
- Hỗ trợ rất tốt cho các giao dịch lồng nhau phức tạp

## Kiểm thử với giao dịch {#testing-with-transactions}

Sử dụng rollback giao dịch để có các bài kiểm thử nhanh và cô lập:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Khi nào nên dùng từng mẫu {#when-to-use-each-pattern}

### Dùng DAL `withTransaction` nếu: {#use-dal-withtransaction-if}

✅ Chủ yếu làm việc với các truy vấn dạng hàm
✅ Cần kiểm soát giao dịch lồng nhau
✅ Yêu cầu tính linh hoạt tối đa
✅ Xây dựng các luồng giao dịch tùy chỉnh

### Dùng ORM `transaction()` nếu: {#use-orm-transaction-if}

✅ Sử dụng rộng rãi mẫu Repository
✅ Điều phối nhiều repository
✅ Muốn API bậc cao, gọn gàng
✅ Cần plugin cùng với repository

### Dùng Base Repository `transaction()` nếu: {#use-base-repository-transaction-if}

✅ Một repository đơn lẻ, thao tác đơn giản
✅ Muốn truyền dẫn plugin tự động (ủy quyền nội bộ cho DAL)
✅ Muốn hỗ trợ savepoint (thông qua ủy quyền cho DAL)
✅ Tác vụ cô lập, độc lập

## Hướng dẫn nâng cấp/chuyển đổi {#migration-guide}

### Từ mẫu Base Repository sang mẫu DAL {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Thay đổi này bổ sung:
- ✅ Hỗ trợ savepoint cho các lời gọi lồng nhau
- ✅ Truyền dẫn plugin
- ✅ Nhất quán với các mẫu DAL/ORM

### Lưu ý về thay đổi gây mất tương thích {#breaking-change-considerations}

Thay đổi chữ ký hàm từ `Transaction<DB>` sang `DbContext<DB>` là rất nhỏ:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Chỉ cần thêm tiền tố `ctx.db.` vào các tham chiếu giao dịch — thế là xong!

## Tài nguyên bổ sung {#additional-resources}

Để xem ví dụ triển khai chi tiết, hãy tham khảo:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Lồng nhau: `packages/testing/test/transaction.test.ts`

Để báo lỗi hoặc thảo luận, hãy truy cập [kho lưu trữ GitHub của Kysera](https://github.com/kysera-dev/kysera).
