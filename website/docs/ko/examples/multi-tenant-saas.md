---
title: "멀티테넌트 SaaS"
description: "멀티테넌트 아키텍처 패턴"
slug: "/ko/docs/examples/multi-tenant-saas"
locale: "ko"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# 멀티테넌트 SaaS {#multi-tenant-saas}

RLS 플러그인을 사용하여 자동 테넌트 격리를 시연하는 엔터프라이즈 멀티테넌트 아키텍처입니다.

> **참고**: 이 예제는 `@kysera/rls` 플러그인을 사용하여 자동 테넌트 격리를 보여주는 CLI 데모 예제입니다. 다음 기능을 구현합니다:
>
> - ✅ 자동 테넌트 필터링을 위한 RLS 플러그인 (수동 `WHERE` 절 불필요)
> - ✅ `rlsContext.runAsync()`를 사용한 RLS 컨텍스트 관리
> - ✅ 자동 테넌트 격리가 적용된 완전한 CRUD 작업
> - ✅ 교차 테넌트 작업을 위한 시스템 컨텍스트 지원
> - ❌ 감사 로깅 미구현 (스키마만 정의됨)
> - ❌ users 리포지토리만 구현됨 (projects/tasks는 스키마만 정의됨)
>
> **참고**: 코드베이스에 `TenantContext` 클래스가 존재하지만 실제 구현에서는 사용되지 않습니다. 대신 이 예제에서는 `@kysera/rls`의 `rlsContext`를 사용합니다.

## 이 예제가 보여주는 내용 {#what-this-example-demonstrates}

이 예제는 RLS 플러그인을 사용하여 테넌트 격리를 구현하는 **프로덕션 환경에 적합한 패턴**을 보여줍니다:

- **판별자 컬럼(Discriminator Column) 패턴** - 행 수준 격리를 위해 `tenant_id` 컬럼 사용
- **자동 테넌트 필터링** - `filter`가 쿼리에서 읽거나 변경할 수 있는 행의 범위를 제한
- **RLS 컨텍스트 관리** - `rlsContext.runAsync()`를 사용하여 테넌트 범위 설정
- **교차 테넌트 보호** - 테스트로 검증된 테넌트 간의 완전한 격리
- **시스템 컨텍스트 지원** - 관리자/시스템 작업을 위해 RLS를 우회할 수 있는 기능
- **타입 안전한 리포지토리** - Kysely를 통한 완전한 TypeScript 지원

이 방식은 테넌트 필터를 수동으로 추가하는 것을 잊어버릴 위험을 없애주므로 프로덕션 애플리케이션에 권장되는 접근 방식입니다.

## 데이터베이스 스키마 {#database-schema}

실제 구현에서는 다음 TypeScript 스키마를 사용합니다(`src/db/schema.ts` 참조):

```typescript
interface Database {
  tenants: {
    id: Generated<number>
    name: string
    slug: string // unique identifier (e.g., 'acme-corp')
    plan: 'free' | 'pro' | 'enterprise'
    max_users: number
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  users: {
    id: Generated<number>
    tenant_id: number
    email: string
    name: string
    role: 'owner' | 'admin' | 'member'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  projects: {
    id: Generated<number>
    tenant_id: number
    name: string
    description: string | null
    status: 'active' | 'archived'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  tasks: {
    id: Generated<number>
    tenant_id: number
    project_id: number
    title: string
    description: string | null
    status: 'todo' | 'in_progress' | 'done'
    assigned_to: number | null
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  audit_logs: {
    id: Generated<number>
    tenant_id: number
    table_name: string
    entity_id: string
    operation: 'INSERT' | 'UPDATE' | 'DELETE'
    old_values: string | null // Note: string, not JSONB
    new_values: string | null // Note: string, not JSONB
    user_id: number | null
    created_at: Generated<Date>
  }
}
```

**구현 상태**:

- ✅ Users 리포지토리 - 테넌트 격리가 완전히 구현됨
- 📋 Projects, tasks, audit_logs - 스키마는 정의되었으나 리포지토리는 아직 구현되지 않음

## RLS 컨텍스트 관리 {#rls-context-management}

### rlsContext를 사용한 컨텍스트 설정 {#context-setup-with-rlscontext}

실제 구현에서는 `@kysera/rls`의 RLS 컨텍스트를 사용합니다(`src/index.ts` 참조).
여기에는 `users` 테이블만 표시되어 있지만, 예제의 전체 스키마는 `projects`, `tasks`, `audit_logs`에도 동일한 테넌트 필터를 적용합니다:

```typescript
import { rlsContext, rlsPlugin, defineRLSSchema, filter } from '@kysera/rls'
import { createExecutor } from '@kysera/executor'

// Define RLS schema with automatic tenant filtering (excerpt: users table;
// the example also covers projects, tasks, and audit_logs)
const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId }))
    ],
    defaultDeny: false
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true,
    allowUnfilteredQueries: false
  })
])

// Usage in CLI example - wrap operations in rlsContext.runAsync():
await rlsContext.runAsync(
  {
    auth: {
      userId: 1,
      roles: ['admin'],
      tenantId: 1, // Acme Corporation
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    const userRepo = createUserRepository(executor)

    // All queries automatically filtered by tenant_id = 1
    const users = await userRepo.findAll()
    // SELECT * FROM users WHERE tenant_id = 1 (automatic!)
  }
)
```

### 요청 미들웨어 (웹 앱 권장) {#request-middleware-recommended-for-web-apps}

> **참고**: 실제 예제는 CLI 애플리케이션입니다. 다음 Express 미들웨어는 RLS 플러그인을 사용하는 프로덕션 웹 애플리케이션에 권장되는 패턴입니다.

```typescript example
// Recommended pattern for Express applications
import { Request, Response, NextFunction } from 'express'
import { rlsContext } from '@kysera/rls'

export async function tenantMiddleware(req: Request, res: Response, next: NextFunction) {
  // Extract tenant from subdomain
  const subdomain = extractSubdomain(req.hostname)

  if (!subdomain) {
    return res.status(400).json({ error: 'Tenant not specified' })
  }

  // Look up tenant
  const tenant = await db
    .selectFrom('tenants')
    .where('slug', '=', subdomain)
    .selectAll()
    .executeTakeFirst()

  if (!tenant) {
    return res.status(404).json({ error: 'Tenant not found' })
  }

  // Set RLS context for this request
  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user?.id || 0,
        tenantId: tenant.id,
        roles: req.user?.roles || [],
        isSystem: false
      },
      timestamp: new Date()
    },
    next
  )
}

function extractSubdomain(hostname: string): string | null {
  // acme.app.com → acme
  const parts = hostname.split('.')
  if (parts.length >= 3) {
    return parts[0] ?? null
  }
  return null
}
```

## RLS 플러그인을 사용한 테넌트 범위 리포지토리 {#tenant-scoped-repository-with-rls-plugin}

실제 구현(`src/repositories/user.repository.ts` 참조)에서는 자동 테넌트 필터링을 위해 RLS 플러그인을 사용합니다:

```typescript example
import { rlsContext } from '@kysera/rls'
import type { Executor } from '@kysera/core'

export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      // Get tenant_id from RLS context
      const ctx = rlsContext.getContextOrNull()
      if (typeof ctx?.auth?.tenantId !== 'number') {
        throw new Error('RLS context with tenantId is required for create operations')
      }

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: ctx.auth.tenantId, // Use the verified numeric ID
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .updateTable('users')
        .set({
          ...validated,
          updated_at: new Date()
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async delete(id: number): Promise<void> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      await executor
        .deleteFrom('users')
        .where('id', '=', id)
        .execute()
    }
  }
}
```

**핵심 포인트**:

- **수동 테넌트 필터링 불필요** - RLS 플러그인이 자동으로 `WHERE tenant_id = ctx.auth.tenantId`를 추가합니다
- **`Executor`만 전달** - `TenantContext`나 테넌트 ID를 전달할 필요가 없습니다
- **자동 보안** - 모든 SELECT, UPDATE, DELETE 쿼리가 테넌트별로 필터링됩니다
- **명시적 INSERT** - INSERT 작업 시 `tenant_id`는 `rlsContext`에서 가져와 명시적으로 설정해야 합니다
- **선택적 유효성 검사** - 환경 변수를 기반으로 동작합니다
- **보안 버그 제거** - 테넌트 필터 추가를 누락할 위험이 없습니다

## 대안 패턴: 수동 테넌트 필터링 (예제에서는 미사용) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **중요**: `examples/multi-tenant-saas`의 실제 예제 구현에서는 위에서 설명한 대로 `@kysera/rls` 플러그인을 **사용합니다**. 하지만 더 명시적인 제어를 원한다면 수동 필터링을 사용하여 테넌트 격리를 구현할 수도 있습니다. 이 섹션에서는 학습 목적으로 수동 접근 방식을 보여주지만, 실수로 테넌트 필터 추가를 잊어버릴 수 있어 오류가 발생하기 쉽습니다.

### TenantContext를 사용한 수동 필터링 {#manual-filtering-with-tenantcontext}

코드베이스의 `src/middleware/tenant-context.ts`에 `TenantContext` 클래스가 존재하지만 실제 구현에서는 사용되지 않습니다. 수동 필터링에 이 클래스를 사용하는 방법은 다음과 같습니다:

```typescript example
import { TenantContext } from './middleware/tenant-context.js'

export function createUserRepository(executor: Executor<Database>, tenantContext: TenantContext) {
  const getTenantId = () => tenantContext.getTenantId()

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Manual filter - easy to forget!
        .executeTakeFirst()

      return row ? mapUserRow(row) : null
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: getTenantId(), // Manual injection
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set({ ...validated, updated_at: new Date() })
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Critical for security!
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    }
  }
}
```

**수동 필터링의 단점**:

- **오류 발생 가능성** - `.where('tenant_id', '=', getTenantId())`를 깜빡하기 쉽습니다
- **장황한 코드** - 모든 쿼리에 필터를 추가해야 합니다
- **보안 위험** - 단 하나의 필터만 누락되어도 테넌트 간 데이터가 유출될 수 있습니다
- **감사 어려움** - 모든 쿼리를 수동으로 검증해야 합니다

**RLS 플러그인의 장점 (예제에서 사용됨)**:

- **자동화** - 구성된 테이블에 대한 읽기, 수정 및 삭제 범위를 자동으로 필터링합니다
- **더 높은 안전성** - 리포지토리와 DAL 읽기 전반에 걸쳐 하나의 테넌트 정책을 사용합니다
- **더 깔끔한 코드** - 반복적인 WHERE 절이 필요 없습니다
- **시스템 컨텍스트** - 필요할 때 관리자 작업을 위해 손쉽게 우회할 수 있습니다

### ORM 패턴 사용 (현재 구현의 대안) {#with-orm-pattern-alternative-to-current-implementation}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

async function createUserReader(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const users = orm.createRepository(executor =>
    createSimpleRepository(executor, 'users', row => row)
  )

  // Call from the request handler after authentication and tenant resolution.
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => users.findAll())
}
```

### DAL 패턴 사용 {#with-dal-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').select(['id', 'email']).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, email: string) => {
  const tenantId = rlsContext.getTenantId()
  if (typeof tenantId !== 'number') throw new Error('Missing numeric tenant')
  // A SQL filter cannot supply INSERT values. Do not accept tenant_id from the body.
  return ctx.db.insertInto('users')
    .values({ email, tenant_id: tenantId })
    .returning(['id', 'email'])
    .executeTakeFirstOrThrow()
})

async function createUserAccess(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema })])
  return {
    list(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        getUsers(executor)
      )
    },
    // Invoke only after checking the caller may add users to this tenant.
    add(userId: number, tenantId: number, email: string) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        createUser(executor, email)
      )
    }
  }
}
```

**@kysera/rls 사용의 장점:**

- SQL 필터가 SELECT, UPDATE, DELETE의 범위를 좁힙니다. INSERT 시에는 테넌트를 명시적으로 제공합니다.
- 중앙 집중식 정책 정의
- `rlsContext.asSystemAsync()`를 통한 시스템 컨텍스트 지원
- 행 수준 접근 검증
- 필터 누락으로 인한 보안 버그 위험 감소

## 대안 패턴: @kysera/audit 플러그인 사용 {#alternative-pattern-using-kyseraaudit-plugin}

> **중요**: `examples/multi-tenant-saas`의 실제 예제에서는 감사 로깅 기능을 구현하지 **않습니다**. 스키마에(JSONB가 아닌 old_values/new_values용 `string` 컬럼을 가진) `audit_logs` 테이블 구조가 포함되어 있지만, 이를 위해 구성된 리포지토리 구현이나 플러그인은 없습니다. 이 섹션에서는 자체 애플리케이션에서 `@kysera/audit` 패키지를 사용하여 감사 로깅을 추가하는 방법을 보여줍니다.

```typescript
import { auditPlugin } from '@kysera/audit'

const audit = auditPlugin({
  getUserId: () => getCurrentUserId(),
  metadata: () => ({
    tenant_id: tenantContext.getTenantId(),
    ip: getCurrentRequest().ip
  })
})

const orm = await createORM(db, [audit])

// All changes logged with tenant context
```

**참고**: 애플리케이션에 감사 로깅을 구현할 때, 예제의 `audit_logs` 스키마가 old_values/new_values에 `string` 컬럼을 사용한다는 점을 기억하세요. 데이터를 저장하기 전에 `JSON.stringify`로 변환하거나, 데이터베이스가 지원하는 경우 JSONB를 사용하도록 스키마를 수정해야 합니다.

## 핵심 패턴 {#key-patterns}

1. **판별자 컬럼** - 모든 테넌트 범위 테이블에 `tenant_id` 포함
2. **자동 RLS 필터링** - `filter`가 쿼리에서 읽거나 변경할 수 있는 행의 범위를 제한
3. **RLS 컨텍스트 관리** - `rlsContext.runAsync()`를 사용하여 각 요청/작업의 테넌트 범위 설정
4. **명시적 INSERT tenant_id** - INSERT 작업의 경우 `rlsContext.getTenantId()`에서 `tenant_id`를 명시적으로 가져와 설정
5. **시스템 컨텍스트 지원** - 관리자 작업에서 테넌트 필터를 우회하려면 RLS 컨텍스트에서 `isSystem: true` 사용
6. **테넌트 격리** - 누락된 컨텍스트, 잘못된 테넌트, 그리고 읽기/쓰기 경로 모두를 테스트합니다. 원시 Kysely 호출은 애플리케이션 정책을 우회합니다.
7. **타입 안전성** - Kysely를 통한 완전한 TypeScript 지원

## 보안 고려 사항 {#security-considerations}

```typescript
// With RLS plugin, tenant filtering is automatic and enforced
await rlsContext.runAsync(
  {
    auth: {
      userId: req.user.id,
      tenantId: req.tenant.id, // From server-side tenant resolution, NEVER from client
      roles: req.user.roles,
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    // All queries automatically filtered - no way to forget!
    await executor
      .updateTable('users')
      .set(data)
      .where('id', '=', id)
      .execute()
    // WHERE tenant_id = req.tenant.id is added automatically by RLS plugin
  }
)

// CRITICAL: Never trust client-provided tenant ID
// Always resolve tenant server-side from:
// - Subdomain (acme.app.com → tenant lookup)
// - Verified JWT token
// - Session data
// - Database lookup

// For admin/system operations that need cross-tenant access
await rlsContext.runAsync(
  {
    auth: {
      userId: adminUserId,
      tenantId: 0,
      roles: ['system'],
      isSystem: true // Bypasses RLS filters
    },
    timestamp: new Date()
  },
  async () => {
    // Can access all tenants' data
    const allUsers = await executor.selectFrom('users').selectAll().execute()
  }
)
```

## 예제 실행하기 {#running-the-example}

실행 가능한 전체 애플리케이션은 저장소의 [examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas)에 있습니다.

```bash
# Clone the repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera/examples/multi-tenant-saas

# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb multitenant_example
export DATABASE_URL="postgresql://localhost/multitenant_example"

# Run migrations and seed test data (2 tenants with users, projects, tasks)
pnpm migrate
pnpm seed

# Run the example
pnpm dev
```

전체 안내는 앱의 [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme)를 참조하세요.
