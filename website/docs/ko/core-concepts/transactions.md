---
title: "트랜잭션"
description: "Kysera의 포괄적인 트랜잭션 관리 가이드"
slug: "/ko/docs/core-concepts/transactions"
locale: "ko"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# 트랜잭션 {#transactions}

Kysera는 **@kysera/executor** 기반 레이어 위에 구축된, 다양한 사용 사례에 맞는 **세 가지 트랜잭션 패턴**을 제공합니다. 이를 통해 일관된 플러그인 전파(propagation)로 트랜잭션 내부에서도 플러그인이 자동으로 동작합니다.

## 트랜잭션 패턴 개요 {#transaction-patterns-overview}

| 패턴 | 패키지 | 적합한 용도 | 세이브포인트 | 플러그인 |
|---------|---------|----------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | 함수형 쿼리, 중첩 트랜잭션 | ✅ 지원 | ✅ 지원 |
| **Repository ORM `transaction()`** | `@kysera/repository` | 다중 리포지토리, 복잡한 흐름 | ✅ 지원 (DAL 경유) | ✅ 지원 |
| **Base Repository `transaction()`** | `@kysera/repository` | 단일 리포지토리 작업 | ✅ 지원 (DAL 경유) | ✅ 지원 (DAL 경유) |

:::tip{title="권장 사항"}
대부분의 사용 사례에서는 **패턴 1**(DAL `withTransaction`) 또는 **패턴 2**(ORM `transaction()`)를 사용하세요. 두 패턴은 세이브포인트 지원, 플러그인 전파 및 더 뛰어난 조합 가능성을 제공합니다.
:::

## 패턴 1: DAL `withTransaction` (권장) {#pattern-1-dal-withtransaction-recommended}

**세이브포인트 지원과 플러그인 전파를 제공하는 기본 트랜잭션 API입니다.**

### 사용 시기 {#use-when}

- 함수형 DAL 쿼리를 사용하는 경우
- 중첩 트랜잭션(자동 세이브포인트)이 필요한 경우
- 트랜잭션 내에서 플러그인 필터가 필요한 경우
- 최대한의 유연성과 제어권이 필요한 경우

### 주요 기능 {#features}

✅ 중첩 호출에 대한 자동 세이브포인트 처리
✅ 플러그인 인터셉션 유지
✅ `KyseraExecutor`와 호환
✅ 격리 수준(Isolation level) 제어
✅ 선택적 전파를 통한 오류 롤백

### 기본 예제 {#basic-example}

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

### 세이브포인트를 활용한 중첩 트랜잭션 {#nested-transactions-with-savepoints}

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

### 격리 수준 지정 {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**사용 가능한 격리 수준:**
- `read uncommitted`
- `read committed` (대부분의 데이터베이스의 기본값)
- `repeatable read`
- `serializable`

## 패턴 2: 리포지토리 ORM `transaction()` (리포지토리 패턴에 권장) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**여러 리포지토리와 함께 작업하기 위한 고수준 트랜잭션 API입니다.**

### 사용 시기 {#use-when-1}

- 리포지토리 패턴(`createORM`)을 사용하는 경우
- 여러 리포지토리를 조율해야 하는 경우
- executor를 직접 전달하지 않는 깔끔한 리포지토리 API를 원하는 경우
- 리포지토리와 함께 플러그인이 필요한 경우

### 주요 기능 {#features-1}

✅ 내부적으로 `withTransaction` 사용 (세이브포인트 + 플러그인)
✅ 깔끔한 API - executor 전달 불필요
✅ 플러그인이 확장된 리포지토리와 호환
✅ 타입 안전한 컨텍스트 전파

### 예제 {#example}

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

:::warning{title="리포지토리는 트랜잭션에 자동으로 참여하지 않습니다"}
`orm.createRepository()`로 생성된 리포지토리는 기본 executor에 바인딩된 상태를 유지합니다. `orm.transaction()` 내부에서 `userRepo.create()`를 직접 호출하면 트랜잭션 **외부에서** 실행되므로 쓰기 작업이 함께 롤백되지 않습니다. 콜백 내부에서는 항상 `repo.withTransaction(trx)`로 다시 바인딩하세요. 다시 바인딩된 리포지토리는 모든 플러그인을 유지합니다.
:::

### CQRS-lite 패턴 {#cqrs-lite-pattern}

동일한 트랜잭션 내에서 리포지토리(쓰기)와 DAL(복잡한 읽기)을 결합할 수 있습니다:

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

## 패턴 3: Base Repository `transaction()` (단순 단일 리포지토리 사례) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**단일 리포지토리 작업을 위한 간편한 트랜잭션 API입니다. 내부적으로 DAL의 `withTransaction`에 위임합니다.**

### 사용 시기 {#use-when-2}

- 단일 리포지토리 작업
- 단순하고 깔끔한 API가 필요한 경우
- 자동 세이브포인트 및 플러그인 지원을 원하는 경우

### 주요 기능 {#features-2}

✅ 세이브포인트 지원 (DAL 위임을 통해 제공)
✅ 플러그인 전파 (DAL 위임을 통해 제공)
✅ 단순한 콜백 인터페이스

:::info{title="구현 세부 정보"}
v0.7.3부터 `BaseRepository.transaction()`은 내부적으로 `@kysera/dal`의 `withTransaction()`에 위임하여 완전한 세이브포인트 및 플러그인 지원을 제공합니다. 콜백은 하위 호환성을 위해 원시 `Transaction<DB>`를 전달받습니다.
:::

### 예제 {#example-1}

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

### 패턴 1/2를 대신 사용해야 하는 경우 {#when-to-use-pattern-12-instead}

다음과 같은 경우에는 패턴 1(DAL) 또는 패턴 2(ORM)를 사용하세요:

- 하나의 트랜잭션에서 여러 리포지토리를 조율해야 하는 경우
- 메타데이터가 포함된 전체 `DbContext`에 접근해야 하는 경우
- 격리 수준을 명시적으로 제어해야 하는 경우

## Executor 패턴 {#the-executor-pattern}

Kysera 트랜잭션 지원의 핵심은 `Executor` 타입입니다:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

이를 통해 리포지토리 팩토리는 일반 데이터베이스 인스턴스와 트랜잭션 모두에서 동작할 수 있습니다:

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

## 리포지토리 트랜잭션 메서드 {#repository-transaction-methods}

### 방법 1: 리포지토리 번들 {#method-1-repository-bundles}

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

### 방법 2: ContextAwareRepository 패턴 {#method-2-contextawarerepository-pattern}

`ContextAwareRepository` 추상 클래스를 사용하는 가장 깔끔한 접근 방식입니다:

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

**장점:**
- 모든 메서드마다 `executor` 매개변수가 필요 없음
- 타입 안전: `withExecutor()`가 동일한 타입을 반환함
- 사용자 정의 프로퍼티가 유지됨

## 중첩 트랜잭션과 세이브포인트 {#nested-transactions-and-savepoints}

### 자동 세이브포인트 (패턴 1 & 2) {#automatic-savepoints-pattern-1--2}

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

### 패턴 3도 세이브포인트를 지원합니다 {#pattern-3-also-supports-savepoints}

`transaction`은 DAL의 `withTransaction`에 위임합니다. 중첩하기 전에 리포지토리를 외부 트랜잭션에 바인딩하세요. 원래 리포지토리에서 `transaction`을 다시 호출하면 독립적인 새 트랜잭션이 열립니다. 중첩 호출이 실패하면 예외가 전파됩니다. 복구 가능한 오류는 세이브포인트 롤백이 성공한 후에만 외부 콜백 내부에서 catch하세요.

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

### 세이브포인트 검증 {#savepoint-validation}

- 세이브포인트 이름은 `kysera_sp_<N>` 형식으로 생성되며, `N`은 `@kysera/dal`의 프로세스 전역 단조 증가 카운터에서 가져오므로 구조적으로 중첩 수준 전반에서 고유합니다
- `@kysera/dal`은 세이브포인트 이름을 생성하기 전에 카운터가 양의 정수인지 검증하며, 그렇지 않으면 설명적인 오류를 throw합니다
- 롤백 오류는 디버깅을 위해 전체 컨텍스트와 함께 로깅됩니다

### 방언별 세이브포인트 구문 {#dialect-specific-savepoint-syntax}

MSSQL만 다른 구문을 사용하며, PostgreSQL, MySQL, SQLite는 모두 동일한 구문을 사용합니다:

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

Kysera는 데이터베이스 방언(dialect)에 따라 이러한 차이를 자동으로 처리합니다.

## 트랜잭션에서의 플러그인 동작 {#plugin-behavior-in-transactions}

### `withTransaction` 또는 ORM `transaction()` 사용 시 {#with-withtransaction-or-orm-transaction}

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

### Base Repository `transaction()` 사용 시 {#with-base-repository-transaction}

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

## 트랜잭션 이스케이프 해치 {#transaction-escape-hatch}

때로는 트랜잭션 내에서 플러그인 인터셉션을 우회해야 할 수 있습니다:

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

**`getRawDb()`를 사용하는 경우:**
- 소프트 삭제(soft-deleted)된 항목을 포함한 모든 데이터를 조회해야 하는 관리자 작업
- 디버깅 및 데이터 마이그레이션 스크립트
- 전체 데이터 가시성이 필요한 감사(audit) 쿼리

## 트랜잭션 모범 사례 {#transaction-best-practices}

### 1. 트랜잭션을 짧게 유지하기 {#1-keep-transactions-short}

잠금 경합(lock contention)을 피하기 위해 트랜잭션 지속 시간을 최소화하세요:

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

### 2. Executor를 혼용하지 않기 {#2-dont-mix-executors}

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

### 3. 롤백을 명시적으로 처리하기 {#3-handle-rollbacks-explicitly}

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

### 4. 격리 수준을 적절히 사용하기 {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. 중첩 오류를 명시적으로 처리하기 {#5-handle-nested-errors-explicitly}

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

### 6. 패턴 혼용 피하기 {#6-avoid-mixing-patterns}

트랜잭션 범위마다 하나의 패턴만 선택해 일관되게 사용하세요:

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

## 트랜잭션 컨텍스트 관리 {#transaction-context-management}

DAL 또는 ORM 패턴을 사용할 때 트랜잭션 컨텍스트(`DbContext`)는 데이터베이스 executor와 트랜잭션 상태를 전달합니다:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

이를 통해 다음이 가능합니다:
- 함수형 DAL 쿼리 전반에 트랜잭션 상태 전달
- 중첩 호출 전반에서 플러그인 인터셉션 유지

이 구조는 고정된 읽기 전용(readonly) 형태이며, `DbContext`는 사용자 정의 메타데이터를 포함하지 않습니다. 쿼리별 플러그인 옵션에는 `@kysera/executor`의 `withPluginMetadata()`를 사용하고, 사용자/테넌트 컨텍스트에는 RLS 컨텍스트(`@kysera/rls`의 `rlsContext`)를 사용하세요.

## 오류 처리 및 롤백 {#error-handling-and-rollbacks}

### 자동 롤백 {#automatic-rollback}

모든 트랜잭션 패턴은 오류 발생 시 자동으로 롤백됩니다:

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

### 세이브포인트를 활용한 부분 롤백 {#partial-rollback-with-savepoints}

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

## 데이터베이스 방언별 고려 사항 {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- 모든 격리 수준 완벽 지원
- 뛰어난 세이브포인트 지원
- `SERIALIZABLE` 격리 수준은 SSI(Serializable Snapshot Isolation) 사용
- 높은 동시성 환경에서도 원활한 처리 가능

### MySQL {#mysql}

- 트랜잭션을 사용하려면 InnoDB 엔진 필요
- `READ UNCOMMITTED`와 `SERIALIZABLE`이 PostgreSQL과 다르게 동작함
- InnoDB에서 세이브포인트 지원
- MyISAM 엔진은 트랜잭션을 지원하지 않음

### SQLite {#sqlite}

- 제한적인 격리 수준 지원(`SERIALIZABLE` 및 `READ UNCOMMITTED`만 지원)
- 세이브포인트 완벽 지원
- 단일 쓰기(Single-writer) 모델 (동시 읽기, 배타적 쓰기)
- 더 나은 동시성을 위해 WAL 모드 사용 고려

### MSSQL (SQL Server) {#mssql-sql-server}

- 모든 격리 수준을 포함한 완전한 트랜잭션 지원
- `SAVEPOINT` 대신 `SAVE TRANSACTION` 사용
- 스냅샷 격리 지원 (PostgreSQL의 MVCC와 유사)
- 복잡한 중첩 트랜잭션에 대한 뛰어난 지원

## 트랜잭션을 활용한 테스트 {#testing-with-transactions}

빠르고 격리된 테스트를 위해 트랜잭션 롤백을 활용하세요:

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

## 각 패턴을 사용해야 하는 경우 {#when-to-use-each-pattern}

### DAL `withTransaction` 사용 권장 대상: {#use-dal-withtransaction-if}

✅ 주로 함수형 쿼리로 작업하는 경우
✅ 중첩 트랜잭션 제어가 필요한 경우
✅ 최대한의 유연성이 필요한 경우
✅ 사용자 정의 트랜잭션 워크플로를 구축하는 경우

### ORM `transaction()` 사용 권장 대상: {#use-orm-transaction-if}

✅ 리포지토리 패턴을 폭넓게 사용하는 경우
✅ 여러 리포지토리를 조율하는 경우
✅ 깔끔한 고수준 API를 원하는 경우
✅ 리포지토리와 함께 플러그인이 필요한 경우

### Base Repository `transaction()` 사용 권장 대상: {#use-base-repository-transaction-if}

✅ 단일 리포지토리, 단순한 작업
✅ 자동 플러그인 전파를 원하는 경우 (내부적으로 DAL에 위임)
✅ 세이브포인트 지원을 원하는 경우 (DAL 위임을 통해 제공)
✅ 격리되고 독립적인 작업

## 마이그레이션 가이드 {#migration-guide}

### Base Repository 패턴에서 DAL 패턴으로 전환 {#from-base-repository-pattern-to-dal-pattern}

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

이 변경으로 다음 기능이 추가됩니다:
- ✅ 중첩 호출에 대한 세이브포인트 지원
- ✅ 플러그인 전파
- ✅ DAL/ORM 패턴과의 일관성

### 호환성이 깨지는 변경(Breaking Change) 고려 사항 {#breaking-change-considerations}

`Transaction<DB>`에서 `DbContext<DB>`로의 시그니처 변경은 최소화되어 있습니다:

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

트랜잭션 참조 앞에 `ctx.db.` 접두사만 추가하면 됩니다!

## 추가 리소스 {#additional-resources}

자세한 구현 예제는 다음 파일을 참조하세요:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Nested: `packages/testing/test/transaction.test.ts`

이슈나 논의 사항이 있다면 [Kysera GitHub 저장소](https://github.com/kysera-dev/kysera)를 방문해 주세요.
