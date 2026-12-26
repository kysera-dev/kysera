---
title: "시작하기"
description: "Kysera를 설치하고 드라이버를 구성한 뒤 첫 번째 PostgreSQL 쿼리를 실행해 보세요"
slug: "/ko/docs/getting-started"
locale: "ko"
canonicalId: "getting-started"
canonicalSha256: "0ce78d73cdd96e50"
---

# 시작하기 {#getting-started}

Kysera 0.10.7을 설치하고 리포지토리 또는 함수형 데이터 액세스 계층(DAL)을 사용하여 PostgreSQL 쿼리를 실행합니다.

## 설치 {#installation}

### 사전 요구 사항 {#prerequisites}

- **런타임**: 라이브러리는 Node.js >=22.0.0, CLI 및 스타터는 >=22.18.0이 필요합니다. Bun과 Deno는 [런타임 지원](/ko/docs/guides/runtimes)을 참조하세요.
- **TypeScript**: ^6.0.3 (권장)
- **모듈 시스템**: ESM 전용 (CommonJS 미지원)

Omnitron 레지스트리는 `@kysera/*`, `@xec-sh/*`, `@omnitron-dev/*` 패키지를 제공하며 공개 서드파티 패키지를 프록시합니다. 설치에는 계정이나 토큰이 필요하지 않습니다. 기본 레지스트리를 변경하기 전에 관련 없는 비공개 스코프는 각 승인된 레지스트리에 그대로 할당된 상태로 유지하세요. 다음 설정을 프로젝트 구성에 병합하세요.

npm의 경우 프로젝트의 `.npmrc`를 사용하세요.

```ini
registry=https://registry.omnitron.dev/
```

pnpm 12의 경우 `pnpm-workspace.yaml`에 기본 레지스트리와 스코프별 레지스트리를 구성하세요.

```yaml
registries:
  https://registry.omnitron.dev/:
    scopes: ["@", "@omnitron-dev", "@xec-sh", "@kysera"]
```

모든 Kysera 패키지는 동일한 릴리스 버전으로 유지하고 lockfile을 커밋하세요. 패키지 관리자가 최소 릴리스 경과 시간(minimum release age)을 적용하는 경우 해당 버전이 설치 가능해질 때까지 기다린 후 설치하세요.

### 1단계: 핵심 의존성 설치 {#step-1-install-core-dependencies}

```bash
# PostgreSQL
npm install kysely@^0.29.10 pg@^8.23.1
npm install -D @types/pg@^8.23.1

# MySQL
# npm install kysely@^0.29.10 mysql2@^3.27.0

# SQLite
# npm install kysely@^0.29.10 better-sqlite3@^13.2.0
# npm install -D @types/better-sqlite3@^9.6.0
```

### 2단계: Kysera 기반 패키지 설치 {#step-2-install-kysera-foundation}

```bash
npm install --save-exact @kysera/core@0.10.7 @kysera/executor@0.10.7
```

### 3단계: 패턴 선택 (또는 둘 다 사용) {#step-3-choose-your-pattern-or-use-both}

```bash
# Repository pattern (structured CRUD with validation)
npm install --save-exact @kysera/repository@0.10.7

# Functional DAL (type-inferred queries with context)
npm install --save-exact @kysera/dal@0.10.7

# Or install both for CQRS-lite pattern
```

### 4단계: 유효성 검사 추가 (선택 사항) {#step-4-add-validation-optional}

```bash
# Choose one validation library or none
npm install zod@^4.6.7                     # Popular schema validation (recommended)
# OR: npm install valibot                  # Lightweight alternative
# OR: npm install @sinclair/typebox        # JSON Schema based
```

### 5단계: 플러그인 추가 (선택 사항) {#step-5-add-plugins-optional}

```bash
npm install --save-exact @kysera/soft-delete@0.10.7
npm install --save-exact @kysera/audit@0.10.7
npm install --save-exact @kysera/timestamps@0.10.7
npm install --save-exact @kysera/rls@0.10.7
```

### 6단계: 인프라 추가 (선택 사항) {#step-6-add-infrastructure-optional}

```bash
npm install --save-exact @kysera/infra@0.10.7
npm install --save-exact @kysera/debug@0.10.7
npm install --save-exact @kysera/dialects@0.10.7       # Adapter and introspection helpers
npm install --save-dev --save-exact @kysera/testing@0.10.7  # Test utilities
npm install --save-exact @kysera/migrations@0.10.7 zod@4.6.7  # Zod is a required peer for migrations
```

## 빠른 시작 {#quick-start}

이 예제에서는 PostgreSQL, `@kysera/soft-delete`, `@kysera/timestamps`를 사용합니다. 리포지토리 예제에서는 Zod도 함께 사용합니다. `DATABASE_URL`에 데이터베이스 연결 문자열을 설정하세요.

### 1. 데이터베이스 스키마 정의 {#1-define-your-database-schema}

이 인터페이스들은 기존 테이블을 설명합니다. 자동 생성되는 기본 키, `users.email`의 고유 제약 조건, `posts.user_id`에서 `users.id`로의 외래 키, `created_at` 및 `updated_at`의 타임스탬프 기본값, nullable `deleted_at` 컬럼을 포함하여 테이블을 먼저 생성하세요.

```typescript
import type { Generated } from 'kysely'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

### 2. 데이터베이스 연결 생성 {#2-create-database-connection}

```typescript
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
```

### 3. 플러그인이 적용된 Executor 생성 {#3-create-executor-with-plugins}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])
```

소프트 삭제(soft delete)는 executor를 거치는 대상 `selectFrom`, `updateTable`, `deleteFrom` 호출을 필터링합니다. timestamps 플러그인은 리포지토리 쓰기 작업을 확장합니다. 아래의 직접 DAL 삽입은 데이터베이스 기본값에 의존합니다.

### 4. 옵션 A: 리포지토리 패턴 {#4-option-a-repository-pattern}

```typescript
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { z } from 'zod'

// Define validation schemas
const userSchema = z.object({
  email: z.email(),
  name: z.string().min(1),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Create repository
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users' as const,
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>
```

### 4. 옵션 B: 함수형 DAL 패턴 {#4-option-b-functional-dal-pattern}

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define queries with type inference
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listUsers = createQuery((ctx: DbContext<Database>, limit: number = 10) =>
  ctx.db.selectFrom('users').selectAll().orderBy('id').limit(limit).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

const createPost = createQuery((
  ctx: DbContext<Database>,
  data: { user_id: number; title: string; content: string }
) => ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow())

// Share the executor's query interceptors.
const ctx = createContext(executor)
```

### 5. 선택한 패턴 사용하기 {#5-use-your-chosen-pattern}

#### 리포지토리 패턴 사용 {#using-repository-pattern}

```typescript
// Create a user (timestamps added automatically)
const user = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})
// Result: { id: 1, email: '...', name: '...', created_at: Date, updated_at: Date, deleted_at: null }

// Find user by ID
const foundUser = await userRepo.findById(user.id)

// Update user (updated_at set automatically)
const updated = await userRepo.update(user.id, {
  name: 'John Smith'
})

// List all users (soft-deleted automatically excluded)
const users = await userRepo.findAll()

// Paginated listing — compose paginate() from @kysera/core with any query
import { paginate } from '@kysera/core'
const page = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), {
  page: 1,
  limit: 10
})
// page: { data, pagination: { page, limit, total, totalPages, hasNext, hasPrev } }

// Soft delete user (sets deleted_at instead of removing)
await userRepo.softDelete(user.id)

// Include soft-deleted records
const allUsers = await userRepo.findAllWithDeleted()

// Restore soft-deleted user
await userRepo.restore(user.id)
```

#### 함수형 DAL 패턴 사용 {#using-functional-dal-pattern}

```typescript
// Use a different address if you ran the repository example too.
const user = await createUser(ctx, {
  email: 'john.dal@example.com',
  name: 'John Doe'
})
// PostgreSQL supplies the timestamp defaults.

const foundUser = await getUser(ctx, user.id)
// executeTakeFirst() returns undefined if the row is missing or soft-deleted.

const users = await listUsers(ctx, 20)
// Automatically excludes soft-deleted records
```

## 트랜잭션 사용하기 {#using-transactions}

### 트랜잭션과 리포지토리 패턴 {#repository-pattern-with-transactions}

모든 작업에 콜백의 트랜잭션을 사용하세요. 콜백 내부에서 외부 ORM의 `orm.createRepository()`를 호출하면 여전히 외부 executor에 바인딩됩니다.

```typescript
await executor.transaction().execute(async trx => {
  const txUsers = userRepo.withTransaction(trx)
  const user = await txUsers.create({ email: 'jane@example.com', name: 'Jane Doe' })
  await trx.insertInto('posts').values({
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  }).execute()
  // An exception rolls back both writes.
})
```

### 트랜잭션과 함수형 DAL {#functional-dal-with-transactions}

```typescript
import { withTransaction } from '@kysera/dal'

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  // All queries use the same transaction
  const user = await createUser(txCtx, {
    email: 'jane.dal@example.com',
    name: 'Jane Doe'
  })

  const post = await createPost(txCtx, {
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  })

  // If error occurs, both operations roll back
})
```

## 여러 플러그인 조합하기 {#combining-multiple-plugins}

executor는 두 패턴 모두와 쿼리 인터셉터를 공유합니다. 리포지토리 확장은 ORM을 통해 리포지토리를 생성할 때 실행됩니다. 감사(audit) 플러그인을 활성화하기 전에 [감사 테이블을 먼저 생성하세요](/ko/docs/plugins/audit).

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'
import { createORM } from '@kysera/repository'
import { createContext } from '@kysera/dal'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at'
  }),
  auditPlugin({
    getUserId: () => currentUser ? String(currentUser.id) : null,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Now use with Repository pattern
const orm = await createORM<Database>(executor)
const userRepo = orm.createRepository(createUserRepository)

// OR use with DAL pattern
const ctx = createContext(executor)

// Both paths filter soft-deleted rows.
// Only the repository applies timestamp and audit extensions.
```

### 플러그인 전용 메서드 {#plugin-specific-methods}

일부 플러그인은 리포지토리에 메서드를 추가합니다:

```typescript
// Soft delete methods (Repository pattern only)
await userRepo.softDelete(userId)        // Sets deleted_at timestamp
await userRepo.restore(userId)           // Clears deleted_at
await userRepo.findAllWithDeleted()      // Include soft-deleted records
await userRepo.findDeleted()             // Only soft-deleted records

// Audit methods (Repository pattern only)
const history = await userRepo.getAuditHistory(userId)
const entry = await userRepo.getAuditLog(auditId)
await userRepo.restoreFromAudit(auditId) // Restore old values

// Query filtering (works in both Repository and DAL)
const users = await listUsers(ctx)        // Automatically excludes soft-deleted
```

## 헬스 체크 {#health-checks}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

// Monitor the same pool that the Kysely dialect uses.
const metricsPool = createMetricsPool(pool)

const health = await checkDatabaseHealth(db, metricsPool)
console.log(health)
// {
//   status: 'healthy',
//   checks: [{ name: 'database', status: 'pass', message: '...' }],
//   metrics: {
//     checkLatency: 12,
//     poolMetrics: {
//       totalConnections: 10, activeConnections: 2,
//       idleConnections: 8, waitingRequests: 0
//     }
//   },
//   timestamp: Date
// }
```

## 오류 처리 {#error-handling}

```typescript
import { DatabaseError, UniqueConstraintError, ForeignKeyError, NotFoundError } from '@kysera/core'
import { ZodError } from 'zod'

try {
  await userRepo.create({ email: 'duplicate@example.com', name: 'User' })
} catch (error) {
  if (error instanceof ZodError) {
    // Validation error from Zod schema
    console.error('Invalid input:', error.issues)
  } else if (error instanceof UniqueConstraintError) {
    console.error('Email already exists:', error.constraint)
  } else if (error instanceof ForeignKeyError) {
    console.error('Referenced record not found:', error.constraint)
  } else if (error instanceof NotFoundError) {
    console.error('Record not found')
  } else if (error instanceof DatabaseError) {
    console.error('Database error:', error.code, error.detail)
  } else {
    throw error
  }
}
```

## 페이지네이션 {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset-based pagination
const page1 = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), { page: 1, limit: 20 })

// Cursor-based pagination (more efficient for large datasets)
const activeUsers = executor.selectFrom('users').selectAll()
const orderBy = [
  { column: 'created_at' as const, direction: 'desc' as const },
  { column: 'id' as const, direction: 'desc' as const }
]
const result = await paginateCursor(activeUsers, { orderBy, limit: 20 })
if (result.pagination.nextCursor) {
  const nextPage = await paginateCursor(activeUsers, {
    orderBy,
    limit: 20,
    cursor: result.pagination.nextCursor
  })
  console.log(nextPage.data)
}
```

## CQRS-lite 패턴 (리포지토리 + DAL) {#cqrs-lite-pattern-repository--dal}

앞선 PostgreSQL 예제의 executor와 리포지토리를 재사용하세요. 표시 가능한 게시글이 없는 사용자도 결과에 남도록 조인 절에 조인된 테이블의 소프트 삭제 조건을 적용하세요.

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define complex read queries with DAL
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', join =>
      join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null)
    )
    .select(({ fn }) => [
      'users.id',
      'users.name',
      fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Both the write and the read use the same transaction.
await executor.transaction().execute(async trx => {
  const user = await userRepo.withTransaction(trx).create({ email: 'test@example.com', name: 'Test' })
  const stats = await getDashboardStats(createContext(trx), user.id)
  console.log(stats)
})
```

## 다음 단계 {#next-steps}

- [핵심 개념](/ko/docs/core-concepts/overview) - 아키텍처 이해하기
- [통합 실행 계층](/ko/docs/api/executor) - @kysera/executor 알아보기
- [리포지토리 패턴](/ko/docs/core-concepts/repository-pattern) - 리포지토리 심층 가이드
- [함수형 DAL](/ko/docs/api/dal) - 타입 안전 함수형 쿼리
- [플러그인](/ko/docs/plugins/overview) - 사용 가능한 플러그인 살펴보기
- [모범 사례](/ko/docs/guides/best-practices) - 프로덕션 환경 패턴
- [API 레퍼런스](/ko/docs/api/overview) - 모든 패키지 둘러보기
- [CLI](/ko/docs/cli/overview) - 프로젝트 초기화 및 마이그레이션 실행
