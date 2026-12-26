---
title: "마이그레이션 가이드 v0.6 → v0.7"
description: "Kysera v0.6에서 v0.7로 업그레이드하기"
slug: "/ko/docs/guides/migration-v07"
locale: "ko"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# 마이그레이션 가이드: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

이 가이드는 Kysera v0.6에서 v0.7로 마이그레이션하는 방법을 다룹니다. v0.7에서는 플러그인이 Repository와 DAL 패턴 모두에서 원활하게 동작하도록 하는 핵심 아키텍처 개선인 **통합 실행 계층(Unified Execution Layer)**이 도입되었습니다.

## 개요 {#overview}

**버전 0.7**은 다음과 같은 주요 기능을 도입하는 메이저 릴리스입니다:

- **@kysera/executor** - 플러그인을 인식하는 쿼리 실행을 위한 새로운 기반 패키지
- **통합 플러그인 시스템** - 이제 플러그인이 Repository와 DAL 패턴 모두에서 동작합니다
- **MSSQL (SQL Server) 지원** - Microsoft SQL Server를 완벽하게 지원합니다
- **방언(Dialect) 인식 페이지네이션** - 각 데이터베이스 방언에 최적화된 페이지네이션을 제공합니다
- **향상된 플러그인 아키텍처** - 더 나은 성능과 유연성을 제공합니다

:::tip{title="대부분의 사용자에게는 호환성이 깨지는 변경 사항이 없습니다"}
플러그인 없이 Repository 또는 DAL을 사용하고 있다면 **코드를 수정할 필요가 없습니다**. v0.7 API는 하위 호환성을 유지합니다. 이 가이드는 새로운 플러그인 기능을 활용하고자 하는 사용자를 중심으로 설명합니다.
:::

## v0.7의 새로운 기능 {#whats-new-in-v07}

### 1. 통합 실행 계층 (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

v0.7의 가장 큰 변화는 Kysely와 데이터 접근 계층 사이에 위치하는 새로운 기반 패키지인 `@kysera/executor`의 도입입니다:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

v0.6에서는 각 패턴이 Kysely와 직접 통신했기 때문에 플러그인 동작이 Repository 내부에만 국한되었습니다. v0.7에서는 두 패턴이 하나의 executor를 공유하며, 어느 패턴에서 쿼리를 발행했는지와 무관하게 모든 쿼리에 동일한 플러그인 인터셉션이 적용됩니다.

**주요 이점:**

- **단일 플러그인 시스템** - 플러그인을 한 번만 작성하면 Repository와 DAL 모두에서 사용할 수 있습니다
- **제로 오버헤드** - 플러그인이 활성화되지 않은 경우 성능 저하가 없습니다
- **타입 안전성** - Kysely 타입이 그대로 유지되는 완전한 TypeScript 지원
- **트랜잭션 전파** - 트랜잭션 내에서도 플러그인이 자동으로 동작합니다

### 2. 플러그인 시스템 개선 {#2-plugin-system-improvements}

**v0.6 플러그인 아키텍처:**
- 쿼리 인터셉터가 Repository 패턴에서만 동작함
- DAL에서는 플러그인을 지원하지 않음
- 각 패턴마다 고유한 플러그인 로딩 메커니즘을 가짐

**v0.7 플러그인 아키텍처:**
- `createExecutor`가 통합된 플러그인 인터셉션을 제공함
- Repository와 DAL 모두 쿼리 인터셉터 플러그인을 사용할 수 있음
- Repository는 확장 플러그인(`restore()`, `softDelete()` 등)을 추가로 지원함
- 모든 패턴에서 일관된 플러그인 동작을 보장함

### 3. MSSQL (SQL Server) 지원 {#3-mssql-sql-server-support}

Microsoft SQL Server에 대한 완전한 지원이 추가되었습니다:

- `OFFSET/FETCH NEXT`를 사용한 MSSQL 전용 페이지네이션
- `TOP` 절 최적화를 적용한 커서 페이지네이션
- 정확한 방언 감지 및 SQL 생성
- 모든 페이지네이션 함수에서 선택적 `dialect: 'mssql'` 매개변수 지원

### 4. 방언(Dialect) 인식 페이지네이션 {#4-dialect-aware-pagination}

이제 페이지네이션 함수가 각 데이터베이스에 맞게 최적화됩니다:

| 데이터베이스 | 오프셋 페이지네이션 | 커서 페이지네이션 |
| ------------ | ------------------- | ----------------- |
| PostgreSQL   | `LIMIT/OFFSET`      | 표준 WHERE 절     |
| MySQL        | `LIMIT/OFFSET`      | 표준 WHERE 절     |
| SQLite       | `LIMIT/OFFSET`      | 표준 WHERE 절     |
| MSSQL        | `OFFSET/FETCH NEXT` | `TOP` 절          |

## 호환성이 깨지는 변경 사항 {#breaking-changes}

:::warning{title="호환성이 깨지는 변경 사항"}
v0.7은 대부분 하위 호환성을 유지하지만, 주의해야 할 몇 가지 호환성이 깨지는 변경 사항이 있습니다.
:::

### 1. 패키지 의존성 {#1-package-dependencies}

이제 `@kysera/executor`가 플러그인 시스템의 기반이 됩니다:

- `@kysera/repository` 및 `@kysera/dal`은 이를 **일반 의존성(regular dependency)**으로 포함하므로 함께 자동으로 설치됩니다
- 플러그인 패키지(`@kysera/soft-delete`, `@kysera/rls` 등)는 이를 **피어 의존성(peer dependency)**으로 선언합니다

**필요한 조치:** `@kysera/executor`에서 직접 임포트(예: `createExecutor`)하거나 사용 중인 패키지 관리자가 피어 의존성을 자동으로 설치하지 않는 경우에만 `@kysera/executor`를 명시적으로 추가하세요:

```bash
pnpm add @kysera/executor
```

### 2. 플러그인 아키텍처 변경 {#2-plugin-architecture-changes}

**v0.6:** 플러그인을 `createORM()` 또는 리포지토리 팩토리에 직접 전달했습니다.

**v0.7:** 먼저 `createExecutor()`를 통해 플러그인을 로드한 다음, 생성된 executor를 `createORM()`에 전달합니다.

**이전 (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**이후 (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="간소화된 API"}
사실 v0.7에서도 편의를 위해 `createORM()`은 여전히 플러그인을 직접 받을 수 있습니다! 두 방식 모두 동작합니다:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

공유 플러그인을 사용하여 Repository와 DAL 패턴을 함께 사용하는 경우에는 **방식 2**를 사용하세요.
:::

### 3. DAL 플러그인 지원 {#3-dal-plugin-support}

**v0.6:** DAL 쿼리는 **플러그인을 지원하지 않았습니다**. 모든 필터링을 수동으로 처리해야 했습니다.

**v0.7:** DAL 쿼리가 `createExecutor()`를 통해 플러그인을 지원합니다.

**이전 (v0.6) - 수동 필터링:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**이후 (v0.7) - 자동 필터링:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. MSSQL 페이지네이션의 ORDER BY 필수 요구사항 {#4-mssql-pagination-requires-order-by}

MSSQL의 `OFFSET/FETCH NEXT` 구문에는 `ORDER BY` 절이 **반드시** 필요합니다:

**이전 (v0.6) - ORDER BY 없이도 동작할 수 있음:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**이후 (v0.7) - MSSQL은 ORDER BY 필수:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="방언(Dialect) 지정하기"}
`dialect` 매개변수는 자동으로 감지되지 **않습니다**. 이를 전달하지 않으면 `paginate`와 `paginateCursor`는 표준 `LIMIT/OFFSET` SQL을 생성합니다. PostgreSQL, MySQL, SQLite는 이 매개변수 없이도 동작하지만, MSSQL에서는 반드시 `dialect: 'mssql'`을 전달해야 합니다. 런타임에 이를 판별하려면 `@kysera/core`의 `detectDialect(db)`를 사용하세요.
:::

## 마이그레이션 단계 {#migration-steps}

### 1단계: 의존성 업데이트 {#step-1-update-dependencies}

모든 Kysera 패키지를 v0.7.x로 업데이트합니다:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**v0.7의 새로운 사항:**
- 플러그인을 사용하는 경우 `@kysera/executor`가 이제 필요합니다

### 2단계: 임포트 업데이트 {#step-2-update-imports}

기본적인 사용법에서는 임포트를 변경할 필요가 없습니다. 플러그인을 사용하는 경우 `createExecutor`를 임포트할 수 있습니다:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### 3단계: Repository 패턴 업데이트 (플러그인 사용 시) {#step-3-update-repository-pattern-if-using-plugins}

플러그인과 함께 Repository 패턴을 사용하는 경우:

**이전 (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**이후 (v0.7) - 옵션 1 (하위 호환):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**이후 (v0.7) - 옵션 2 (DAL + Repository 함께 사용 시 권장):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**왜 옵션 2인가요?** Repository와 DAL 패턴을 모두 사용하는 경우, 옵션 2를 사용하면 두 패턴에서 **동일한 executor와 플러그인을 공유**할 수 있습니다.

### 4단계: DAL 패턴 업데이트 (신규 플러그인 지원) {#step-4-update-dal-pattern-new-plugin-support}

이제 DAL 패턴이 `createExecutor`를 통해 플러그인을 지원합니다:

**이전 (v0.6) - 플러그인 없음:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**이후 (v0.7) - 플러그인 사용:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**트랜잭션도 동일하게 동작합니다:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### 5단계: MSSQL용 페이지네이션 업데이트 (해당하는 경우) {#step-5-update-pagination-for-mssql-if-applicable}

MSSQL을 사용하는 경우, 모든 오프셋 페이지네이션 쿼리에 `ORDER BY` 절이 포함되어 있는지 확인하세요:

**이전 (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**이후 (v0.7) - MSSQL은 ORDER BY 필수:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**커서 페이지네이션 (MSSQL 최적화):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### 6단계: 테스트 업데이트 {#step-6-update-tests}

플러그인과 함께 테스트하는 경우 테스트 설정을 업데이트하세요:

**이전 (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**이후 (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="리소스 정리"}
플러그인 리소스(커넥션, 타이머 등)를 정리하기 위해 테스트나 애플리케이션 종료 시 항상 `destroyExecutor(executor)`를 호출하세요. `executor.destroy()`는 기반 Kysely 인스턴스만 종료하며, 플러그인의 `onDestroy` 훅을 실행하지 **않습니다**.
:::

## v0.7의 신규 기능 {#new-features-in-v07}

### 1. CQRS-lite 패턴 (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

이제 동일한 애플리케이션에서 **공유 플러그인**을 사용하여 Repository와 DAL 패턴을 함께 사용할 수 있습니다:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**이점:**
- 쓰기 작업에는 Repository 사용 (`softDelete()`, `restore()` 같은 확장 메서드 활용)
- 복잡한 읽기 작업에는 DAL 사용 (더 나은 타입 추론, 더 낮은 오버헤드)
- 두 패턴 간 플러그인 공유
- 두 패턴을 아우르는 단일 트랜잭션 지원

### 2. Executor 설정 {#2-executor-configuration}

런타임에 플러그인 동작을 설정할 수 있습니다:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. 플러그인 생명주기 훅 {#3-plugin-lifecycle-hooks}

이제 플러그인이 `onInit` 및 `onDestroy` 생명주기 훅을 지원합니다:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. 플러그인 유효성 검증 {#4-plugin-validation}

자동 플러그인 유효성 검증을 통해 충돌 및 누락된 의존성을 감지합니다:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**유효성 검증 항목:**
- 중복된 플러그인 이름
- 누락된 의존성
- 충돌하는 플러그인
- 순환 의존성

### 5. 원시 데이터베이스 접근 {#5-raw-database-access}

필요한 경우 플러그인 인터셉터를 우회할 수 있습니다:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**사용 사례:**
- 전체 데이터베이스 접근이 필요한 관리자 작업
- 플러그인 내부 쿼리 (이중 필터링 방지)
- 성능이 중요한 쿼리

### 6. 다중 데이터베이스 테스트 {#6-multi-database-testing}

현재 Kysera 체크아웃을 기준으로 마이그레이션을 검증할 때는 일회성 서비스에서 다중 데이터베이스 테스트 스위트를 실행하세요. 루트 명령은 `xec test-docker`에 위임되며, Docker Compose가 PostgreSQL과 MySQL을 제공합니다.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

CI에서 이미 전용 테스트 서비스를 프로비저닝하는 경우 호스트와 포트를 설정하고, 준비 상태를 기다린 뒤 스위트를 직접 실행하세요.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## 지원 중단 안내 (Deprecation) {#deprecation-notices}

### 1. 플러그인과 함께 Kysely 인스턴스 직접 전달 (단계적 지원 중단) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**지원 중단 대상:**
플러그인을 사용할 때 Repository 또는 DAL에 원시 Kysely 인스턴스를 직접 전달하는 방식입니다.

**현재 동작 (v0.7):**
여전히 동작하지만, DAL에서는 플러그인이 쿼리를 인터셉트하지 않습니다.

**권장 방식:**
플러그인 지원을 위해 `createExecutor()`를 사용하세요:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**일정:**
- v0.7: 단계적 지원 중단 (문서 내 경고)
- v0.8: 콘솔에 지원 중단 경고 출력
- v1.0: 플러그인 사용 시 executor 필수화 가능

### 2. @kysera/dialects의 헬퍼 함수 (단계적 지원 중단) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**지원 중단 대상:**
`tableExists(db, table, dialect)`와 같은 헬퍼 함수입니다.

**권장 방식:**
어댑터 패턴을 사용하세요:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**일정:**
- v0.7: 단계적 지원 중단 (문서 내 권장 안내)
- 향후 버전: 어댑터 패턴으로 대체되어 제거될 수 있음

## 문제 해결 {#troubleshooting}

### 문제: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**원인:** 피어 의존성이 누락되었습니다.

**해결 방법:** `@kysera/executor`를 설치하세요:

```bash
pnpm add @kysera/executor
```

### 문제: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**원인:** MSSQL의 `OFFSET/FETCH NEXT` 구문에는 ORDER BY 절이 필요합니다.

**해결 방법:** 쿼리에 `.orderBy()`를 추가하세요:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### 문제: DAL 쿼리에 플러그인이 적용되지 않음 {#issue-plugins-not-applying-in-dal-queries}

**원인:** executor 대신 원시 Kysely 인스턴스를 전달했습니다.

**해결 방법:** executor를 생성하여 DAL 쿼리에 전달하세요:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### 문제: 테스트에서 메모리 누수 발생 {#issue-memory-leak-in-tests}

**원인:** 테스트 후 executor를 정리하지 않았습니다.

**해결 방법:** 정리 단계에서 `destroyExecutor(executor)`를 호출하세요:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### 문제: 업그레이드 후 타입 오류 발생 {#issue-type-errors-after-upgrade}

**원인:** 오래된 타입 정의가 캐시되어 있습니다.

**해결 방법:** 캐시를 삭제하고 다시 빌드하세요:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## 성능 고려 사항 {#performance-considerations}

### 플러그인이 없을 때의 제로 오버헤드 {#zero-overhead-when-no-plugins}

등록된 플러그인이 없거나 플러그인이 인터셉터를 사용하지 않는 경우, executor에는 **오버헤드가 전혀 없습니다**:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### 플러그인 인터셉트 오버헤드 {#plugin-interception-overhead}

벤치마크 결과(일반 Kysely 대비):

| 시나리오                 | 오버헤드 |
| ------------------------ | -------- |
| 일반 Kysely              | 1.0x     |
| 플러그인 없는 Executor   | ~1.0x    |
| 플러그인 1개 사용 Executor | ~1.1x    |
| 플러그인 3개 사용 Executor | ~1.2x    |
| 플러그인 5개 사용 Executor | ~1.3x    |

**최적화:** 전역으로 적용하지 말고 필요한 곳에만 특정 플러그인을 사용하세요.

### 트랜잭션 성능 {#transaction-performance}

트랜잭션은 최소한의 오버헤드로 플러그인을 상속합니다:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## 테스트 업데이트 {#testing-updates}

### 다중 데이터베이스 테스트 {#multi-database-testing}

현재 Kysera 체크아웃에서 PostgreSQL 및 MySQL과 함께 실험적 SQL Server를 포함하려면
동일한 [Docker 설정](/ko/docs/guides/multi-database#docker-setup)에 `--mssql` 옵션을 사용하세요.
시작, 테스트 실행 및 정리는 Xec가 담당합니다.

```bash
pnpm test:docker --mssql
```

### 테스트 유틸리티 {#test-utilities}

v0.7의 새로운 테스트 유틸리티:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## 다음 단계 {#next-steps}

v0.7로 마이그레이션한 후:

1. **Executor 문서 읽기:** [API 레퍼런스](/ko/docs/api/executor)
2. **플러그인 기능 살펴보기:** [플러그인 개요](/ko/docs/plugins/overview)
3. **모범 사례 검토:** [모범 사례 가이드](/ko/docs/guides/best-practices)
4. **CQRS-lite 패턴 시도해 보기:** [Repository vs DAL 가이드](/ko/docs/guides/dal-vs-repository)
5. **MSSQL 지원 확인:** [Dialects API](/ko/docs/api/dialects)

## 도움 받기 {#getting-help}

마이그레이션 중 문제가 발생하면:

- **문서:** [API 레퍼런스](/ko/docs/api/overview)를 확인하세요
- **GitHub Issues:** [버그 제보 또는 질문하기](https://github.com/kysera-dev/kysera/issues)

## 관련 문서 {#see-also}

- [Executor API](/ko/docs/api/executor) - 전체 executor 레퍼런스
- [Repository API](/ko/docs/api/repository) - Repository 패턴 레퍼런스
- [DAL API](/ko/docs/api/dal) - 함수형 DAL 레퍼런스
- [모범 사례](/ko/docs/guides/best-practices) - 프로덕션 패턴
- [Repository vs DAL](/ko/docs/guides/dal-vs-repository) - 패턴 비교
- [페이지네이션 가이드](/ko/docs/guides/pagination) - MSSQL 페이지네이션 지원
- [Dialects API](/ko/docs/api/dialects) - 다중 데이터베이스 지원
