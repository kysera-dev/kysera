---
title: "Repository 패턴 vs DAL"
description: "Repository 패턴과 함수형 DAL 중 프로젝트에 적합한 방식 선택하기"
slug: "/ko/docs/guides/dal-vs-repository"
locale: "ko"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository vs 함수형 DAL {#repository-vs-functional-dal}

Kysera는 데이터 접근을 위한 두 가지 방식인 **Repository 패턴**(`@kysera/repository`)과 **함수형 DAL**(`@kysera/dal`)을 제공합니다. 이 가이드는 프로젝트에 적합한 방식을 선택하는 데 도움을 줍니다.

## 빠른 결정 가이드 {#quick-decision-guide}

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

## 아키텍처 비교 {#architecture-comparison}

### Repository 패턴 {#repository-pattern}

Repository 패턴은 데이터베이스 테이블에 대해 **객체 지향** 데이터 접근 추상화를 제공합니다:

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

### 함수형 DAL {#functional-dal}

함수형 DAL은 자동 타입 추론이 가능한 **조합 가능한 쿼리 함수**를 제공합니다:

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

## 기능 비교 {#feature-comparison}

| 기능                             | Repository               | 함수형 DAL                      |
| -------------------------------- | ------------------------ | ------------------------------- |
| **패러다임**                     | 객체 지향                | 함수형                          |
| **추상화 수준**                  | 높음 (Repository 메서드) | 낮음 (쿼리 함수)                |
| **타입 추론**                    | 명시적 제네릭            | 쿼리에서 자동 추론              |
| **쿼리 인터셉터 플러그인**       | ✅ 기본 지원             | ✅ 기본 지원 (createExecutor 사용) |
| **Repository 확장 플러그인**     | ✅ 기본 지원             | ❌ 미지원                       |
| **유효성 검사**                  | 내장 (Zod, Valibot 등)   | 수동                            |
| **트랜잭션 API**                 | `repo.transaction()`     | `withTransaction()`             |
| **번들 크기**                    | ~12 KB                   | ~7 KB                           |
| **학습 곡선**                    | 보통                     | 높음                            |
| **보일러플레이트**               | 많음                     | 적음                            |
| **트리 셰이킹**                  | 보통                     | 우수                            |
| **테스트**                       | Repository 모킹          | 함수/컨텍스트 모킹              |
| **플러그인 지원**                | 전체 지원                | createExecutor 사용             |

## 아키텍처 심층 분석 {#architecture-deep-dive}

두 패턴에서 플러그인이 어떻게 동작하는지 이해하려면 내부 아키텍처를 살펴봐야 합니다.

### 플러그인 시스템 아키텍처 {#the-plugin-system-architecture}

Kysera의 플러그인 시스템에는 두 가지 고유한 메커니즘이 있습니다:

1. **쿼리 인터셉터**(`interceptQuery`) - 실행 전에 쿼리 빌더를 수정합니다
2. **Repository 확장**(`extendRepository`) - Repository에 새 메서드를 추가합니다

두 패턴 모두 `@kysera/executor`를 통해 **쿼리 인터셉터**를 지원합니다. **Repository 확장**은 Repository에서만 지원됩니다.

### 플러그인 인터셉션 모델 {#plugin-interception-model}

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

### KyseraExecutor가 DAL 플러그인을 활성화하는 방식 {#how-kyseraexecutor-enables-dal-plugins}

`createQuery` 함수는 순수 Kysely 또는 `KyseraExecutor`를 모두 받을 수 있습니다:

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

`toContext`는 `DB_CONTEXT_SYMBOL` 마커로 기존 `DbContext`를 인식해 변경 없이 그대로 전달하며, 그 외의 경우(순수 Kysely 또는 `KyseraExecutor`)는 `createContext`로 감쌉니다.

DAL 쿼리에 `KyseraExecutor`를 전달하면:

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

`KyseraExecutor`는 `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`(MySQL), `mergeInto` 호출을 가로채는 **Proxy**로, 쿼리 빌더를 반환하기 전에 모든 플러그인의 `interceptQuery` 훅을 적용합니다.

### 기술적 차이점 {#the-technical-difference}

| 측면                    | Repository                                | createExecutor 사용 DAL     | createExecutor 미사용 DAL   |
| ----------------------- | ----------------------------------------- | --------------------------- | --------------------------- |
| **쿼리 작성**           | Repository 메서드를 통해                  | 직접 `ctx.db.xxx()` 호출    | 직접 `ctx.db.xxx()` 호출    |
| **인터셉션 지점**       | KyseraExecutor Proxy                      | KyseraExecutor Proxy        | 없음                        |
| **쿼리 인터셉터**       | ✅ 지원                                   | ✅ 지원                     | ❌ 사용 불가                |
| **Repository 확장**     | ✅ 지원                                   | ❌ 사용 불가                | ❌ 사용 불가                |
| **메서드 확장**         | `extendRepository`가 CRUD 메서드를 래핑   | 해당 없음 - 래핑할 메서드 없음 | 해당 없음 - 래핑할 메서드 없음 |

## 플러그인 시스템 {#plugin-system}

### 플러그인 아키텍처 {#plugin-architecture}

Kysera 플러그인에는 두 가지 통합 메커니즘이 있습니다:

1. **쿼리 인터셉터**(`interceptQuery`) - Repository와 DAL(`KyseraExecutor` 경유) 모두에서 동작
2. **Repository 확장**(`extendRepository`) - Repository 패턴에서만 동작

### 플러그인 동작 방식 {#how-plugins-work}

플러그인은 다음 인터페이스로 정의됩니다:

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

### 패턴별 플러그인 동작 {#plugin-behavior-by-pattern}

| 플러그인                | Repository                                          | KyseraExecutor 사용 DAL         | KyseraExecutor 미사용 DAL      |
| ----------------------- | --------------------------------------------------- | ------------------------------- | ------------------------------ |
| **@kysera/soft-delete** | `deleted_at IS NULL` 자동 필터링 + 확장 메서드      | `deleted_at IS NULL` 자동 필터링 | 수동으로 필터링해야 함         |
| **@kysera/timestamps**  | `created_at`/`updated_at` 자동 설정                 | 해당 없음 (`extendRepository` 사용) | 수동으로 설정해야 함       |
| **@kysera/audit**       | 모든 변경 사항 자동 로깅 + 확장 메서드              | 해당 없음 (`extendRepository` 사용) | 수동으로 로깅해야 함       |
| **@kysera/rls**         | 테넌트별 자동 필터링, 접근 검증                     | 테넌트별 자동 필터링            | 컨텍스트 사용 가능, 수동 필터링 |

**핵심 인사이트:** 소프트 삭제 필터링이나 RLS 필터링처럼 `interceptQuery`만 사용하는 플러그인은 `KyseraExecutor`를 사용할 때 DAL에서도 동작합니다. 반면 audit의 `restoreFromAudit()` 메서드나 timestamps의 자동 설정처럼 `extendRepository`에 의존하는 플러그인은 Repository에서만 동작합니다.

### 예시: 소프트 삭제(Soft Delete) {#example-soft-delete}

**Repository (자동 필터링 + 확장 메서드):**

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

**createExecutor를 사용한 DAL (자동 필터링만 지원):**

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

**createExecutor 없는 DAL (수동 필터링):**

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

## RLS(행 수준 보안) 호환성 {#rls-row-level-security-compatibility}

### RLS를 적용한 Repository {#repository-with-rls}

RLS는 Repository와 매끄럽게 동작합니다(자동 필터링 + 검증):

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

### RLS를 적용한 DAL (createExecutor 사용) {#dal-with-rls-via-createexecutor}

`createExecutor`를 사용하면 RLS 필터링이 자동으로 동작합니다:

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

### createExecutor 없는 DAL (수동 필터링) {#dal-without-createexecutor-manual-filtering}

`createExecutor`가 없으면 RLS 컨텍스트는 사용할 수 있지만 필터링은 수동으로 해야 합니다:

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

### RLS 기능 지원 {#rls-feature-support}

| RLS 기능                        | Repository | createExecutor 사용 DAL  | createExecutor 미사용 DAL |
| ------------------------------- | ---------- | ------------------------ | ------------------------- |
| `rlsContext.runAsync()`         | ✅ 예      | ✅ 예                    | ✅ 예                     |
| `rlsContext.getContextOrNull()` | ✅ 예      | ✅ 예                    | ✅ 예                     |
| `rlsContext.asSystemAsync()`    | ✅ 예      | ✅ 예                    | ✅ 예                     |
| 자동 SELECT 필터링              | ✅ 예      | ✅ 예                    | ❌ 아니오                 |
| 자동 변경(mutation) 검증        | ✅ 예      | ❌ 아니오 (확장 메서드)  | ❌ 아니오                 |
| `repo.withoutRLS()`             | ✅ 예      | ❌ 아니오 (확장 메서드)  | ❌ 아니오                 |
| `repo.canAccess()`              | ✅ 예      | ❌ 아니오 (확장 메서드)  | ❌ 아니오                 |

## 트랜잭션 처리 {#transaction-handling}

두 패턴 모두 트랜잭션을 지원하지만 API가 다릅니다:

### Repository 트랜잭션 {#repository-transactions}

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

### DAL 트랜잭션 {#dal-transactions}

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

## 두 패턴 함께 사용하기 (CQRS-lite) {#combining-both-patterns-cqrs-lite}

`orm.transaction()`을 통해 **CQRS-lite** 패턴으로 같은 애플리케이션에서 두 패턴을 모두 사용할 수 있습니다:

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

:::tip{title="CQRS-lite 패턴"}
`orm.transaction()` 메서드는 Repository와 DAL 패턴 모두에서 동작하는 `DbContext`를 생성합니다. 두 패턴은 동일한 플러그인 인터셉터를 공유하므로 일관된 동작이 보장됩니다. Repository는 추가로 플러그인의 확장 메서드도 제공받습니다.
:::

:::warning{title="Repository는 트랜잭션에 자동으로 참여하지 않습니다"}
`orm.createRepository()`로 생성한 Repository는 기본 executor에 바인딩된 상태를 유지합니다. `orm.transaction()` 내부에서 `userRepo.create()`를 직접 호출하면 트랜잭션 **외부에서** 실행되어 쓰기 작업이 함께 롤백되지 않습니다. 콜백 내부에서는 항상 `repo.withTransaction(trx)`로 다시 바인딩하세요. 다시 바인딩된 Repository는 모든 플러그인을 유지합니다.
:::

## 각 패턴을 사용해야 하는 경우 {#when-to-use-each-pattern}

### Repository를 사용해야 하는 경우: {#use-repository-when}

- **Repository 확장 메서드**(`restoreFromAudit()`, Repository 자동 타임스탬프)가 필요한 경우
- 모든 작업에 대해 **자동 유효성 검사**(Zod, Valibot 등)가 필요한 경우
- 팀이 **OOP 패턴**을 선호하는 경우
- 모든 테이블에 걸쳐 **일관된 API**를 원하는 경우
- **전통적인 계층형 아키텍처**를 구축하고 있는 경우
- 플러그인의 쿼리 인터셉터와 확장 메서드가 모두 필요한 경우

### createExecutor와 함께 DAL을 사용해야 하는 경우: {#use-dal-with-createexecutor-when}

- **쿼리 인터셉터 플러그인**(소프트 삭제 필터링, RLS 필터링)이 필요한 경우
- CRUD를 넘어서는 **복잡한 커스텀 쿼리**가 필요한 경우
- **함수형 프로그래밍** 패턴을 선호하는 경우
- 쿼리에서 **최대한의 타입 추론**을 원하는 경우
- **번들 크기**가 중요한 경우(Repository의 12 KB 대비 7 KB)
- **수직 슬라이스 아키텍처(Vertical Slice Architecture)**를 사용하는 경우
- 쿼리를 기능 코드와 **같은 위치에 배치(colocated)**하고 싶은 경우
- Repository 확장 메서드가 필요 없는 경우

### createExecutor 없이 DAL을 사용해야 하는 경우: {#use-dal-without-createexecutor-when}

- 플러그인이 전혀 필요 없는 경우
- **최소한의 오버헤드**와 Kysely에 대한 직접적인 접근을 원하는 경우
- 단순한 CRUD 작업을 구축하고 있는 경우
- 필요할 때 플러그인 기능을 수동으로 구현할 수 있는 경우

### 두 패턴을 모두 사용해야 하는 경우: {#use-both-when}

- 전체 플러그인 지원이 필요한 **쓰기 작업**(생성, 수정, 삭제)에는 Repository 사용
- **복잡한 읽기 작업**(리포트, 분석, 집계)에는 DAL 사용
- 두 패턴 전반에 걸쳐 `createExecutor`를 통해 플러그인을 공유하려는 경우
- 팀마다 선호하는 방식이 다른 경우
- 한 패턴에서 다른 패턴으로 점진적으로 마이그레이션하는 경우

## 마이그레이션 가이드 {#migration-guide}

### Repository에서 DAL로 {#from-repository-to-dal}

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

### DAL에서 Repository로 {#from-dal-to-repository}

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
## 모범 사례 {#best-practices}

### Repository 사용 시 {#for-repository}

1. **Repository를 간결하게 유지하세요** - 데이터 접근만 담당하고 비즈니스 로직은 포함하지 마세요
2. 의존성 주입을 위해 **팩토리 패턴을 사용하세요**
3. 생성/수정 작업을 위해 **명확한 스키마를 정의하세요**
4. **플러그인 순서를 수동으로 정렬하지 마세요** - 실행 순서는 배열 순서가 아니라 플러그인의 `priority`(RLS 1000 → soft-delete 500 → timestamps 100 → audit 50)에 의해 결정됩니다

### DAL 사용 시 {#for-dal}

1. 공통 작업을 위해 **재사용 가능한 쿼리 함수를 작성하세요**
2. **합성 유틸리티를 사용하세요** (`compose`, `parallel`, `chain`)
3. 횡단 관심사(cross-cutting concerns) 처리를 위해 **미들웨어 헬퍼를 만드세요**
4. 트랜잭션이 필요한 작업에는 **`createTransactionalQuery`를 사용하세요**

### 두 패턴 공통 {#for-both}

1. 혼동을 피하기 위해 **하나의 패턴을 기본으로 선택하세요**
2. 프로젝트 README에 **선택 사항을 문서화하세요**
3. 각 모듈/기능 내에서 **일관성을 유지하세요**
4. **철저하게 테스트하세요** - 두 패턴은 서로 다른 테스트 접근 방식을 가집니다

## 참고 자료 {#see-also}

- [Repository API](/ko/docs/api/repository) - Repository 패턴 레퍼런스
- [DAL API](/ko/docs/api/dal) - 함수형 DAL 레퍼런스
- [플러그인 개요](/ko/docs/plugins/overview) - 플러그인 시스템 아키텍처
- [RLS 플러그인](/ko/docs/plugins/rls) - 행 수준 보안(Row-Level Security)
- [모범 사례](/ko/docs/guides/best-practices) - 프로덕션 패턴
