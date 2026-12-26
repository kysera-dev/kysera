---
title: "@kysera/testing"
description: "測試公用程式 API 參考文件"
slug: "/zh-tw/docs/api/testing"
locale: "zh-tw"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

適用於 Kysera 的測試公用程式 — 提供交易隔離、工廠（factories）、種子資料（seeding）以及測試輔助工具。

## 安裝 {#installation}

安裝為開發相依套件：

```bash
npm install --save-dev @kysera/testing
```

## 概觀 {#overview}

**相依套件：** @kysera/core
**同儕相依套件（Peer Dependencies）：** kysely >=0.29.0；選用：@kysera/executor, better-sqlite3

:::info{title="套件類型"}
這是一個用於測試的**公用程式套件**。它不屬於 Repository/DAL 模式的一部分，而是提供可直接搭配 Kysely 執行個體使用的測試輔助工具。
:::

## 主要功能 {#key-features}

- **交易回滾測試** - 自動回滾以實現隔離且快速的測試
- **資料庫清理策略** - 提供多種清理測試資料庫的策略
- **測試資料工廠** - 使用合理的預設值產生測試資料
- **資料庫種子填入** - 可組合的種子產生器（seeders），提供一致的測試資料
- **測試輔助工具** - 用於斷言、等待條件與狀態快照的公用函式

## 快速開始 {#quick-start}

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

## 交易測試 {#transaction-testing}

### testInTransaction() {#testintransaction}

在會自動回滾的交易中執行測試。**最快速的測試方法。**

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

使用儲存點（savepoints）進行巢狀交易測試。

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

選用的第三個參數 `logger`（預設為 `silentLogger`）會在回滾至儲存點時發生未預期錯誤時接收警告訊息。

### testWithIsolation() {#testwithisolation}

使用指定的交易隔離等級進行測試。

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**隔離等級：** `'read uncommitted'`、`'read committed'`、`'repeatable read'`、`'serializable'`

底層使用 Kysely 依資料庫方言區分的 `setIsolationLevel()` — 會針對不同資料庫發出正確的陳述式（MySQL 會在啟動交易**之前**設定隔離等級；在作用中的 MySQL 交易內執行原始的 `SET TRANSACTION` 會失敗）。SQLite 驅動程式會忽略隔離等級設定（單一寫入者）。

## 資料庫清理 {#database-cleanup}

### cleanDatabase() {#cleandatabase}

使用指定的策略清理資料庫。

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

第三個參數可以是資料表清單，或是 `CleanupOptions` 物件（`{ tables, dialect?, logger? }`）。當省略 `dialect` 時，`cleanDatabase` 會嘗試從 Kysely 執行個體自動偵測；建議明確傳入該參數。使用 `'delete'` 與 `'truncate'` 策略時，必須提供 `tables` 清單。

**策略：**

- `'transaction'` - 不執行清理（搭配 `testInTransaction` 使用）
- `'delete'` - 針對每個資料表執行 `DELETE FROM`（中等速度，需要依照外鍵安全順序排列）
- `'truncate'` - 執行 `TRUNCATE TABLE`（最快速的大量清理，自動處理外鍵）

**安全性功能：**
- **防止 SQL 注入** - 資料表名稱在內插至原始 `TRUNCATE` 陳述式之前，會經過嚴格的識別碼正規表示式驗證（必須以字母或底線開頭；僅允許字母、數字與底線）
- **識別碼引號跳脫** - MySQL 與 MSSQL 的 truncate 路徑會額外為已驗證的名稱加上引號（反引號／方括號）；PostgreSQL 路徑則採不加引號的內插方式，因此安全性取決於正規表示式驗證而非字元跳脫

## 測試資料工廠 {#test-data-factories}

### createFactory() {#createfactory}

建立通用的測試資料工廠。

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

建立多個執行個體。

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

建立內建序列計數器的工廠。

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

## 資料庫種子填入 {#database-seeding}

### seedDatabase() {#seeddatabase}

將測試資料填入資料庫。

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

組合多個種子函式。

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

## 測試輔助工具 {#test-helpers}

### waitFor() {#waitfor}

等待某個條件變為 true。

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

對資料表狀態建立快照以進行比對。

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

計算資料表中的資料列數。

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

斷言某筆資料列存在。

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

斷言不存在符合條件的資料列。

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## TypeScript 型別 {#typescript-types}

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

## 最佳實踐 {#best-practices}

### 1. 使用交易回滾以提升速度 {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. 集中定義一次工廠 {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. 組合種子產生器 {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. 選擇合適的清理策略 {#4-choose-right-cleanup-strategy}

- **Transaction**：最快（搭配 `testInTransaction` 使用）
- **Truncate**：快速的大量清理，自動處理外鍵
- **Delete**：中等速度，需要依照外鍵安全順序排列

## 外掛測試 {#plugin-testing}

用於在隔離與整合情境下測試 Kysera 外掛程式的公用程式。

### createMockPlugin() {#createmockplugin}

建立模擬外掛程式，用於測試外掛互動與執行順序。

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

**傳回值：**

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

包裝現有的外掛程式以記錄所有操作，同時保留原始行為。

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

**傳回值：**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

斷言外掛程式針對指定操作的行為是否符合預期。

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

**傳回值：**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

建立記憶體內（in-memory）SQLite 資料庫，用於快速且隔離的外掛測試。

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

:::note{title="相依套件"}
需要將 `better-sqlite3` 作為開發相依套件安裝：
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

建立結構化的外掛整合測試架構（test harness），包含 setup、execute、verify 與 teardown 階段。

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

**測試架構方法：**

| 方法 | 說明 |
|--------|-------------|
| `setup()` | 建立資料庫、套用結構描述（schema）、執行 `seedData` |
| `execute(fn)` | 使用執行器（executor）執行測試函式 |
| `verify(result, assertions)` | 對結果執行斷言 |
| `getDb()` | 傳回原始的 Kysely 執行個體 |
| `teardown()` | 銷毀資料庫並清理資源 |

### createTestExecutor() {#createtestexecutor}

測試架構的單次替代方案：將現有的測試資料庫（例如來自 `createInMemoryDatabase`）包裝至支援外掛程式的執行器中。當 `debug: true` 時，會附加一個低優先順序的記錄外掛程式，將每個被攔截的操作擷取到傳回的 `operations` 陣列中。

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

需要選用的同儕相依套件 `@kysera/executor`（底層透過 `createExecutor` 建立執行器）。

### 外掛測試型別 {#plugin-testing-types}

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
