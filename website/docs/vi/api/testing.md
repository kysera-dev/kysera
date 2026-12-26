---
title: "@kysera/testing"
description: "Tài liệu tham chiếu API cho các tiện ích kiểm thử"
slug: "/vi/docs/api/testing"
locale: "vi"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Các tiện ích kiểm thử cho Kysera - cô lập transaction, factory, seeding và các hàm hỗ trợ kiểm thử.

## Cài đặt {#installation}

Cài đặt dưới dạng dependency phát triển (dev dependency):

```bash
npm install --save-dev @kysera/testing
```

## Tổng quan {#overview}

**Dependencies:** @kysera/core
**Peer Dependencies:** kysely >=0.29.0; tùy chọn: @kysera/executor, better-sqlite3

:::info{title="Loại gói"}
Đây là một **gói tiện ích** cho kiểm thử. Nó không thuộc mẫu Repository/DAL - gói này cung cấp các trình hỗ trợ kiểm thử làm việc trực tiếp với các instance Kysely.
:::

## Tính năng chính {#key-features}

- **Kiểm thử với Transaction Rollback** - Tự động rollback để các bài test cô lập và chạy nhanh
- **Chiến lược dọn dẹp cơ sở dữ liệu** - Nhiều chiến lược để làm sạch cơ sở dữ liệu kiểm thử
- **Factory dữ liệu kiểm thử** - Tạo dữ liệu kiểm thử với các giá trị mặc định hợp lý
- **Seeding cơ sở dữ liệu** - Các seeder có thể kết hợp để tạo dữ liệu kiểm thử nhất quán
- **Hàm hỗ trợ kiểm thử** - Các tiện ích để xác nhận (assertion), chờ đợi (waiting) và chụp trạng thái (snapshot)

## Bắt đầu nhanh {#quick-start}

```typescript
import { testInTransaction, createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

it('creates user', async () => {
  await testInTransaction(db, async trx => {
    const userData = createUser({ name: 'Alice' })
    const user = await trx.insertInto('users').values(userData).returningAll().executeTakeFirst()
    expect(user?.name).toBe('Alice')
  })
  // Database automatically rolled back - no cleanup needed!
})
```

## Kiểm thử Transaction {#transaction-testing}

### testInTransaction() {#testintransaction}

Kiểm thử trong một transaction tự động rollback. **Phương pháp kiểm thử nhanh nhất.**

```typescript
import { testInTransaction } from '@kysera/testing'

it('creates and queries user', async () => {
  await testInTransaction(db, async trx => {
    await trx.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()
    const user = await trx
      .selectFrom('users')
      .where('email', '=', 'test@example.com')
      .selectAll()
      .executeTakeFirst()
    expect(user?.name).toBe('Test')
  })
  // Automatically rolled back
})
```

### testWithSavepoints() {#testwithsavepoints}

Kiểm thử với savepoint cho các bài test transaction lồng nhau.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Tham số thứ ba tùy chọn `logger` (mặc định là `silentLogger`) sẽ nhận
cảnh báo khi có lỗi không mong muốn xảy ra trong lúc rollback về savepoint.

### testWithIsolation() {#testwithisolation}

Kiểm thử với mức cô lập transaction cụ thể.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Các mức cô lập:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Sử dụng `setIsolationLevel()` nhận biết dialect của kysely bên dưới — các câu lệnh
chính xác được phát ra theo từng cơ sở dữ liệu (MySQL thiết lập mức cô lập *trước khi* bắt đầu
transaction; một câu lệnh `SET TRANSACTION` thô bên trong một transaction MySQL đang hoạt động
sẽ bị lỗi). Driver của SQLite bỏ qua các thiết lập cô lập (chỉ một trình ghi - single-writer).

## Dọn dẹp cơ sở dữ liệu {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Làm sạch cơ sở dữ liệu bằng chiến lược được chỉ định.

```typescript
import { cleanDatabase } from '@kysera/testing'

// Truncate - fast bulk cleanup
afterEach(async () => {
  await cleanDatabase(db, 'truncate', ['users', 'orders', 'order_items'])
})

// Delete - requires FK-safe order (children first)
afterEach(async () => {
  await cleanDatabase(db, 'delete', ['order_items', 'orders', 'users'])
})

// Options form - pass the dialect explicitly (recommended)
afterEach(async () => {
  await cleanDatabase(db, 'truncate', {
    dialect: 'postgres',
    tables: ['users', 'orders', 'order_items']
  })
})
```

Tham số thứ ba là danh sách bảng hoặc một đối tượng `CleanupOptions`
(`{ tables, dialect?, logger? }`). Khi bỏ qua `dialect`, `cleanDatabase`
cố gắng tự phát hiện từ instance Kysely; nên truyền tham số này một cách tường minh.
Danh sách `tables` là bắt buộc đối với chiến lược `'delete'` và `'truncate'`.

**Các chiến lược:**

- `'transaction'` - Không dọn dẹp (dùng cùng `testInTransaction`)
- `'delete'` - DELETE FROM từng bảng (tốc độ trung bình, yêu cầu đúng thứ tự an toàn với khóa ngoại FK)
- `'truncate'` - TRUNCATE TABLE (dọn dẹp hàng loạt nhanh nhất, tự động xử lý FK)

**Tính năng bảo mật:**
- **Ngăn chặn SQL injection** - Tên bảng được xác thực bằng regex định danh nghiêm ngặt (phải bắt đầu bằng chữ cái hoặc dấu gạch dưới; chỉ gồm chữ cái, chữ số và dấu gạch dưới) trước khi nội suy vào các câu lệnh `TRUNCATE` thô
- **Đặt tên định danh trong dấu trích dẫn** - Các nhánh truncate cho MySQL và MSSQL còn đặt tên đã xác thực trong dấu trích dẫn (dấu nháy ngược backtick / ngoặc vuông); nhánh PostgreSQL nội suy trực tiếp không dấu trích dẫn, nên tính an toàn dựa trên việc xác thực regex thay vì escaping

## Factory dữ liệu kiểm thử {#test-data-factories}

### createFactory() {#createfactory}

Tạo một factory dữ liệu kiểm thử dùng chung.

```typescript standalone
import { createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

const user1 = createUser() // Use defaults
const admin = createUser({ role: 'admin' }) // Override
```

### createMany() {#createmany}

Tạo nhiều bản ghi cùng lúc.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Factory tích hợp sẵn bộ đếm tuần tự.

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

const createUser = createSequenceFactory(seq => ({
  id: seq,
  email: `user-${seq}@example.com`,
  name: `User ${seq}`
}))

const user1 = createUser() // { id: 1, email: 'user-1@...' }
const user2 = createUser() // { id: 2, email: 'user-2@...' }
```

## Seeding cơ sở dữ liệu {#database-seeding}

### seedDatabase() {#seeddatabase}

Nạp dữ liệu mẫu cho cơ sở dữ liệu kiểm thử.

```typescript
import { seedDatabase } from '@kysera/testing'

beforeAll(async () => {
  await seedDatabase(db, async trx => {
    await trx
      .insertInto('users')
      .values([
        { email: 'alice@example.com', name: 'Alice' },
        { email: 'bob@example.com', name: 'Bob' }
      ])
      .execute()
  })
})
```

### composeSeeders() {#composeseeders}

Kết hợp nhiều hàm seed lại với nhau.

```typescript standalone
import type { Kysely } from 'kysely'
import { composeSeeders, seedDatabase, type SeedFunction } from '@kysera/testing'

interface Database {
  users: { id: number; name: string }
  posts: { id: number; user_id: number; title: string }
}

const seedUsers: SeedFunction<Database> = async trx => {
  await trx.insertInto('users').values({ id: 1, name: 'Alice' }).execute()
}
const seedPosts: SeedFunction<Database> = async trx => {
  await trx.insertInto('posts').values({ id: 2, user_id: 1, title: 'Welcome' }).execute()
}

// Call from beforeAll with an empty test database.
function seed(db: Kysely<Database>) {
  return seedDatabase(db, composeSeeders([seedUsers, seedPosts]))
}
```

## Hàm hỗ trợ kiểm thử {#test-helpers}

### waitFor() {#waitfor}

Chờ một điều kiện trở thành đúng.

```typescript
import { waitFor } from '@kysera/testing'

await waitFor(async () => {
  const user = await db
    .selectFrom('users')
    .where('email', '=', 'test@example.com')
    .executeTakeFirst()
  return user !== undefined
})

// With options
await waitFor(async () => (await getProcessedCount()) >= 10, {
  timeout: 10000,
  interval: 200,
  timeoutMessage: 'Jobs did not complete'
})
```

### snapshotTable() {#snapshottable}

Chụp lại trạng thái bảng để so sánh.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Đếm số hàng trong một bảng.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Xác nhận rằng một hàng có tồn tại.

```typescript standalone
import { assertRowExists } from '@kysera/testing'
import { z } from 'zod'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function checkUser(db: Kysely<Database>) {
  const row = await assertRowExists(db, 'users', { email: 'test@example.com' })
  // assertRowExists verifies presence, then validate the returned unknown row.
  return z.object({ name: z.literal('Test User') }).parse(row)
}
```

### assertRowNotExists() {#assertrownotexists}

Xác nhận rằng không có hàng nào tồn tại.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## Các kiểu TypeScript {#typescript-types}

```typescript
type IsolationLevel = 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
type CleanupStrategy = 'truncate' | 'transaction' | 'delete'
type FactoryFunction<T> = (overrides?: Partial<T>) => T
type SeedFunction<DB> = (trx: Transaction<DB>) => Promise<void>

// Per-field defaults for createFactory: plain values or zero-arg functions
type FactoryDefaults<T extends Record<string, unknown>> = {
  [K in keyof T]: T[K] | (() => T[K])
}

// Re-exported from @kysera/core for convenience
type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql'

interface WaitForOptions {
  timeout?: number // Default: 5000
  interval?: number // Default: 100
  timeoutMessage?: string
}
```

## Thực hành tốt nhất {#best-practices}

### 1. Dùng Transaction Rollback để tối ưu tốc độ {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Định nghĩa Factory một lần {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Kết hợp các Seeder {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Chọn chiến lược dọn dẹp phù hợp {#4-choose-right-cleanup-strategy}

- **Transaction**: Nhanh nhất (dùng với `testInTransaction`)
- **Truncate**: Dọn dẹp hàng loạt nhanh, tự động xử lý FK
- **Delete**: Tốc độ trung bình, yêu cầu thứ tự an toàn với FK

## Kiểm thử Plugin {#plugin-testing}

Các tiện ích để kiểm thử plugin của Kysera trong các kịch bản cô lập và tích hợp.

### createMockPlugin() {#createmockplugin}

Tạo một mock plugin để kiểm thử tương tác giữa các plugin và thứ tự thực thi.

```typescript
import { createMockPlugin } from '@kysera/testing'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => {
    console.log(`Intercepted ${ctx.operation} on ${ctx.table}`)
    return qb // Return unmodified
  },
  priority: 100
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])

// Run some queries
await executor.selectFrom('users').selectAll().execute()

// Check recorded operations
expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

// Reset tracking
mockPlugin.reset()
```

**Giá trị trả về:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named MockPlugin interface to import
Plugin & {
  operations: RecordedOperation[]
  reset: () => void
}

interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}
```

### spyOnPlugin() {#spyonplugin}

Bọc một plugin hiện có để ghi lại toàn bộ thao tác trong khi vẫn giữ nguyên hành vi gốc.

```typescript
import { spyOnPlugin } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const spiedPlugin = spyOnPlugin(softDeletePlugin())

const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

// Verify the plugin was called
expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')

// Reset call tracking
spiedPlugin.reset()
```

**Giá trị trả về:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Xác nhận rằng một plugin hoạt động đúng như kỳ vọng cho một thao tác cụ thể.

```typescript
import { assertPluginBehavior } from '@kysera/testing'
import type { QueryBuilderContext } from '@kysera/executor'

const plugin = softDeletePlugin({ deletedAtColumn: 'deleted_at' })

const result = assertPluginBehavior(
  plugin,
  { where: () => mockQb }, // Mock query builder
  { operation: 'select', table: 'users', metadata: {} } as QueryBuilderContext,
  { shouldModifyQuery: true }
)

expect(result.intercepted).toBe(true)
expect(result.modified).toBe(true)
expect(result.error).toBeUndefined()
```

**Giá trị trả về:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Tạo cơ sở dữ liệu SQLite trong bộ nhớ (in-memory) để chạy các bài test plugin nhanh và cô lập.

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT,
    deleted_at TEXT
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    user_id INTEGER
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])

// Run tests against in-memory database
await executor.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()

// Clean up
await db.destroy()
```

:::note{title="Phần phụ thuộc"}
Yêu cầu `better-sqlite3` dưới dạng dev dependency:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Tạo một bộ khung kiểm thử (test harness) có cấu trúc cho kiểm thử tích hợp plugin với các giai đoạn thiết lập (setup), thực thi (execute), xác minh (verify) và dọn dẹp (teardown).

```typescript standalone
import { createPluginTestHarness } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated } from 'kysely'
import assert from 'node:assert/strict'

interface Database {
  posts: {
    id: Generated<number>
    title: string
    deleted_at: string | null
    created_at: string | null
    updated_at: string | null
  }
}

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin({ setUpdatedAtOnInsert: true })],
  schema: `CREATE TABLE posts (
    id INTEGER PRIMARY KEY, title TEXT, deleted_at TEXT, created_at TEXT, updated_at TEXT
  )`,
  seedData: async executor => {
    await executor.insertInto('posts').values({ title: 'Seed Post' }).execute()
  }
})

try {
  await harness.setup()
  const post = await harness.execute(async executor => {
    // Timestamps are added by repository extensions, not by raw insertInto().
    const orm = await createORM<Database>(executor, [])
    const posts = orm.createRepository(db => createSimpleRepository(db, 'posts', row => row))
    return posts.create({ title: 'Test Post' })
  })
  harness.verify(post, row => {
    assert.equal(row.title, 'Test Post')
    assert.ok(row.created_at)
    assert.ok(row.updated_at)
  })
} finally {
  await harness.teardown()
}
```

**Các phương thức của Harness:**

| Phương thức | Mô tả |
|--------|-------------|
| `setup()` | Tạo cơ sở dữ liệu, áp dụng schema, chạy `seedData` |
| `execute(fn)` | Thực thi hàm kiểm thử với executor |
| `verify(result, assertions)` | Chạy các xác nhận trên kết quả |
| `getDb()` | Trả về instance Kysely thô |
| `teardown()` | Hủy cơ sở dữ liệu, dọn dẹp tài nguyên |

### createTestExecutor() {#createtestexecutor}

Giải pháp thay thế dùng một lần cho harness: bọc một cơ sở dữ liệu kiểm thử sẵn có (ví dụ từ `createInMemoryDatabase`) trong một executor nhận biết plugin. Với `debug: true`, một plugin ghi nhận có độ ưu tiên thấp sẽ được gắn thêm để ghi lại mọi thao tác bị chặn bắt vào mảng `operations` trả về.

```typescript
import { createInMemoryDatabase, createTestExecutor } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, deleted_at TEXT)
`)

const { executor, operations, cleanup } = await createTestExecutor({
  db,
  plugins: [softDeletePlugin()],
  debug: true
})

// Queries through `executor` are intercepted by the plugins;
// queries through `db` bypass them
const users = await executor.selectFrom('users').selectAll().execute()
expect(operations[0]?.operation).toBe('select')

await cleanup() // destroys the underlying database
```

<!-- doc-snippet: skip -->
```typescript
function createTestExecutor<DB>(
  options: CreateTestExecutorOptions<DB>
): Promise<TestExecutorResult<DB>>
```

Yêu cầu peer dependency tùy chọn `@kysera/executor` (executor được tạo thông qua `createExecutor` bên dưới).

### Các kiểu kiểm thử Plugin {#plugin-testing-types}

```typescript
interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}

interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}

interface PluginAssertionOptions {
  expectedOperation?: QueryBuilderContext['operation']
  expectedTable?: string
  shouldModifyQuery?: boolean
}

// Mock executor context for unit-testing plugin hooks without a database
interface MockOperationContext {
  operation: QueryBuilderContext['operation']
  table: string
  executor: Kysely<unknown> | Transaction<unknown>
}

// Options for createTestExecutor()
interface CreateTestExecutorOptions<DB> {
  db: Kysely<DB> // database to wrap (e.g. from createInMemoryDatabase)
  plugins: Plugin[] // plugins to apply to the executor
  debug?: boolean // record intercepted operations on the result's `operations`
}

// Result of createTestExecutor()
interface TestExecutorResult<DB> {
  executor: KyseraExecutor<DB> // plugin-aware executor
  db: Kysely<DB> // the underlying database (bypasses plugins)
  operations: RecordedOperation[] // empty unless debug: true
  cleanup: () => Promise<void> // destroys the underlying database
}
```
