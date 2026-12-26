---
title: "모범 사례"
description: "Kysera를 위한 프로덕션 환경 패턴"
slug: "/ko/docs/guides/best-practices"
locale: "ko"
canonicalId: "guides/best-practices"
canonicalSha256: "f483c6a870cdc96a"
---

# 모범 사례 {#best-practices}

프로덕션 애플리케이션에서 Kysera를 효과적으로 사용하기 위한 권장 사항입니다.

## 데이터 액세스 패턴 선택 {#choosing-data-access-pattern}

### 리포지토리 vs 함수형 DAL {#repository-vs-functional-dal}

사용 사례에 맞는 적절한 패턴을 선택하세요:

| 사용 사례                                                        | 권장 패턴                                 |
| ---------------------------------------------------------------- | ----------------------------------------- |
| 리포지토리 확장 플러그인 필요 (`audit.restore()`, timestamps)    | **Repository**                            |
| 쿼리 인터셉터 플러그인 필요 (소프트 삭제, RLS 필터링)            | **Repository 또는 createExecutor를 사용한 DAL** |
| RLS를 사용하는 멀티테넌트 애플리케이션                           | **Repository 또는 createExecutor를 사용한 DAL** |
| 복잡한 커스텀 쿼리, 분석                                         | **DAL**                                   |
| 수직 슬라이스 아키텍처 (Vertical Slice Architecture)             | **DAL**                                   |
| OOP 패턴을 선호하는 팀                                           | **Repository**                            |
| 함수형 패턴을 선호하는 팀                                        | **DAL**                                   |

```typescript
// Repository: Full plugin support (interceptors + extensions)
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
const userRepo = orm.createRepository(createUserRepository)
await userRepo.softDelete(1) // Plugin extension method works!

// DAL with createExecutor: Query interceptor plugins only
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const getUsers = createQuery(
  (ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute() // Soft-delete filter applied!
)
await getUsers(executor)

// DAL: Pure functional queries, no plugins
import { sql } from 'kysely'

const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql`count(*)`.as('total')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)
```

:::tip
`orm.transaction()`을 통해 **CQRS-lite** 패턴을 사용하여 두 패턴을 함께 혼합할 수 있습니다. 쓰기 작업에는 (전체 플러그인 지원을 갖춘) 리포지토리를 사용하고, 복잡한 읽기 작업에는 (동일한 플러그인을 공유하는) DAL을 사용하세요. 자세한 비교는 [리포지토리 vs DAL 가이드](/ko/docs/guides/dal-vs-repository)를 참조하세요.
:::

## 리포지토리 패턴 {#repository-pattern}

### 리포지토리를 가볍게 유지 {#keep-repositories-thin}

리포지토리는 데이터 액세스에만 집중해야 합니다:

<!-- doc-snippet: skip -->
```typescript
// Good: Data access only
const user = await userRepo.findById(userId)

// Bad: Business logic in repository
const user = await userRepo.findByIdWithValidationAndNotifications(userId)
```

### 팩토리 패턴 사용 {#use-factory-pattern}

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

class UserService {
  constructor(private readonly repos: Repositories) {}
  load(id: number) { return this.repos.users.findById(id) }
}

function userService(db: Kysely<Database>) {
  return new UserService(createRepos(db))
}
```

### 명확한 스키마 경계 정의 {#define-clear-schema-boundaries}

```typescript
// Separate schemas for different operations
const schemas = {
  entity: z.object({
    id: z.number(),
    email: z.string().email(),
    createdAt: z.date()
  }),
  create: z.object({
    email: z.string().email(),
    name: z.string().min(1)
  }),
  update: z.object({
    email: z.string().email().optional(),
    name: z.string().min(1).optional()
  })
}
```

## 트랜잭션 {#transactions}

### 연관 작업에는 항상 트랜잭션 사용 {#always-use-transactions-for-related-operations}

<!-- doc-snippet: skip -->
```typescript
// Good: Atomic operations
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)
  const user = await repos.users.create({ ... })
  await repos.profiles.create({ userId: user.id, ... })
})

// Bad: Non-atomic operations
const user = await userRepo.create({ ... })
await profileRepo.create({ userId: user.id, ... })
// If second fails, first is committed!
```

### 트랜잭션을 짧게 유지 {#keep-transactions-short}

```typescript
// Good: Prepare outside, execute inside
const userData = await validateData(input)
const externalData = await fetchExternalService(input)

await db.transaction().execute(async trx => {
  // Quick DB operations only
  await trx.insertInto('users').values(userData).execute()
})

// Bad: External calls inside transaction
await db.transaction().execute(async trx => {
  await trx.insertInto('users').values(input).execute()
  await sendEmail(input.email) // External call holds lock!
})
```

## 유효성 검사 {#validation}

### API 경계에서 유효성 검사 {#validate-at-api-boundaries}

```typescript
// Good: Validate at API boundary
app.post('/users', async (req, res) => {
  const input = CreateUserSchema.parse(req.body)
  const user = await userRepo.create(input)
  res.json(user)
})

// Bad: Rely only on repository validation
app.post('/users', async (req, res) => {
  try {
    const user = await userRepo.create(req.body) // Unvalidated!
    res.json(user)
  } catch (error) {
    res.status(500).json({ error: String(error) })
  }
})
```

### 유효성 검사 범위 제어 {#control-validation-scope}

리포지토리 유효성 검사는 환경 변수가 아니라 리포지토리별로 구성됩니다:

```typescript
const userRepo = factory.create({
  tableName: 'users',
  // Input validation: 'strict' (default) or 'none'
  validationStrategy: 'strict',
  // Result validation: defaults to NODE_ENV === 'development'
  validateDbResults: false
  // ...
})
```

`KYSERA_VALIDATION_MODE` 환경 변수(`always` / `never` / `development` / `production`)는 독립 실행형 유효성 검사 헬퍼(`@kysera/repository`의 `getValidationMode()` / `shouldValidate()`)에만 영향을 미치며, 리포지토리 동작은 변경하지 않습니다.

## 오류 처리 {#error-handling}

### 타입이 지정된 오류 사용 {#use-typed-errors}

<!-- doc-snippet: skip -->
```typescript
import {
  UniqueConstraintError,
  ForeignKeyError,
  NotNullError,
  parseDatabaseError
} from '@kysera/core'
import { ZodError } from 'zod'

// ✅ Good: Specific error handling with type guards
try {
  await userRepo.create({ email: 'test@test.com' })
} catch (err) {
  // Validation failures surface as the validator's own error type
  // (ZodError when using zodAdapter) — handle them before DB errors
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Invalid input',
      issues: err.issues
    })
  }

  // Parse database-specific errors into typed errors
  const error = parseDatabaseError(err, 'postgres') // or 'mysql', 'sqlite'

  if (error instanceof UniqueConstraintError) {
    return res.status(409).json({
      error: 'Email already exists',
      constraint: error.constraint,
      columns: error.columns,
      table: error.table
    })
  }

  if (error instanceof ForeignKeyError) {
    return res.status(400).json({
      error: 'Referenced record does not exist',
      constraint: error.constraint,
      table: error.table
    })
  }

  if (error instanceof NotNullError) {
    return res.status(400).json({
      error: 'Required field is missing',
      column: error.column,
      table: error.table
    })
  }

  // Unknown error - log and return generic message
  logger.error('Unexpected error', { error })
  return res.status(500).json({ error: 'Internal server error' })
}

// ❌ Bad: Generic error handling
try {
  await userRepo.create(data)
} catch (error) {
  console.log(error) // No specific handling, poor UX
}
```

:::note
`@kysera/repository`는 `ValidationError` **인터페이스**(`safeParse` 결과 내부의 오류 형태: `{ success: false, error: ValidationError }`)를 내보냅니다. 이는 클래스가 아니므로 `instanceof ValidationError`는 동작하지 않습니다. `try/catch` 없이 유효성 검사 실패를 처리하려면 어댑터에서 `schema.safeParse(data)`를 호출하고 `result.success`를 확인하세요.
:::

### 컨텍스트와 함께 로깅 {#log-with-context}

```typescript
import type { KyseraLogger } from '@kysera/core'

try {
  await userRepo.update(userId, data)
} catch (err) {
  logger.error('Failed to update user', {
    userId,
    data: { ...data, password: '[REDACTED]' }, // Redact sensitive fields
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined
  })
  throw err
}
```

### 우아한 성능 저하 (Graceful Degradation) {#graceful-degradation}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

async function createAppExecutor(db: Kysely<Database>) {
  try {
    // Attempt to create executor with plugins
    return await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])
  } catch (error) {
    logger.warn('Failed to initialize plugins, using base executor', { error })
    // Fallback to executor without plugins
    return await createExecutor(db, [])
  }
}
```

## 페이지네이션 {#pagination}

### 대용량 데이터셋에는 커서 페이지네이션 사용 {#use-cursor-pagination-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Good: Cursor pagination for large datasets
const result = await paginateCursor(query, {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Bad: Offset pagination at high pages
const page = 10000 // Skip 200,000 rows!
const result = await paginate(query, { page, limit: 20 })
```

### 적절한 인덱스 생성 {#create-appropriate-indexes}

```sql
-- Index for cursor pagination
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## 플러그인 {#plugins}

### 플러그인 순서를 수동으로 지정하지 않기 {#dont-order-plugins-manually}

```typescript
import { createORM } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

// Array order does NOT matter — execution order is resolved from each
// plugin's priority (higher runs first):
// RLS (1000) → soft-delete (500) → timestamps (100) → audit (50)
const orm = await createORM(db, [
  auditPlugin(),
  timestampsPlugin(),
  softDeletePlugin()
])
```

### 감사 테이블 자체를 감사하지 않기 {#dont-audit-the-audit-table}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 플러그인 리소스 정리 {#cleanup-plugin-resources}

플러그인은 리소스(연결, 타이머 등)를 할당할 수 있습니다. 작업이 끝나면 항상 정리하세요:

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...

// Cleanup when shutting down
await destroyExecutor(executor) // Calls plugin.onDestroy() for each plugin that implements it
await db.destroy()              // Then close the underlying connection pool
```

참고: `executor.destroy()`는 Kysely 자체의 `destroy()`로 전달되므로 연결 풀을 닫기는 하지만 플러그인 `onDestroy` 훅을 실행하지는 **않습니다**. 플러그인 정리를 위해서는 `destroyExecutor()`를 사용하세요.

정리가 필요한 커스텀 플러그인의 경우:

```typescript example
import type { Plugin } from '@kysera/executor'

export function myPlugin(): Plugin {
  let interval: NodeJS.Timeout | undefined

  return {
    name: 'my-plugin',
    version: '1.0.0',

    async onInit() {
      // Start background task
      interval = setInterval(() => {
        // Periodic task...
      }, 60000)
    },

    async onDestroy() {
      // Cleanup resources
      if (interval) {
        clearInterval(interval)
      }
    }
  }
}
```

## 성능 {#performance}

### 대량 작업(Bulk Operations) 사용 {#use-bulk-operations}

```typescript
// Good: Bulk operations (validates all inputs, consistent error behavior)
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } }
])
```

:::note
`bulkUpdate`는 일관된 순서와 예측 가능한 오류 동작을 보장하기 위해 업데이트를 순차적으로(한 번에 하나씩) 실행합니다. 원자성을 보장하려면 트랜잭션으로 감싸세요: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — 콜백에서는 반드시 트랜잭션에 바인딩된 리포지토리를 사용해야 합니다(외부 리포지토리 호출은 트랜잭션을 벗어나며, kysely 0.29부터 단일 연결 SQLite에서 데드락이 발생합니다). 많은 행에 대해 진정한 배치 성능을 얻으려면 단일 UPDATE 문으로 Kysely의 원시 쿼리 빌더를 사용하는 것을 고려하세요.
:::

### 디버그 플러그인 메모리 제한 {#limit-debug-plugin-memory}

```typescript
const debugDb = withDebug(db, {
  maxMetrics: 1000 // Circular buffer prevents memory leaks (default: 1000)
})
```

### 필요한 컬럼만 선택 {#select-only-needed-columns}

<!-- doc-snippet: skip -->
```typescript
// Good: Select only needed columns
const users = await db.selectFrom('users').select(['id', 'name']).execute()

// Bad: Select all when only need few
const users = await db.selectFrom('users').selectAll().execute()
const names = users.map(u => u.name)
```

## 보안 {#security}

### 사용자 입력 정제(Sanitize) {#sanitize-user-input}

```typescript standalone
import { z } from 'zod'

const createUserSchema = z.object({
  email: z.string().email().toLowerCase(), // Sanitize
  name: z.string().min(1).max(100).trim(), // Limit
  role: z.enum(['user', 'admin']) // Restrict
})
```

### 파라미터화된 쿼리 사용 (SQL 인젝션 방지) {#use-parameterized-queries-sql-injection-prevention}

Kysera는 (Kysely를 통해) SQL 인젝션을 방지하기 위해 자동으로 파라미터화된 쿼리를 사용합니다:

<!-- doc-snippet: skip -->
```typescript
import { sql } from 'kysely'

// ✅ SAFE: Parameterized query (Kysely default)
const users = await db
  .selectFrom('users')
  .where('email', '=', userInput) // Automatically parameterized
  .execute()

// ✅ SAFE: sql.ref() for dynamic column names
const sortColumn = userInput // e.g., 'created_at'
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(sql.ref(sortColumn)) // Safe dynamic column
  .execute()

// ❌ DANGEROUS: String interpolation in raw SQL
await sql`SELECT * FROM users WHERE email = '${userInput}'`.execute(db)
// SQL injection vulnerability!

// ✅ SAFE: Use sql.raw() with parameterized values
const users = await sql`
  SELECT * FROM users
  WHERE email = ${userInput}
`.execute(db) // Kysely automatically parameterizes ${userInput}

// ❌ DANGEROUS: Template literal with sql.raw()
const query = sql.raw(`SELECT * FROM users WHERE email = '${userInput}'`)
// Vulnerable to SQL injection!

// ✅ SAFE: Use sql.raw() only for SQL fragments, not values
const orderByClause = sql.raw('created_at DESC, id DESC')
const users = await db
  .selectFrom('users')
  .selectAll()
  .orderBy(orderByClause)
  .execute()
```

**핵심 보안 규칙:**
1. **사용자 입력에는 항상 Kysely의 쿼리 빌더를 사용하세요** (자동으로 파라미터화됨)
2. **`sql.raw()` 내부에 문자열 보간(`${userInput}`)을 절대 사용하지 마세요**
3. **동적 컬럼/테이블 이름에는 `sql.ref()`를 사용하세요**
4. **쿼리 전에 모든 사용자 입력을 검증하고 정제하세요**
5. **동적 컬럼 이름에는 직접적인 사용자 입력 대신 허용 목록(allowlist)을 사용하세요**

```typescript
// Best practice: Allowlist for dynamic sorting
const ALLOWED_SORT_COLUMNS = ['created_at', 'name', 'email'] as const
type SortColumn = typeof ALLOWED_SORT_COLUMNS[number]

function getUsers(sortBy: string) {
  // Validate against allowlist
  if (!ALLOWED_SORT_COLUMNS.includes(sortBy as SortColumn)) {
    throw new Error('Invalid sort column')
  }

  return db
    .selectFrom('users')
    .selectAll()
    .orderBy(sql.ref(sortBy)) // Safe after validation
    .execute()
}
```

### 민감한 데이터 로깅 금지 {#dont-log-sensitive-data}

```typescript
// ❌ Bad: Logs password
logger.info('User created', { password: user.password })

// ✅ Good: No sensitive data
logger.info('User created', { userId: user.id, email: user.email })

// ✅ Good: Redact sensitive fields
const { password, ...safeData } = userData
logger.info('User data', safeData)
```

## 테스트 {#testing}

### 트랜잭션 기반 테스트 사용 {#use-transaction-based-tests}

<!-- doc-snippet: skip -->
```typescript
it('creates user', async () => {
  await testInTransaction(db, async (trx) => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ ... })
    expect(user.id).toBeDefined()
    // Auto-rollback - no cleanup!
  })
})
```

### 테스트 데이터에 팩토리 사용 {#use-factories-for-test-data}

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

// Sequence factories receive an auto-incrementing counter
const userFactory = createSequenceFactory(seq => ({
  email: `user${seq}@test.com`,
  name: `User ${seq}`
}))

const users = Array.from({ length: 10 }, () => userFactory())
```

일반 `createFactory`에서는 기본값 함수가 **인자를 받지 않습니다**(예: `email: () => randomEmail()`). 번호가 매겨진 시퀀스가 필요할 때는 `createSequenceFactory`를 사용하세요.
