---
title: "API 개요"
description: "모든 Kysera 패키지에 대한 API 레퍼런스 개요"
slug: "/ko/docs/api/overview"
locale: "ko"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# API 레퍼런스 {#api-reference}

모든 Kysera 패키지에 대한 전체 API 문서입니다.

:::info{title="Kysera란 무엇인가요?"}
Kysera는 전통적인 ORM이 아니라 Kysely 기반의 **타입 안전 데이터 액세스 툴킷**입니다. Kysely의 가벼운 철학과 완전한 SQL 제어권을 유지하면서도, 조합 가능한 패턴(Repository, DAL)과 일반적인 데이터베이스 기능을 위한 플러그인을 제공합니다.
:::

:::tip{title="통합 실행 레이어(Unified Execution Layer)"}
Kysera는 이제 `@kysera/executor` 기반의 **통합 실행 레이어(Unified Execution Layer)**를 제공합니다. 이 기반 패키지를 통해 플러그인이 쿼리 인터셉션(query interception)을 거쳐 Repository 및 DAL 패턴 모두에서 원활하게 동작할 수 있습니다. [아키텍처 자세히 보기](#architecture-overview).
:::

## 아키텍처 개요 {#architecture-overview}

Kysera는 `@kysera/executor`를 기반으로 하는 계층형 아키텍처를 따릅니다:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**핵심 개념:**

- **@kysera/executor**는 플러그인 인터셉션 기능으로 Kysely 인스턴스를 감쌉니다
- **쿼리 인터셉터**(예: 소프트 삭제 필터, RLS 정책)는 Repository 및 DAL 코드 모두에서 executor를 통해 지원되는 빌더 호출에 적용됩니다. [인터셉션 제한 사항](/ko/docs/api/executor#limitations)을 참고하세요.
- **Repository 확장**은 `repo.softDelete()` 및 `repo.restore()` 같은 메서드를 제공하며, 타임스탬프와 감사 로깅을 위해 Repository 쓰기 작업을 감쌉니다.

## 패키지 색인 {#package-index}

### 코어 패키지 {#core-packages}

| 패키지 | 설명 | 번들 크기 |
| ------------------------------------------ | -------------------------------------------------- | ----------- |
| [@kysera/core](/ko/docs/api/core) | 코어 유틸리티 - 에러, 페이지네이션, 로거, 타입 | ~8 KB |
| [@kysera/executor](/ko/docs/api/executor) | **기반 패키지**: 통합 플러그인 실행 레이어 | ~8 KB |
| [@kysera/repository](/ko/docs/api/repository) | 유효성 검사가 포함된 Repository 패턴 | ~22 KB |
| [@kysera/dal](/ko/docs/api/dal) | 함수형 데이터 액세스 레이어(DAL) | ~4 KB |

### 인프라 패키지 {#infrastructure-packages}

| 패키지 | 설명 | 번들 크기 |
| ------------------------------------------ | ------------------------------------------------------ | ----------- |
| [@kysera/infra](/ko/docs/api/infra) | 헬스 체크, 재시도, 서킷 브레이커, 우아한 종료 | ~12 KB |
| [@kysera/dialects](/ko/docs/api/dialects) | 방언(Dialect)별 유틸리티 - PostgreSQL, MySQL, SQLite, MSSQL | ~22 KB |
| [@kysera/debug](/ko/docs/api/debug) | 쿼리 로깅, 프로파일링, SQL 포맷팅 | ~5 KB |
| [@kysera/testing](/ko/docs/api/testing) | 테스트 유틸리티 및 팩토리 | ~6 KB |
| [@kysera/migrations](/ko/docs/api/migrations) | 데이터베이스 마이그레이션 시스템 | ~12 KB |

### 플러그인 패키지 {#plugin-packages}

| 패키지 | 설명 | 번들 크기 |
| -------------------------------------------- | ------------------------------------ | ----------- |
| [@kysera/soft-delete](/ko/docs/api/soft-delete) | 소프트 삭제 기능 | ~4 KB |
| [@kysera/timestamps](/ko/docs/api/timestamps) | 자동 타임스탬프 관리 | ~4 KB |
| [@kysera/audit](/ko/docs/api/audit) | 포괄적인 감사 로깅 | ~12 KB |
| [@kysera/rls](/ko/docs/api/rls) | 멀티 테넌시를 위한 행 수준 보안(RLS) | ~53 KB |

## @kysera/core {#kyseracore}

에러 처리, 페이지네이션, 로깅을 포함한 코어 유틸리티입니다.

| 모듈 | 설명 |
| --------------------------------------- | ------------------------------ |
| [Errors](/ko/docs/api/core/errors) | 다중 데이터베이스 에러 파싱 |
| [Pagination](/ko/docs/api/core/pagination) | 오프셋 및 커서 페이지네이션 |
| [Logger](/ko/docs/api/core/logger) | 설정 가능한 로깅 인터페이스 |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## 패키지 의존성 {#package-dependencies}

의존성 계층 구조를 이해하면 적절한 패키지를 선택하는 데 도움이 됩니다. 실선 화살표는 런타임 의존성이고, 점선 화살표는 peer 의존성 또는 타입 전용 import를 나타냅니다:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

네 가지 플러그인 패키지는 모두 런타임에 `@kysera/core`에 의존하며 `Plugin` 인터페이스를 위해 `@kysera/executor`를 필수 peer 의존성으로 선언합니다. `@kysera/audit`, `@kysera/rls`, `@kysera/timestamps`는 Repository 확장을 위해 `@kysera/repository`도 peer 의존성으로 선언합니다. 인프라 계층에서는 모든 패키지가 `@kysera/core`에 의존하며, `@kysera/testing`은 추가로 `@kysera/executor`와 `better-sqlite3`를 peer 의존성으로 선언합니다.

:::note
`@kysera/core`는 npm `dependencies`에 `@kysera/executor`를 나열하고 있지만, 실제로는 타입만 import하므로 코어 번들에는 executor 런타임 코드가 포함되지 않습니다.
:::

**플러그인 기능 지원:**

| 플러그인 기능 | Repository 지원 여부 | DAL 지원 여부 |
| ------------------------------------------ | --------------------- | --------------------- |
| 쿼리 인터셉터(`interceptQuery`) | ✅ 지원 | ✅ 지원 (executor 경유) |
| Repository 확장(`extendRepository`) | ✅ 지원 | ❌ 미지원 |

**예시:**

- `@kysera/soft-delete`: 자동 필터링은 양쪽 모두에서 동작하며, `repo.softDelete()` 메서드는 Repository에서만 동작
- `@kysera/rls`: RLS 정책은 양쪽 모두에서 동작하며, 검증 메서드는 Repository에서만 동작
- `@kysera/timestamps`: Repository 전용 (쿼리 인터셉션 불필요)
- `@kysera/audit`: Repository 전용 (쿼리 인터셉션 불필요)

## @kysera/executor {#kyseraexecutor}

**기반 패키지** - 플러그인이 Repository 및 DAL 패턴 모두에서 동작할 수 있게 하는 통합 플러그인 실행 레이어입니다. [전체 문서 보기 →](/ko/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**핵심 개념:** 플러그인 인터셉션으로 Kysely 인스턴스를 감싸, 완전한 타입 안전성을 유지하면서 실행 전에 쿼리를 자동으로 수정(필터링, 정책 적용)할 수 있습니다.

**주요 기능:**

- 인터셉터 플러그인이 등록되지 않은 경우 오버헤드 제로
- 자동 플러그인 검증 (충돌, 의존성, 순환 의존성)
- 트랜잭션 전파 - 트랜잭션 내에서도 플러그인 자동 동작
- 플러그인 우선순위 및 의존성 해결
- 필요한 경우 인터셉터를 우회하기 위한 `getRawDb()` 제공

**빠른 예제:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

완전한 플러그인 지원을 갖춘 타입 안전 Repository 패턴 구현입니다. [전체 문서 보기 →](/ko/docs/api/repository)

| 모듈 | 설명 |
| --------------------------------------------- | ---------------------------- |
| [Factory](/ko/docs/api/repository/factory) | Repository 팩토리 함수 |
| [Validation](/ko/docs/api/repository/validation) | 유효성 검사 유틸리티 |
| [Types](/ko/docs/api/repository/types) | 타입 정의 |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**플러그인 통합:** 내부적으로 `@kysera/executor`를 사용하여 쿼리 인터셉터(`interceptQuery`)와 Repository 확장(`extendRepository`)을 모두 지원합니다.

## @kysera/dal {#kyseradal}

`KyseraExecutor`를 통해 쿼리 인터셉터를 지원하는, 조합 가능한 쿼리용 함수형 데이터 액세스 레이어(DAL)입니다. [전체 문서 보기 →](/ko/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**플러그인 통합:** `@kysera/executor`와 함께 동작하여 쿼리 인터셉터 플러그인(소프트 삭제, RLS 등)을 지원합니다. Repository 확장 플러그인은 DAL에서 사용할 수 없습니다.

## @kysera/dialects {#kyseradialects}

PostgreSQL, MySQL, SQLite, MSSQL용 방언(Dialect)별 유틸리티입니다. [전체 문서 보기 →](/ko/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**핵심 개념:** 방언별 연산을 위한 통합 어댑터 인터페이스를 제공하여 PostgreSQL, MySQL, SQLite, MSSQL 전반에서 동작하는 이식 가능한 코드를 작성할 수 있게 합니다.

**주요 기능:**

- 지원되는 모든 방언에 대한 통합 어댑터 인터페이스
- 연결 URL 파싱 및 생성
- 데이터베이스 인트로스펙션 (tableExists, getTableColumns, getTables)
- 에러 감지 (unique, foreign key, not-null 제약 조건)
- 방언별 SQL 헬퍼 (escapeIdentifier, getCurrentTimestamp, formatDate)
- 테스트 유틸리티 (truncateAllTables, getDatabaseSize)

**빠른 예제:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

프로덕션 애플리케이션을 위한 인프라 유틸리티입니다.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

디버깅 및 프로파일링 유틸리티입니다.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Kysera 애플리케이션을 위한 테스트 유틸리티입니다.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

데이터베이스 마이그레이션 시스템입니다.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## 플러그인 패키지 {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

레코드를 실제로 제거하지 않고 삭제 상태로 표시합니다.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

자동 타임스탬프 관리 기능입니다.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

포괄적인 감사 로깅 기능입니다.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

멀티 테넌트 애플리케이션을 위한 행 수준 보안(Row-Level Security) 기능입니다.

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
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## 빠른 참조 {#quick-reference}

### Repository 생성하기 {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

원시 Zod 스키마는 `schemas`가 기대하는 `ValidationSchema` 인터페이스를 만족하지 않으므로 `zodAdapter()`로 감싸야 합니다(다른 검증기의 경우 `valibotAdapter()` 또는 `typeboxAdapter()` 사용).

### 플러그인 사용하기 (통합 접근 방식) {#using-plugins-unified-approach}

통합 실행 레이어(Unified Execution Layer)를 사용하면 Repository와 DAL 모두에서 동작하는 플러그인이 포함된 executor를 생성할 수 있습니다:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**핵심 포인트:**

- **쿼리 인터셉터 플러그인** (soft-delete, RLS) → executor에 추가
- **Repository 확장 플러그인** (timestamps, audit) → `createORM`(플러그인 컨테이너)에 추가
- 두 패턴이 동일한 쿼리 인터셉터를 공유하여 일관된 동작을 보장
- `createORM`은 전통적인 ORM이 아니라 플러그인 컨테이너/Repository 관리자입니다

### 에러 처리 {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### 헬스 체크 {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### 페이지네이션 {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### 플러그인과 함께 트랜잭션 사용하기 {#transactions-with-plugins}

모든 쓰기 작업에는 트랜잭션 핸들을 사용하고, 모든 DAL 읽기 작업에는 콜백 컨텍스트를 사용하세요.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## 버전 호환성 {#version-compatibility}

| 패키지 | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| 전체 13개 라이브러리 | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` 런타임 의존성 | `>=22.18.0` | `>=1.0` |

워크스페이스는 Kysely 0.29.10을 사용합니다. Zod `^4.3.6`은 `@kysera/migrations`에서 필수이며 `@kysera/repository`에서는 선택 사항입니다. 드라이버 및 런타임 테스트 매트릭스는 [Node.js, Bun, and Deno](/ko/docs/guides/runtimes)를 참고하세요.
## 데이터베이스 지원 {#database-support}

이 표는 데이터베이스 기능을 요약합니다. 개별 헬퍼마다 지원 여부가 다릅니다. 특히 [리포지토리 upsert 헬퍼](/ko/docs/api/repository#upsert-helpers)에는 명시적인 `ON CONFLICT` 대상이 필요하며, 리포지토리는 `RETURNING`을 SQL Server `OUTPUT`으로 변환하지 않습니다.

| 기능 | PostgreSQL | MySQL | SQLite | MSSQL |
| --- | --- | --- | --- | --- |
| RETURNING 절 | 네이티브 | 에뮬레이션 | 네이티브 | OUTPUT |
| JSONB 컬럼 | 네이티브 | JSON 타입 | TEXT | NVARCHAR |
| 부분 인덱스 | 지원 | 제한적 | 지원 | 필터링됨 |
| 행 수준 보안 | 네이티브 + 앱 | 앱 수준 | 앱 수준 | 앱 수준 |
| 불리언 타입 | true/false | 1/0 | 1/0 | BIT (1/0) |
| 페이지네이션 | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH |
