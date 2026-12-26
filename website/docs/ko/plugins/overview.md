---
title: "플러그인 개요"
description: "Kysera 플러그인 시스템 개요"
slug: "/ko/docs/plugins/overview"
locale: "ko"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# 플러그인 시스템 {#plugin-system}

Kysera의 플러그인 시스템을 사용하면 코어 코드를 수정하지 않고도 Repository 기능을 확장할 수 있습니다. 모든 플러그인은 **@kysera/executor**의 통합 실행 계층(Unified Execution Layer)을 통해 동작하므로, Repository 패턴과 DAL 패턴 모두에서 일관된 동작을 제공합니다.

## 사용 가능한 플러그인 {#available-plugins}

| 플러그인                                   | 패키지                | 설명                                       |
| ------------------------------------------ | --------------------- | ------------------------------------------ |
| [Soft Delete](/ko/docs/plugins/soft-delete) | `@kysera/soft-delete` | 레코드를 실제로 제거하지 않고 삭제 표시    |
| [Audit](/ko/docs/plugins/audit)             | `@kysera/audit`       | 모든 데이터베이스 변경 사항과 이력 추적    |
| [Timestamps](/ko/docs/plugins/timestamps)   | `@kysera/timestamps`  | `created_at`/`updated_at` 자동 관리        |
| [RLS](/ko/docs/plugins/rls)                 | `@kysera/rls`         | 멀티 테넌트 앱을 위한 행 수준 보안(RLS)    |

## 플러그인 사용하기 {#using-plugins}

### Repository 패턴 기본 설정 {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### DAL 패턴 기본 설정 {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## 플러그인 아키텍처 {#plugin-architecture}

Kysera의 플러그인 시스템은 Repository 패턴과 DAL 패턴 모두에 통합 실행 계층을 제공하는 **@kysera/executor**를 기반으로 구축되었습니다. 플러그인은 검증되고 의존성과 우선순위에 따라 정렬되며, 여러 방식으로 기능을 확장할 수 있습니다:

### 1. 쿼리 인터셉션 {#1-query-interception}

실행 전에 쿼리 빌더를 수정합니다. **Repository 패턴과 DAL 패턴 모두에서** 동작합니다:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**인터셉트되는 연산:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Repository 확장 (Repository 전용) {#2-repository-extension-repository-only}

Repository에 새로운 메서드를 추가합니다:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### 플러그인 생명주기 {#plugin-lifecycle}

플러그인은 executor가 관리하는 전체 생명주기를 거칩니다:

1. **검증(Validation)**: 의존성, 충돌 및 순환 참조 여부를 검증합니다
2. **정렬(Ordering)**: 우선순위를 반영한 위상 정렬로 플러그인 실행 순서를 결정합니다
3. **초기화(Initialization)**: 순서대로 각 플러그인의 `onInit()`이 호출됩니다
4. **실행(Execution)**: 쿼리 인터셉션과 Repository 확장이 적용됩니다
5. **정리(Cleanup)**: executor가 파기될 때 `onDestroy()`가 호출됩니다(구현된 경우)

### 동작 방식 {#how-it-works}

1. **createORM** 또는 **createExecutor**가 플러그인을 검증하고 초기화합니다
2. **Executor**는 쿼리 빌딩 메서드를 가로채는 Proxy로 Kysely를 감쌉니다
3. **쿼리 인터셉션**은 `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`에 적용됩니다
4. **Repository 확장**은 `extendRepository()`를 통해 메서드를 추가합니다
5. **트랜잭션 래핑**은 트랜잭션 내에서도 플러그인 동작을 그대로 유지합니다
6. **정리(Cleanup)**는 executor 파기 시 `onDestroy()`를 통해 수행됩니다

**인터셉트되는 메서드:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## 플러그인 인터페이스 {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="별칭이 지정된 테이블"}
`interceptQuery`에서 컬럼 조건을 추가할 때는 `context.alias ?? context.table`로 한정하세요. 테이블에 별칭(alias)이 지정되면 SQL에서는 해당 별칭만 상관 이름(correlation name)으로 노출됩니다.
:::

## 플러그인 순서 {#plugin-order}

플러그인 실행 순서는 `resolvePluginOrder` 알고리즘으로 결정됩니다:

1. **위상 정렬**: 의존성을 가진 플러그인은 반드시 의존 대상 플러그인보다 나중에 실행됩니다
2. **우선순위**: 같은 레벨에서는 `priority`가 높은 플러그인이 먼저 실행됩니다(기본값: 0)
3. **동점 처리**: 안정성을 위해 이름의 알파벳순으로 정렬합니다

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="우선순위 가이드라인"}

- **1100**: 컨텍스트 플러그인(스키마 라우팅, 요청 스코핑) - 보안 플러그인이 해석된 컨텍스트를 읽을 수 있도록 보안 플러그인보다 먼저 실행됩니다. `@kysera/executor`의 내장 `schemaPlugin`이 여기서 실행됩니다
- **1000**: 보안 플러그인(RLS) - 다른 어떤 작업보다 먼저 접근 정책을 적용해야 합니다
- **500**: 필터 플러그인(soft-delete) - 보안 검사 이후 레코드를 필터링합니다
- **100**: 변환 플러그인(timestamps) - 데이터를 수정합니다
- **50**: 감사 플러그인 - 모든 변환이 끝난 뒤 최종 상태를 기록합니다
- **0**: 기본 우선순위
- **-100**: 디버그 플러그인 - 로깅, 프로파일링(가장 마지막에 실행)

이 계층 값들은 `@kysera/core`에서 `PLUGIN_PRIORITIES`(`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`)로 내보내집니다.
:::

## 플러그인 검증 {#plugin-validation}

**@kysera/executor** 패키지는 초기화 시 플러그인의 정확성을 보장하기 위해 검증을 수행합니다:

**검증 항목:**

- ✅ 중복된 플러그인 이름 없음
- ✅ 모든 의존성 존재 여부 확인
- ✅ 순환 의존성 없음(DFS로 탐지)
- ✅ 충돌하는 플러그인 없음

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**검증은 다음 시점에 자동으로 수행됩니다:**

- `createORM(db, plugins)` 호출 시(`createExecutor`를 통해)
- `createExecutor(db, plugins)` 직접 호출 시

executor 생성 중 플러그인의 `onInit()`이 예외를 던지면, 해당 실패는 `'INITIALIZATION_FAILED'` 타입의 `PluginValidationError`로 표면화됩니다.

## 커스텀 플러그인 만들기 {#creating-custom-plugins}

직접 플러그인을 만드는 자세한 방법은 [플러그인 작성 가이드](/ko/docs/plugins/authoring-guide)를 참고하세요.

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
