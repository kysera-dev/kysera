---
title: "개요"
description: "Kysera의 핵심 개념과 아키텍처"
slug: "/ko/docs/core-concepts/overview"
locale: "ko"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# 핵심 개념 개요 {#core-concepts-overview}


Kysera는 완전한 타입 안전성과 프로덕션 수준의 완성도를 유지하면서도 필요한 기능만 선택해 사용할 수 있도록 계층형 아키텍처로 설계된 **타입 안전한 데이터 접근 툴킷**입니다.

:::info{title="Kysera가 아닌 것"}
Kysera는 **전통적인 ORM이 아닙니다**. 다음 기능을 제공하지 않습니다:

- 엔티티 매핑 또는 Active Record 패턴
- Unit of Work 또는 Identity Map
- 지연 로딩(Lazy loading) 또는 자동 관계 로딩
- 숨겨진 상태 관리 또는 변경 추적(Change tracking)

대신 Kysera는 Kysely의 쿼리 빌더 위에 경량 패턴(Repository, DAL)과 플러그인을 제공합니다.
:::

## 계층형 아키텍처 {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

각 레이어는 패키지 의존성이 아니라 도입 수준을 의미합니다. 각 레이어는 선택 사항이며, 인프라 패키지들은 스택 내부에 포함되지 않고 그 옆에 나란히 위치합니다(다른 어떤 패키지도 이들에 의존하지 않습니다). 실제 의존성 그래프는 [아키텍처](/ko/docs/core-concepts/architecture)를 참고하세요.

### 레이어 0: Kysely 기반 {#layer-0-kysely-foundation}

Kysera 래퍼 없이 Kysely를 직접 사용할 수 있습니다:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### 레이어 1: 코어 유틸리티 {#layer-1-core-utilities}

최소한의 코어 패키지(~8KB)가 필수 유틸리티를 제공합니다:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### 레이어 2: 기반 레이어 - 통합 실행 {#layer-2-foundation-layer---unified-execution}

`@kysera/executor` 패키지는 Kysera 플러그인 시스템의 **기반(foundation)** 으로, Kysely를 감싸는 플러그인 인식 래퍼를 제공합니다:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**주요 기능:**

- **쿼리 가로채기(Query Interception)** - 플러그인이 실행 전에 쿼리를 수정할 수 있습니다
- **제로 오버헤드** - 인터셉터 플러그인이 등록되지 않은 경우 성능 저하가 없습니다
- **타입 안전성** - Kysely 타입을 그대로 보존하는 완전한 TypeScript 지원
- **트랜잭션 전파** - 트랜잭션 내부에서도 플러그인이 자동으로 동작합니다
- **플러그인 검증** - 충돌, 누락된 의존성, 순환 의존성을 감지합니다

**`@kysera/executor`가 기반인 이유:**

- **통합 플러그인 시스템 지원** - Repository 패턴과 DAL 패턴 모두에서 동일한 플러그인이 동작합니다
- **쿼리 가로채기** - 코드 변경 없이 자동 필터링(소프트 삭제, RLS)을 적용합니다
- **최소 의존성** - `@kysera/dal`과 `@kysera/repository` 모두가 의존하는 집중된 패키지입니다
- **트랜잭션 전파** - 중첩 트랜잭션에서도 플러그인이 자동으로 동작합니다

### 레이어 1.5: 인프라 (선택적) {#layer-15-infrastructure-opt-in}

별도 패키지에서 프로덕션용 유틸리티를 추가할 수 있습니다:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### 레이어 3: 데이터 접근 {#layer-3-data-access}

원하는 데이터 접근 스타일을 선택하세요:

**Repository 패턴** - 유효성 검사와 **완전한 플러그인 지원**을 갖춘 구조화된 CRUD:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**함수형 DAL** - `KyseraExecutor`를 통한 **쿼리 인터셉터 지원**을 갖춘 타입 추론 쿼리:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Repository와 DAL 중 선택하기"}
이제 두 패턴 모두 `@kysera/executor`를 통해 쿼리 인터셉터 플러그인을 지원합니다:

- **Repository**: 쿼리 인터셉터 + 확장 메서드 (예: `repo.softDelete()`)
- **KyseraExecutor를 사용한 DAL**: 쿼리 인터셉터만 지원 (자동 필터링)
- **KyseraExecutor 없는 DAL**: 플러그인 미지원 (모두 수동 처리)

확장 메서드와 유효성 검사가 필요할 때는 **Repository**를 사용하세요.
리포지토리 오버헤드 없이 플러그인 필터링만 필요할 때는 **KyseraExecutor를 사용한 DAL**을 사용하세요.
자세한 비교는 [Repository vs DAL 가이드](/ko/docs/guides/dal-vs-repository)를 참고하세요.
:::

### 레이어 4: 플러그인 {#layer-4-plugins}

플러그인으로 리포지토리 기능을 확장할 수 있습니다:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## 핵심 개념 {#key-concepts}

### 통합 실행 레이어 {#unified-execution-layer}

`@kysera/executor` 패키지는 Kysely를 감싸는 플러그인 인식 래퍼인 `KyseraExecutor`를 제공합니다:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

이를 통해 다음이 가능해집니다:

1. **플러그인 가로채기** - 실행 전에 쿼리 수정
2. **트랜잭션 전파** - 트랜잭션 내에서 플러그인 자동 동작
3. **통합 플러그인 시스템** - Repository와 DAL 패턴에서 동일한 플러그인 사용

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**플러그인 유형:**

- **쿼리 인터셉터** (`interceptQuery`) - Repository와 DAL 모두에서 동작
- **리포지토리 확장** (`extendRepository`) - Repository에서만 동작

### Executor 패턴 (레거시) {#executor-pattern-legacy}

`Executor` 타입을 사용하면 팩토리가 Kysely와 Transaction 모두에서 동작할 수 있습니다:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

이 패턴은 이제 플러그인 지원으로 확장된 `KyseraExecutor`로 강화되었습니다:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### 스마트 유효성 검사 {#smart-validation}

Kysera는 최적의 성능을 위해 스마트 유효성 검사 전략을 사용합니다:

- **입력 유효성 검사**: 항상 활성화 (사용자 데이터 검증)
- **출력 유효성 검사**: 설정 가능 (개발 환경 vs 프로덕션 환경)

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### 타입 매핑 {#type-mapping}

Kysera는 3계층 타입 시스템을 통해 완전한 타입 안전성을 유지합니다:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## 다음 단계 {#whats-next}

- [아키텍처](/ko/docs/core-concepts/architecture) - 아키텍처 심층 분석
- [Repository 패턴](/ko/docs/core-concepts/repository-pattern) - 리포지토리 알아보기
- [Repository vs DAL](/ko/docs/guides/dal-vs-repository) - 적합한 데이터 접근 패턴 선택하기
- [트랜잭션](/ko/docs/core-concepts/transactions) - 트랜잭션 처리
- [유효성 검사](/ko/docs/core-concepts/validation) - 유효성 검사 전략
- [오류 처리](/ko/docs/core-concepts/error-handling) - 오류 타입 및 파싱
