---
title: "測試"
description: "使用 Kysera 的測試策略"
slug: "/zh-tw/docs/guides/testing"
locale: "zh-tw"
canonicalId: "guides/testing"
canonicalSha256: "b6ebba018bfc84ef"
---

# 測試 {#testing}

測試 Kysera 應用程式的策略與公用程式。

## 基於交易的測試 {#transaction-based-testing}

最快的方式——每個測試都在會自動復原（rollback）的交易中執行。

<!-- doc-snippet: skip -->
```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async (trx) => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // No cleanup needed - transaction rolls back!
    })
  })

  it('should find user by ID', async () => {
    await testInTransaction(db, async (trx) => {
      const repos = createRepos(trx)

      const created = await repos.users.create({ ... })
      const found = await repos.users.findById(created.id)

      expect(found).toEqual(created)
    })
  })
})
```

### 用於巢狀交易的儲存點（Savepoints） {#savepoints-for-nested-transactions}

當受測程式碼會開啟自身的巢狀交易時，請使用 `testWithSavepoints`——它會在測試主體執行前建立儲存點，並在執行後復原至該儲存點（選用的第三個 `logger` 引數會回報非預期的復原錯誤）：

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async (trx) => {
    await createUserWithProfile(trx, userData)

    const user = await trx.selectFrom('users').selectAll().executeTakeFirst()
    expect(user).toBeDefined()
  })
})
```

### 在特定隔離等級下測試 {#testing-under-a-specific-isolation-level}

`testWithIsolation` 會使用明確的隔離等級（`'read uncommitted'`、`'read committed'`、`'repeatable read'`、`'serializable'`）執行復原交易，底層使用 `kysely` 可感知方言（dialect-aware）的 `setIsolationLevel()`：

```typescript
import { testWithIsolation } from '@kysera/testing'

it('detects write skew under serializable', async () => {
  await testWithIsolation(db, 'serializable', async (trx) => {
    // Test behavior under serializable isolation
  })
})
```

## 測試資料工廠 {#test-data-factories}

使用工廠建立一致的測試資料：

```typescript standalone
import { createFactory, createSequenceFactory, createMany } from '@kysera/testing'

// createFactory value functions take NO arguments - they're re-invoked on each build
const userFactory = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  status: 'active'
})

// Override specific fields
const admin = userFactory({ status: 'admin' })

// For sequential data, use createSequenceFactory - it passes a sequence number
const sequencedUser = createSequenceFactory(seq => ({
  email: `user${seq}@example.com`,
  name: `User ${seq}`,
  status: 'active'
}))

const user1 = sequencedUser() // { email: 'user1@...', name: 'User 1', ... }
const user2 = sequencedUser() // { email: 'user2@...', name: 'User 2', ... }

// Generate multiple
const users = createMany(sequencedUser, 10)
```

## 測試服務 {#testing-services}

使用相依性注入測試服務：

```typescript standalone
import { expect, it } from 'vitest'
import type { Kysely } from 'kysely'
import { testInTransaction } from '@kysera/testing'
import { createSimpleRepository, type Executor } from '@kysera/repository'

interface CreateUserInput { email: string; name: string }
interface Database {
  users: CreateUserInput & { id: number }
  profiles: { id: number; user_id: number }
}

function createRepositories(db: Executor<Database>) {
  return {
    users: createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
    profiles: createSimpleRepository<Database, 'profiles', Database['profiles']>(db, 'profiles', row => row)
  }
}

class UserService {
  constructor(private repos: ReturnType<typeof createRepositories>) {}

  createUserWithProfile(data: CreateUserInput) {
    return this.repos.users.transaction(async trx => {
      const repos = createRepositories(trx)
      const user = await repos.users.create(data)
      await repos.profiles.create({ user_id: user.id })
      return user
    })
  }
}

function testProfile(db: Kysely<Database>) {
  it('creates a user and a profile together', async () => {
    await testInTransaction<Database, void>(db, async trx => {
      const service = new UserService(createRepositories(trx))
      const user = await service.createUserWithProfile({ email: 'test@example.com', name: 'Test' })
      const profile = await trx.selectFrom('profiles').select('id')
        .where('user_id', '=', user.id).executeTakeFirst()
      expect(profile).toBeDefined()
    })
  })
}
```

## 測試交易 {#testing-transactions}

驗證交易復原行為：

```typescript
it('should rollback on error', async () => {
  const initialCount = await countRows(db, 'users')

  await expect(
    db.transaction().execute(async trx => {
      const repos = createRepos(trx)
      await repos.users.create({ email: 'test@test.com', name: 'Test' })
      throw new Error('Force rollback')
    })
  ).rejects.toThrow('Force rollback')

  // Verify rollback
  const finalCount = await countRows(db, 'users')
  expect(finalCount).toBe(initialCount)
})
```

## 測試外掛 {#testing-plugins}

測試包含軟刪除（soft delete）的外掛行為：

```typescript standalone
import { it, expect } from 'vitest'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

type User = Database['users']

function registerSoftDeleteTest(db: Kysely<Database>) {
  it('hides a row until restored', async () => {
    await testInTransaction<Database, void>(db, async trx => {
      const orm = await createORM<Database>(trx, [softDeletePlugin()])
      const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const users = base as typeof base & SoftDeleteMethods<User>
      const created = await users.create({ email: 'test@example.com', name: 'Test User' })
      await users.softDelete(created.id)
      expect(await users.findById(created.id)).toBeNull()
      expect((await users.findWithDeleted(created.id))?.deleted_at).toBeTruthy()
      await users.restore(created.id)
      expect((await users.findById(created.id))?.email).toBe(created.email)
    })
  })
}
```

## 外掛測試公用程式 {#plugin-testing-utilities}

`@kysera/testing` 提供了專門的輔助函式，用於隔離測試外掛。

### createMockPlugin {#createmockplugin}

記錄每個被攔截的操作——非常適合用於驗證外掛組合與執行順序：

```typescript
import { createMockPlugin } from '@kysera/testing'
import { createExecutor } from '@kysera/executor'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => qb // Optional: transform the query or return it unmodified
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])
await executor.selectFrom('users').selectAll().execute()

expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

mockPlugin.reset() // Clear recorded operations
```

### spyOnPlugin {#spyonplugin}

包裝真實的外掛，在保留其行為的同時記錄呼叫情況：

```typescript
import { spyOnPlugin } from '@kysera/testing'

const spiedPlugin = spyOnPlugin(softDeletePlugin())
const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')
```

### createInMemoryDatabase {#createinmemorydatabase}

從 SQL 結構描述字串建立記憶體內 SQLite 資料庫（需要 `better-sqlite3` 作為開發相依套件）：

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<Database>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    deleted_at TEXT
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])
await executor.insertInto('users').values({ email: 'test@example.com' }).execute()
```

### createPluginTestHarness {#createplugintestharness}

由記憶體內資料庫支援的結構化 setup/execute/verify/teardown 流程，用於外掛整合測試：

```typescript
import { createPluginTestHarness } from '@kysera/testing'

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin()],
  schema: `
    CREATE TABLE posts (
      id INTEGER PRIMARY KEY,
      title TEXT,
      deleted_at TEXT,
      created_at TEXT,
      updated_at TEXT
    )
  `
  // Optional: seedData: async executor => { ... }
})

await harness.setup()

const result = await harness.execute(executor =>
  executor.insertInto('posts').values({ title: 'Test Post' }).returningAll().executeTakeFirst()
)

harness.verify(result, r => {
  expect(r?.created_at).toBeDefined()
  expect(r?.updated_at).toBeDefined()
})

await harness.teardown()
```

若要針對模擬查詢建構器對外掛的 `interceptQuery` 進行單元測試，`assertPluginBehavior(plugin, mockQb, context, assertions)` 會回報外掛是否攔截並修改了查詢。

## 測試安全性（防範 SQL 注入） {#testing-security-sql-injection-prevention}

Kysera 預設使用參數化查詢。測試使用者輸入是否獲得安全處理：

```typescript standalone
import type { Kysely } from 'kysely'
import { it, expect } from 'vitest'
import { testInTransaction } from '@kysera/testing'

interface Database {
  users: { email: string; name: string; created_at: Date }
}

const columns = ['email', 'name', 'created_at'] as const

function sortColumn(input: string) {
  const column = columns.find(value => value === input)
  if (!column) throw new Error('Invalid sort column')
  return column
}

function checkQueries(db: Kysely<Database>) {
  it('binds values and allows only known identifiers', async () => {
    await testInTransaction(db, async trx => {
      const email = 'legit@example.com'
      await trx.insertInto('users').values({ email, name: 'Legit', created_at: new Date() }).execute()

      const lookup = trx.selectFrom('users').selectAll()
      expect(await lookup.where('email', '=', email).execute()).toHaveLength(1)
      expect(await lookup.where('email', '=', "o'brien@example.com").execute()).toHaveLength(0)

      const column = sortColumn('email')
      const row = await trx.selectFrom('users').select(column)
        .where('email', '=', email).orderBy(column).executeTakeFirstOrThrow()
      expect(row).toHaveProperty('email', email)
      expect(() => sortColumn('unknown_column')).toThrow('Invalid sort column')
    })
  })
}
```

## 資料庫清理策略 {#database-cleanup-strategies}

### 交易（最快） {#transaction-fastest}

```typescript
await testInTransaction(db, async trx => {
  // Test code - auto rollback
})
```

### Delete（保留序列） {#delete-preserves-sequences}

```typescript
beforeEach(async () => {
  await cleanDatabase(db, 'delete', ['users', 'posts'])
})
```

### Truncate（最徹底） {#truncate-most-thorough}

```typescript
afterAll(async () => {
  await cleanDatabase(db, 'truncate', ['posts', 'users'])
})
```

`'delete'` 與 `'truncate'` 策略都需要提供資料表清單。

## 整合測試 {#integration-testing}

使用真實資料庫進行測試：

```typescript
import { seedDatabase, cleanDatabase } from '@kysera/testing'

describe('Integration', () => {
  beforeAll(async () => {
    // seedDatabase takes a function, not raw data
    await seedDatabase(db, async trx => {
      await trx
        .insertInto('users')
        .values([
          { email: 'alice@example.com', name: 'Alice', status: 'active' },
          { email: 'bob@example.com', name: 'Bob', status: 'active' }
        ])
        .execute()

      await trx
        .insertInto('posts')
        .values([
          { user_id: 1, title: 'Post 1' },
          { user_id: 2, title: 'Post 2' }
        ])
        .execute()
    })
  })

  afterAll(async () => {
    await cleanDatabase(db, 'truncate', ['posts', 'users'])
  })

  it('should handle complex query', async () => {
    const result = await db
      .selectFrom('users')
      .innerJoin('posts', 'posts.user_id', 'users.id')
      .where('users.status', '=', 'active')
      .select(['users.id', 'users.name', db.fn.count('posts.id').as('post_count')])
      .groupBy(['users.id', 'users.name'])
      .execute()

    expect(result.length).toBeGreaterThan(0)
  })
})
```

## 使用 Vitest 測試 {#testing-with-vitest}

```typescript example standalone
// vitest.config.ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    pool: 'forks' // Isolated processes for DB tests
  }
})
```

```typescript
// tests/setup.ts
import { db } from './db'

beforeAll(async () => {
  // Run migrations
  await runMigrations(db, migrations)
})

afterAll(async () => {
  await db.destroy()
})
```

## 最佳實務 {#best-practices}

### 1. 使用交易隔離 {#1-use-transaction-isolation}

<!-- doc-snippet: skip -->
```typescript
// Each test is isolated
await testInTransaction(db, async (trx) => { ... })
```

### 2. 為每個測試建立全新資料 {#2-create-fresh-data-per-test}

```typescript
it('test 1', async () => {
  await testInTransaction(db, async trx => {
    const user = await createTestUser(trx) // Fresh data
    // Test...
  })
})
```

### 3. 測試邊界情況 {#3-test-edge-cases}

<!-- doc-snippet: skip -->
```typescript
it('should handle not found', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    const found = await repos.users.findById(999999)
    expect(found).toBeNull()
  })
})

it('should handle duplicate', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    await repos.users.create({ email: 'test@test.com', ... })

    await expect(
      repos.users.create({ email: 'test@test.com', ... })
    ).rejects.toThrow(UniqueConstraintError)
  })
})
```

### 4. 測試驗證邏輯 {#4-test-validation}

```typescript
it('should validate input', async () => {
  await testInTransaction(db, async trx => {
    const repos = createRepos(trx)

    await expect(repos.users.create({ email: 'invalid', name: '' })).rejects.toThrow()
  })
})
```

## 測試錯誤解析 {#testing-error-parsing}

Kysera 的 `parseDatabaseError()` 會將原始驅動程式錯誤轉換為具型別的錯誤。它**不會**自動偵測資料庫方言——第二個參數會選擇解析器，預設為 `'postgres'`：

```typescript standalone
import type { Kysely } from 'kysely'
import { it, expect } from 'vitest'
import { testInTransaction } from '@kysera/testing'
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

interface Database { users: { email: string; name: string } }

function checkDuplicateEmail(
  db: Kysely<Database>,
  dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql'
) {
  it('classifies a unique constraint failure', async () => {
    await testInTransaction(db, async trx => {
      const row = { email: 'test@example.com', name: 'Test' }
      const insert = () => trx.insertInto('users').values(row).execute()
      await insert()
      // Transform only the expected database rejection. A successful insert must fail the test.
      const duplicate = insert().catch((cause: unknown) => {
        throw parseDatabaseError(cause, dialect)
      })
      await expect(duplicate).rejects.toBeInstanceOf(UniqueConstraintError)
    })
  })
}
```
