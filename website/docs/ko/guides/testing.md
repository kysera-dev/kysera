---
title: "테스트"
description: "Kysera를 사용한 테스트 전략"
slug: "/ko/docs/guides/testing"
locale: "ko"
canonicalId: "guides/testing"
canonicalSha256: "b6ebba018bfc84ef"
---

# 테스트 {#testing}

Kysera 애플리케이션을 테스트하기 위한 전략과 유틸리티입니다.

## 트랜잭션 기반 테스트 {#transaction-based-testing}

가장 빠른 접근 방식으로, 각 테스트가 자동으로 롤백되는 트랜잭션 내에서 실행됩니다.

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

### 중첩 트랜잭션을 위한 세이브포인트 {#savepoints-for-nested-transactions}

테스트 대상 코드가 자체 중첩 트랜잭션을 여는 경우 `testWithSavepoints`를 사용하세요. 테스트 본문 실행 전에 세이브포인트를 생성하고 이후 해당 지점으로 롤백합니다(선택적 세 번째 `logger` 인자는 예기치 않은 롤백 오류를 보고합니다):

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

### 특정 격리 수준에서 테스트하기 {#testing-under-a-specific-isolation-level}

`testWithIsolation`은 kysely의 방언 인식 `setIsolationLevel()`을 사용하여 명시적 격리 수준(`'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`)으로 롤백 트랜잭션을 실행합니다:

```typescript
import { testWithIsolation } from '@kysera/testing'

it('detects write skew under serializable', async () => {
  await testWithIsolation(db, 'serializable', async (trx) => {
    // Test behavior under serializable isolation
  })
})
```

## 테스트 데이터 팩토리 {#test-data-factories}

팩토리를 사용하여 일관된 테스트 데이터를 생성합니다:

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

## 서비스 테스트 {#testing-services}

의존성 주입을 사용하여 서비스를 테스트합니다:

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

## 트랜잭션 테스트 {#testing-transactions}

트랜잭션 롤백 동작을 검증합니다:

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

## 플러그인 테스트 {#testing-plugins}

소프트 삭제(soft delete)를 통해 플러그인 동작을 테스트합니다:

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

## 플러그인 테스트 유틸리티 {#plugin-testing-utilities}

`@kysera/testing`은 플러그인을 격리된 환경에서 테스트하기 위한 전용 헬퍼를 제공합니다.

### createMockPlugin {#createmockplugin}

가로챈 모든 작업을 기록하므로 플러그인 조합과 실행 순서를 검증하는 데 유용합니다:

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

실제 플러그인을 감싸 기존 동작을 유지하면서 호출 내역을 기록합니다:

```typescript
import { spyOnPlugin } from '@kysera/testing'

const spiedPlugin = spyOnPlugin(softDeletePlugin())
const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')
```

### createInMemoryDatabase {#createinmemorydatabase}

SQL 스키마 문자열로부터 인메모리 SQLite 데이터베이스를 생성합니다(개발 의존성으로 `better-sqlite3` 필요):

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

인메모리 데이터베이스를 기반으로 플러그인 통합 테스트를 위한 구조화된 setup/execute/verify/teardown을 제공합니다:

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

모의 쿼리 빌더를 대상으로 플러그인의 `interceptQuery`를 단위 테스트하려면 `assertPluginBehavior(plugin, mockQb, context, assertions)`를 사용하세요. 이 함수는 플러그인이 쿼리를 가로채고 수정했는지 여부를 보고합니다.

## 보안 테스트(SQL 인젝션 방지) {#testing-security-sql-injection-prevention}

Kysera는 기본적으로 매개변수화된 쿼리를 사용합니다. 사용자 입력이 안전하게 처리되는지 테스트하세요:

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

## 데이터베이스 정리 전략 {#database-cleanup-strategies}

### 트랜잭션(가장 빠름) {#transaction-fastest}

```typescript
await testInTransaction(db, async trx => {
  // Test code - auto rollback
})
```

### Delete(시퀀스 유지) {#delete-preserves-sequences}

```typescript
beforeEach(async () => {
  await cleanDatabase(db, 'delete', ['users', 'posts'])
})
```

### Truncate(가장 철저함) {#truncate-most-thorough}

```typescript
afterAll(async () => {
  await cleanDatabase(db, 'truncate', ['posts', 'users'])
})
```

`'delete'` 및 `'truncate'` 전략 모두 테이블 목록이 필요합니다.

## 통합 테스트 {#integration-testing}

실제 데이터베이스로 테스트합니다:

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

## Vitest로 테스트하기 {#testing-with-vitest}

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

## 모범 사례 {#best-practices}

### 1. 트랜잭션 격리 사용 {#1-use-transaction-isolation}

<!-- doc-snippet: skip -->
```typescript
// Each test is isolated
await testInTransaction(db, async (trx) => { ... })
```

### 2. 테스트마다 새 데이터 생성 {#2-create-fresh-data-per-test}

```typescript
it('test 1', async () => {
  await testInTransaction(db, async trx => {
    const user = await createTestUser(trx) // Fresh data
    // Test...
  })
})
```

### 3. 엣지 케이스 테스트 {#3-test-edge-cases}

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

### 4. 유효성 검사 테스트 {#4-test-validation}

```typescript
it('should validate input', async () => {
  await testInTransaction(db, async trx => {
    const repos = createRepos(trx)

    await expect(repos.users.create({ email: 'invalid', name: '' })).rejects.toThrow()
  })
})
```

## 오류 파싱 테스트 {#testing-error-parsing}

Kysera의 `parseDatabaseError()`는 원시 드라이버 오류를 타입이 지정된 오류로 변환합니다. 방언(dialect)을 자동으로 감지하지 **않으며**, 두 번째 매개변수로 파서를 선택하고 기본값은 `'postgres'`입니다:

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
