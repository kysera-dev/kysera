---
title: "행 수준 보안"
description: "멀티테넌트 애플리케이션을 위한 행 수준 보안 플러그인"
slug: "/ko/docs/plugins/rls"
locale: "ko"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# 행 수준 보안(RLS) 플러그인 {#row-level-security-rls-plugin}

컨텍스트 전파에 AsyncLocalStorage를 사용하여 자동 쿼리 변환과 함께 멀티테넌트 애플리케이션을 위한 선언적 권한 부여 정책을 구현합니다.

RLS 플러그인은 통합 `@kysera/executor` Plugin 인터페이스를 사용하며 쿼리 인터셉션을 통해 **Repository** 패턴과 **DAL** 패턴 모두에서 동작합니다.

:::caution{title="v0.8.0의 주요 변경 사항"}
**보안: 이제 `requireContext`의 기본값은 `true`입니다(기본 보안 설정)**

v0.8.0부터 RLS 플러그인은 기본적으로 RLS 컨텍스트를 요구합니다. 이전 버전에서 업그레이드하는 경우 애플리케이션이 RLS 컨텍스트 없이 쿼리(예: 백그라운드 작업, 시스템 작업)를 허용한다면 플러그인을 명시적으로 구성해야 합니다:

```typescript
// Option 1: Use system context for privileged operations (recommended)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // Runs with full access
})

// Option 2: Disable requireContext and allow unfiltered queries (use with caution)
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,      // Don't throw on missing context
  allowUnfilteredQueries: true // Allow unfiltered access (SECURITY RISK)
})
```

**이 변경 사항은 모든 쿼리가 적절한 RLS 컨텍스트를 갖도록 보장하여 우발적인 데이터 유출을 방지합니다.**

자세한 내용은 [v0.7에서 마이그레이션](#migration-from-v07)을 참조하세요.
:::


## 설치 {#installation}

```bash
npm install @kysera/rls
```

`kysely`와 `@kysera/executor`는 **필수** 피어 의존성(peer dependency)입니다. `@kysera/repository`는 선택적 피어 의존성으로, Repository 패턴(`createORM`)을 사용할 때 설치하면 아래에 설명된 값 수준 정책 검사와 리포지토리 확장을 사용할 수 있습니다. `zod`는 선택 사항이며 `@kysera/rls/schema` 검증 서브패스에만 필요합니다.

## 기본 사용법 {#basic-usage}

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
      filter('read', ctx => ctx.auth.roles.includes('admin') ? {} : { status: 'published' }),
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

## 구성 {#configuration}

### 플러그인 옵션 {#plugin-options}

```typescript
interface RLSPluginOptions<DB = unknown> {
  schema: RLSSchema<DB> // RLS policy schema (required)

  // Table selection
  tables?: string[]        // Whitelist: only these tables get RLS (takes precedence over excludeTables)
  excludeTables?: string[] // Tables to exclude from RLS

  // Security settings
  requireContext?: boolean          // Require RLS context (default: true)
  allowUnfilteredQueries?: boolean  // Allow queries without context (default: false)

  // Bypass options
  bypassRoles?: string[]  // Roles that bypass RLS for all tables

  // Logging & debugging
  logger?: KyseraLogger                          // Logger instance
  auditDecisions?: boolean                       // Log policy decisions
  onViolation?: (violation: RLSPolicyViolation) => void // Custom violation handler

  // Configuration
  primaryKeyColumn?: string  // Primary key column name (default: 'id')
  maxBulkRowChecks?: number  // Per-row policy evaluation bound for bulk mutations (default: 1000)

  // Conditional policy activation (see "Conditional Policy Activation")
  activation?: {
    environment?: string // Environment for whenEnvironment gates (default: NODE_ENV)
    features?: Set<string> | string[] | Record<string, unknown> // Feature flags for whenFeature gates
    meta?: Record<string, unknown> // Static activation metadata; per-request ctx.meta overrides on conflict
  }
}
```

런타임에 이러한 옵션을 검증하기 위해 선택적 `@kysera/rls/schema` 서브패스(`zod` 필요)는 `RLSPluginOptionsSchema`와 함께 `RLSPluginOptionsInput` / `RLSPluginOptionsOutput` 타입을 내보냅니다.

### 보안 구성 (v0.8.0+) {#security-configuration-v080}

RLS 플러그인은 안전성과 유연성의 균형을 맞추기 위해 여러 보안 모드를 제공합니다:

#### 보안 모드 (기본값 - 권장) {#secure-mode-default---recommended}

**구성:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**동작:**
- **컨텍스트가 없으면 `RLSContextError` 발생** - 필터링되지 않은 데이터베이스 접근 방지
- 모든 쿼리에 적절한 사용자 컨텍스트가 있도록 보장
- **프로덕션 애플리케이션에 권장**

**사용 시기:** 멀티테넌트 SaaS, 사용자 대상 애플리케이션, 데이터 격리가 중요한 모든 시스템.

#### 시스템 작업 모드 {#system-operations-mode}

**구성:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**동작:**
- 컨텍스트가 없으면 필터링되지 않은 접근 허용
- 오류가 발생하지 않음
- **주의해서 사용** - 테넌트 경계를 넘어 데이터가 노출될 수 있음

**사용 시기:** 백그라운드 작업, 시스템 유지보수 작업, 데이터 마이그레이션, 사용자 컨텍스트가 없는 cron 작업.

**더 나은 대안:** 대신 시스템 컨텍스트를 사용하세요:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### 방어 모드 {#defensive-mode}

**구성:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**동작:**
- 컨텍스트가 없으면 경고를 로깅하고 **빈 결과를 반환** — 조회는 비어 있는 상태로 반환되며, UPDATE/DELETE는 0개의 행과 일치하도록 축소됨
- 안전하지만 오류를 발생시키지 않음
- RLS 마이그레이션 중에 유용함

**사용 시기:** 레거시 애플리케이션을 RLS로 전환할 때, 점진적 롤아웃이 적용된 혼합 코드 경로.

#### 보안 매트릭스 {#security-matrix}

| requireContext | allowUnfilteredQueries | 컨텍스트 누락 시 동작                      | 사용 사례                    |
|----------------|------------------------|-----------------------------------------------|-----------------------------|
| `true` (기본값) | 해당 없음                  | **`RLSContextError` 발생** (안전)         | 프로덕션 앱 (기본값)   |
| `false`        | `false` (기본값)    | **빈 결과 반환; UPDATE/DELETE는 0개 행 일치** (안전) | RLS 마이그레이션, 방어적 운영    |
| `false`        | `true`               | **필터링되지 않은 접근 허용** (⚠️ 안전하지 않음)      | 백그라운드 작업, 마이그레이션 |

:::danger{title="보안 경고"}
다음에 해당하는 경우에만 `allowUnfilteredQueries: true`를 사용하세요:
1. 보안 영향을 이해하고 있는 경우
2. 다른 보안 제어(예: 네트워크 격리)가 마련되어 있는 경우
3. 사용자 컨텍스트 없이 백그라운드 작업이나 시스템 작업을 실행하는 경우
4. 명시적 우회를 위해 `rlsContext.asSystemAsync()`를 사용할 수 없는 경우

**이 설정은 테넌트 경계를 넘어 민감한 데이터를 노출할 수 있습니다. 가능한 한 항상 시스템 컨텍스트를 대신 사용하세요.**
:::

#### 예제 {#examples}

**프로덕션 SaaS 애플리케이션:**
```typescript
// Secure by default
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])

// All requests must have context
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles
      },
      timestamp: new Date()
    },
    next
  )
})
```

**백그라운드 작업 (옵션 1 - 권장):**
```typescript
// Use system context explicitly
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }) // Keep secure defaults
])
const postRepo = orm.createRepository(createPostRepository)

// In your cron job
async function cleanupExpiredPosts() {
  await rlsContext.runAsync(
    {
      auth: {
        userId: 'system',
        roles: [],
        isSystem: true // Explicit bypass
      },
      timestamp: new Date()
    },
    async () => {
      // Full access with clear intent
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**백그라운드 작업 (옵션 2 - 덜 안전함):**
```typescript
// Allow unfiltered queries (use with caution)
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,
    allowUnfilteredQueries: true
  })
])
const postRepo = orm.createRepository(createPostRepository)

// No context needed but less explicit
async function cleanupExpiredPosts() {
  // Runs without RLS filtering
  const expired = await postRepo.findAll()
  // ... cleanup logic
}
```

### 테이블 스키마 옵션 {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

`policies`의 각 요소는 `PolicyDefinition`이며, 모든 정책 유형이 공유하는 단일 인터페이스입니다(유형별 인터페이스는 없습니다):

```typescript
interface PolicyDefinition {
  type: PolicyType // 'allow' | 'deny' | 'filter' | 'validate'
  operation: Operation | Operation[] // 'read' | 'create' | 'update' | 'delete' | 'all'
  condition: PolicyCondition // returns boolean for allow/deny/validate, a conditions object for filter
  name?: string // Used in error messages, audit logs, and overridePolicy()
  priority?: number // Higher runs first (default 0; deny defaults to 100)
  using?: string // Native RLS only: SQL for the USING clause
  withCheck?: string // Native RLS only: SQL for the WITH CHECK clause
  role?: string // Native RLS only: target database role
  hints?: PolicyHints // Performance optimization hints
}
```

이를 직접 작성할 일은 거의 없으며, 아래의 [정책 빌더](#policy-builders)가 이를 반환합니다.

### 우회 옵션 비교 {#bypass-options-comparison}

**플러그인 수준 우회** (`excludeTables`, `bypassRoles`):

- 전역적으로 **모든 테이블**에 적용됨
- 플러그인 초기화 시점에 설정됨
- 시스템 테이블이나 최고 관리자(super-admin) 역할을 제외할 때 유용함

**테이블 수준 우회** (`skipFor`):

- **특정 테이블**에만 적용됨
- 테이블의 스키마 정의에 설정됨
- 테이블별 관리자 접근에 유용함

<!-- doc-snippet: skip -->
```typescript
// Example: Using both levels
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['migrations', 'system_config'],  // Global: Skip these tables entirely
    bypassRoles: ['superadmin'],                      // Global: Superadmins bypass all RLS
  })
])

const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [...],
    skipFor: ['hr_admin'],  // Table-specific: HR admins bypass RLS on users table only
  },
  posts: {
    policies: [...],
    skipFor: ['content_admin'],  // Content admins bypass RLS on posts table only
  },
})
```

## 정책 빌더 {#policy-builders}

네 가지 빌더 모두 선택적 마지막 인수 `options?: PolicyOptions`를 받으며 `ConditionalPolicyDefinition`(활성화 조건을 추가로 포함할 수 있는 `PolicyDefinition`)을 반환합니다:

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

조건에 따라 권한을 부여합니다. 접근을 허용하려면 `true`, 거부하려면 `false`를 반환합니다.

```typescript standalone
import { allow } from '@kysera/rls'

// Authors can update their own posts
allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId)

// Admins can do anything
allow(['read', 'create', 'update', 'delete'], ctx => ctx.auth.roles.includes('admin'))

// Multiple operations with options
allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
  name: 'ownership-policy',
  priority: 10
})
```

**작업(Operations):** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, 또는 작업 배열.

### deny {#deny}

명시적으로 접근을 거부합니다. allow 정책보다 우선합니다. 접근을 거부하려면 `true`를 반환합니다.

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Prevent banned users from any access
deny('all', ctx => ctx.auth.attributes?.banned === true, {
  name: 'block-banned-users',
  priority: 200 // High priority for deny policies
})

// Deny all access (no condition defaults to always deny)
deny('all')
```

**우선순위(Priority):** deny 정책의 기본 우선순위는 `100`입니다(allow 정책보다 높음).

### filter {#filter}

쿼리에 WHERE 조건을 추가합니다. 컬럼-값 쌍을 포함하는 객체를 반환합니다. 필터 조건절(predicate)은 SELECT 쿼리뿐만 아니라 **UPDATE 및 DELETE 문의 행 범위(row scope)에도 적용됩니다** — 정책 레지스트리는 필터를 수집할 때 선언된 작업을 무시하므로 `filter('read', ...)` 역시 UPDATE나 DELETE가 건드릴 수 있는 행을 제한합니다.

:::warning{title="동기 함수만 지원"}
**필터 조건은 동기 함수여야 합니다.** 필터는 쿼리 생성 시점에 쿼리 빌더에 직접 적용되므로 비동기 필터 정책은 지원되지 않습니다. 비동기 작업이 필요한 경우 `allow()` 또는 `validate()` 정책을 사용하세요.
:::

```typescript
// Tenant isolation
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))

// Status-based filtering
filter('read', ctx =>
  ctx.auth.roles?.includes('admin')
    ? {} // Admins see everything
    : { status: 'active', visibility: 'public' }
)

// Multiple conditions
filter('read', ctx => ({
  tenant_id: ctx.auth.tenantId ?? [],
  deleted_at: null,
  status: 'published'
}))

// Arrays become IN (...) clauses — there is no $in operator
filter('read', ctx => ({ organization_id: ctx.auth.organizationIds ?? [] }))
```

**작업(Operations):** `'read'` 또는 `'all'`(`'read'`가 됨)만 가능합니다.

**조건 값:** 일반 값은 `=` 비교로, `null`은 `IS NULL`로 컴파일됩니다. SQL `IN` 절을 사용하려면 배열을 직접 전달하세요 — 빈 배열은 불가능한 조건을 생성하므로 쿼리가 어떤 행과도 일치하지 않습니다. 값이 `undefined`인 조건은 어떤 행과도 일치하지 않습니다. 정책이 의도적으로 더 넓은 범위를 허용할 때는 키를 명시적으로 생략하세요. `{}`를 반환하면 해당 필터에서 제한을 추가하지 않습니다.

### validate {#validate}

create/update 작업 전에 입력 데이터를 검증합니다. 데이터가 유효하면 `true`, 그렇지 않으면 `false`를 반환합니다.

```typescript standalone
import { validate } from '@kysera/rls'

// Users can only create posts for themselves
validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId)

// Validate tenant_id matches user's tenant
validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)

// Validate status transitions
validate('update', ctx => {
  if (typeof ctx.data !== 'object' || ctx.data === null) return false
  if (!('status' in ctx.data)) return true
  const validStatuses = ['draft', 'published', 'archived']
  return typeof ctx.data.status === 'string' && validStatuses.includes(ctx.data.status)
})
```

**작업(Operations):** `'create'`, `'update'`, 또는 `'all'`(create와 update 모두로 확장됨).

## 스키마 정의 {#schema-definition}

```typescript standalone
import { defineRLSSchema, filter, allow, mergeRLSSchemas } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number; author_id: number }
  audit_logs: { id: number; tenant_id: number }
  public_content: { id: number }
}

const rlsSchema = defineRLSSchema<Database>({
  // Table-specific policies
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true // Deny operations not explicitly allowed
  },

  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(
        ['update', 'delete'],
        ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId ||
          auth.roles.includes('admin')
      )
    ]
  },

  // Admin table with role-based bypass
  audit_logs: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))],
    skipFor: ['admin', 'superuser'], // Admins can see all audit logs
    defaultDeny: true
  },

  // To leave a table without RLS, omit it from the schema entirely
  // (or list it in excludeTables). To keep it listed with full access:
  public_content: { policies: [], defaultDeny: false }
})

// Merge multiple schemas
const readAccess = defineRLSSchema<Database>({
  posts: { policies: [allow('read', ctx => ctx.auth.roles.includes('member'))] }
})
const fullSchema = mergeRLSSchemas<Database>(rlsSchema, readAccess)
```

`defineRLSSchema<DB>(schema: RLSSchema<DB>)`는 스키마를 검증하고 반환하며, 테이블 키는 `DB`의 테이블로 타입이 제한됩니다. 나열된 모든 테이블은 `policies`를 **배열**로 제공해야 하며, 그렇지 않으면(예: `public_content: {}`) `RLSSchemaError`가 발생합니다. 빈 `policies: []` 배열만으로는 전체 접근 권한이 부여되지 않습니다: 기본값 `defaultDeny: true`에서는 일치하는 allow 정책이 존재할 수 없기 때문에 해당 테이블의 변경 작업(mutation)이 거부됩니다. 필터링되지 않은 전체 접근 권한은 스키마에서 테이블을 생략하거나(`excludeTables`를 통해) 표현하며, 테이블을 명시적으로 목록에 유지하려면 필터를 적용하지 않고 모든 변경 작업을 허용하는 `{ policies: [], defaultDeny: false }`를 사용합니다.

## 컨텍스트 관리 {#context-management}

RLS는 Node.js `AsyncLocalStorage`를 사용하여 수동으로 매개변수를 전달하지 않고도 비동기 작업을 통해 컨텍스트를 자동으로 전파합니다.

### 컨텍스트 설정 {#setting-context}

```typescript
import { rlsContext, createRLSContext } from '@kysera/rls'

// Express middleware
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles,
        isSystem: false,
        permissions: user.permissions
      },
      timestamp: new Date()
    },
    async () => {
      next()
    }
  )
})

// Or use the convenience function
import { withRLSContextAsync } from '@kysera/rls'

await withRLSContextAsync(
  { auth: { userId: 1, roles: ['user'], tenantId: 'acme' }, timestamp: new Date() },
  async () => {
    // Your code here
  }
)
```

### RLS 컨텍스트 구조 {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### 인증 컨텍스트 구조 {#auth-context-structure}

```typescript
interface RLSAuthContext<TUser = unknown> {
  userId: string | number // Required: Unique user identifier
  roles: string[] // Required: User roles array
  tenantId?: string | number // Optional: Tenant ID for multi-tenancy
  organizationIds?: (string | number)[] // Optional: For multi-org scenarios
  permissions?: string[] // Optional: Granular permissions
  attributes?: Record<string, unknown> // Optional: Custom attributes
  user?: TUser // Optional: Full user object
  isSystem?: boolean // Optional: Bypass all policies (default: false)
}
```

### 컨텍스트 헬퍼 메서드 {#context-helper-methods}

<!-- doc-snippet: skip -->
```typescript
// Get current context (throws if not set)
const ctx = rlsContext.getContext()

// Get current context or null (safe)
const ctx = rlsContext.getContextOrNull()

// Check if context exists
if (rlsContext.hasContext()) {
  // Context is available
}

// Get auth context
const auth = rlsContext.getAuth() // Throws if no context

// Get specific auth properties
const userId = rlsContext.getUserId() // Throws if no context
const tenantId = rlsContext.getTenantId() // Returns undefined if no tenant

// Check roles and permissions
if (rlsContext.hasRole('admin')) {
  // User has admin role
}

if (rlsContext.hasPermission('posts:delete')) {
  // User has specific permission
}

// Check if system context
if (rlsContext.isSystem()) {
  // Running in system/bypass mode
}
```

### 시스템 컨텍스트 (RLS 우회) {#system-context-bypass-rls}

```typescript
// Create system context from existing context
await rlsContext.asSystemAsync(async () => {
  // All policies bypassed - full data access
  const allPosts = await postRepo.findAll()
})

// Synchronous version
const result = rlsContext.asSystem(() => {
  // System operations
  return someValue
})

// Or set isSystem: true directly
await rlsContext.runAsync(
  { auth: { userId: 'system', roles: [], isSystem: true }, timestamp: new Date() },
  async () => {
    // Full access to all data
    const allPosts = await postRepo.findAll()
  }
)
```

**참고:** `asSystem()` 및 `asSystemAsync()`는 기존 RLS 컨텍스트를 필요로 하며, 컨텍스트가 없으면 `RLSContextError`를 발생시킵니다.

## 정책 평가 {#policy-evaluation}

### 정책에서 사용 가능한 컨텍스트 {#context-available-in-policies}

```typescript
interface PolicyEvaluationContext {
  auth: RLSAuthContext // Authentication context
  row?: Record<string, unknown> // Current row (for update/delete)
  data?: Record<string, unknown> // Input data (for create/update)
  request?: RLSRequestContext // Request context (optional)
  db?: Kysely<DB> // Database instance for complex policies
  meta?: Record<string, unknown> // Custom metadata
  table?: string // Table name
  operation?: string // Operation being performed
}
```

### 정책 평가 흐름 {#policy-evaluation-flow}

초기화 시 플러그인은 스키마를 `PolicyRegistry`(고급 사용을 위해 내보내기도 함)로 컴파일하며, 이는 각 테이블의 정책을 allow, deny, filter, validate로 그룹화합니다. 그런 다음 작업 유형에 따라 정책이 다르게 평가됩니다:

**SELECT, UPDATE 및 DELETE 문 (`interceptQuery`):**

```mermaid
flowchart TD
    Q["Query enters interceptQuery"] --> EX{"Table excluded?"}
    EX -->|Yes| PASS["Query unchanged"]
    EX -->|No| CTX{"RLS context present?"}
    CTX -->|No| MISS["Blocked: RLSContextError or zero-row predicate"]
    CTX -->|Yes| BYP{"System user or bypass role?"}
    BYP -->|Yes| PASS
    BYP -->|No| OP{"Operation"}
    OP -->|INSERT| INS["Unchanged (value checks run in repository guard)"]
    OP -->|SELECT / UPDATE / DELETE| ACT["Resolve activation gates"]
    ACT --> FIL{"Active filter policies?"}
    FIL -->|None| PASS
    FIL -->|Some| COND["Evaluate each filter's getConditions"]
    COND --> WHERE["AND conditions into WHERE clause"]
    WHERE --> OUT["Transformed query"]
```

쿼리 경로는 **filter** 정책만 적용합니다. 필터는 활성화 게이트가 이미 해결된 상태로 `registry.getFilters(table)`에서 가져옵니다 — 현재 컨텍스트에서 비활성화된 조건부 필터는 없는 것으로 취급됩니다. 각 활성 필터의 `getConditions(ctx)` 결과(예: `{ tenant_id: 1, status: 'active' }`)는 구문의 `WHERE` 절에 AND로 결합됩니다: SELECT의 경우 조회 범위를 제한하고, UPDATE/DELETE(v0.9+)의 경우 동일한 조건절이 DAL을 포함한 모든 경로를 통해 호출자의 행 범위 밖에 있는 행을 수정할 수 없게 만듭니다. INSERT에는 좁힐 `WHERE` 절이 없으며, 값 수준 검사는 아래의 리포지토리 가드에서 실행됩니다. 컨텍스트가 누락된 경우 플러그인은 `RLSContextError`를 발생시키거나(기본값 `requireContext: true`), `requireContext: false`이고 `allowUnfilteredQueries`가 설정되지 않은 경우 문장이 0개의 행과 일치하도록 불가능한 조건절을 추가합니다. 테이블별 `skipFor` 역할은 플러그인 수준 `bypassRoles`와 동일한 방식으로 변환기(transformer)를 우회합니다.

**변경 작업 (`extendRepository`를 통한 create/update/delete):**

```mermaid
flowchart TD
    M["Repository create / update / delete"] --> CTX{"RLS context present?"}
    CTX -->|No| DENIED["RLSPolicyViolation"]
    CTX -->|Yes| BYP{"System user or bypass / skipFor role?"}
    BYP -->|Yes| OK["Mutation allowed"]
    BYP -->|No| ACT["Resolve activation gates"]
    ACT --> DENY{"Any deny policy true?"}
    DENY -->|Yes| DENIED
    DENY -->|No| VAL{"All validate policies pass? (create / update)"}
    VAL -->|No| DENIED
    VAL -->|Yes| HAS{"Any allow policies active?"}
    HAS -->|No| DD{"defaultDeny?"}
    DD -->|Yes| DENIED
    DD -->|No| OK
    HAS -->|Yes| ANY{"At least one allow true?"}
    ANY -->|No| DENIED
    ANY -->|Yes| OK
```

deny 정책이 가장 먼저 평가되며 다른 모든 정책보다 우선합니다 — 단 하나의 `true`라도 `RLSPolicyViolation`을 발생시킵니다. validate 정책(create 및 update만 해당)은 모두 통과해야 합니다. 그런 다음 allow 정책은 최소 하나가 일치해야 하며, `defaultDeny: true`는 활성 allow 정책이 전혀 없는 테이블의 모든 변경 작업을 거부합니다. 활성화 게이트는 검사당 한 번 해결되며, 비활성 allow 정책은 없는 것으로 간주되므로 `defaultDeny` 하에서는 여전히 거부됩니다.

### 정책 유형 요약 {#policy-type-summary}

| 유형         | 작업           | 평가 위치               | 동작                  |
| ------------ | -------------- | ----------------------- | --------------------- |
| **filter**   | SELECT + UPDATE/DELETE 행 범위 | `interceptQuery`        | WHERE 조건 추가       |
| **deny**     | 모든 변경 작업  | 변경 가드에서 가장 먼저 | true이면 예외 발생    |
| **validate** | create, update | deny 이후               | 모두 true여야 함      |
| **allow**    | 모든 변경 작업  | 마지막                  | 1개 이상 true여야 함  |
## 리포지토리 확장 {#repository-extensions}

Repository 패턴과 함께 RLS를 사용하면 플러그인이 자동으로 RLS를 인식하는 메서드로 리포지토리를 확장합니다.

### withoutRLS {#withoutrls}

RLS를 우회하여 작업을 실행합니다(기존 컨텍스트 필요):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**동등한 메서드:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

현재 사용자가 특정 행에 대해 작업을 수행할 수 있는지 확인합니다:

```typescript
const post = await postRepo.findById(1)

// Check permissions before attempting operation
const canUpdate = await postRepo.canAccess('update', post)
if (canUpdate) {
  await postRepo.update(1, { title: 'New title' })
} else {
  throw new Error('Permission denied')
}

// Check multiple operations
const canDelete = await postRepo.canAccess('delete', post)
const canRead = await postRepo.canAccess('read', post)
```

**작업:** `'read'`, `'create'`, `'update'`, `'delete'`

**반환값:** 접근이 허용되면 `true`, 그렇지 않으면 `false`입니다. 예외를 던지지 않습니다.

### 대량 변경 {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete`는 단일 행 호출 N번과 동일한 값 기반 정책을 적용합니다. 대량 변경이 정책 우회 수단이 되는 일은 없습니다:

- **bulkCreate**는 입력 항목마다 `validate('create')` / `allow('create')`를 평가합니다(행 조회가 없으므로 개수 제한이 없습니다).
- **bulkUpdate / bulkDelete**는 (감사 플러그인이 이전 값 캡처를 위해 이미 조회한 행을 재사용할 수 있도록 작업별 공유 행 캐시를 통해) 한 번의 배치 `SELECT`로 영향받는 행을 조회하고 행마다 `allow`/`deny`/`validate`를 평가합니다. 일치하는 행이 없는 ID는 단일 행 호출과 마찬가지로 기본 메서드의 not-found 처리에 맡깁니다.
- 해당 작업의 정책이 **필터 전용**(그리고 기본 거부(default-deny)가 아님)인 테이블은 조회를 완전히 건너뜁니다. `filter()` 정책은 `SELECT`, `UPDATE`, `DELETE` 문에 대해 이미 SQL 수준에서 적용되기 때문입니다.

행별 평가는 `maxBulkRowChecks`(기본값 `1000`)로 제한됩니다. 이를 초과하는 배치는 조용히 성능을 저하시키는 대신 `RLSPolicyEvaluationError`를 던집니다:

```typescript standalone
import type { Repository } from '@kysera/repository'

interface User { id: number; active: boolean }
interface Database { users: User }

function deactivate(repo: Repository<User, Database>, ids: number[]) {
  // Use the configured row-check budget and keep the whole operation atomic.
  const batchSize = 1000
  return repo.transaction(async trx => {
    const current = repo.withTransaction(trx)
    for (let offset = 0; offset < ids.length; offset += batchSize) {
      const batch = ids.slice(offset, offset + batchSize)
      await current.bulkUpdate(batch.map(id => ({ id, data: { active: false } })))
    }
  })
}
```

:::caution{title="소프트 삭제 대량 메서드"}
소프트 삭제 플러그인의 자체 메서드(`softDelete`, `restore`, `softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`)는 SQL 수준에서 `filter()` 정책으로 범위가 제한되지만, 값 기반 `allow`/`deny` 정책은 실행되지 않습니다(소프트 삭제 플러그인이 RLS 이후에 리포지토리를 확장하므로 RLS가 아직 존재하지 않는 메서드를 래핑할 수 없습니다). 소프트 삭제 접근 규칙은 `filter()` 정책으로 표현하거나, 해당 호출을 `canAccess()`로 제어하세요.
:::

단일 행 래퍼와 마찬가지로 대량 검사도 check-then-act 방식입니다. 동시 쓰기 작업이 검사와 변경 사이에 행 소유권을 바꿀 수 있는 경우(TOCTOU) 트랜잭션 내에서 실행하세요.

## 멀티 테넌트 패턴 {#multi-tenant-patterns}

### 판별자 컬럼 {#discriminator-column}

```typescript standalone
import { defineRLSSchema, filter, allow, validate } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number }
}

const tenantSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('create', ctx => ctx.auth.roles.includes('admin')),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)
    ]
  },
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

### 서브도메인 추출 {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## 오류 처리 {#error-handling}

```typescript
import {
  RLSError,
  RLSPolicyViolation,
  RLSPolicyEvaluationError,
  RLSContextError
} from '@kysera/rls'

try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    // User doesn't have permission (legitimate access denial)
    res.status(403).json({ error: 'Permission denied' })
  }
  if (error instanceof RLSPolicyEvaluationError) {
    // Bug in policy code - should be investigated
    logger.error('Policy evaluation error:', {
      operation: error.operation,
      table: error.table,
      policyName: error.policyName,
      originalError: error.originalError
    })
    res.status(500).json({ error: 'Internal server error' })
  }
  if (error instanceof RLSContextError) {
    // No RLS context set
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### 오류 유형 {#error-types}

모든 RLS 오류는 `RLSError`를 확장하며, `RLSError` 자체는 `@kysera/core`의 `DatabaseError`를 확장하므로 기존의 `instanceof DatabaseError` 처리가 다른 Kysera 데이터베이스 오류와 함께 이를 포착합니다.

**`RLSPolicyViolation`**

- 정책에 의해 접근이 정상적으로 거부될 때 발생합니다
- 사용자에게 해당 작업에 대한 권한이 없습니다
- `operation`, `table`, `reason` 및 선택적으로 `policyName`을 포함합니다(사용자 정보는 포함하지 않음)
- 403 응답으로 이어져야 합니다

**`RLSPolicyEvaluationError`**

- 평가 중 정책 조건에서 오류가 발생할 때 발생합니다
- 정책 코드 자체의 버그를 나타냅니다
- 디버깅을 위해 원본 스택 트레이스를 보존합니다
- 500 응답 및 원인 조사로 이어져야 합니다

**예제:**

```typescript standalone
import { allow } from '@kysera/rls'

// A broken policy. Do not register it in production.
const broken = allow('update', () => {
  throw new TypeError('Cannot evaluate owner')
}, { name: 'owner-check' })

// During a repository update, the plugin wraps the thrown error in
// RLSPolicyEvaluationError with operation, table, policyName and originalError.
```

**`RLSContextError`**

- RLS 컨텍스트가 누락되었을 때 발생합니다
- 작업에 인증이 필요하지만 컨텍스트가 설정되지 않았습니다
- 기본 메시지: `"No RLS context found. Ensure code runs within withRLSContext()"`(사용자 지정 메시지 전달 가능)
- 401 응답으로 이어져야 합니다

## DAL 패턴 지원 {#dal-pattern-support}

RLS 필터링은 `@kysera/executor` 쿼리 가로채기를 통해 DAL 패턴에서도 자동으로 작동합니다.

### DAL과 함께 사용하기 {#usage-with-dal}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

// Define schema
const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getAllPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

const getPostById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('id', '=', id).executeTakeFirst()
)

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    // RLS filter automatically applied
    const posts = await getAllPosts(createContext(executor))

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const post = await getPostById(txCtx, 1)
      // RLS filtering still active in transaction
    })
  }
)
```

### DAL에서 작동하는 기능 {#what-works-with-dal}

| 기능 | DAL에서 작동 여부 | 비고 |
| --- | --- | --- |
| `rlsContext.runAsync()` | ✅ 예 | 컨텍스트 관리 |
| `rlsContext.getContextOrNull()` | ✅ 예 | 컨텍스트 접근 |
| `rlsContext.asSystemAsync()` | ✅ 예 | 시스템 우회 |
| **자동 SELECT 필터링** | ✅ **예** | `interceptQuery`를 통해 적용 |
| **UPDATE/DELETE 행 범위 필터링** | ✅ **예** | WHERE 절에 필터 조건 추가 |
| 값 수준 변경 검증 | ❌ 아니오 | Repository 전용(`extendRepository`) |
| INSERT 정책 검사 | ❌ 아니오 | 좁힐 WHERE 절이 없음 — Repository 사용 |
| `repo.withoutRLS()` | ❌ 아니오 | Repository 메서드 전용 |
| `repo.canAccess()` | ❌ 아니오 | Repository 메서드 전용 |

:::warning{title="DAL을 통한 INSERT는 정책 검사가 수행되지 않습니다"}
INSERT 문에는 RLS가 범위를 좁힐 WHERE 절이 없으며, 빌더 수준 가로채기는 이후 `.values()`에 전달되는 값을 볼 수 없습니다. 삽입 작업은 리포지토리(`allow`/`validate`/`deny` 정책이 실행되는 곳)를 통해 라우팅하거나, 데이터베이스 기본 RLS를 안전장치로 추가하세요.
:::

### 필터 정책 vs 검증 정책 {#filter-vs-validation-policies}

- **필터 정책**(`filter()`)은 **Repository와 DAL 모두**에서 작동합니다 — `interceptQuery()`를 통해 SELECT**는 물론 v0.9부터는 UPDATE/DELETE 행 범위에도** 적용됩니다
- **검증 정책**(`allow()`, `deny()`, `validate()`)은 **Repository 전용**으로 작동합니다 — `extendRepository()`를 통해 적용됩니다

자세한 비교는 [Repository vs DAL 가이드](/ko/docs/guides/dal-vs-repository)를 참조하세요.

## RLS 작동 방식 {#how-rls-works}

RLS 플러그인은 쿼리 변환을 위해 `@kysera/executor`를 사용하여 **애플리케이션 계층**에서 행 수준 보안을 구현합니다:

### 아키텍처 {#architecture}

1. **createORM** 또는 **createExecutor**가 플러그인을 인식하는 executor를 생성합니다
2. executor는 쿼리 메서드를 가로채는 Proxy로 Kysely를 감쌉니다
3. 모든 쿼리 작업마다 RLS 플러그인의 `interceptQuery` 훅이 호출됩니다
4. SELECT 쿼리의 경우 필터 정책이 WHERE 조건을 추가합니다
5. UPDATE/DELETE 문의 경우 `interceptQuery`(v0.9)에서 WHERE 절에 필터 조건이 추가되므로, 변경 작업은 컨텍스트가 볼 수 있도록 허용된 행만 건드릴 수 있습니다
6. 값 수준 변경 정책(`allow`/`deny`/`validate`)은 Repository 전용으로 유지되며 `extendRepository`에서 적용됩니다
7. 통합 Plugin 인터페이스를 통해 **Repository와 DAL 패턴 모두에서 작동**합니다

### 쿼리 가로채기 {#query-interception}

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
interceptQuery(qb, context) {
  const rlsCtx = rlsContext.getContextOrNull()

  if (!rlsCtx && requireContext) {
    throw new RLSContextError()
  }

  // Check bypass rules
  if (rlsCtx?.auth.isSystem) {
    return qb  // No filtering
  }

  // Apply filter policies
  for (const policy of filterPolicies) {
    if (policy.operations.includes(context.operation)) {
      const filter = policy.getFilter({ auth: rlsCtx.auth, ...context })
      qb = qb.where(filter)
    }
  }

  return qb
}
```

**가로채는 작업:**

- `selectFrom` → `interceptQuery`를 통한 자동 필터링(Repository와 DAL 모두에서 작동)
- `insertInto` → 컨텍스트 사용 가능; 값 수준 정책 검사는 `extendRepository`에서 실행(Repository 전용)
- `updateTable` → `interceptQuery`(v0.9)에서 WHERE 절에 필터 조건 추가; 값 수준 allow/validate 정책은 Repository 전용으로 유지
- `deleteFrom` → `interceptQuery`(v0.9)에서 WHERE 절에 필터 조건 추가; 값 수준 allow/validate 정책은 Repository 전용으로 유지

### 내부 쿼리를 위한 getRawDb() {#getrawdb-for-internal-queries}

기존 행을 조회해야 하는 RLS 정책(예: update/delete 검증용)을 구현할 때, 플러그인은 `@kysera/executor`의 `getRawDb()`를 사용하여 RLS 필터링을 우회하고 무한 재귀를 방지합니다:

```typescript standalone
import { getRawDb, type KyseraExecutor } from '@kysera/executor'

interface Database {
  posts: { id: number; author_id: number; tenant_id: number }
}

// Private to the plugin. Never return an unfiltered row to a caller.
async function isAuthor(
  executor: KyseraExecutor<Database>,
  id: number,
  userId: number,
  tenantId: number
) {
  const row = await getRawDb<Database>(executor)
    .selectFrom('posts')
    .select('author_id')
    .where('id', '=', id)
    .where('tenant_id', '=', tenantId)
    .executeTakeFirst()
  return row?.author_id === userId
}
```

이를 통해 정책 평가에 사용되는 내부 쿼리가 자체적으로 RLS 필터링을 트리거하지 않도록 보장합니다.

:::tip{title="PostgreSQL 기본 RLS"}
심층 방어(defense in depth)를 위해 데이터베이스 수준에서 강제하거나 executor를 완전히 우회하는 코드 경로까지 포괄하려면 이 플러그인을 PostgreSQL의 기본 RLS와 함께 사용하세요. `CREATE POLICY` SQL을 직접 작성할 필요가 없습니다. [`@kysera/rls/native` 하위 경로](#database-native-rls-kyserarlsnative)가 동일한 스키마에서 SQL 문을 생성하고 RLS 컨텍스트를 `current_setting()` 값으로 동기화해 줍니다.
:::

## 모범 사례 {#best-practices}

### 1. 항상 타임스탬프와 함께 컨텍스트 설정하기 {#1-always-set-context-with-timestamp}

```typescript
// Every request should have RLS context
app.use(async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user.id,
        roles: req.user.roles,
        tenantId: req.user.tenantId,
        isSystem: false
      },
      timestamp: new Date() // Always include timestamp
    },
    next
  )
})
```

### 2. 시스템 컨텍스트는 꼭 필요한 경우에만 사용하기 {#2-use-system-context-sparingly}

```typescript
// Only for background jobs, migrations, etc.
await rlsContext.runAsync(
  {
    auth: { userId: 'system', roles: [], isSystem: true },
    timestamp: new Date()
  },
  async () => {
    // Full access - use carefully!
    await runMigration()
  }
)
```

### 3. 컨텍스트 요구 사항 검증하기 {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)`는 `{ auth, request?, meta? }`를 받아 인증 컨텍스트를 검증하고 `timestamp`를 자동으로 설정합니다:

```typescript
// Use createRLSContext for validation
import { createRLSContext } from '@kysera/rls'

try {
  const ctx = createRLSContext({
    auth: {
      userId: user.id,
      roles: user.roles, // Required array
      tenantId: user.tenantId
    }
  })
  // Context is valid, timestamp added automatically
} catch (error) {
  // Will throw RLSContextValidationError if invalid
  console.error('Invalid RLS context:', error)
}
```

### 4. 정책을 철저히 테스트하기 {#4-test-policies-thoroughly}

```typescript
describe('Post RLS Policies', () => {
  it('should filter by tenant', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await postRepo.findAll()
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })

  it('should enforce ownership policies', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 2, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const post = await postRepo.findById(1) // Owned by user 1
        const canUpdate = await postRepo.canAccess('update', post)
        expect(canUpdate).toBe(false)
      }
    )
  })

  it('should work with DAL queries', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await getAllPosts(createContext(executor))
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })
})
```

### 5. 디버깅을 위해 명명된 정책 사용하기 {#5-use-named-policies-for-debugging}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

const rlsSchema = defineRLSSchema({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
        name: 'tenant-isolation',
        priority: 1000
      }),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
        name: 'author-ownership'
      }),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published', {
        name: 'prevent-delete-published',
        priority: 200
      })
    ]
  }
})
```

명명된 정책은 더 명확한 오류 메시지와 감사 로그를 제공합니다.

## 전체 사용 예제 {#complete-usage-examples}

### 멀티 테넌트 SaaS 애플리케이션 {#multi-tenant-saas-application}

서비스는 한 번만 빌드합니다. 각 요청마다 보안 주체(principal)를 구성하기 전에 서버에서 호출자를 인증하세요. `rename`에는 검증된 게시글 ID와 제목만 전달하여 작성자와 테넌트 정보가 요청 페이로드에 포함되지 않도록 합니다. HTTP 계층에서는 `RLSPolicyViolation`을 forbidden 응답으로 변환하세요.

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import {
  createTenantIsolationPolicy, defineRLSSchema, allow, deny, rlsPlugin, rlsContext, createRLSContext
} from '@kysera/rls'

interface Database {
  users: { id: number; email: string; tenant_id: number; role: string }
  resources: { id: number; name: string; owner_id: number; tenant_id: number; is_archived: boolean }
  posts: { id: number; title: string; user_id: number; tenant_id: number; status: string }
}

const tenant = createTenantIsolationPolicy()
const schema = defineRLSSchema<Database>({
  users: {
    policies: [
      ...tenant.policies,
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny('delete', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true
  },
  resources: {
    policies: [
      ...tenant.policies,
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'is_archived' in row &&
        row.is_archived === true && !auth.roles.includes('admin'))
    ],
    defaultDeny: true
  },
  posts: {
    policies: [
      ...tenant.policies,
      allow('create', ({ auth, data }) =>
        typeof data === 'object' && data !== null && 'user_id' in data && data.user_id === auth.userId),
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'user_id' in row && row.user_id === auth.userId),
      allow('update', ({ auth }) => auth.roles.includes('editor')),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})

interface Principal { userId: number; tenantId: number; roles: string[] }

async function postService(db: Kysely<Database>) {
  const orm = await createORM(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  return (principal: Principal) => {
    const { userId, tenantId, roles } = principal
    const context = createRLSContext({ auth: { userId, tenantId, roles, isSystem: false } })
    return {
      list: () => rlsContext.runAsync(context, () => posts.findAll()),
      rename: (id: number, title: string) => rlsContext.runAsync(context, () =>
        posts.update(id, { title })
      )
    }
  }
}
```

### 역할 기반 접근 제어(RBAC) {#role-based-access-control-rbac}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

interface Database {
  documents: { id: number; author_id: number; status: string }
}

const rbacSchema = defineRLSSchema<Database>({
  documents: {
    policies: [
      // Admins see everything
      allow('all', ctx => ctx.auth.roles.includes('admin')),

      // Editors can read and update
      allow(['read', 'update'], ctx => ctx.auth.roles.includes('editor')),

      // Viewers can only read
      allow('read', ctx => ctx.auth.roles.includes('viewer')),

      // Authors may update or delete their documents
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId),

      // Hide draft documents from viewers
      filter('read', ctx => (ctx.auth.roles.includes('viewer') && !ctx.auth.roles.includes('admin') ? { status: 'published' } : {})),

      // Prevent deletion of published documents
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})
```

### DAL 패턴과 함께 사용하기 {#using-with-dal-pattern}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, rlsContext } from '@kysera/rls'

// Create executor with RLS
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getUserPosts = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', userId).selectAll().execute()
)

const getDashboardStats = createQuery(async (ctx: DbContext<Database>, userId: number) => {
  // All queries automatically get RLS filtering
  const posts = await ctx.db.selectFrom('posts').selectAll().execute()
  const resources = await ctx.db.selectFrom('resources').selectAll().execute()

  return {
    totalPosts: posts.length,
    totalResources: resources.length,
    userPosts: posts.filter(p => p.user_id === userId).length
  }
})

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const ctx = createContext(executor)

    // RLS filtering applied automatically
    const posts = await getUserPosts(ctx, 1)
    const stats = await getDashboardStats(ctx, 1)

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const newPost = await txCtx.db
        .insertInto('posts')
        .values({ title: 'New Post', user_id: 1, tenant_id: 'acme' })
        .returningAll()
        .executeTakeFirst()

      // RLS filtering still active
      const allPosts = await getUserPosts(txCtx, 1)
    })
  }
)
```

### CQRS-lite 패턴 (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, createContext } from '@kysera/dal'
import { rlsPlugin, rlsContext } from '@kysera/rls'

const orm = await createORM(db, [rlsPlugin({ schema: rlsSchema })])

// DAL for complex reads
const getPostAnalytics = createQuery(async (ctx: DbContext<Database>, postId: number) => {
  const post = await ctx.db
    .selectFrom('posts')
    .where('id', '=', postId)
    .selectAll()
    .executeTakeFirst()

  const comments = await ctx.db
    .selectFrom('comments')
    .where('post_id', '=', postId)
    .selectAll()
    .execute()

  return {
    post,
    commentCount: comments.length,
    authors: [...new Set(comments.map(c => c.author_id))]
  }
})

// Use both patterns in same transaction
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    await orm.transaction(async ctx => {
      // Keep the write in the same transaction as the DAL read.
      const postRepo = orm.createRepository(createPostRepository)
        .withTransaction(ctx.db as import('kysely').Transaction<Database>)
      const post = await postRepo.create({
        title: 'New Post',
        user_id: 1,
        tenant_id: 'acme',
        status: 'draft'
      })

      // DAL for complex reads (same transaction, same RLS context)
      const analytics = await getPostAnalytics(ctx, post.id)

      console.log(`Created post with ${analytics.commentCount} comments`)
    })
  }
)
```
## v0.7에서 마이그레이션 {#migration-from-v07}

### 주요 변경 사항: `requireContext` 기본값 {#breaking-change-requirecontext-default}

**변경 사항:**
- v0.7.x: `requireContext` 기본값이 `false` (허용적)
- v0.8.0+: `requireContext` 기본값이 `true` (기본 보안 적용)

**변경 이유:**
이전 기본값은 RLS 컨텍스트 없이 쿼리를 실행할 수 있어 멀티테넌트 애플리케이션에서 의도치 않은 데이터 유출로 이어질 수 있었습니다. 새로운 기본값은 모든 쿼리가 적절한 컨텍스트를 갖도록 보장합니다.

**마이그레이션 전략:**

#### 전략 1: 모든 곳에 RLS 컨텍스트 추가(권장) {#strategy-1-add-rls-context-everywhere-recommended}

항상 RLS 컨텍스트를 제공하도록 애플리케이션을 업데이트합니다:

```typescript
// Before v0.8.0 (worked without context)
const posts = await postRepo.findAll()

// After v0.8.0 (requires context)
await rlsContext.runAsync(
  {
    auth: {
      userId: user.id,
      tenantId: user.tenantId,
      roles: user.roles
    },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
  }
)
```

**장점:** 가장 안전하며 명시적인 컨텍스트를 제공하고 런타임에 누락된 컨텍스트를 감지합니다
**단점:** 애플리케이션 전반에 걸쳐 코드 변경이 필요합니다

#### 전략 2: 백그라운드 작업에 시스템 컨텍스트 사용 {#strategy-2-use-system-context-for-background-jobs}

보안 기본값은 유지하되 권한이 필요한 작업에는 시스템 컨텍스트를 사용합니다:

```typescript
// Plugin config (secure defaults)
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])
const postRepo = orm.createRepository(createPostRepository)

// User requests (require context)
app.get('/api/posts', async (req, res) => {
  await rlsContext.runAsync(userContext, async () => {
    const posts = await postRepo.findAll()
    res.json(posts)
  })
})

// Background jobs (explicit system context)
async function cleanupJob() {
  await rlsContext.runAsync(
    {
      auth: { userId: 'system', roles: [], isSystem: true },
      timestamp: new Date()
    },
    async () => {
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**장점:** 기본 보안이 유지되며 권한이 필요한 접근의 의도가 명확합니다
**단점:** 백그라운드 작업을 시스템 컨텍스트로 감싸야 합니다

#### 전략 3: 보안 기본값 비활성화(권장하지 않음) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

`requireContext: false`를 명시적으로 설정하여 이전 동작으로 되돌립니다:

```typescript
// ⚠️ Not recommended - only for temporary migration
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,      // Restore old behavior
    allowUnfilteredQueries: true // Allow queries without context
  })
])
```

**장점:** 코드 변경이 필요하지 않습니다
**단점:** 안전하지 않으며 데이터가 유출될 수 있고 RLS의 목적을 훼손합니다

**이 방법은 마이그레이션 중 임시 조치로만 사용하고 이후 전략 1 또는 2로 전환하세요.**

### 주요 변경 사항: `skipTables` 제거 {#breaking-change-skiptables-removed}

**v0.8.0 변경 사항:**
- 지원 중단되었던 `skipTables` 옵션이 제거되었습니다
- 테이블 제외에는 대신 `excludeTables`를 사용하세요

**마이그레이션:**

<!-- doc-snippet: skip -->
```typescript
// ❌ No longer supported (removed in v0.8.0)
rlsPlugin({
  schema: rlsSchema,
  skipTables: ['migrations', 'audit_logs', 'system_config']
})

// ✅ Use excludeTables instead
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

**마이그레이션 체크리스트:**

1. 코드베이스에서 `skipTables`를 검색합니다
2. 모든 항목을 `excludeTables`로 교체합니다
3. 제외된 테이블이 여전히 RLS를 우회하는지 테스트합니다

### 마이그레이션 테스트 {#testing-your-migration}

v0.8.0으로 업그레이드한 후 다음 시나리오를 테스트하세요:

**1. 사용자 쿼리에 컨텍스트 필수**
```typescript
// Should throw RLSContextError (if requireContext: true)
try {
  await postRepo.findAll() // ❌ No context
} catch (error) {
  if (error instanceof RLSContextError) {
    console.log('✅ Correctly requires context')
  }
}
```

**2. 시스템 컨텍스트의 RLS 우회**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. 제외된 테이블의 RLS 우회**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. 사용자 컨텍스트의 올바른 필터링**
```typescript
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
    // Should only return posts for tenant 'acme'
    console.log('✅ RLS filtering works', posts.every(p => p.tenant_id === 'acme'))
  }
)
```
## 고급 기능 {#advanced-features}

RLS 플러그인은 복잡한 인가 시나리오를 위한 엔터프라이즈급 기능을 포함합니다. 아래 섹션에서는 주요 기능을 다루며, 전체 헬퍼 타입과 유틸리티 목록은 패키지의 인덱스 내보내기를 참고하세요.

### 컨텍스트 리졸버 {#context-resolvers}

정책 평가 전에 비동기 데이터(예: 조직 멤버십)를 미리 조회하고 캐싱합니다. 이를 통해 정책을 동기적이고 빠르게 유지할 수 있습니다.

```typescript
import {
  createResolverManager,
  createResolver,
  type EnhancedRLSContext
} from '@kysera/rls'

const orgResolver = createResolver({
  name: 'org-memberships',
  resolve: async (ctx) => {
    const memberships = await db
      .selectFrom('organization_members')
      .where('user_id', '=', ctx.auth.userId)
      .select(['organization_id', 'role'])
      .execute()
    return {
      resolvedAt: new Date(),
      organizationIds: memberships.map(m => m.organization_id)
    }
  },
  cacheKey: (ctx) => `rls:org:${ctx.auth.userId}`,
  cacheTtl: 300
})

const manager = createResolverManager({ parallelResolution: true })
manager.register(orgResolver)

// Resolve context before using RLS
const enhancedCtx = await manager.resolve(baseCtx)

await rlsContext.runAsync(enhancedCtx, async () => {
  // Policies can access ctx.auth.resolved.organizationIds synchronously
  const posts = await postRepo.findAll()
})
```

`cacheKey`는 특정 컨텍스트에 대해 캐싱을 비활성화하려면 `undefined`를 반환할 수 있으며, `cacheTtl`의 단위는 초입니다(기본값 300).

### 필드 수준 접근 제어 {#field-level-access-control}

마스킹을 지원하여 개별 컬럼에 대한 접근을 제어합니다.

:::caution{title="독립형 API"}
필드 수준 접근 제어는 **`rlsPlugin()`에 연결되어 있지 않으므로** 쿼리가 컬럼을
자동으로 마스킹하지 않습니다. 레지스트리와 프로세서를 직접 생성하고 쿼리 결과에
`maskRows()`를 수동으로 호출하세요.
:::

```typescript standalone
import {
  createFieldAccessRegistry,
  createFieldAccessProcessor,
  ownerOnly,
  rolesOnly,
  maskedField,
  rlsContext
} from '@kysera/rls'

const fieldSchema = {
  users: {
    fields: {
      email: ownerOnly('id'),
      salary: rolesOnly(['hr', 'admin']),
      // maskedField takes a masking FUNCTION and a read condition
      ssn: maskedField(
        () => '***-**-****',
        ({ row, auth }) => typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId
      )
    }
  }
}

const registry = createFieldAccessRegistry(fieldSchema)
// Optional second argument: defaultMaskValue used for inaccessible fields (default: null)
const processor = createFieldAccessProcessor(registry)

// Reads the active RLS context — call inside rlsContext.runAsync(...)
const rows = [{ id: 42, email: 'person@example.org', salary: 50000, ssn: 'private' }]
const masked = await rlsContext.runAsync(
  { auth: { userId: 42, roles: ['user'] } },
  () => processor.maskRows('users', rows, { includeMetadata: true })
)
// Each entry is a MaskedRow wrapper:
// { data: { ...row with masking applied }, maskedFields: ['ssn'], omittedFields: [] }
const safeRows = masked.map(m => m.data)
```

필드별 설정은 `{ read?, write?, maskedValue?, omitWhenHidden? }`이며(조건은 비동기일 수 있음), 테이블별 설정은 미설정 필드에 대한 `default: 'allow' | 'deny'`와 우회 역할인 `skipFor`를 지원합니다.

**프로세서 메서드** (컨텍스트는 항상 매개변수가 아닌 AsyncLocalStorage에서 가져옵니다):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (또는 그 배열)
- `validateWrite(table, data, existingRow?)` — `data`의 필드 중 쓰기가 허용되지 않는 필드가 있으면 `RLSPolicyViolation`을 던집니다
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — 예외를 던지는 대신 쓰기가 허용되지 않는 필드를 제거합니다
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

레지스트리는 `PolicyEvaluationContext`를 받아 `Promise<boolean>`을 반환하는 두 비동기 메서드 `canReadField(table, field, ctx)` 및 `canWriteField(table, field, ctx)`와 함께 `getFieldConfig`, `getTableConfig`, `getConfiguredFields`, `clear()`를 제공합니다.

**사전 정의된 패턴:**

- `ownerOnly(ownerField = 'id')` - 행 소유자만 읽기/쓰기 가능
- `ownerOrRoles(roles, ownerField = 'id')` - 소유자 또는 지정된 역할만 가능
- `rolesOnly(roles)` - 지정된 역할만 가능
- `readOnly(readCondition?)` - 읽기 가능(선택적 조건 게이트 적용), 쓰기는 항상 불가
- `neverAccessible()` - 읽기 및 쓰기 모두 불가(결과에서 필드가 생략됨)
- `maskedField(maskFn, readCondition)` - 읽기 조건을 통과하지 못하면 `maskFn(value)`를 적용
- `publicReadRestrictedWrite(writeCondition)` - 누구나 읽을 수 있으며, 쓰기는 조건으로 제한

### 관계 기반 접근 제어(ReBAC) {#relationship-based-access-control-rebac}

EXISTS 서브쿼리를 사용하여 관계 기반 접근을 정의합니다.

:::caution{title="독립형 API"}
ReBAC는 **`rlsPlugin()`에 연결되어 있지 않으므로** 가로챈 쿼리에 관계 정책이
적용되지 않습니다. 레지스트리와 트랜스포머를 직접 생성하고 `transform()`을 통해
쿼리를 수동으로 실행하세요.
:::

```typescript
import {
  createReBAcRegistry,
  createReBAcTransformer,
  shopOrgMembershipPath,
  allowRelation
} from '@kysera/rls'

const rebacSchema = {
  products: {
    relationships: [
      shopOrgMembershipPath('products', 'shop_id')
    ],
    policies: [
      allowRelation('read', 'products_shop_org_membership', ctx => ({
        user_id: ctx.auth.userId,
        status: 'active'
      }))
    ]
  }
}

const registry = createReBAcRegistry(rebacSchema)
const transformer = createReBAcTransformer(registry) // options?: { dialect?, qualifyColumns?, mainTableAlias? }

// Adds an EXISTS subquery for the relationship check
// (reads the RLS context from AsyncLocalStorage)
const products = await transformer
  .transform(db.selectFrom('products').selectAll(), 'products', 'read')
  .execute()
```

`transform(qb, table, operation = 'read')`는 일치하는 모든 관계 정책을 쿼리 빌더에 적용합니다. 디버깅이나 수동 SQL 조합을 위해 `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)`는 단일 정책의 EXISTS 조건에 대한 원시 `{ sql, params }`를 반환합니다.

`allowRelation(operation, relationshipPath, endCondition, options?)`와 `denyRelation(...)`은 종료 조건으로 일반 객체 또는 `(ctx) => Record<string, unknown>` 함수를 받으며(전용 종료 조건 타입은 없음), 선택적으로 `{ name?, priority? }`를 받을 수 있습니다. 거부(deny) 정책의 기본 우선순위는 100이며 `NOT EXISTS`를 생성합니다.

### 정책 조합 {#policy-composition}

재사용 가능한 정책 템플릿을 만듭니다.

```typescript
import {
  createTenantIsolationPolicy,
  createOwnershipPolicy,
  createSoftDeletePolicy,
  composePolicies
} from '@kysera/rls'

const tenantPolicy = createTenantIsolationPolicy({ tenantColumn: 'tenant_id' })
const ownerPolicy = createOwnershipPolicy({ ownerColumn: 'user_id' })
const softDeletePolicy = createSoftDeletePolicy({ deletedColumn: 'deleted_at' })

const combinedPolicy = composePolicies('post-access', [tenantPolicy, ownerPolicy, softDeletePolicy])

const schema = defineRLSSchema({
  posts: {
    policies: combinedPolicy.policies,
    defaultDeny: true
  }
})
```

**사전 구축된 템플릿** (각 템플릿은 `policies` 배열을 스키마에 연결할 수 있는 `ReusablePolicy`를 반환합니다):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — `tenantColumn`(기본값 `'tenant_id'`)으로 읽기를 필터링하며, `validateOnMutation: true`(기본값)일 때는 생성 시 호출자의 테넌트가 설정되는지와 업데이트 시 테넌트가 변경되지 않는지도 검증합니다
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — 행의 `ownerColumn`(기본값 `'owner_id'`)이 호출자와 일치할 때 `ownerOperations`(기본값 `['read', 'update', 'delete']`)를 허용하며, `canDelete: false`(기본값 `true`)로 설정하면 명시적 삭제 거부를 추가합니다
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — `filterOnRead: true`(기본값)일 때 `deletedColumn`(기본값 `'deleted_at'`)이 null인 행만 읽도록 필터링하고, `preventHardDelete: true`(기본값)일 때 삭제를 거부합니다
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — `statusColumn`(기본값 `'status'`) 기준으로 `publicStatuses`에 대한 공개 읽기를 허용하고 `editableStatuses`/`deletableStatuses` 외의 상태에 대한 업데이트/삭제를 거부합니다
- `createAdminPolicy(roles: string[])` — 지정된 역할에 대해 모든 작업을 허용합니다

**사용자 정의 템플릿 만들기:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — 원시 정책 정의를 이름 있는 `ReusablePolicy`로 감쌉니다
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — 한 번의 호출로 여러 정책 유형을 정의합니다. `allow`/`deny`는 작업별 조건 맵을 받고 `validate`는 `{ create?, update? }`를 받습니다

**조합 및 확장:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — 여러 템플릿의 정책들을 새로운 이름 아래 하나로 연결합니다
- `extendPolicy(base, additional: PolicyDefinition[])` — 템플릿에 정책을 추가합니다
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — 템플릿의 정책을 `name` 기준으로 교체합니다

### 감사 추적 {#audit-trail}

버퍼링 및 샘플링을 사용하여 모든 정책 결정을 기록합니다.

```typescript standalone
import {
  createAuditLogger,
  ConsoleAuditAdapter
} from '@kysera/rls'

const auditLogger = createAuditLogger({
  adapter: new ConsoleAuditAdapter({ format: 'json' }),
  bufferSize: 100,
  flushInterval: 5000,
  defaults: {
    logAllowed: false,
    logDenied: true
  },
  tables: {
    sensitive_data: { logAllowed: true }
  }
})

await auditLogger.logAllow('read', 'posts', 'ownership-allow')
await auditLogger.logDeny('delete', 'posts', 'status-check', {
  reason: 'Cannot delete published posts'
})
```

### 정책 테스트 {#policy-testing}

데이터베이스 없이 정책을 단위 테스트합니다.

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  createTestRow,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

it('should allow owner to update', async () => {
  const result = await tester.evaluate('posts', 'update', {
    auth: createTestAuthContext({ userId: 'user-1', roles: ['user'] }),
    row: createTestRow({ author_id: 'user-1' })
  })

  policyAssertions.assertAllowed(result)
})

it('should apply tenant filter', () => {
  const filters = tester.getFilters('posts', 'read', {
    auth: createTestAuthContext({ userId: 'user-1', tenantId: 'tenant-1' })
  })

  policyAssertions.assertFiltersInclude(filters, { tenant_id: 'tenant-1' })
})
```

### 조건부 정책 활성화 {#conditional-policy-activation}

환경, 피처 플래그 또는 시간 기반 동작을 위해 정책에 활성화 조건을 연결합니다.

```typescript standalone
import {
  allow, deny, filter, defineRLSSchema,
  whenEnvironment,
  whenFeature,
  whenTimeRange,
  whenCondition
} from '@kysera/rls'

const schema = defineRLSSchema({
  posts: {
    policies: [
      // Only in these environments (takes an ARRAY of environment names)
      whenEnvironment(['production'], () =>
        filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
      ),

      // Feature flag controlled (features can be a Set, array, or object map)
      whenFeature('strict-rls', () =>
        deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
      ),

      // Time window: start hour inclusive, end hour exclusive;
      // supports overnight ranges (e.g. 22 → 6)
      whenTimeRange(9, 18, () =>
        allow('create', ctx => ctx.auth.roles.includes('user'))
      ),

      // Arbitrary activation condition
      whenCondition(ctx => ctx.meta?.['betaUser'] === true, () =>
        allow('read', () => true)
      )
    ]
  }
})
```

각 헬퍼는 `policyFn`이 반환한 정책을 감싸 `activationCondition`을 설정하며, 이는 빌더가 `options.condition`을 통해 직접 받는 필드와 동일합니다:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

활성화 조건은 독립형 타입인 `PolicyActivationContext`를 전달받습니다(`PolicyEvaluationContext`를 확장하지 **않습니다**):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()`은 적용 시점에 정책이 해석되는 매 호출마다 활성화 조건을 평가합니다. 조건이 `false`를 반환하는 정책은 해당 호출에서 **없는 것**으로 취급됩니다. 즉 `defaultDeny` 아래에서 `allow`가 없으면 여전히 거부되고, `deny`/`filter`/`validate`가 없으면 단순히 제약을 가하지 않습니다.

활성화 컨텍스트는 호출마다 다음 소스로부터 구성됩니다:

- `environment` — 플러그인의 `activation.environment` 옵션이며, 없으면 `NODE_ENV` 환경 변수로 폴백합니다
- `features` — 플러그인의 `activation.features` 옵션입니다(피처 플래그에는 환경 변수 폴백이 없습니다)
- `timestamp` — 쿼리/변경 시점의 현재 시각입니다(따라서 `whenTimeRange` 게이트는 컨텍스트 생성 시각이 아니라 현재 시계를 따릅니다)
- `auth` / `meta` — 활성 RLS 컨텍스트입니다. `meta`는 플러그인의 정적 `activation.meta`와 컨텍스트의 요청별 `meta`를 병합하며 충돌 시 컨텍스트 값이 우선합니다

```typescript
const orm = await createORM(db, [
  rlsPlugin({
    schema,
    activation: {
      environment: config.env,          // default: NODE_ENV
      features: { 'strict-rls': true }, // Set, array, or object map
      meta: { region: 'eu' }
    }
  })
])
```

:::info{title="동기 전용, 오류 시 fail-active 동작"}
활성화 조건은 쿼리 변환 내부에서 실행되므로 반드시 **동기식**이어야 합니다. 비동기 조건은 플러그인 초기화 시(또는 `async`가 아닌 함수가 Promise를 반환한 경우 첫 사용 시) `RLSSchemaError`로 거부됩니다. 조건 실행 중 **예외가 발생하면** fail-closed로 동작하여 정책이 **활성 상태**로 간주됩니다(즉, 가장 제한적인 해석을 적용해 깨진 게이트가 의도치 않게 접근 권한을 넓히지 않도록 합니다). 이때 오류는 플러그인 로거를 통해 기록됩니다. 비동기 입력(플래그 서비스, 설정 스토어 등)은 정책을 정의하기 전에 미리 해석하여 클로저로 캡처하세요.
:::

### 데이터베이스 네이티브 RLS(`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

`@kysera/rls/native` 서브패스는 동일한 스키마에서 PostgreSQL 네이티브 RLS를 생성하여, 실행기를 우회하는 연결에 대해서도 데이터베이스가 격리를 강제하도록 합니다:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)`는 `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY`와 함께 `CREATE POLICY` 구문을 생성하고, `generateDropStatements(schema, options?)`는 해제 구문을 생성합니다. `using` / `withCheck` SQL을 포함한 `allow`/`deny` 정책만 변환되며(`deny`는 `AS RESTRICTIVE`가 되고 `role`은 `TO` 절이 됨), `filter`/`validate` 정책은 애플리케이션 측에 남습니다. 옵션: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })`는 생성기를 완전한 up/down 마이그레이션 스크립트로 감쌉니다.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — 트랜잭션 범위의 `set_config(..., true)`를 통해 `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions`, `app.is_system`을 설정하여 네이티브 정책이 `current_setting()`으로 읽을 수 있게 합니다.
- `clearPostgresContext(db)` — 해당 설정을 초기화합니다.

```typescript standalone
import type { Kysely } from 'kysely'
import { defineRLSSchema } from '@kysera/rls'
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  posts: { id: number; tenant_id: string; title: string }
}

// The built-in tenant helper expects a UUID. Set role to your application role.
const nativeSchema = defineRLSSchema<Database>({
  posts: {
    policies: [{
      type: 'allow',
      operation: 'read',
      condition: '',
      role: 'app_reader',
      using: 'tenant_id = rls_current_tenant_id()'
    }]
  }
})
const generator = new PostgresRLSGenerator()
const statements = [
  generator.generateContextFunctions(),
  ...generator.generateStatements(nativeSchema, { schemaName: 'public' })
]

// After installing the policies, set context on the transaction that reads the rows.
function readPosts(db: Kysely<Database>, userId: number, tenantId: string) {
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, { userId, tenantId })
    return trx.selectFrom('posts').selectAll().execute()
  })
}
```

## 참고 자료 {#see-also}

- [플러그인 개요](/ko/docs/plugins/overview)
- [플러그인 작성 가이드](/ko/docs/plugins/authoring-guide)
- [@kysera/rls API 레퍼런스](/ko/docs/api/rls)
- [@kysera/executor API 레퍼런스](/ko/docs/api/executor)
- [@kysera/dal API 레퍼런스](/ko/docs/api/dal)
- [Repository vs DAL 가이드](/ko/docs/guides/dal-vs-repository)
