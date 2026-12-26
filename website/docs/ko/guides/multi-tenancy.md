---
title: "RLS를 활용한 멀티 테넌시"
description: "RLS 플러그인을 통한 테넌트 격리, 테넌트별 스키마 스코핑 및 네이티브 PostgreSQL RLS"
slug: "/ko/docs/guides/multi-tenancy"
locale: "ko"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# RLS를 활용한 멀티 테넌시 {#multi-tenancy-with-rls}

이 가이드는 Kysera로 멀티 테넌트 애플리케이션을 구축하는 전 과정을 다룹니다. 격리 아키텍처 선택, `@kysera/rls`를 통한 행(row) 기반 격리 적용, `@kysera/executor`를 이용한 스키마 단위 스코핑, 그리고 선택적으로 네이티브 PostgreSQL RLS 정책을 생성하는 방법까지 살펴봅니다.

## 아키텍처 선택하기 {#choosing-an-architecture}

**행 기반 격리(Row-based isolation)** — 모든 테넌트가 동일한 테이블을 공유하며, 테넌트가 소유한 모든 행에는 `tenant_id` 컬럼이 포함됩니다. [RLS 플러그인](/ko/docs/plugins/rls)이 쿼리에 `WHERE tenant_id = ...` 조건을 자동으로 주입합니다. 하나의 스키마, 하나의 마이그레이션 경로, 하나의 커넥션 풀만 사용하므로, 소규모 테넌트가 많은 SaaS에 적합한 기본 선택입니다.

**테넌트별 스키마(Schema-per-tenant)** — 각 테넌트가 동일한 테이블 구조를 가진 별도의 PostgreSQL 스키마를 사용하며, 쿼리는 `executor.withSchema('tenant_x')`로 스코핑됩니다. 물리적 분리가 더 강력하고 테넌트별 내보내기/삭제가 간편하지만, 테넌트마다 마이그레이션을 개별 실행해야 하는 비용이 따릅니다. 테넌트 수가 적고 규모가 크거나 격리 요구사항상 별도의 네임스페이스가 필요한 경우에 적합합니다.

두 방식은 함께 조합할 수도 있습니다. 소수의 공유 스키마 내부에서 행 기반 격리를 운영하는 것도 가능합니다.

## 행 기반 격리 전체 구성 {#row-based-isolation-end-to-end}

아래 예제에서는 다음 스키마를 사용합니다:

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. 정책 정의 {#1-define-policies}

`defineRLSSchema`는 정책을 검증하고 테이블별 정책 맵을 반환합니다. 정책은 다음 빌더 함수로 생성합니다:

- `filter(operation, condition, options?)` — WHERE 조건을 추가합니다. `operation`은 `'read'` 또는 `'all'`이며, `condition`은 **반드시 동기 함수**여야 하고 컬럼/값 쌍으로 이루어진 객체를 반환해야 합니다.
- `allow(operation | operations[], condition, options?)` — 조건이 true일 때 접근을 허용합니다(update/delete의 경우 대상 행을 기준으로 평가됩니다).
- `deny(operation, condition?, options?)` — 조건이 true일 때 접근을 차단합니다. allow보다 먼저 실행되며(기본 우선순위 100), 조건이 없으면 항상 거부합니다.
- `validate('create' | 'update' | 'all', condition, options?)` — 실행 전에 변경 데이터를 검증합니다.

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

Repository의 변경 작업은 기본적으로 `defaultDeny: true`로 동작합니다. validator가 쓰기 작업을 거부할 수 있지만, 여전히 일치하는 `allow` 정책이 필요합니다. `tenantId`가 없다고 해서 테넌트 조건이 제거되어서는 안 됩니다. 위의 빈 배열은 어떤 행과도 일치하지 않습니다.

### 2. Executor 생성 {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

유용한 `rlsPlugin` 옵션(`schema` 외에는 모두 선택 사항): 플러그인이 적용될 테이블 범위를 지정하는 `tables` / `excludeTables`, **모든** 테이블에서 RLS를 건너뛰는 역할을 지정하는 `bypassRoles`, 모든 정책 결정을 로깅하는 `auditDecisions: true`, `onViolation` 콜백, 그리고 변경 가드가 행을 조회할 때 사용하는 `primaryKeyColumn`(기본값 `'id'`) 등이 있습니다.

### 3. 요청 스코프 컨텍스트 설정 {#3-establish-request-scoped-context}

플러그인은 `AsyncLocalStorage` 기반 컨텍스트에서 테넌트 식별 정보를 읽어옵니다. 각 요청을 `rlsContext.run` 또는 `rlsContext.runAsync`로 감싸면, 핸들러 내부의 모든 쿼리(Repository, DAL, 또는 executor 직접 호출)가 테넌트 ID를 일일이 전달하지 않아도 자동으로 필터링됩니다:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext`는 `userId`가 존재하고 `roles`가 배열인지 검증합니다. 인증 객체에는 `organizationIds`, `permissions`, `attributes`, `isSystem`도 전달할 수 있습니다.

### 4. 적용 범위 요약 (0.9) {#4-what-is-enforced-where-09}

v0.9부터 필터 정책은 **SELECT뿐만 아니라 UPDATE 및 DELETE에서도 SQL 수준으로 적용**됩니다. 동일한 조건절이 구문의 WHERE 절에 추가되므로, 어떤 경로(Repository, DAL, raw executor)로 변경을 실행하더라도 호출자의 필터 범위를 벗어나는 행을 건드릴 수 없습니다.

INSERT에는 범위를 좁힐 WHERE 절이 없으므로, 값 수준의 검사(`validate` 및 `allow` 정책)는 Repository 메서드 래퍼(`createORM`으로 생성된 Repository의 `create` / `update` / `delete`)에서 실행됩니다. DAL이나 executor를 통해 직접 삽입하는 경우, 값 수준 검증을 유지하려면 생성 작업을 Repository를 통해 라우팅하거나 [네이티브 PostgreSQL RLS](#native-postgresql-rls)로 보완하세요.

플러그인으로 확장된 Repository에는 두 가지 헬퍼 메서드도 추가됩니다:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. 시스템 작업 {#5-system-jobs}

두 가지 서로 다른 경우입니다:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true`는 모든 정책을 우회합니다. raw 커넥션으로 우회하는 방식과 달리 컨텍스트에 바인딩되며 감사 로그에도 기록됩니다.

### 6. 데이터베이스 없이 정책 테스트하기 {#6-test-policies-without-a-database}

테스트 유틸리티는 `@kysera/rls`의 메인 엔트리 포인트에서 내보내집니다:

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester`는 `testPolicy(table, policyName, context)`, `listPolicies(table)`, `getTables()` 메서드도 제공합니다.

## 테넌트별 스키마 {#schema-per-tenant}

스키마 기반 격리를 위해서는 `withSchema`로 쿼리를 스코핑하세요. 반환된 인스턴스는 모든 플러그인 인터셉션을 그대로 유지합니다. 또한 `@kysera/executor`의 내장 `schemaPlugin`을 사용하면 스키마 검증과 기본값 설정을 중앙에서 처리할 수 있습니다:

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

참고:

- `schemaPlugin`은 CONTEXT 계층(우선순위 1100, 보안 플러그인보다 먼저)에서 실행되며, 동적 라우팅을 위한 `resolveSchema(context)` 함수와 초기화 시 검사되는 비동기 `validateSchema` 훅도 지원합니다. 다른 플러그인은 `getResolvedSchema(context)`로 결정된 스키마를 읽을 수 있습니다.
- `withSchema` 프록시는 executor별로 최대 **100개 스키마** 제한의 LRU 캐시에 저장되며, 한도를 초과하면 가장 오래 사용되지 않은 프록시가 필요 시 다시 생성됩니다. 따라서 요청마다 `withSchema`를 호출해도 비용이 거의 들지 않습니다.
- 마이그레이션은 테넌트 스키마마다 한 번씩 실행해야 하므로, 배포 파이프라인에 이를 반영해야 합니다.

## 네이티브 PostgreSQL RLS {#native-postgresql-rls}

PostgreSQL에서 심층 방어(defense in depth)를 구현하려면 데이터베이스 자체에 정책을 적용하여 애플리케이션을 우회하는 연결(psql, BI 도구 등)도 제한할 수 있습니다. `@kysera/rls/native` 서브패스는 동일한 스키마 객체로부터 DDL을 생성합니다.

네이티브 DDL 생성은 `using` / `withCheck`에 raw SQL을 포함한 `allow` / `deny` 정책만 다룹니다. 해당 필드는 일반 정책 객체 리터럴에 존재하며(빌더 함수는 이를 설정하지 않음), `filter` 및 `validate` 정책은 ORM 전용이므로 건너뜁니다:

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

런타임에는 애플리케이션 컨텍스트를 PostgreSQL 세션 설정에 미러링합니다. `syncContextToPostgres`는 **트랜잭션 스코프**로 동작하는 `set_config(..., true)`를 사용하므로, 보호된 쿼리를 실행하는 트랜잭션 내부에서 호출하세요. PostgreSQL은 커밋 또는 롤백 시 이 로컬 설정을 초기화합니다.

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## 주의사항 {#pitfalls}

:::warning

- **테넌트 요청을 처리하는 코드에서 절대 `getRawDb`를 사용하지 마세요.** `getRawDb`는 래핑되지 않은 Kysely 인스턴스를 반환하므로 RLS를 포함한 *모든* 플러그인을 우회합니다. 이 메서드는 플러그인 내부 구현용입니다. 특정 플러그인의 동작만 예외 처리해야 할 때(예: 소프트 삭제된 행 포함)는 `withPluginMetadata(executor, {...})`를 사용하세요. 그러면 다른 모든 플러그인은 계속 활성화 상태로 유지됩니다.
- **`withPluginMetadata`로는 RLS를 비활성화할 수 없습니다.** 메타데이터 채널은 인증 없이도 어떤 호출자든 접근할 수 있으므로 `@kysera/rls`는 이를 의도적으로 무시합니다. 허용된 우회 방법은 컨텍스트에 바인딩되고 감사 가능한 수단인 `ctx.auth.isSystem`, 플러그인 수준의 `bypassRoles`, 테이블 수준의 `skipFor`, 또는 `repo.withoutRLS()`뿐입니다.
- **`requireContext`의 기본값은 `true`입니다.** 컨텍스트 없는 쿼리는 `RLSContextError`를 발생시킵니다. 이는 안전한 기본값이므로 작업(job)에서 오류를 없애려고 이 옵션을 끄지 말고, 대신 시스템 컨텍스트를 부여하세요. 만약 `allowUnfilteredQueries: false`를 유지한 채 `requireContext: false`로 설정하면, 컨텍스트 없는 SELECT/UPDATE/DELETE 구문에는 절대 참이 될 수 없는 조건절이 추가되어 어떤 행도 일치하지 않게 됩니다.
- **필터 조건은 동기 함수여야 합니다.** 비동기로 가져와야 하는 값(예: 테넌트 조회)은 컨텍스트를 생성하기 *전에* 먼저 조회한 뒤, 필터 내부에서는 `ctx.auth`에서 읽어오세요.

:::

## 관련 문서 {#related}

- [RLS 플러그인](/ko/docs/plugins/rls) — 전체 플러그인 문서
- [@kysera/rls API 레퍼런스](/ko/docs/api/rls)
- [멀티 테넌트 SaaS 예제](/ko/docs/examples/multi-tenant-saas)
- [멀티 데이터베이스 설정](/ko/docs/guides/multi-database)
