---
title: "마이그레이션 가이드 v0.7 → v0.8"
description: "Kysera v0.7에서 v0.8로 업그레이드하기"
slug: "/ko/docs/guides/migration-v08"
locale: "ko"
canonicalId: "guides/migration-v08"
canonicalSha256: "bd0b5be69686c820"
---

# 마이그레이션 가이드: v0.7 → v0.8 {#migration-guide-v0-7-v0-8}

이 가이드는 Kysera v0.7에서 v0.8로의 마이그레이션을 다룹니다. v0.8은 지원 중단(deprecated)된 API를 제거하고 코드베이스 전반의 네이밍 규칙을 표준화하는 **대규모 정리(cleanup) 릴리스**입니다.

## 개요 {#overview}

**버전 0.8**은 다음과 같은 주요 호환성 변경 사항에 초점을 맞춘 릴리스입니다.

- **기본 보안(Secure-by-Default) RLS** - 보안 강화를 위해 `requireContext`의 기본값이 `true`로 변경되었습니다.
- **지원 중단된 API 제거** - v0.7에서 지원 중단되었던 모든 옵션과 타입 별칭(type alias)이 제거되었습니다.
- **네이밍 표준화** - 모든 패키지에서 `Dialect` 타입을 일관되게 사용하도록 통일했습니다.
- **더 깔끔한 API 표면** - 임포트(import) 경로를 단순화하고 레거시 내보내기(export)를 줄였습니다.

:::warning{title="호환성이 깨지는 변경 사항"}
v0.8에서는 v0.7에서 지원 중단된 모든 API가 제거됩니다. 아직 지원 중단된 API에서 마이그레이션하지 않았다면 **먼저 v0.7 마이그레이션 가이드를 검토**한 뒤, 이 가이드를 따라 v0.8 업그레이드를 완료하세요.
:::

## v0.8의 변경 사항 {#whats-changed-in-v08}

### 1. 커서 인코딩의 암호화 모듈 지연 로딩 {#1-cursor-encoding-now-lazy-loads-crypto}

`paginateCursor` 및 `paginateCursorSimple` 내부의 커서 인코딩이 이제 커서 보안 메커니즘을 지연 로딩(lazy-load)하므로, 커서 서명이나 암호화가 실제로 사용될 때만 `node:crypto`를 불러옵니다. 이를 통해 서명된 커서가 필요하지 않은 사용자 환경에서도 크로스 런타임 호환성(Node.js, Bun, Deno)을 유지할 수 있습니다.

호출부(call-site) 변경은 필요하지 않습니다. 두 페이지네이션 함수 모두 이미 비동기로 동작하며, 커서는 `pagination.nextCursor`와 `cursor` 옵션을 통해 불투명 문자열(opaque string) 형태로 그대로 전달됩니다. (`encodeCursor`/`decodeCursor`는 내부 헬퍼 함수이며 `@kysera/core`의 공개 export로 제공된 적이 없습니다.)

### 2. 커서 암호화 기능의 서브패스 내보내기(Subpath Export) 제공 {#2-cursor-crypto-available-as-subpath-export}

커서 서명 및 암호화 기능이 필요하지 않은 환경에서 `node:crypto`가 불필요하게 포함되는 것을 방지하기 위해, 이제 전용 서브패스 내보내기(subpath export)를 통해 해당 함수를 제공합니다.

```typescript
// Import cursor crypto functions directly
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'
```

`CursorSecurityOptions` 타입은 계속해서 메인 `@kysera/core` 진입점에서 재내보내기(re-export)됩니다.

### 3. RLS 플러그인: `requireContext` 기본값이 `true`로 변경 {#3-rls-plugin-requirecontext-now-defaults-to-true}

**영향:** 보안 개선 사항입니다.

보안 강화를 위해 RLS 플러그인이 이제 기본적으로 컨텍스트를 강제합니다. 이전에는 RLS 컨텍스트 없이 실행된 쿼리가 필터링 없이 그대로 실행되어 멀티테넌트 애플리케이션에서 의도치 않은 데이터 유출로 이어질 수 있었습니다.

**영향:** 애플리케이션에 RLS 컨텍스트 없이 실행되는 코드 경로(예: 백그라운드 작업, 시스템 작업)가 있다면 다음 중 하나를 수행해야 합니다.
- `rlsContext.asSystemAsync()`로 감싸기 (권장)
- 또는 플러그인 옵션에서 `requireContext: false`를 명시적으로 설정하기

### 4. RLS 플러그인: `skipTables` 옵션 제거 {#4-rls-plugin-skiptables-option-removed}

RLS 플러그인에서 지원 중단되었던 `skipTables` 옵션이 완전히 제거되었습니다. 이 옵션은 v0.7.x에서 의미를 더 명확히 전달하는 `excludeTables` 옵션으로 대체되면서 지원 중단된 바 있습니다.

**영향:** 아직 `skipTables`를 사용하고 있다면 v0.8에서 코드가 정상 동작하지 않습니다.

### 5. `DatabaseDialect` 타입 별칭 제거 {#5-databasedialect-type-alias-removed}

여러 패키지에서 `DatabaseDialect` 타입 별칭이 제거되었습니다.
- `@kysera/dialects`
- `@kysera/testing`
- 해당 타입을 재내보내기하던 기타 패키지

**영향:** `Dialect` 대신 `DatabaseDialect`를 임포트하고 있다면 TypeScript 오류가 발생합니다.

### 6. 더 깔끔해진 패키지 내보내기(Exports) {#6-cleaner-package-exports}

v0.8에서는 레거시 재내보내기(re-export)를 제거하고 모든 패키지의 공개 API 표면을 표준화했습니다.

**영향:** 문서화되지 않았거나 내부용으로 사용되던 일부 임포트 경로가 더 이상 작동하지 않을 수 있습니다.

## 호환성이 깨지는 변경 사항 {#breaking-changes}

:::danger{title="필수 조치 사항"}
v0.7에서 지원 중단된 모든 API가 제거되었습니다. v0.8로 업그레이드하기 전에 코드를 반드시 수정해야 합니다.
:::

### 3. RLS 플러그인: `requireContext` 기본값이 `true`로 변경 {#3-rls-plugin-requirecontext-now-defaults-to-true-1}

**변경 내용:**
`requireContext` 옵션의 기본값이 `false`에서 `true`로 변경되었습니다. 이는 의도치 않은 데이터 유출을 방지하기 위한 보안 개선 조치입니다.

**이전 (v0.7.x - 허용적인 기본값):**
```typescript
// Queries without RLS context ran unfiltered (potential data leak!)
const postRepo = orm.createRepository(createPostRepository)
await postRepo.findAll() // ⚠️ No context = no filtering
```

**이후 (v0.8.0 - 안전한 기본값):**
```typescript
const postRepo = orm.createRepository(createPostRepository)

// Option 1: Always run within RLS context (recommended)
await rlsContext.runAsync(userContext, async () => {
  await postRepo.findAll() // ✅ Properly filtered
})

// Option 2: Use system context for privileged operations
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // ✅ Explicit bypass
})

// Option 3: Opt out of secure defaults (not recommended)
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,       // Restore old behavior
    allowUnfilteredQueries: true // Allow unfiltered access
  })
])
```

**마이그레이션 단계:**
1. RLS 컨텍스트를 설정하지 않는 코드 경로(백그라운드 작업, cron 작업, 시스템 작업)를 식별합니다.
2. 명시적인 권한 있는 접근(privileged access)을 위해 해당 코드를 `rlsContext.asSystemAsync()`로 감쌉니다.
3. 이전 동작이 꼭 필요한 경우 `requireContext: false`를 설정합니다(권장하지 않음).

### 4. RLS 플러그인: `skipTables` 제거 {#4-rls-plugin-skiptables-removed}

**변경 내용:**
RLS 플러그인 설정에서 더 이상 `skipTables` 옵션을 사용할 수 없습니다.

**이전 (v0.7.x - 지원 중단 경고 표시):**
<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'audit_trail']  // ❌ Removed in v0.8
  })
])
```

**이후 (v0.8.0):**
```typescript
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'audit_trail']  // ✅ Use this instead
  })
])
```

**마이그레이션 단계:**
1. 코드베이스에서 `skipTables`가 사용된 모든 위치를 찾습니다.
2. `excludeTables`로 이름을 변경합니다(기능은 동일합니다).
3. 그 외에 필요한 변경 사항은 없으며 옵션은 동일한 방식으로 동작합니다.

**검색 패턴:**
```bash
# Find all uses of skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"
```

### 5. `DatabaseDialect` 타입 별칭 제거 {#5-databasedialect-type-alias-removed-1}

**변경 내용:**
`DatabaseDialect` 타입 별칭이 제거되었습니다. 대신 `@kysera/core`의 `Dialect`를 사용하세요.

**이전 (v0.7.x - 지원 중단 안내 표시):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'  // ❌ Removed in v0.8
import { DatabaseDialect } from '@kysera/testing'   // ❌ Removed in v0.8

function query(dialect: DatabaseDialect) {
  // ...
}
```

**이후 (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { Dialect } from '@kysera/core'  // ✅ Use this instead

// Or use the re-exported version for convenience
import { Dialect } from '@kysera/dialects'  // ✅ Re-exported from @kysera/core
import { Dialect } from '@kysera/testing'   // ✅ Re-exported from @kysera/core

function query(dialect: Dialect) {
  // ...
}
```

**마이그레이션 단계:**
1. `DatabaseDialect`를 임포트하는 모든 위치를 찾습니다.
2. 같은 패키지에서 `Dialect`로 교체합니다(이제 `@kysera/core`에서 재내보내기됩니다).
3. 원한다면 `@kysera/core`에서 직접 임포트할 수도 있습니다.

**TypeScript 마이그레이션 패턴:**
```typescript
// Use TypeScript's rename feature in VS Code:
// 1. Place cursor on "DatabaseDialect"
// 2. Press F2 (Rename Symbol)
// 3. Type "Dialect"
// 4. Press Enter

// Or use find-and-replace:
// Find:    import { DatabaseDialect } from
// Replace: import { Dialect } from
```

**검색 패턴:**
```bash
# Find all uses of DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

## 마이그레이션 단계 {#migration-steps}

### 1단계: v0.7 지원 중단(Deprecation) 항목 검토 {#step-1-review-v07-deprecations}

v0.8로 업그레이드하기 전에 v0.7의 모든 지원 중단 항목에서 마이그레이션했는지 확인하세요.

**지원 중단된 API 확인:**
```bash
# Check for skipTables
grep -r "skipTables" --include="*.ts" --include="*.js"

# Check for DatabaseDialect
grep -r "DatabaseDialect" --include="*.ts" --include="*.d.ts"
```

일치하는 항목이 발견되면 위의 **호환성이 깨지는 변경 사항** 섹션에 안내된 마이그레이션 단계를 따르세요.

### 2단계: 의존성 업데이트 {#step-2-update-dependencies}

모든 Kysera 패키지를 v0.8.x로 업데이트합니다.

```bash
# Update all packages
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5
```

**피어 의존성(Peer Dependencies):**
피어 의존성도 최신 상태인지 확인합니다.

```bash
# Kysely (v0.8 requires >=0.28.14; >=0.29.0 arrived with v0.9)
pnpm add kysely@latest

# Zod (if using Repository validation)
pnpm add zod@latest
```

### 3단계: RLS 플러그인 설정 업데이트 {#step-3-update-rls-plugin-configuration}

모든 `skipTables` 옵션을 `excludeTables`로 교체합니다.

**이전 (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    skipTables: ['system_logs', 'migrations', 'audit_trail']  // ❌ Old option
  })
])
```

**이후 (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { RLSSchema } from '@kysera/rls'

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['system_logs', 'migrations', 'audit_trail']  // ✅ New option
  })
])
```

**자동 마이그레이션:**
```bash
# Find and replace in all TypeScript files
find . -name "*.ts" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +
```

### 4단계: 타입 임포트(Import) 업데이트 {#step-4-update-type-imports}

`DatabaseDialect`를 `Dialect`로 교체합니다.

**이전 (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { DatabaseDialect } from '@kysera/dialects'
import type { DatabaseDialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: DatabaseDialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**이후 (v0.8.0):**
```typescript
import { Dialect } from '@kysera/dialects'
import type { Dialect as TestDialect } from '@kysera/testing'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: TestDialect) {
  // ...
}
```

**또는 @kysera/core에서 직접 임포트:**
```typescript
import type { Dialect } from '@kysera/core'

function createAdapter(dialect: Dialect) {
  // ...
}

function setupTest(dialect: Dialect) {
  // ...
}
```

**자동 마이그레이션:**
```bash
# Find and replace DatabaseDialect imports
find . -name "*.ts" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +
```

### 5단계: 타입 검사 실행 {#step-5-run-type-checking}

임포트와 옵션을 업데이트한 후 타입 오류가 없는지 확인합니다.

```bash
# Run TypeScript compiler
pnpm typecheck

# Or if using Turborepo
turbo typecheck
```

**자주 발생하는 타입 오류:**

1. **excludeTables 누락:**
   ```
   Error: Property 'skipTables' does not exist on type 'RLSPluginOptions'
   ```
   **해결 방법:** `skipTables`를 `excludeTables`로 교체합니다.

2. **알 수 없는 타입 DatabaseDialect:**
   ```
   Error: Cannot find name 'DatabaseDialect'
   ```
   **해결 방법:** 대신 `Dialect`를 임포트합니다.

### 6단계: 테스트 업데이트 {#step-6-update-tests}

테스트 코드에서 지원 중단된 API를 참조하고 있다면 함께 업데이트합니다.

**이전 (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { DatabaseDialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: DatabaseDialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        skipTables: ['system_logs']  // ❌ Old option
      })
    ])

    // Test code...
  })
})
```

**이후 (v0.8.0):**
```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, filter } from '@kysera/rls'
import type { Dialect } from '@kysera/testing'

describe('RLS Tests', () => {
  const testDialect: Dialect = 'postgres'

  it('excludes system tables', async () => {
    const executor = await createExecutor(db, [
      rlsPlugin({
        schema: { users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] } },
        excludeTables: ['system_logs']  // ✅ New option
      })
    ])

    // Test code...
  })
})
```

### 7단계: 전체 테스트 스위트 실행 {#step-7-run-full-test-suite}

v0.8에서 모든 테스트가 통과하는지 확인합니다.

```bash
# Run all tests
pnpm test

# Run with coverage
pnpm test:coverage

# Test against all databases
pnpm test:multi-db
```

### 8단계: 문서 업데이트 (해당하는 경우) {#step-8-update-documentation-if-applicable}

내부 문서나 코드 예제를 관리하고 있다면 다음 사항을 반영하세요.

1. 모든 `skipTables` 참조 → `excludeTables`로 업데이트
2. 모든 `DatabaseDialect` 참조 → `Dialect`로 업데이트
3. 예제의 버전 번호를 v0.8.x로 업데이트

## 전체 마이그레이션 예제 {#complete-migration-example}

모든 변경 사항이 함께 적용된 전체 예제는 다음과 같습니다.

**이전 (v0.7.x):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { DatabaseDialect } from '@kysera/dialects'  // ❌ Old type
import type { RLSSchema } from '@kysera/rls'

const dialect: DatabaseDialect = 'postgres'  // ❌ Old type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      skipTables: ['migrations', 'system_logs']  // ❌ Old option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

**이후 (v0.8.0):**
<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { rlsPlugin, filter, allow } from '@kysera/rls'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Dialect } from '@kysera/dialects'  // ✅ New type
import type { RLSSchema } from '@kysera/rls'

const dialect: Dialect = 'postgres'  // ✅ New type

const rlsSchema: RLSSchema = {
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx => ctx.auth.userId === ctx.row.created_by)
    ]
  },
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ]
  }
}

async function setupDatabase() {
  const executor = await createExecutor(db, [
    softDeletePlugin(),
    rlsPlugin({
      schema: rlsSchema,
      excludeTables: ['migrations', 'system_logs']  // ✅ New option
    })
  ])

  const orm = await createORM(executor, [])
  return { executor, orm }
}
```

## 호환성이 깨지는 변경 사항 요약 {#breaking-changes-summary}

v0.8.0의 호환성이 깨지는 변경 사항 전체 목록입니다.

### @kysera/core {#kyseracore}

| 변경 항목                          | 이전 동작                    | 새 동작                                             |
| ---------------------------------- | ---------------------------- | --------------------------------------------------- |
| 내부 커서 인코딩                   | 암호화 모듈을 즉시 로딩      | 암호화 모듈을 지연 로딩 (공개 API 변경 없음)        |
| 커서 암호화 서브패스               | 제공되지 않음                | `@kysera/core/cursor-crypto`를 통해 제공            |

### @kysera/rls {#kyserarls}

| 변경 항목                        | 이전 동작                 | 새 동작                                           |
| -------------------------------- | ------------------------- | ------------------------------------------------- |
| `requireContext` 기본값          | `false` (허용적)          | `true` (기본 보안 적용)                           |
| `skipTables` 옵션                | 지원 중단되었으나 사용 가능 | **제거됨** - `excludeTables` 사용                 |

### 타입 별칭 {#type-aliases}

| 제거된 타입         | 대체 타입   | 패키지               |
| ------------------- | ----------- | -------------------- |
| `DatabaseDialect`   | `Dialect`   | `@kysera/dialects`   |
| `DatabaseDialect`   | `Dialect`   | `@kysera/testing`    |

**참고:** `Dialect`는 `@kysera/core`에서 내보내지며, 편의를 위해 `@kysera/dialects`와 `@kysera/testing`에서도 재내보내기됩니다.

## 문제 해결 {#troubleshooting}

### 문제: "RLSContextError: RLS context required" {#issue-rlscontexterror-rls-context-required}

**전체 오류:**
```
RLSContextError: RLS context required but not found.
Ensure code runs within rlsContext.runAsync() or use rlsContext.asSystemAsync() for system operations.
```

**원인:** v0.8.0으로 업그레이드한 후(기본값이 `requireContext: true`임) RLS 컨텍스트 없이 쿼리를 실행했습니다.

**해결 방법:**

```typescript
const postRepo = orm.createRepository(createPostRepository)

// Solution 1: Wrap in RLS context (for user operations)
await rlsContext.runAsync(
  { auth: { userId: user.id, tenantId: user.tenantId, roles: user.roles }, timestamp: new Date() },
  async () => {
    await postRepo.findAll()
  }
)

// Solution 2: Use system context (for background jobs)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll()
})

// Solution 3: Opt out of secure defaults (not recommended)
rlsPlugin({
  schema: rlsSchema,
  requireContext: false,
  allowUnfilteredQueries: true
})
```

### 문제: "Property 'skipTables' does not exist" {#issue-property-skiptables-does-not-exist}

**전체 오류:**
```
Property 'skipTables' does not exist on type 'RLSPluginOptions'.
Did you mean 'excludeTables'?
```

**원인:** 제거된 `skipTables` 옵션을 사용하고 있습니다.

**해결 방법:** `excludeTables`로 교체하세요.

<!-- doc-snippet: skip -->
```typescript
// Before
rlsPlugin({ schema, skipTables: ['logs'] })

// After
rlsPlugin({ schema, excludeTables: ['logs'] })
```

### 문제: "Cannot find name 'DatabaseDialect'" {#issue-cannot-find-name-databasedialect}

**전체 오류:**
```
Cannot find name 'DatabaseDialect'. Did you mean 'Dialect'?
```

**원인:** 제거된 `DatabaseDialect` 타입을 임포트하고 있습니다.

**해결 방법:** 대신 `Dialect`를 임포트하세요.

<!-- doc-snippet: skip -->
```typescript
// Before
import type { DatabaseDialect } from '@kysera/dialects'

// After
import type { Dialect } from '@kysera/dialects'
// Or
import type { Dialect } from '@kysera/core'
```

### 문제: 업그레이드 후 빌드 실패 {#issue-build-fails-after-upgrade}

**원인:** 오래된 타입 정의나 캐시된 빌드 결과물이 남아 있습니다.

**해결 방법:** 캐시를 정리하고 다시 빌드하세요.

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

### 문제: 마이그레이션 후 테스트 실패 {#issue-tests-fail-after-migration}

**원인:** 테스트 유틸리티나 목(mock)에서 지원 중단된 API를 사용하고 있습니다.

**해결 방법:** 테스트 파일에서 지원 중단된 API를 검색하세요.

```bash
# Find deprecated APIs in tests
grep -r "skipTables" test/ --include="*.ts"
grep -r "DatabaseDialect" test/ --include="*.ts"
```

그런 다음 위의 마이그레이션 단계에 따라 업데이트합니다.

### 문제: 서드파티 플러그인이 작동하지 않음 {#issue-third-party-plugins-dont-work}

**원인:** 서드파티 플러그인이 아직 지원 중단된 API를 사용하고 있을 수 있습니다.

**해결 방법:**
1. 해당 플러그인에 v0.8 호환 버전이 있는지 확인합니다.
2. 플러그인 작성자에게 v0.8 지원을 위한 업데이트를 요청합니다.
3. 플러그인이 더 이상 유지보수되지 않는다면 포크(fork)하여 직접 업데이트하는 것을 고려합니다.

**임시 해결 방법:**
플러그인이 업데이트될 때까지 v0.7.x를 유지하거나 공식 Kysera 플러그인으로 마이그레이션하세요.
## 마이그레이션 체크리스트 {#migration-checklist}

이 체크리스트를 사용하여 마이그레이션이 빠짐없이 완료되었는지 확인하세요:

- [ ] **package.json 업데이트** - 모든 Kysera 패키지를 ^0.8.0으로 업데이트
- [ ] **RLS 컨텍스트 처리** - 모든 쿼리가 `rlsContext.runAsync()` 내에서 실행되거나 시스템 작업에 `asSystemAsync()`를 사용하도록 보장
- [ ] **skipTables 교체** - 모든 사용처를 `excludeTables`로 교체
- [ ] **DatabaseDialect 교체** - 모든 사용처를 `Dialect`로 교체
- [ ] **import 문 업데이트** - 올바른 패키지에서 `Dialect`를 import
- [ ] **타입 체크 실행** - TypeScript 오류가 없음
- [ ] **테스트 업데이트** - 모든 테스트 파일 마이그레이션(테스트에서 RLSContextError 확인)
- [ ] **테스트 스위트 실행** - 모든 테스트 통과
- [ ] **문서 업데이트** - 내부 문서 업데이트(해당하는 경우)
- [ ] **변경 로그 검토** - 패키지별 변경 사항 확인

## 자동 마이그레이션 스크립트 {#automated-migration-script}

이 bash 스크립트를 사용하면 마이그레이션 작업의 대부분을 자동화할 수 있습니다:

```bash
#!/bin/bash

# kysera-v08-migrate.sh - Automated migration to v0.8.0

echo "🔄 Migrating to Kysera v0.8.0..."

# 1. Replace skipTables with excludeTables
echo "📝 Replacing skipTables with excludeTables..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/skipTables:/excludeTables:/g' {} +

# 2. Replace DatabaseDialect with Dialect
echo "📝 Replacing DatabaseDialect with Dialect..."
find . -name "*.ts" -not -path "*/node_modules/*" -exec sed -i '' 's/DatabaseDialect/Dialect/g' {} +

# 3. Update package.json
echo "📦 Updating dependencies..."
pnpm add @kysera/core@^0.8.5 \
         @kysera/executor@^0.8.5 \
         @kysera/repository@^0.8.5 \
         @kysera/dal@^0.8.5 \
         @kysera/soft-delete@^0.8.5 \
         @kysera/rls@^0.8.5 \
         @kysera/audit@^0.8.5 \
         @kysera/timestamps@^0.8.5 \
         @kysera/dialects@^0.8.5 \
         @kysera/testing@^0.8.5

# 4. Clear cache and rebuild
echo "🧹 Clearing cache..."
turbo daemon clean
rm -rf node_modules/.cache

# 5. Run type checking
echo "🔍 Running type check..."
pnpm typecheck

# 6. Run tests
echo "🧪 Running tests..."
pnpm test

echo "✅ Migration complete!"
echo ""
echo "⚠️  Please review the changes and verify all tests pass."
echo "📚 See migration guide: https://kysera.dev/docs/guides/migration-v08"
```

**사용법:**
```bash
# Make script executable
chmod +x kysera-v08-migrate.sh

# Run migration
./kysera-v08-migrate.sh
```

**참고:** 커밋하기 전에 자동 변경된 내용을 반드시 검토하세요!

## 다음 단계 {#next-steps}

v0.8 마이그레이션을 성공적으로 완료한 후 다음 단계를 진행하세요:

1. **변경 로그 검토:** [v0.8.0 릴리스 노트](https://github.com/kysera-dev/kysera/releases/tag/v0.8.0)
2. **CI/CD 업데이트:** 배포 파이프라인이 v0.8.x를 사용하도록 설정
3. **이슈 모니터링:** 프로덕션 환경에서 예외 케이스가 발생하는지 확인
4. **다음 업그레이드 계획:** v0.9가 출시되었습니다 — [마이그레이션 가이드 v0.8 → v0.9](/ko/docs/guides/migration-v09)를 참고하세요

## 도움말 {#getting-help}

마이그레이션 중 문제가 발생하면 다음을 참고하세요:

- **문서:** [API 레퍼런스](/ko/docs/api/overview) 확인
- **GitHub Issues:** [버그 제보 또는 질문하기](https://github.com/kysera-dev/kysera/issues)

## 관련 문서 {#see-also}

- [마이그레이션 가이드 v0.6 → v0.7](/ko/docs/guides/migration-v07) - 이전 마이그레이션 가이드
- [RLS 플러그인](/ko/docs/plugins/rls) - 행 수준 보안(Row-Level Security) 문서
- [Dialects API](/ko/docs/api/dialects) - 데이터베이스 방언(Dialect) 지원
- [테스트 가이드](/ko/docs/guides/testing) - 테스트 모범 사례
- [모범 사례](/ko/docs/guides/best-practices) - 프로덕션 패턴
- [변경 로그](https://github.com/kysera-dev/kysera/blob/main/CHANGELOG.md) - 전체 변경 로그
