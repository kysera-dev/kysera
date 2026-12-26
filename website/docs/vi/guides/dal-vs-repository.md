---
title: "Repository so với DAL"
description: "Lựa chọn giữa mô hình Repository và Functional DAL"
slug: "/vi/docs/guides/dal-vs-repository"
locale: "vi"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository so với Functional DAL {#repository-vs-functional-dal}

Kysera cung cấp hai hướng tiếp cận để truy cập dữ liệu: **mô hình Repository** (`@kysera/repository`) và **Functional DAL** (`@kysera/dal`). Hướng dẫn này giúp bạn chọn hướng tiếp cận phù hợp cho dự án của mình.

## Hướng dẫn quyết định nhanh {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## So sánh kiến trúc {#architecture-comparison}

### Mô hình Repository {#repository-pattern}

Mô hình Repository cung cấp lớp trừu tượng truy cập dữ liệu **hướng đối tượng** trên các bảng cơ sở dữ liệu:

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### Functional DAL {#functional-dal}

Functional DAL cung cấp **các hàm truy vấn có thể kết hợp** với khả năng suy luận kiểu tự động:

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## So sánh tính năng {#feature-comparison}

| Tính năng                                      | Repository                          | Functional DAL                   |
| ---------------------------------------------- | ----------------------------------- | -------------------------------- |
| **Mô hình lập trình**                          | Hướng đối tượng (OOP)               | Lập trình hàm (Functional)       |
| **Mức độ trừu tượng**                          | Cao (Phương thức Repository)        | Thấp (Hàm truy vấn)              |
| **Suy luận kiểu**                              | Generics tường minh                 | Tự động từ truy vấn              |
| **Plugin chặn truy vấn (Query Interceptor)**   | ✅ Hỗ trợ gốc                       | ✅ Hỗ trợ gốc (qua createExecutor) |
| **Plugin mở rộng Repository**                  | ✅ Hỗ trợ gốc                       | ❌ Không hỗ trợ                  |
| **Xác thực dữ liệu**                           | Tích hợp sẵn (Zod, Valibot, v.v.)   | Thủ công                         |
| **API giao dịch**                              | `repo.transaction()`                | `withTransaction()`              |
| **Kích thước gói**                             | ~12 KB                              | ~7 KB                            |
| **Độ khó tiếp cận**                            | Trung bình                          | Cao                              |
| **Mã rập khuôn (Boilerplate)**                 | Nhiều hơn                           | Ít hơn                           |
| **Tree-Shaking**                               | Trung bình                          | Xuất sắc                         |
| **Kiểm thử**                                   | Mock repository                     | Mock hàm/ngữ cảnh                |
| **Hỗ trợ plugin**                              | Đầy đủ                              | Qua createExecutor               |

## Phân tích chuyên sâu về kiến trúc {#architecture-deep-dive}

Để hiểu cách các plugin hoạt động với cả hai mô hình, cần xem xét kiến trúc bên trong.

### Kiến trúc hệ thống plugin {#the-plugin-system-architecture}

Hệ thống plugin của Kysera có hai cơ chế riêng biệt:

1. **Query Interceptors** (`interceptQuery`) - Chỉnh sửa trình tạo truy vấn trước khi thực thi
2. **Repository Extensions** (`extendRepository`) - Thêm các phương thức mới vào repository

Cả hai mô hình đều hỗ trợ **query interceptors** thông qua `@kysera/executor`. Chỉ Repository hỗ trợ **repository extensions**.

### Mô hình chặn của plugin {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### Cách KyseraExecutor kích hoạt plugin cho DAL {#how-kyseraexecutor-enables-dal-plugins}

Hàm `createQuery` chấp nhận Kysely thuần hoặc `KyseraExecutor`:

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` nhận diện một `DbContext` hiện có thông qua dấu hiệu `DB_CONTEXT_SYMBOL` và truyền thẳng qua mà không thay đổi; bất kỳ đối tượng nào khác (Kysely thuần hoặc `KyseraExecutor`) sẽ được bọc bằng `createContext`.

Khi bạn truyền một `KyseraExecutor` vào truy vấn DAL:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

`KyseraExecutor` là một **Proxy** chặn các lời gọi `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL), và `mergeInto`, áp dụng toàn bộ hook `interceptQuery` của plugin trước khi trả về trình tạo truy vấn.

### Khác biệt về mặt kỹ thuật {#the-technical-difference}

| Khía cạnh                 | Repository                                   | DAL có createExecutor          | DAL không có createExecutor    |
| ------------------------- | -------------------------------------------- | ------------------------------ | ------------------------------ |
| **Xây dựng truy vấn**     | Qua các phương thức repository               | Gọi trực tiếp `ctx.db.xxx()`   | Gọi trực tiếp `ctx.db.xxx()`   |
| **Điểm chặn**             | KyseraExecutor Proxy                         | KyseraExecutor Proxy           | Không có                       |
| **Query Interceptors**    | ✅ Hỗ trợ                                    | ✅ Hỗ trợ                      | ❌ Không khả dụng              |
| **Repository Extensions** | ✅ Hỗ trợ                                    | ❌ Không khả dụng              | ❌ Không khả dụng              |
| **Mở rộng phương thức**   | `extendRepository` bọc các phương thức CRUD  | Không áp dụng - không có phương thức để bọc | Không áp dụng - không có phương thức để bọc |

## Hệ thống plugin {#plugin-system}

### Kiến trúc plugin {#plugin-architecture}

Các plugin của Kysera có hai cơ chế tích hợp:

1. **Query Interceptors** (`interceptQuery`) - Hoạt động với cả Repository và DAL (thông qua `KyseraExecutor`)
2. **Repository Extensions** (`extendRepository`) - Chỉ hoạt động với mô hình Repository

### Cách hoạt động của plugin {#how-plugins-work}

Các plugin được định nghĩa với interface sau:

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Hành vi plugin theo từng mô hình {#plugin-behavior-by-pattern}

| Plugin                  | Repository                                             | DAL có KyseraExecutor                  | DAL không có KyseraExecutor        |
| ----------------------- | ------------------------------------------------------ | -------------------------------------- | ---------------------------------- |
| **@kysera/soft-delete** | Tự động lọc `deleted_at IS NULL` + phương thức mở rộng | Tự động lọc `deleted_at IS NULL`       | Phải lọc thủ công                  |
| **@kysera/timestamps**  | Tự động gán `created_at`/`updated_at`                  | Không áp dụng (dùng `extendRepository`) | Phải gán thủ công                  |
| **@kysera/audit**       | Tự động ghi nhật ký mọi thay đổi + phương thức mở rộng | Không áp dụng (dùng `extendRepository`) | Phải ghi nhật ký thủ công          |
| **@kysera/rls**         | Tự động lọc theo tenant, kiểm tra quyền truy cập       | Tự động lọc theo tenant                | Có sẵn ngữ cảnh, lọc thủ công      |

**Điểm mấu chốt:** Các plugin chỉ sử dụng `interceptQuery` (như lọc xóa mềm và lọc RLS) sẽ hoạt động với DAL khi dùng `KyseraExecutor`. Các plugin dựa vào `extendRepository` (như phương thức `restoreFromAudit()` của audit hoặc tự động gán của timestamps) chỉ hoạt động với Repository.

### Ví dụ: Xóa mềm (Soft Delete) {#example-soft-delete}

**Repository (tự động lọc + các phương thức mở rộng):**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**DAL có createExecutor (chỉ tự động lọc):**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**DAL không có createExecutor (lọc thủ công):**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## Khả năng tương thích RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository với RLS {#repository-with-rls}

RLS hoạt động mượt mà với Repository (tự động lọc + kiểm tra hợp lệ):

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
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL với RLS (thông qua createExecutor) {#dal-with-rls-via-createexecutor}

Việc lọc RLS hoạt động tự động với `createExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### DAL không có createExecutor (lọc thủ công) {#dal-without-createexecutor-manual-filtering}

Khi không có `createExecutor`, ngữ cảnh RLS vẫn khả dụng nhưng việc lọc phải thực hiện thủ công:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### Hỗ trợ tính năng RLS {#rls-feature-support}

| Tính năng RLS                       | Repository | DAL có createExecutor          | DAL không có createExecutor |
| ----------------------------------- | ---------- | ------------------------------ | --------------------------- |
| `rlsContext.runAsync()`             | ✅ Có      | ✅ Có                          | ✅ Có                       |
| `rlsContext.getContextOrNull()`     | ✅ Có      | ✅ Có                          | ✅ Có                       |
| `rlsContext.asSystemAsync()`        | ✅ Có      | ✅ Có                          | ✅ Có                       |
| Tự động lọc SELECT                  | ✅ Có      | ✅ Có                          | ❌ Không                    |
| Tự động kiểm tra thao tác ghi (mutation) | ✅ Có  | ❌ Không (phương thức mở rộng) | ❌ Không                    |
| `repo.withoutRLS()`                 | ✅ Có      | ❌ Không (phương thức mở rộng) | ❌ Không                    |
| `repo.canAccess()`                  | ✅ Có      | ❌ Không (phương thức mở rộng) | ❌ Không                    |

## Xử lý giao dịch {#transaction-handling}

Cả hai mô hình đều hỗ trợ giao dịch (transaction), nhưng với các API khác nhau:

### Giao dịch trong Repository {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### Giao dịch trong DAL {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Kết hợp cả hai mô hình (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Bạn có thể sử dụng cả hai mô hình trong cùng một ứng dụng với mô hình **CQRS-lite** thông qua `orm.transaction()`:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Mô hình CQRS-lite"}
Phương thức `orm.transaction()` tạo ra một `DbContext` hoạt động được với cả mô hình Repository và DAL. Cả hai dùng chung các trình chặn plugin (plugin interceptors), đảm bảo hành vi nhất quán. Ngoài ra, Repository còn nhận được các phương thức mở rộng từ plugin.
:::

:::warning{title="Repository không tự động tham gia giao dịch"}
Các repository được tạo bằng `orm.createRepository()` vẫn gắn với executor gốc. Việc gọi trực tiếp `userRepo.create()` bên trong `orm.transaction()` sẽ chạy **bên ngoài** giao dịch — thao tác ghi sẽ không được hoàn tác (roll back) cùng giao dịch đó. Luôn gắn lại bằng `repo.withTransaction(trx)` bên trong callback; repository được gắn lại vẫn giữ nguyên toàn bộ plugin.
:::

## Khi nào nên dùng từng mô hình {#when-to-use-each-pattern}

### Dùng Repository khi: {#use-repository-when}

- Bạn cần **các phương thức mở rộng của repository** (`restoreFromAudit()`, tự động gán timestamp trên repository)
- Bạn cần **xác thực tự động** (Zod, Valibot, v.v.) trên mọi thao tác
- Đội ngũ của bạn ưu tiên **các mô hình OOP**
- Bạn muốn một **API nhất quán** trên tất cả các bảng
- Bạn đang xây dựng một **kiến trúc phân tầng truyền thống**
- Bạn cần cả trình chặn truy vấn VÀ phương thức mở rộng từ plugin

### Dùng DAL với createExecutor khi: {#use-dal-with-createexecutor-when}

- Bạn cần **các plugin chặn truy vấn** (lọc xóa mềm, lọc RLS)
- Bạn cần **các truy vấn tùy biến, phức tạp** vượt ra ngoài CRUD
- Bạn ưu tiên các mô hình **lập trình hàm (functional programming)**
- Bạn muốn **khả năng suy luận kiểu tối đa** từ truy vấn
- **Kích thước gói (bundle size)** là yếu tố then chốt (7 KB so với 12 KB của repository)
- Bạn đang sử dụng **Vertical Slice Architecture**
- Bạn muốn các truy vấn được **đặt cùng chỗ (colocated)** với mã nguồn tính năng
- Bạn không cần các phương thức mở rộng của repository

### Dùng DAL không có createExecutor khi: {#use-dal-without-createexecutor-when}

- Bạn không cần bất kỳ plugin nào
- Bạn muốn **chi phí phụ trội (overhead) tối thiểu** và truy cập Kysely trực tiếp
- Bạn đang xây dựng các thao tác CRUD đơn giản
- Chức năng của plugin có thể được triển khai thủ công khi cần

### Dùng cả hai khi: {#use-both-when}

- Repository cho **các thao tác ghi** với đầy đủ hỗ trợ plugin (tạo, cập nhật, xóa)
- DAL cho **các thao tác đọc phức tạp** (báo cáo, phân tích, tổng hợp dữ liệu)
- Bạn muốn dùng chung plugin qua `createExecutor` trên cả hai mô hình
- Các nhóm khác nhau có sở thích lập trình khác nhau
- Chuyển đổi dần từng bước từ mô hình này sang mô hình khác

## Hướng dẫn chuyển đổi {#migration-guide}

### Từ Repository sang DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### Từ DAL sang Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## Thực hành tốt nhất {#best-practices}

### Đối với Repository {#for-repository}

1. **Giữ repository gọn nhẹ** - chỉ truy cập dữ liệu, không chứa logic nghiệp vụ
2. **Sử dụng factory pattern** cho dependency injection
3. **Định nghĩa schema rõ ràng** cho các thao tác tạo/cập nhật
4. **Không sắp xếp thứ tự plugin thủ công** - thứ tự thực thi được quyết định bởi `priority` của plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), chứ không phải theo thứ tự trong mảng

### Đối với DAL {#for-dal}

1. **Tạo các hàm truy vấn có thể tái sử dụng** cho các thao tác phổ biến
2. **Sử dụng các tiện ích kết hợp** (`compose`, `parallel`, `chain`)
3. **Tạo các helper middleware** cho các mối quan tâm xuyên suốt (cross-cutting concerns)
4. **Sử dụng `createTransactionalQuery`** cho các thao tác yêu cầu transaction

### Đối với cả hai {#for-both}

1. **Chọn một pattern làm mẫu chính** để tránh nhầm lẫn
2. **Ghi lại lựa chọn của bạn** trong tệp README của dự án
3. **Giữ sự nhất quán** trong từng module/tính năng
4. **Kiểm thử kỹ lưỡng** - cả hai pattern đều có cách tiếp cận kiểm thử khác nhau

## Xem thêm {#see-also}

- [API Repository](/vi/docs/api/repository) - Tài liệu tham khảo về Repository pattern
- [API DAL](/vi/docs/api/dal) - Tài liệu tham khảo về DAL theo hướng hàm
- [Tổng quan về Plugin](/vi/docs/plugins/overview) - Kiến trúc hệ thống plugin
- [Plugin RLS](/vi/docs/plugins/rls) - Bảo mật cấp hàng (Row-Level Security)
- [Thực hành tốt nhất](/vi/docs/guides/best-practices) - Các pattern cho môi trường production
