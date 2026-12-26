---
title: "@kysera/testing"
description: "테스트 유틸리티 API 레퍼런스"
slug: "/ko/docs/api/testing"
locale: "ko"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

트랜잭션 격리, 팩토리, 시딩 및 테스트 헬퍼를 제공하는 Kysera용 테스트 유틸리티입니다.

## 설치 {#installation}

개발 의존성으로 설치합니다:

```bash
npm install --save-dev @kysera/testing
```

## 개요 {#overview}

**의존성:** @kysera/core
**피어 의존성:** kysely >=0.29.0; 선택 사항: @kysera/executor, better-sqlite3

:::info{title="패키지 유형"}
이 패키지는 테스트용 **유틸리티 패키지**입니다. Repository/DAL 패턴의 일부가 아니며, Kysely 인스턴스와 직접 함께 동작하는 테스트 헬퍼를 제공합니다.
:::

## 주요 기능 {#key-features}

- **트랜잭션 롤백 테스트** - 격리되고 빠른 테스트를 위한 자동 롤백
- **데이터베이스 정리 전략** - 테스트 데이터베이스를 정리하기 위한 다양한 전략
- **테스트 데이터 팩토리** - 합리적인 기본값으로 테스트 데이터 생성
- **데이터베이스 시딩** - 일관된 테스트 데이터를 위한 조합 가능한 시더(seeder)
- **테스트 헬퍼** - 단언(assertion), 대기(wait), 스냅샷(snapshot) 유틸리티

## 빠른 시작 {#quick-start}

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

## 트랜잭션 테스트 {#transaction-testing}

### testInTransaction() {#testintransaction}

자동으로 롤백되는 트랜잭션 내에서 테스트합니다. **가장 빠른 테스트 방식입니다.**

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

중첩 트랜잭션 테스트를 위해 세이브포인트(savepoint)를 사용하여 테스트합니다.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

선택적 세 번째 인자인 `logger`(기본값: `silentLogger`)는 세이브포인트로 롤백하는 도중
예기치 않은 오류가 발생할 때 경고를 전달받습니다.

### testWithIsolation() {#testwithisolation}

특정 트랜잭션 격리 수준(isolation level)으로 테스트합니다.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**격리 수준:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

내부적으로 kysely의 방언(dialect) 인식 `setIsolationLevel()`을 사용하여 데이터베이스별로
올바른 구문을 실행합니다(MySQL은 트랜잭션을 시작하기 *전에* 격리 수준을 설정하며, 활성화된
MySQL 트랜잭션 내부에서 원시 `SET TRANSACTION`을 실행하면 실패합니다). SQLite 드라이버는
격리 설정을 무시합니다(단일 작성자).

## 데이터베이스 정리 {#database-cleanup}

### cleanDatabase() {#cleandatabase}

지정한 전략을 사용하여 데이터베이스를 정리합니다.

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

세 번째 인자는 테이블 목록이거나 `CleanupOptions` 객체(`{ tables, dialect?, logger? }`)입니다.
`dialect`를 생략하면 `cleanDatabase`가 Kysely 인스턴스에서 방언을 감지를 시도하지만,
명시적으로 전달하는 것이 권장됩니다. `'delete'` 및 `'truncate'` 전략에는 `tables` 목록이
필수입니다.

**전략:**

- `'transaction'` - 정리하지 않음(`testInTransaction`과 함께 사용)
- `'delete'` - 각 테이블에서 DELETE FROM 실행(중간 속도, FK 안전 순서 필요)
- `'truncate'` - TRUNCATE TABLE 실행(가장 빠른 일괄 정리, FK를 자동으로 처리)

**보안 기능:**
- **SQL 인젝션 방지** - 원시 `TRUNCATE` 구문에 보간하기 전에 엄격한 식별자 정규식(문자 또는 밑줄로 시작해야 하며, 문자, 숫자, 밑줄만 허용)으로 테이블 이름을 검증합니다
- **식별자 따옴표 처리** - MySQL 및 MSSQL의 truncate 경로에서는 검증된 이름을 추가로 따옴표로 감쌉니다(백틱 / 대괄호). PostgreSQL 경로는 따옴표 없이 보간하므로 이스케이프가 아닌 정규식 검증에 안전성을 의존합니다

## 테스트 데이터 팩토리 {#test-data-factories}

### createFactory() {#createfactory}

범용 테스트 데이터 팩토리를 생성합니다.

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

여러 인스턴스를 생성합니다.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

내장 시퀀스 카운터가 있는 팩토리입니다.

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

## 데이터베이스 시딩 {#database-seeding}

### seedDatabase() {#seeddatabase}

테스트 데이터로 데이터베이스를 시딩합니다.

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

여러 시드 함수를 하나로 결합합니다.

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

## 테스트 헬퍼 {#test-helpers}

### waitFor() {#waitfor}

조건이 참이 될 때까지 대기합니다.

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

비교를 위해 테이블 상태를 스냅샷으로 저장합니다.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

테이블의 행 수를 셉니다.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

행이 존재하는지 단언(assert)합니다.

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

행이 존재하지 않는지 단언(assert)합니다.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## TypeScript 타입 {#typescript-types}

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

## 모범 사례 {#best-practices}

### 1. 빠른 테스트를 위해 트랜잭션 롤백 사용 {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. 팩토리는 한 번만 정의 {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. 시더 조합 {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. 적절한 정리 전략 선택 {#4-choose-right-cleanup-strategy}

- **Transaction**: 가장 빠름(`testInTransaction`과 함께 사용)
- **Truncate**: 빠른 일괄 정리, FK 자동 처리
- **Delete**: 중간 속도, FK 안전 순서 필요

## 플러그인 테스트 {#plugin-testing}

Kysera 플러그인을 격리된 환경 및 통합 시나리오에서 테스트하기 위한 유틸리티입니다.

### createMockPlugin() {#createmockplugin}

플러그인 상호 작용과 실행 순서를 테스트하기 위한 모의(mock) 플러그인을 생성합니다.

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

**반환값:**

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

기존 플러그인을 감싸 원래 동작을 유지하면서 모든 작업을 기록합니다.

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

**반환값:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

지정된 작업에 대해 플러그인이 예상대로 동작하는지 단언합니다.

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

**반환값:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

빠르고 격리된 플러그인 테스트를 위해 인메모리 SQLite 데이터베이스를 생성합니다.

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

:::note{title="의존성"}
개발 의존성으로 `better-sqlite3`가 필요합니다:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

설정(setup), 실행(execute), 검증(verify), 정리(teardown) 단계를 갖춘 플러그인 통합 테스트용 구조화된 테스트 하네스를 생성합니다.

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

**하네스 메서드:**

| 메서드 | 설명 |
|--------|------|
| `setup()` | 데이터베이스 생성, 스키마 적용, seedData 실행 |
| `execute(fn)` | 실행기(executor)로 테스트 함수 실행 |
| `verify(result, assertions)` | 결과에 대한 단언(assertion) 실행 |
| `getDb()` | 원시 Kysely 인스턴스 반환 |
| `teardown()` | 데이터베이스 파기, 리소스 정리 |

### createTestExecutor() {#createtestexecutor}

하네스의 일회성 대안으로, 기존 테스트 데이터베이스(예: `createInMemoryDatabase`로 생성된 DB)를 플러그인 인식 실행기(executor)로 감쌉니다. `debug: true`를 설정하면 우선순위가 낮은 레코더 플러그인이 추가되어 가로챈 모든 작업을 반환된 `operations` 배열에 기록합니다.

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

선택적 피어 의존성 `@kysera/executor`가 필요합니다(내부적으로 `createExecutor`를 통해 실행기가 생성됩니다).

### 플러그인 테스트 타입 {#plugin-testing-types}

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
