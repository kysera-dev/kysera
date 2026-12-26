---
title: "@kysera/dal"
description: "함수형 데이터 접근 계층(DAL) API 레퍼런스"
slug: "/ko/docs/api/dal"
locale: "ko"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Kysera를 위한 함수형 데이터 접근 계층(Functional Data Access Layer) — 쿼리 함수, 컨텍스트 전달, 플러그인 지원 및 조합 유틸리티를 제공합니다.

## 설치 {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## 개요 {#overview}

**의존성:** `@kysera/core`, `@kysera/executor` (피어 의존성: kysely >=0.29.0)

`@kysera/dal`은 기존의 리포지토리 패턴을 대체할 수 있는 함수형 데이터베이스 접근 방식을 제공합니다. 클래스와 메서드 대신 조합 가능하고 타입 안전하며 테스트하기 쉬운 **쿼리 함수(query functions)**를 작성합니다.

:::info
소프트 삭제(soft-delete) 필터나 RLS 정책과 같은 쿼리 인터셉터를 공유하려면 Kysera executor를 전달하세요. 타임스탬프 자동 주입과 감사 로깅은 리포지토리 확장 기능입니다. DAL에서 직접 쓰기 작업을 수행할 때는 해당 기능을 별도로 처리해야 합니다.
:::

## 주요 기능 {#key-features}

- **쿼리 함수** - 리포지토리 메서드 대신 순수 함수 사용
- **타입 추론** - 쿼리로부터 반환 타입 자동 추론
- **컨텍스트 전달** - 명시적 데이터베이스 컨텍스트 (의존성 주입 컨테이너 불필요)
- **플러그인 지원** - `@kysera/executor` 연동을 통한 자동 플러그인 인터셉션
- **트랜잭션 지원** - 자동 플러그인 전파가 포함된 일급(first-class) 트랜잭션 처리
- **조합 유틸리티** - `compose`, `chain`, `parallel`, `conditional`, `mapResult`로 쿼리 조합
- **가벼운 의존성** - `@kysera/core` 및 `@kysera/executor`에만 런타임 의존 (피어 의존성: Kysely)
- **완전한 타입 지원** - strict 모드가 활성화된 완벽한 TypeScript 지원

## 빠른 시작 {#quick-start}

### 기본 사용법 (플러그인 미사용) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### 플러그인과 함께 사용 (KyseraExecutor 사용) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## 핵심 개념 {#core-concepts}

### 쿼리 함수 {#query-functions}

쿼리 함수는 함수형 DAL의 기본 구성 요소입니다. 데이터베이스 컨텍스트와 인자를 받아 결과 Promise를 반환합니다:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**반환 타입 추론:** TypeScript가 쿼리로부터 반환 타입을 자동으로 추론합니다:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### 데이터베이스 컨텍스트 {#database-context}

`DbContext`는 Kysely 인스턴스, Transaction 또는 KyseraExecutor를 감싸며 실행 컨텍스트에 대한 메타데이터를 제공합니다:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### 트랜잭션 {#transactions}

`withTransaction()`은 활성화된 executor 체인, 플러그인 메타데이터 및 스키마를 유지합니다. 비활성화된 인터셉터는 비활성화 상태로 유지됩니다. 트랜잭션에 속하는 모든 쿼리에 콜백 컨텍스트를 전달하세요. 리포지토리와 함께 사용할 때는 [트랜잭션 리바인딩](/ko/docs/core-concepts/transactions)을 사용하세요.

트랜잭션 내에서 여러 쿼리를 원자적으로 실행합니다:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**트랜잭션에서의 플러그인 전파:** `KyseraExecutor`를 사용하면 플러그인이 트랜잭션 컨텍스트로 자동 전파됩니다:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## 조합 유틸리티 {#composition-utilities}

### compose {#compose}

두 쿼리를 순차적으로 조합합니다:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

여러 변환을 체이닝합니다:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

여러 쿼리를 동시에 실행합니다:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

조건부로 실행합니다:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

배열 결과를 변환합니다:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## API 레퍼런스 {#api-reference}

### 컨텍스트 관리 {#context-management}

#### createContext {#createcontext}

모든 데이터베이스 인스턴스로부터 데이터베이스 컨텍스트를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**매개변수:**

- `db` - 데이터베이스 인스턴스 (Kysely, Transaction, KyseraExecutor 또는 KyseraTransaction)
- `options` - 선택적 설정 객체 또는 불리언 (`isTransaction`과의 하위 호환성을 위한 불리언 지원)

**반환값:** 다음 속성을 포함하는 `DbContext<DB>`

- `db` - 데이터베이스 인스턴스 (스키마가 지정된 경우 해당 스키마로 래핑됨)
- `isTransaction` - 컨텍스트가 트랜잭션 내부인지 나타내는 불리언
- `schema` - PostgreSQL 스키마 (지정된 경우)

**참고:**

- 순수 Kysely 인스턴스와 플러그인을 인식하는 KyseraExecutor 모두 지원
- KyseraExecutor 사용 시 플러그인이 컨텍스트에 자동으로 보존됨
- 트랜잭션 상태는 데이터베이스 인스턴스의 `isTransaction` 속성을 통해 감지됨
- 컨텍스트는 불변(immutable)이며, 모든 수정 작업은 새 컨텍스트를 반환함
- `schema`가 지정되면 db 인스턴스가 `.withSchema(schema)`로 래핑됨

**@kysera/executor와의 통합:**

`createContext()`에 `KyseraExecutor`를 전달하면 컨텍스트를 사용하는 모든 쿼리에서 executor의 플러그인 인터셉터를 자동으로 사용할 수 있습니다. 이를 통해 별도 설정 없이도 DAL 쿼리에서 자동 필터링(소프트 삭제, RLS) 기능을 활용할 수 있습니다.

**예제:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

스키마 범위가 지정된 컨텍스트를 생성하기 위한 편의 함수입니다.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**매개변수:**

- `db` - 데이터베이스 또는 executor 인스턴스 (트랜잭션은 불가 — 트랜잭션에는 `createContext`를 사용하세요)
- `schema` - 모든 쿼리의 범위를 제한할 PostgreSQL 스키마 이름

**반환값:** 스키마가 적용된 `DbContext<DB>`

**참고:**

- 스키마만 필요할 때 `createContext`보다 간단한 API 제공
- `Transaction<DB>` 또는 `KyseraTransaction<DB>`는 허용하지 않음 (최상위 레벨 전용)
- 내부적으로 `createContext(db, { schema })`를 호출함

**사용 사례:**

1. **멀티 테넌트 애플리케이션 (테넌트별 스키마 패턴):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **도메인 분리:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

데이터베이스 컨텍스트와 함께 함수를 실행합니다.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

트랜잭션 없이 컨텍스트를 생성합니다. Kysely와 KyseraExecutor 인스턴스를 모두 지원합니다.

**예제:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

컨텍스트가 트랜잭션 내부인지 확인합니다.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**예제:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

허용되는 모든 입력을 `DbContext`로 정규화합니다.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

이미 `DbContext`인 경우(`isDbContext()`로 감지) 입력을 그대로 반환하고, 그렇지 않으면 `createContext()`로 감싸서 반환합니다. 이는 내장 조합 유틸리티(`compose`, `chain`, `parallel` 등)가 내부적으로 사용하는 것과 동일한 정규화 함수입니다. 컨텍스트와 순수 데이터베이스 인스턴스를 구분 없이 받아들이는 커스텀 콤비네이터를 작성할 때 사용하세요:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### 쿼리 생성 {#query-creation}

#### createQuery {#createquery}

타입이 지정된 쿼리 함수를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

쿼리 함수는 함수형 DAL의 핵심 구성 요소입니다. 데이터베이스 컨텍스트와 인자를 받아 Promise를 반환하며, 결과 타입은 쿼리로부터 자동으로 추론됩니다. 순수 Kysely 인스턴스와 플러그인을 인식하는 KyseraExecutor를 모두 지원합니다.

**예제:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

트랜잭션을 필수로 요구하는 쿼리 함수를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

트랜잭션 컨텍스트 외부에서 호출되면 오류를 발생시킵니다.

**예제:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

트랜잭션 내에서 함수를 실행합니다.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**매개변수:**

- `db` - 데이터베이스 인스턴스 (Kysely 또는 KyseraExecutor) 또는 기존 `DbContext` (스키마를 유지하고 세이브포인트 중첩을 활성화하려면 컨텍스트를 전달하세요)
- `fn` - 트랜잭션 컨텍스트 내에서 실행할 함수
- `options` - 선택적 트랜잭션 옵션 (격리 수준, 로거, 롤백 오류 처리 — 아래 참조)

**반환값:** `Promise<T>` - 함수의 실행 결과

**참고:**

- 데이터베이스가 `KyseraExecutor`인 경우 `wrapTransaction()`을 사용하여 플러그인이 트랜잭션 컨텍스트로 자동 전파됨
- 일반 Kysely 인스턴스의 경우 플러그인 없이 표준 Kysely 트랜잭션을 생성함
- 함수는 `isTransaction: true`가 설정된 `DbContext<DB>`를 전달받음
- Kysely의 트랜잭션 시맨틱을 따름 (성공 시 자동 커밋, 오류 시 자동 롤백)
- 기존 `DbContext`(예: `createSchemaContext`로 생성된 컨텍스트)를 전달하면 트랜잭션 컨텍스트에서도 해당 스키마가 유지됨

**중첩 트랜잭션 (세이브포인트):**

`withTransaction()`은 중첩을 지원합니다. 기존 트랜잭션 내부에서 호출되면 새로운 최상위 트랜잭션을 여는 대신 자동으로 세이브포인트를 생성합니다(`SAVEPOINT kysera_sp_N`; MSSQL에서는 `SAVE TRANSACTION`). 성공 시 세이브포인트가 해제되며, 중첩된 함수에서 예외가 발생하면 해당 세이브포인트만 롤백되고 외부 트랜잭션은 그대로 유지됩니다:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

세이브포인트를 얻기 위해 트랜잭션 내부에서 `ctx.db.transaction().execute()`를 호출하지 **마세요**. 이는 Kysely 0.29에서 거부하는 중첩 최상위 트랜잭션을 시도하게 됩니다. 대신 중첩된 `withTransaction()` 호출을 사용하세요.

**트랜잭션 옵션:**

`options` 매개변수를 통해 격리 수준(isolation level)을 지정할 수 있습니다:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**참고:** `isolationLevel` 옵션은 Kysely로 전달되지만 모든 데이터베이스 드라이버에서 지원되는 것은 아닙니다. 격리 수준 지원 여부는 사용 중인 데이터베이스 및 드라이버 문서를 확인하세요.

**예제:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**KyseraExecutor 사용 시 (플러그인 전파됨):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### 조합 유틸리티 {#composition-utilities-1}

#### compose {#compose-1}

두 쿼리 함수를 순차적으로 조합합니다. 첫 번째 쿼리의 결과가 두 번째 쿼리로 전달됩니다.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**예제:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

쿼리 결과에 여러 작업을 체이닝합니다.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

7개 이상의 변환이 필요하신가요? 체이닝된 쿼리를 다시 체이닝하세요: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**예제:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

여러 쿼리를 병렬로 실행합니다. 모든 쿼리는 동일한 인자를 받아 동시에 실행됩니다.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**예제:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

조건부로 쿼리를 실행합니다.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**예제:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

쿼리 결과에 대해 매핑을 수행합니다.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**예제:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## TypeScript 타입 {#typescript-types}

### DbContext {#dbcontext}

쿼리 함수용 데이터베이스 컨텍스트입니다. 원시 Kysely 인스턴스와 플러그인을 인식하는 KyseraExecutor를 모두 지원합니다.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="항상 API를 통해 컨텍스트를 생성하세요"}
`DbContext`에는 `[DB_CONTEXT_SYMBOL]: true` 마커 속성이 포함됩니다. `{ db, isTransaction: false }`처럼 직접 만든 객체 리터럴에는 이 마커가 없어 `isDbContext()` 검사를 통과하지 못하며, DAL 함수는 이를 원시 데이터베이스 인스턴스로 취급합니다(이로 인해 스키마 유지 기능 등이 손실됩니다). 컨텍스트는 항상 `createContext()`, `createSchemaContext()` 또는 `toContext()`로 생성하세요.
:::

**스키마 속성:**

`schema`가 설정되면 `ctx.db`를 통해 실행되는 모든 쿼리는 기본 스키마(일반적으로 'public') 대신 지정된 PostgreSQL 스키마를 사용합니다. 스키마는 Kysely의 `.withSchema()` 메서드를 통해 적용됩니다.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

쿼리 함수 시그니처입니다. 쿼리 함수는 데이터베이스 컨텍스트 또는 임의의 데이터베이스 인스턴스와 인수를 받아 결과가 담긴 Promise를 반환합니다.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

트랜잭션 실행을 위한 옵션입니다.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**참고:** `isolationLevel` 옵션은 최상위 트랜잭션에만 적용되며, 트랜잭션이 시작되기 전에 Kysely의 `transactionBuilder.setIsolationLevel()`을 통해 설정됩니다. 중첩된(세이브포인트) 호출에서는 무시되며 드라이버별 지원 여부가 다르므로, 격리 수준 지원에 대해서는 사용 중인 데이터베이스 및 드라이버 문서를 확인하세요.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

로거 지원 및 롤백 오류 처리가 포함된 확장 트랜잭션 옵션입니다.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**예제:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

트랜잭션 컨텍스트 외부에서 트랜잭션 쿼리가 실행될 때 발생하는 오류입니다.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

일관된 오류 계층 구조를 위해 `@kysera/core`의 `DatabaseError`를 확장하며, `code: 'DB_TRANSACTION_FAILED'`를 포함하고 `.toJSON()`을 지원합니다.

**기본 메시지:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**발생 시점:** `createTransactionalQuery()`로 생성된 쿼리를 트랜잭션 외부에서 호출할 때 발생합니다.

**예제:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### 타입 추론 유틸리티 {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

병렬 쿼리 실행의 결과 타입입니다.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**참고:** 이 타입에는 `DB`(데이터베이스 스키마), `TArgs`(쿼리 인수), `T`(쿼리 객체)의 3가지 타입 매개변수가 있습니다.

### 고급 심볼 및 유틸리티 {#advanced-symbols-and-utilities}

고급 사용 사례(테스트, 커스텀 컨텍스트 감지, 디버깅)를 위해 DAL은 내부 심볼을 내보냅니다:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**내보낸 심볼:**

- **`DB_CONTEXT_SYMBOL`** - `DbContext` 객체를 식별하는 데 사용되는 심볼입니다. 객체가 컨텍스트인지 확인하려면 `obj[DB_CONTEXT_SYMBOL] === true`를 사용합니다.
- **`IN_TRANSACTION_SYMBOL`** - `withTransaction()` 실행 중 데이터베이스 인스턴스에 설정되는 심볼 마커입니다. 중첩 트랜잭션 감지에 사용됩니다.
- **`SAVEPOINT_COUNTER_SYMBOL`** - 데이터베이스 인스턴스에 대해 마지막으로 발급된 세이브포인트 ID를 반영하는 심볼입니다. 카운터 자체는 프로세스 전역이며 단조 증가하므로 세이브포인트 이름(`kysera_sp_N`)은 트랜잭션마다 `1..n`으로 번호가 매겨지는 것이 아니라 전체 프로세스에서 고유합니다. 이를 통해 파생 인스턴스(`withSchema()`, executor 재래핑)가 관여하더라도 충돌 없는 이름이 보장됩니다.

**타입 가드:**

- **`isDbContext<DB>(obj)`** - `obj`가 유효한 `DbContext` 객체이면 `true`를 반환하는 타입 가드입니다.

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="내부 심볼"}
이 심볼들은 고급 사용 사례를 위해 내보내지지만 내부 API로 간주됩니다. 필요한 경우(예: 테스트, 디버깅, 커스텀 컨텍스트 관리)에만 사용하세요. 심볼 값은 버전 간에 변경될 수 있습니다.
:::

### 재내보내기된 Executor 타입 {#re-exported-executor-types}

편의를 위해 `@kysera/dal`은 `@kysera/executor`의 타입들을 다시 내보냅니다:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**재내보내기된 타입:**

- **`Plugin`** - 커스텀 플러그인을 생성하기 위한 플러그인 인터페이스
- **`KyseraExecutor<DB>`** - 플러그인을 인식하는 Kysely 래퍼 타입
- **`KyseraTransaction<DB>`** - 플러그인을 인식하는 Transaction 래퍼 타입
- **`AnyKyseraExecutor<DB>`** - KyseraExecutor 또는 KyseraTransaction의 유니온 타입
- **`QueryBuilderContext`** - `interceptQuery` 훅에 전달되는 컨텍스트
- **`ExecutorConfig`** - executor 생성을 위한 설정
- **`KyseraExecutorMarker<DB>`** - executor를 식별하기 위한 마커 인터페이스
- **`PluginValidationDetails`** - 플러그인 유효성 검사 오류에 대한 세부 정보
- **`PluginValidationErrorType`** - 플러그인 유효성 검사 오류 유형

**재내보내기된 클래스:**

- **`PluginValidationError`** - 플러그인 유효성 검사에 실패할 때 발생하는 오류

:::note{title="재내보내기되지 않는 Executor 함수"}
`createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()`, `wrapTransaction()`과 같은 함수는 `@kysera/dal`에서 **재내보내기되지 않습니다**. `@kysera/executor`에서 직접 가져오세요:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**스키마 관련 함수 (DAL 네이티브):**

- **`createSchemaContext()`** - 스키마 범위가 지정된 컨텍스트를 생성합니다(위 참조)
- **`CreateContextOptions`** - `schema` 속성이 있는 옵션 인터페이스

executor 타입과 함수에 대한 자세한 내용은 [@kysera/executor 문서](/ko/docs/api/executor)를 참조하세요.

### 트랜잭션에서 스키마 유지 {#schema-preservation-in-transactions}

스키마가 활성화된 컨텍스트와 함께 `withTransaction()`을 사용할 때 `ctx.db`가 아닌 **컨텍스트 자체**를 전달하면 스키마가 자동으로 유지됩니다:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**작동 방식:**

1. `withTransaction()`은 `isDbContext()`로 첫 번째 인수를 확인합니다. `DB_CONTEXT_SYMBOL` 마커가 있는 실제 `DbContext`만 상위 컨텍스트의 `schema`를 노출합니다.
2. 트랜잭션은 상위 컨텍스트의 스키마를 사용하여 `.withSchema()`로 래핑됩니다.
3. 결과 컨텍스트에는 `isTransaction: true`와 `schema`가 모두 설정됩니다.
4. 중첩 세이브포인트에서도 스키마가 유지됩니다.

:::caution{title="ctx.db가 아닌 컨텍스트를 전달하세요"}
컨텍스트 대신 `ctx.db`(또는 원시 executor)를 전달하면 `isDbContext()`가 `false`를 반환하고 `txCtx.schema`는 `undefined`가 됩니다. `txCtx.schema === 'tenant_123'` 보장은 `DbContext` 자체를 `withTransaction()`에 전달할 때만 유지됩니다.
:::

## 플러그인 통합 {#plugin-integration}

:::tip{title="KyseraExecutor 통합"}
**DAL은 플러그인 지원을 위해 `@kysera/executor`와 원활하게 통합됩니다!** DAL 쿼리에 `KyseraExecutor`를 전달하면 `@kysera/soft-delete` 및 `@kysera/rls`와 같은 쿼리 인터셉터 플러그인이 자동으로 적용됩니다.
:::

### 플러그인 지원 작동 방식 {#how-plugin-support-works}

DAL은 `@kysera/executor`와 통합되어 플러그인 지원을 활성화합니다. 이 통합은 플러그인 시스템의 두 가지 메커니즘을 통해 작동합니다:

1. **`interceptQuery`** - 쿼리 빌더를 수정합니다(WHERE 절, 필터, 정책 추가) - **✅ KyseraExecutor를 통해 DAL에서 완전히 지원됨**
2. **`extendRepository`** - 리포지토리에 메서드를 추가합니다(softDelete, restore 등) - **⚠️ 리포지토리 전용 (DAL에는 적용되지 않음)**

### DAL과 함께 플러그인 사용하기 {#using-plugins-with-dal}

DAL에서 플러그인을 사용하려면 플러그인으로 `KyseraExecutor`를 생성하여 쿼리 함수에 전달하세요:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**DAL + KyseraExecutor 사용 시 제공되는 기능:**

- ✅ **쿼리 인터셉터** (`interceptQuery`) - 자동 필터링 및 RLS 정책(감사 로깅은 `extendRepository` 기반이므로 DAL 경로에는 적용되지 않습니다. 아래 매트릭스를 참조하세요)
- ✅ **트랜잭션 플러그인 전파** - `withTransaction()`에서 플러그인이 자동으로 작동합니다
- ✅ **타입 안전성** - 데이터베이스 스키마가 유지되는 완전한 TypeScript 지원
- ⚠️ **리포지토리 확장 없음** (`extendRepository`) - `repo.softDelete()` 같은 편의 메서드는 사용할 수 없습니다

DAL은 자동 필터링과 정책을 제공하지만 편의 메서드는 제공하지 않습니다. 이는 리포지토리 보일러플레이트 없이 플러그인 동작을 원하는 읽기 중심 작업 및 복잡한 쿼리에 적합합니다.

### 플러그인 호환성 매트릭스 {#plugin-compatibility-matrix}

| 플러그인              | 리포지토리                       | KyseraExecutor를 사용한 DAL | KyseraExecutor 없는 DAL             |
| --------------------- | -------------------------------- | --------------------------- | ----------------------------------- |
| `@kysera/soft-delete` | 자동 필터링 + 메서드             | 자동 필터링 ✅              | 수동 필터링 필요                    |
| `@kysera/timestamps`  | 자동 타임스탬프                  | 해당 없음 (extendRepository 사용) | 수동 타임스탬프 필요          |
| `@kysera/audit`       | 자동 로깅 + 메서드               | 해당 없음 (extendRepository 사용) | 수동 로깅 필요                |
| `@kysera/rls`         | 자동 필터링 + 유효성 검사        | 자동 필터링 ✅              | 컨텍스트 사용 가능, 수동 필터링     |

### 플러그인 예제 {#plugin-examples}

#### 기본 플러그인 사용법 {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### 플러그인 전파를 포함한 트랜잭션 {#transactions-with-plugin-propagation}

`KyseraExecutor`와 함께 `withTransaction()`을 사용하면 플러그인이 트랜잭션 컨텍스트로 자동 전파됩니다:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**트랜잭션 컨텍스트가 유지되는 방식**

최상위 트랜잭션 빌더는 전달된 데이터베이스 또는 컨텍스트로부터 생성됩니다. Kysera executor는 활성화된 인터셉터와 메타데이터를 트랜잭션에 전달합니다. DAL은 이를 트랜잭션으로 표시하고 상위 스키마를 유지한 뒤 콜백에 전달합니다. 설정된 전체 플러그인 목록에서 체인을 다시 구성하면 비활성화된 인터셉터가 다시 활성화될 수 있습니다. 원시 Kysely 인스턴스에는 상속할 Kysera 체인이 없습니다.

### 수동 통합 패턴 (KyseraExecutor 없이) {#manual-integration-patterns-without-kyseraexecutor}

`KyseraExecutor`를 사용하지 않더라도 플러그인과 유사한 동작을 수동으로 구현할 수 있습니다:

#### DAL에서의 소프트 삭제 {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### DAL에서의 타임스탬프 {#timestamps-in-dal}

방언(dialect)에 맞는 타임스탬프 문자열을 생성하려면 `@kysera/core`의 `formatTimestampForDb`를 사용하세요(MySQL/MSSQL은 ISO 8601의 `T` 구분자와 `Z` 접미사를 허용하지 않습니다):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### DAL에서의 RLS 컨텍스트 {#rls-context-in-dal}

DAL에서도 RLS 컨텍스트(`rlsContext`)에 접근할 수 있지만, 필터는 수동으로 적용해야 합니다:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### 재사용 가능한 미들웨어 만들기 {#creating-reusable-middleware}

DAL 쿼리 전반에 걸쳐 일관된 플러그인 유사 동작을 구현하려면 다음과 같이 작성하세요:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## DAL vs Repository 사용 시점 {#when-to-use-dal-vs-repository}

| 시나리오 | Repository | KyseraExecutor를 사용하는 DAL | KyseraExecutor 없는 DAL |
| --- | --- | --- | --- |
| 검증이 포함된 CRUD 작업 | ✅ 더 적합 | ⚠️ 수동 검증 | ⚠️ 수동 검증 |
| 복잡한 커스텀 쿼리 | ⚠️ 제한적 | ✅ 우수 | ✅ 우수 |
| 다중 테이블 트랜잭션 | ⚠️ 장황함 | ✅ 더 적합 | ✅ 더 적합 |
| Vertical Slice Architecture | ⚠️ 이상적이지 않음 | ✅ 이상적 | ✅ 이상적 |
| 최대 타입 추론 | ⚠️ 보통 | ✅ 우수 | ✅ 우수 |
| 트리 셰이킹(Tree-shaking) | ⚠️ 보통 | ✅ 우수 | ✅ 우수 |
| 쿼리 인터셉터 플러그인(soft-delete, RLS) | ✅ 기본 지원 | ✅ 기본 지원 | ❌ 수동 |
| 리포지토리 확장 플러그인(audit, timestamps) | ✅ 기본 지원 | ❌ 미지원 | ❌ 미지원 |
| RLS 기반 멀티 테넌시 | ✅ 기본 지원 | ✅ 기본 지원 | ⚠️ 수동 필터링 |
| 번들 크기 | ~12 KB | ~7 KB | ~7 KB |

## DAL과 Repository 결합하기 (CQRS-lite 패턴) {#combining-dal-and-repository-cqrs-lite-pattern}

동일한 애플리케이션 내에서 목적에 따라 두 패턴을 함께 사용할 수 있습니다. 이를 **CQRS-lite 패턴**이라고 하며, 쓰기(Command)에는 Repository를, 읽기(Query)에는 DAL을 사용합니다.

### 접근 방식 1: 공유 KyseraExecutor (권장) {#approach-1-shared-kyseraexecutor-recommended}

DAL 쿼리와 Repository 패턴 모두에 단일 `KyseraExecutor`를 사용합니다. 이를 통해 일관된 플러그인 동작을 보장할 수 있습니다:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### 접근 방식 2: createORM 트랜잭션 컨텍스트 (더 간단함) {#approach-2-createorm-transaction-context-simpler}

Repository 쿼리와 DAL 쿼리 모두에 리포지토리 매니저의 트랜잭션 컨텍스트를 직접 사용합니다. 트랜잭션 컨텍스트는 `DbContext`이므로 DAL 쿼리에서도 이를 인자로 받을 수 있습니다:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="공유 플러그인 컨텍스트"}
두 접근 방식 모두 Repository와 DAL 전반에서 일관된 플러그인 동작을 보장합니다:

- **쿼리 인터셉터**(`interceptQuery`)가 공유됩니다 - 두 패턴 모두 자동 필터링과 정책이 적용됩니다
- **리포지토리 확장**(`extendRepository`)은 Repository 전용입니다 - `softDelete()` 및 `restore()` 같은 메서드가 이에 해당합니다
- **트랜잭션 컨텍스트** - 두 패턴 모두에서 플러그인이 트랜잭션 쿼리로 자동 전파됩니다
  :::

**CQRS-lite 패턴의 장점:**

- ✅ **쓰기 작업에는 Repository** - 검증, 확장 메서드(softDelete, restore, audit)
- ✅ **복잡한 읽기 작업에는 DAL** - 다중 테이블 조인, 집계, 커스텀 쿼리
- ✅ **소프트 삭제 필터링 공유** - 두 패턴 전반에서 일관된 동작
- ✅ **RLS 정책 공유** - 읽기와 쓰기에 동일한 보안 규칙 적용
- ✅ **일관된 트랜잭션** - 두 패턴이 동일한 트랜잭션 내에서 매끄럽게 동작
- ✅ **타입 안전한 조합** - 패턴 전반에 걸친 완전한 TypeScript 지원

## 전체 예제 {#complete-example}

애플리케이션 시작 시 기존 Kysely 인스턴스를 `createDashboard`에 한 번 전달합니다. 각 요청에서는 인증 계층에서 얻은 숫자형 사용자 ID와 테넌트 ID를 전달하세요. 두 쿼리는 동일한 트랜잭션을 사용하며 삭제된 행을 제외합니다. 사용자가 존재하지 않거나 해당 테넌트 소속이 아니면 두 번째 쿼리는 실행되지 않습니다. 데이터베이스 풀을 종료하기 전에 `close`를 호출하세요.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## 참고 문서 {#see-also}

- [Executor API](/ko/docs/api/executor) - 플러그인 시스템 및 KyseraExecutor 레퍼런스
- [Repository vs DAL 가이드](/ko/docs/guides/dal-vs-repository) - 상세 비교 및 선택 가이드
- [Repository API](/ko/docs/api/repository) - Repository 패턴 레퍼런스
- [Soft Delete 플러그인](/ko/docs/plugins/soft-delete) - 소프트 삭제 플러그인 문서
- [RLS 플러그인](/ko/docs/plugins/rls) - 행 수준 보안(Row-Level Security) 플러그인 문서
