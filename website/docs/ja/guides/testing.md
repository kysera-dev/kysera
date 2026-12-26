---
title: "テスト"
description: "Kysera を使ったテスト戦略"
slug: "/ja/docs/guides/testing"
locale: "ja"
canonicalId: "guides/testing"
canonicalSha256: "b6ebba018bfc84ef"
---

# テスト {#testing}

Kysera アプリケーションをテストするための戦略とユーティリティです。

## トランザクションベースのテスト {#transaction-based-testing}

最も高速なアプローチで、各テストは自動的にロールバックされるトランザクション内で実行されます。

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

### ネストされたトランザクションのためのセーブポイント {#savepoints-for-nested-transactions}

テスト対象のコードが独自のネストされたトランザクションを開く場合は、`testWithSavepoints` を使用します。テスト本体の前にセーブポイントを作成し、終了後にそのセーブポイントまでロールバックします（オプションの第 3 引数 `logger` を指定すると、予期しないロールバックエラーが報告されます）:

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

### 特定の分離レベルでのテスト {#testing-under-a-specific-isolation-level}

`testWithIsolation` は、kysely のダイアレクト対応 `setIsolationLevel()` を使用して、明示的な分離レベル（`'read uncommitted'`、`'read committed'`、`'repeatable read'`、`'serializable'`）でロールバックトランザクションを実行します:

```typescript
import { testWithIsolation } from '@kysera/testing'

it('detects write skew under serializable', async () => {
  await testWithIsolation(db, 'serializable', async (trx) => {
    // Test behavior under serializable isolation
  })
})
```

## テストデータファクトリ {#test-data-factories}

ファクトリを使って一貫したテストデータを作成します:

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

## サービスのテスト {#testing-services}

依存性注入を使用してサービスをテストします:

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

## トランザクションのテスト {#testing-transactions}

トランザクションのロールバック動作を検証します:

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

## プラグインのテスト {#testing-plugins}

ソフトデリートを使用したプラグインの動作をテストします:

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

## プラグインテストユーティリティ {#plugin-testing-utilities}

`@kysera/testing` には、プラグインを分離してテストするための専用ヘルパーが含まれています。

### createMockPlugin {#createmockplugin}

インターセプトされたすべての操作を記録します。プラグインの合成や実行順序を検証するのに便利です:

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

実際のプラグインをラップし、元の動作を保持したまま呼び出しを記録します:

```typescript
import { spyOnPlugin } from '@kysera/testing'

const spiedPlugin = spyOnPlugin(softDeletePlugin())
const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')
```

### createInMemoryDatabase {#createinmemorydatabase}

SQL スキーマ文字列からインメモリ SQLite データベースを作成します（devDependencies として `better-sqlite3` が必要です）:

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

インメモリデータベースをバックエンドとして、プラグイン統合テスト向けの構造化されたセットアップ / 実行 / 検証 / ティアダウンを提供します:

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

モッククエリビルダーに対してプラグインの `interceptQuery` を単体テストする場合は、`assertPluginBehavior(plugin, mockQb, context, assertions)` により、プラグインがクエリをインターセプトして変更したかどうかが報告されます。

## セキュリティのテスト（SQL インジェクション対策） {#testing-security-sql-injection-prevention}

Kysera はデフォルトでパラメータ化クエリを使用します。ユーザー入力が安全に処理されることをテストします:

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

## データベースクリーンアップ戦略 {#database-cleanup-strategies}

### トランザクション（最速） {#transaction-fastest}

```typescript
await testInTransaction(db, async trx => {
  // Test code - auto rollback
})
```

### DELETE（シーケンスを保持） {#delete-preserves-sequences}

```typescript
beforeEach(async () => {
  await cleanDatabase(db, 'delete', ['users', 'posts'])
})
```

### TRUNCATE（最も徹底的） {#truncate-most-thorough}

```typescript
afterAll(async () => {
  await cleanDatabase(db, 'truncate', ['posts', 'users'])
})
```

`'delete'` と `'truncate'` のどちらの戦略でもテーブル一覧が必要です。

## 結合テスト {#integration-testing}

実際のデータベースを使ってテストします:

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

## Vitest を使ったテスト {#testing-with-vitest}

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

## ベストプラクティス {#best-practices}

### 1. トランザクション分離を使用する {#1-use-transaction-isolation}

<!-- doc-snippet: skip -->
```typescript
// Each test is isolated
await testInTransaction(db, async (trx) => { ... })
```

### 2. テストごとに新しいデータを作成する {#2-create-fresh-data-per-test}

```typescript
it('test 1', async () => {
  await testInTransaction(db, async trx => {
    const user = await createTestUser(trx) // Fresh data
    // Test...
  })
})
```

### 3. エッジケースをテストする {#3-test-edge-cases}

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

### 4. バリデーションをテストする {#4-test-validation}

```typescript
it('should validate input', async () => {
  await testInTransaction(db, async trx => {
    const repos = createRepos(trx)

    await expect(repos.users.create({ email: 'invalid', name: '' })).rejects.toThrow()
  })
})
```

## エラーパースのテスト {#testing-error-parsing}

Kysera の `parseDatabaseError()` は、生のドライバーエラーを型付きエラーに変換します。ダイアレクトの自動検出は**行いません** — 第 2 パラメータでパーサーを選択し、デフォルトは `'postgres'` です:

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
