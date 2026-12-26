---
title: "@kysera/executor"
description: "통합 실행 계층 API 레퍼런스"
slug: "/ko/docs/api/executor"
locale: "ko"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Kysera용 통합 실행 계층(Unified Execution Layer) — Repository 패턴과 DAL 패턴 모두에서 플러그인이 원활하게 동작하도록 지원하는 플러그인 인식 Kysely 래퍼입니다.

## 설치 {#installation}

```bash
npm install @kysera/executor kysely
```

## 개요 {#overview}

**의존성:** 없음 (peer: kysely >=0.29.0)

`@kysera/executor`는 Repository 패턴과 DAL 패턴 모두에서 매끄럽게 동작하는 통합 플러그인 시스템을 제공합니다. 전체 타입 안전성을 유지하고 플러그인이 활성화되지 않았을 때는 오버헤드가 전혀 없도록 하면서 Kysely 인스턴스를 플러그인 인터셉션 기능으로 감쌉니다.

## 주요 기능 {#key-features}

- **통합 플러그인 시스템** - Repository와 DAL 모두를 위한 단일 플러그인 아키텍처
- **제로 오버헤드** - 인터셉터 플러그인이 등록되지 않은 경우 성능 저하 없음
- **타입 안전성** - Kysely 타입을 그대로 보존하는 완전한 TypeScript 지원
- **트랜잭션 지원** - 트랜잭션 전반에 걸쳐 플러그인이 자동으로 전파됨
- **플러그인 검증** - 충돌, 누락된 의존성 및 순환 의존성 감지
- **크로스 런타임** - Node.js, Bun, Deno에서 동작

## 빠른 시작 {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**인터셉트되는 메서드:**

실행기(executor)는 플러그인을 적용하기 위해 다음 Kysely 메서드를 인터셉트합니다:

- `selectFrom(table)` - SELECT 쿼리
- `insertInto(table)` - INSERT 쿼리
- `updateTable(table)` - UPDATE 쿼리
- `deleteFrom(table)` - DELETE 쿼리
- `replaceInto(table)` - MySQL REPLACE 쿼리
- `mergeInto(table)` - SQL MERGE 쿼리 (Kysely 0.28+)

**테이블 참조 형식:**

Kysely가 허용하는 모든 문자열 형식을 인식합니다. 허용 목록(allowlist)이 계속 일치할 수 있도록 플러그인에는 항상 *기본(base)* 테이블 이름이 전달되며, 올바른 컬럼 한정을 위한 별칭(alias)도 함께 제공됩니다:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → `context.schema = 'auth'` 추가
- `['users as u', 'posts']` (cross join) → 각 항목마다 플러그인이 한 번씩 실행됨
- 서브쿼리 / 동적 빌더 인자는 인터셉션 없이 그대로 통과

컬럼 조건을 추가하는 플러그인은 반드시 `context.alias ?? context.table`로 한정해야 합니다(테이블에 별칭이 지정되면 SQL은 상관 이름으로 별칭만 노출하기 때문입니다).
원본 표현식은 `context.tableExpression`으로 제공되며, 커스텀 도구를 위해 `parseTableReference(expression)`이 내보내집니다.

**파생 인스턴스 (kysely 0.29 지원 범위):**

파생 인스턴스를 반환하는 Kysely API도 다시 래핑되므로 플러그인 인터셉션이 조용히 손실되지 않습니다:

- `withSchema()` — 스키마 컨텍스트와 함께 다시 프록시됨 (LRU 캐시 적용)
- `with()` / `withRecursive()` — CTE 콜백이 플러그인 인식 생성자(creator)를 전달받음; kysely 0.29의 직접 표현식 형식(`with(name, query)`)은 그대로 통과
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — 다시 프록시됨
- `withPlugin()` / `withoutPlugins()`는 Kysera 인터셉터를 유지합니다. `withoutPlugins()`는 `withSchema()`로 설정된 스키마를 포함해 Kysely 플러그인을 제거합니다. 스키마별 쿼리를 실행하기 전에 해당 스코프를 다시 적용하세요.
- `transaction()` — `setIsolationLevel()`과 `setAccessMode()`를 포함한 전체 빌더 표면 지원; 콜백은 플러그인 인식 트랜잭션을 전달받음
- `startTransaction()` — `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()` 명령으로 반환된 트랜잭션을 포함해 제어되는(controlled) 트랜잭션도 플러그인을 인식함
- `connection()` — 콜백이 플러그인 인식 단일 연결 인스턴스를 전달받음

그 외 모든 Kysely 메서드는 변경 없이 그대로 통과합니다(`db.schema`, `db.fn`, `db.dynamic` 같은 네이티브 `#private` getter도 프록시를 통해 정상 동작합니다).

## 핵심 함수 {#core-functions}

### createExecutor {#createexecutor}

비동기 플러그인 초기화를 수행하는 플러그인 인식 실행기를 생성합니다.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**매개변수:**

- `db` - Kysely 데이터베이스 인스턴스
- `plugins` - 적용할 플러그인 배열 (기본값: `[]`)
- `config.enabled` - 런타임에서 플러그인 인터셉션 활성화/비활성화 (기본값: `true`)

**반환값:** `KyseraExecutor<DB>` - 플러그인 인식 Kysely 래퍼

**예제:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**플러그인 초기화:**

플러그인은 다음 순서로 처리됩니다:

1. 충돌 및 의존성 검증
2. 우선순위 및 의존성에 따른 정렬 (위상 정렬)
3. `onInit` 생명주기 훅을 통한 초기화 (비동기)
4. 효율적인 인터셉션을 위한 캐싱

**성능:**

- **플러그인 없음 / 인터셉터 없음:** `__kysera*` 마커 프로퍼티만 추가하고 쿼리 인터셉션을 완전히 건너뛰는 경량 Proxy를 반환합니다(오버헤드 거의 없음). 파생 인스턴스 API(`transaction()`, `connection()`, `withSchema()`, `with()`)는 마커와 플러그인이 유지되도록 여전히 다시 래핑된 인스턴스를 반환합니다.
- **인터셉터 있음:** 메서드 캐싱이 적용된 최적화된 Proxy를 사용합니다.

### destroyExecutor {#destroyexecutor}

실행기를 파기하고 모든 플러그인의 정리 훅을 호출합니다.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**매개변수:**

- `executor` - 파기할 KyseraExecutor 인스턴스

**반환값:** `Promise<void>` - 모든 플러그인의 `onDestroy` 훅이 완료되면 resolve됨

**예제:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**사용 사례:**

- 애플리케이션 종료 - 플러그인 리소스(연결, 타이머 등) 정리
- 테스트 - 테스트 간 깨끗한 상태 보장
- 핫 리로딩 - 새 실행기를 생성하기 전에 기존 실행기 파기
- 리소스 관리 - 플러그인 리소스를 명시적으로 해제

**동작 방식:**

- 역순(의존성이 마지막)으로 각 플러그인의 `onDestroy()` 훅 호출
- `onDestroy` 훅이 없는 플러그인은 무시
- `onDestroy` 훅에서 발생한 오류는 수집되어 모든 훅이 실행된 뒤 마지막에 하나의 집계 오류(aggregate error)로 throw됨
- 여러 번 호출하면 `onDestroy` 훅이 다시 실행되므로 한 번만 호출하도록 주의하세요

### createExecutorSync {#createexecutorsync}

비동기 플러그인 초기화를 건너뛰는 `createExecutor`의 동기 버전입니다.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**매개변수:**

- `db` - Kysely 데이터베이스 인스턴스
- `plugins` - 적용할 플러그인 배열 (기본값: `[]`)
- `config.enabled` - 플러그인 인터셉션 활성화/비활성화 (기본값: `true`)

**반환값:** `KyseraExecutor<DB>` - 플러그인 인식 Kysely 래퍼

**예제:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**사용 사례:**

- `onInit` 훅이 없는 플러그인
- 성능이 중요한 초기화 경로
- 초기화가 필요 없는 테스트 시나리오

**제한 사항:**

- `plugin.onInit()` 훅을 호출하지 않음
- 비동기 초기화가 필요한 플러그인은 제대로 동작하지 않음

### isKyseraExecutor {#iskyseraexecutor}

값이 `KyseraExecutor`인지 확인하는 타입 가드입니다.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**매개변수:**

- `value` - 확인할 Kysely 또는 KyseraExecutor 인스턴스

**반환값:** 값이 KyseraExecutor이면 `true`, 그렇지 않으면 `false`

**예제:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

KyseraExecutor에서 플러그인 목록을 가져옵니다.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**매개변수:**

- `executor` - KyseraExecutor 인스턴스

**반환값:** 실행 순서대로 정렬된 플러그인 배열

**예제:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

플러그인 인터셉터를 우회하여 실행기에서 원본 Kysely 인스턴스를 가져옵니다.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**매개변수:**

- `executor` - Kysely 또는 KyseraExecutor 인스턴스

**반환값:** 플러그인 인터셉션이 없는 원본 Kysely 인스턴스

**예제:**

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

- 인터셉터를 트리거하지 않아야 하는 플러그인 내부 쿼리
- 중복 필터링 방지 (예: soft-delete 플러그인이 자체 레코드를 확인할 때)
- 전체 데이터베이스 접근이 필요한 관리자 작업
- 플러그인 오버헤드를 피해야 하는 성능 중요 쿼리

**안전성:**

주의해서 사용하세요 — 플러그인을 우회하면 삭제된 레코드가 노출되거나 RLS 정책이 위반될 수 있습니다.
**단 하나의 플러그인 동작만 옵트아웃(opt-out)해야 한다면 `withPluginMetadata`를 우선 사용하세요** — `getRawDb`는 모든 플러그인을 한꺼번에 비활성화합니다.

### withPluginMetadata {#withpluginmetadata}

플러그인 컨텍스트가 지정된 메타데이터로 시작하는 파생 실행기를 생성합니다 — `getRawDb`에 대한 안전하고 스코프가 제한된 대안입니다.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**매개변수:**

- `executor` - Kysely 또는 KyseraExecutor 인스턴스 (KyseraExecutor가 아닌 경우 변경 없이 그대로 반환됨)
- `metadata` - 모든 `QueryBuilderContext.metadata`에 병합되는 기본 메타데이터

**예제:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**사용 사례:**

- 해당 플러그인 자체의 조건절(predicate)만 건너뛰어야 하는 플러그인 내부 쿼리 (soft-delete의 `findAllWithDeleted`/`restore`/`hardDelete`가 정확히 이 방식을 사용합니다)
- 플러그인이 `context.metadata`에서 읽는 호출별 *동작(behavioral)* 플래그 전달

:::danger{title="플러그인 작성자를 위한 보안 계약"}
이 채널은 **어떠한 인증 컨텍스트도 없이** 실행기를 보유한 모든 호출자가 접근할 수 있습니다. 플러그인은 여기에서 동작 관련 옵트아웃(소프트 삭제된 행의 가시성, 로깅 상세도 등)을 허용할 수는 있지만, 보안 우회는 **절대** 허용해서는 안 됩니다. `@kysera/rls`는 의도적으로 이 채널을 완전히 무시하며, 유일한 우회 경로는 컨텍스트에 바인딩되고 감사 가능한 수단(`ctx.auth.isSystem`, `bypassRoles`, `repo.withoutRLS()`)뿐입니다.
:::

### wrapTransaction {#wraptransaction}

실행기의 플러그인으로 트랜잭션을 감쌉니다.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**매개변수:**

- `trx` - Kysely 트랜잭션 인스턴스
- `plugins` - 적용할 플러그인 배열

**반환값:** `KyseraTransaction<DB>` - 플러그인 인식 트랜잭션

**예제:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**참고:** 보통은 필요하지 않습니다 — `executor.transaction()`이 자동으로 트랜잭션을 감쌉니다.

### applyPlugins {#applyplugins}

쿼리 빌더에 플러그인을 수동으로 적용합니다.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**매개변수:**

- `qb` - 쿼리 빌더 인스턴스
- `plugins` - 적용할 플러그인 배열
- `context` - 쿼리 컨텍스트 (operation, table, metadata)

**반환값:** 수정된 쿼리 빌더

**예제:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**사용 사례:**

- 자동 인터셉션이 동작하지 않는 동적 쿼리 빌드
- 커스텀 쿼리 빌더 패턴
- 플러그인 동작을 격리하여 테스트

### validatePlugins {#validateplugins}

플러그인의 충돌, 의존성 및 순환 의존성을 검증합니다.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**매개변수:**

- `plugins` - 검증할 플러그인 배열

**예외:** 검증에 실패하면 `PluginValidationError`를 throw함

**예제:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**검증 항목:**

1. **중복 이름** - 각 플러그인은 고유한 이름을 가져야 함
2. **누락된 의존성** - 모든 의존성이 등록되어 있어야 함
3. **충돌** - 서로 충돌하는 플러그인은 함께 로드할 수 없음
4. **순환 의존성** - 의존성 그래프는 비순환(acyclic)이어야 함

**오류 유형:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

우선순위를 반영한 위상 정렬을 사용하여 플러그인 실행 순서를 결정합니다.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**매개변수:**

- `plugins` - 정렬할 플러그인 배열

**반환값:** 실행 순서대로 정렬된 플러그인 배열

**예제:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**정렬 알고리즘:**

1. **위상 정렬** - 의존성이 있는 플러그인은 해당 의존성 이후에 실행됨
2. **우선순위** - 같은 레벨 내에서는 높은 우선순위가 먼저 실행됨 (기본값: 0)
3. **동점 처리** - 일관성을 위해 이름 기준 알파벳 순으로 정렬

**우선순위 가이드라인:**

- **1100**: 스키마/컨텍스트 플러그인 - 다른 플러그인이 실행되기 전에 컨텍스트 확립
- **1000**: 보안 플러그인 (RLS) - 다른 플러그인이 데이터를 보기 전에 먼저 필터링해야 함
- **500**: 필터 플러그인 (soft-delete) - 행 가시성 제어
- **100**: 변환 플러그인 (timestamps) - 값 수정
- **50**: 감사(Audit) 플러그인 - 최종 상태 기록
- **0**: 일반 플러그인 (기본값)

### parseTableReference {#parsetablereference}

Kysely와 정확히 동일한 방식으로 테이블 표현식 문자열을 파싱합니다. 표현식에서 기본 테이블 이름을 추출해야 하는 커스텀 플러그인과 도구에 유용합니다.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**예제:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Kysely 자체 문법(`parseAliasedTable`)을 그대로 따르므로 별칭 구분자는 **소문자** 리터럴 문자열 `' as '`이며(`'users AS u'`는 분리되지 않음), 스키마 구분자는 `.`입니다.
## 타입 {#types}

### Plugin {#plugin}

Kysera 기능을 확장하기 위한 플러그인 인터페이스입니다.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**interceptQuery에서의 오류 래핑:**

플러그인의 `interceptQuery`가 오류를 던지면 executor는 컨텍스트 정보와 함께 일반 `Error`로 래핑하며, 원래 오류는 `error.cause`에 보존됩니다:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

이는 프록시를 통한 자동 인터셉트와 수동 `applyPlugins()` 호출 모두에 적용됩니다. 이러한 래핑 때문에 플러그인 자체의 오류 클래스에 대한 `instanceof` 검사는 catch된 오류 자체가 아니라 `error.cause`에 대해 수행해야 합니다. (`onInit`에서 던져진 오류는 다르게 래핑되며, `INITIALIZATION_FAILED` 타입의 `PluginValidationError`로 래핑됩니다.)

**플러그인 훅:**

| 훅                 | 호출 시점                                 | 사용 사례                               |
| ------------------ | ----------------------------------------- | --------------------------------------- |
| `onInit`           | `createExecutor` 실행 중 한 번            | 설정, 검증, 스키마 확인                 |
| `onDestroy`        | 정리 시 (수동 또는 종료 시)               | 연결 종료, 리소스 해제                  |
| `interceptQuery`   | 쿼리 실행 전                              | WHERE 절 추가, 쿼리 수정                |
| `extendRepository` | 리포지토리 생성 시 (Repository 패턴 전용) | 커스텀 메서드 추가                      |

**예제:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

`interceptQuery` 훅에 전달되는 컨텍스트입니다.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**스키마 컨텍스트:**

`executor.withSchema()`를 사용하면 `schema` 프로퍼티에 현재 스키마 이름이 포함됩니다. 이를 통해 플러그인은 스키마 컨텍스트에 따라 동작을 조정할 수 있습니다:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**예제:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**메타데이터 사용법:**

`metadata` 객체는 두 가지 목적을 가집니다. 첫째, 체인 내의 다른 플러그인이 읽을 수 있도록 플러그인이 값을 기록할 수 있고, 둘째, 애플리케이션 코드가 `withPluginMetadata(executor, {...})`를 통해 값을 시드하여 특정 플러그인의 동작을 옵트아웃(예: soft-delete의 `{ includeDeleted: true }`)할 수 있습니다.

:::note{title="보안 계약"}
메타데이터 채널은 인증 컨텍스트 없이 executor를 보유한 모든 호출자가
접근할 수 있습니다. 플러그인은 이를 통한 *동작적* 옵트아웃(행 가시성,
로그 상세도 등)은 허용할 수 있지만 보안 우회는 허용해서는 안 됩니다 —
`@kysera/rls`는 의도적으로 이 채널을 완전히 무시합니다.
:::

플러그인은 `context.metadata`를 사용하여 다음과 같이 통신할 수 있습니다:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

플러그인을 인식하는 Kysely 래퍼 타입입니다.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**프로퍼티:**

- `__kysera` - 타입 마커 (항상 `true`)
- `__plugins` - 실행 순서대로 등록된 플러그인 목록
- `__rawDb` - 인터셉터를 우회하는 원본 Kysely 인스턴스
- `__schema` - 현재 스키마 컨텍스트 (`withSchema()` 사용 시)

**예제:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

플러그인을 인식하는 Transaction 래퍼 타입입니다.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

`KyseraExecutor`에서 생성된 트랜잭션은 플러그인을 자동으로 상속받습니다:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

executor 생성을 위한 구성 옵션입니다.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**예제:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

플러그인 검증에 실패할 때 발생하는 오류입니다.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**예제:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

플러그인으로 확장할 수 있는 repository-like 객체의 기본 인터페이스입니다.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

이 인터페이스는 repository-like 객체가 플러그인에 의해 확장되기 위해 충족해야 하는 최소 계약을 나타냅니다. `@kysera/repository` 패턴과 커스텀 리포지토리 구현 모두에서 동작하도록 설계되었습니다.

### isRepositoryLike {#isrepositorylike}

객체가 repository-like 객체인지 확인하는 타입 가드입니다.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**매개변수:**

- `obj` - 확인할 객체

**반환값:** 객체가 repository-like이면 `true`, 그렇지 않으면 `false`

**예제:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## 인터셉트되는 메서드 {#intercepted-methods}

executor는 플러그인을 적용하기 위해 다음 Kysely 메서드들을 인터셉트합니다:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

메서드에서 연산으로의 매핑은 내부적으로 처리됩니다:

| 메서드           | 연산        |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**메서드 인터셉트:**

| Kysely 메서드            | 연산 타입  | 플러그인 적용 여부 |
| ------------------------ | ---------- | ------------------ |
| `selectFrom(table)`      | `'select'` | ✅ 예              |
| `insertInto(table)`      | `'insert'` | ✅ 예              |
| `updateTable(table)`     | `'update'` | ✅ 예              |
| `deleteFrom(table)`      | `'delete'` | ✅ 예              |
| `replaceInto(table)`     | `'replace'`| ✅ 예              |
| `mergeInto(table)`       | `'merge'`  | ✅ 예              |
| 위에 나열되지 않은 메서드| 해당 없음  | ❌ 그대로 통과 (대상에 바인딩됨) |

**의미:**

- 테이블로 시작하는 메서드만 플러그인 인터셉트를 트리거합니다
- 빌더 메서드(`.where()`, `.select()`, `.join()` 등)는 변경 없이 그대로 통과합니다
- 실행 메서드(`.execute()`, `.executeTakeFirst()`)는 변경 없이 그대로 통과합니다
- 스키마 메서드(`.schema`, `.introspection`)는 변경 없이 그대로 통과합니다
- 파생 인스턴스 메서드(`withSchema()`, `transaction()`, `with()`, ...)는 인터셉트가 조용히 유실되지 않도록 다시 래핑됩니다 — [빠른 시작](#quick-start)의 파생 인스턴스 목록을 참조하세요

**예제:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## 제한 사항 {#limitations}

executor는 강력한 플러그인 기능을 제공하지만, 알아두어야 할 몇 가지 제한 사항이 있습니다:

### 1. SQL 템플릿 문자열 {#1-sql-template-strings-sql}

원시 SQL 템플릿 문자열은 플러그인 인터셉트를 완전히 우회합니다:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**해결 방법:** 플러그인이 필요한 경우 원시 SQL 대신 Kysely의 쿼리 빌더 메서드를 사용하세요.

### 2. CTE(공통 테이블 식) {#2-ctes-common-table-expressions}

`.with()` 및 `.withRecursive()`를 사용하는 CTE는 인터셉트**됩니다**. executor는 CTE 정의 내부의 쿼리가 플러그인 프록시를 거치도록 콜백을 래핑하며, `.with()`의 결과 또한 래핑됩니다:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. 동적 쿼리 작성 {#3-dynamic-query-building}

executor 컨텍스트 외부에서 작성된 쿼리에는 플러그인 인터셉트가 적용되지 않습니다:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**해결 방법:** 항상 원본 데이터베이스 인스턴스가 아닌 executor에서 쿼리를 시작하세요.

### 4. 서브쿼리 {#4-subqueries}

표현식 내부에서 `.selectFrom()`으로 생성된 서브쿼리는 인터셉트를 트리거하지 않습니다:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**해결 방법:** 서브쿼리 대신 조인을 사용하거나 플러그인 필터를 수동으로 적용하세요.

### 5. 스키마 인트로스펙션 {#5-schema-introspection}

Kysely의 스키마 인트로스펙션 메서드는 플러그인을 우회합니다:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**참고:** 이는 의도된 동작입니다. 인트로스펙션은 메타데이터 전용이므로 필터링되어서는 안 됩니다.

## 사용 패턴 {#usage-patterns}

### Repository 패턴과 함께 사용 {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### DAL 패턴과 함께 사용 {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### 트랜잭션 전파 {#transaction-propagation}

플러그인은 트랜잭션을 통해 자동으로 전파됩니다:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### 플러그인 우회 {#bypassing-plugins}

플러그인 인터셉터를 우회하려면 `getRawDb`를 사용하세요:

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

### 커스텀 플러그인 예제 {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## 아키텍처 {#architecture}

### 동작 방식 {#how-it-works}

executor는 플러그인 구성에 따라 서로 다른 전략을 사용합니다:

**1. 마커 전용 경로** (플러그인이 없거나, 어떤 플러그인에도 `interceptQuery`가 없는 경우):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

인스턴스는 `Object.assign`으로 절대 변경(mutate)되지 않습니다. Kysely는 `#private` 필드에 의존하며, 호출자의 인스턴스를 변경하면 해당 인스턴스에 마커가 노출되기 때문입니다. `__plugins`는 항상 전달한 플러그인들을 반영합니다(인터셉터가 없더라도 `extendRepository`나 생명주기 훅을 제공할 수 있습니다).

이 경로에서도 모든 것이 원본 그대로 전달되는 것은 아닙니다. 파생 인스턴스 API(`transaction()`, `connection()`, `withSchema()`, `with()`, ...)는 파생 이후에도 마커와 플러그인이 유지되도록 다시 래핑된 인스턴스를 반환합니다. 일반 쿼리 메서드는 기반이 되는 Kysely 인스턴스에 바인딩되어 그대로 통과합니다.

**2. 프록시 경로** (인터셉터가 있는 경우):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### 인터셉트되는 메서드 {#intercepted-methods-1}

다음 메서드들이 플러그인 인터셉트를 트리거합니다:

| 메서드               | 연산        | 컨텍스트                  |
| -------------------- | ----------- | ------------------------- |
| `selectFrom(table)`  | `'select'`  | SELECT용 쿼리 빌더        |
| `insertInto(table)`  | `'insert'`  | INSERT용 쿼리 빌더        |
| `updateTable(table)` | `'update'`  | UPDATE용 쿼리 빌더        |
| `deleteFrom(table)`  | `'delete'`  | DELETE용 쿼리 빌더        |
| `replaceInto(table)` | `'replace'` | REPLACE용 쿼리 빌더       |
| `mergeInto(table)`   | `'merge'`   | MERGE용 쿼리 빌더         |

위에 나열되지 않은 메서드는 인터셉트 없이 통과합니다(대상에 바인딩됨). 파생 인스턴스 메서드(`withSchema()`, `transaction()`, `with()`, ...)는 플러그인이 조용히 유실되지 않도록 다시 래핑된 인스턴스를 반환합니다.

:::note{title="공통 테이블 식(CTE) 내부의 인터셉트"}
`with()` 및 `withRecursive()`에서 콜백은 플러그인을 인식하는 쿼리 생성자를 전달받습니다. 해당 콜백 내부의 `qb.selectFrom('users')`와 같은 물리 테이블 읽기는 쿼리 인터셉터를 실행합니다. 이후 CTE 이름을 스키마 지정 없이 읽을 때는 인터셉터를 건너뛰므로, executor가 CTE 결과에 중복 필터를 추가하지 않습니다.

동일한 이름의 CTE가 있더라도 스키마가 지정된 물리 테이블이나 쓰기 대상에는 여전히 인터셉트가 적용됩니다. `with()`에 직접 전달된 사전 빌드된 표현식은 이를 생성한 빌더의 규칙을 유지합니다. Kysera 필터를 적용하려면 executor를 통해 생성하세요.
:::

### 플러그인 생명주기 {#plugin-lifecycle}

1. **검증** - `validatePlugins()`가 충돌, 의존성, 순환 의존성을 검사합니다
2. **정렬** - `resolvePluginOrder()`가 우선순위를 적용해 위상 정렬을 수행합니다
3. **초기화** - 각 플러그인의 `onInit()`이 순서대로 호출됩니다(비동기)
4. **필터링** - `interceptQuery`가 있는 플러그인만 인터셉터로 캐싱됩니다
5. **실행** - 인터셉트되는 메서드가 호출될 때마다 인터셉터가 적용됩니다

### 트랜잭션 처리 {#transaction-handling}

트랜잭션은 플러그인을 자동으로 상속받습니다:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

`wrapTransaction(trx, plugins)`를 통한 수동 래핑도 지원됩니다.

래핑된 트랜잭션 및 연결 빌더는 Kysely의 빌더와 구조적으로 호환되지만 Kysely 빌더의 `instanceof`는 **아닙니다**. 라이브러리가 네이티브 클래스를 요구할 때는 `__rawDb`를 탈출구(escape hatch)로 사용할 수 있습니다. 해당 타입들은 사용자 시그니처에서 사용할 수 있도록 `WrappedTransactionBuilder<DB>`(`executor.transaction()`에서 반환, `setAccessMode` / `setIsolationLevel` / `execute` 포함)와 `WrappedControlledTransactionBuilder<DB>`(`executor.startTransaction()`에서 반환)로 내보내집니다.

## 성능 {#performance}

### 제로 오버헤드 패스트 패스 {#zero-overhead-fast-paths}

executor는 여러 최적화 전략을 사용합니다:

1. **플러그인 없음 / 인터셉터 없음:** 마커 전용 Proxy를 반환합니다(오버헤드가 거의 0에 가까움)
2. **인터셉터 있음:** 다음을 적용한 최적화된 Proxy를 사용합니다:
   - 메서드 캐싱 (반복적인 `.bind()` 호출 방지)
   - Set 기반 조회 (O(n) 대신 O(1))
   - 캐싱된 인터셉트 메서드
   - 캐싱된 트랜잭션 래퍼

### 벤치마크 {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## 스키마 플러그인 {#schema-plugin}

executor 패키지에는 모든 쿼리에 걸쳐 통합된 스키마 관리를 제공하는 내장 스키마 플러그인이 포함되어 있습니다.

### schemaPlugin {#schemaplugin}

유효성 검증 및 해석 기능을 갖춘 스키마 관리 플러그인을 생성합니다.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### 사용 예제 {#usage-examples}

**기본 스키마를 사용한 기본 사용법:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="유효성 검증 및 메타데이터 전용 — 쿼리 재작성 안 함"}
`schemaPlugin`은 쿼리를 다른 스키마로 재작성하지 **않습니다**. `interceptQuery`는 (`allowedSchemas`를 기준으로) 스키마 유효성만 검증하고 하위 플러그인을 위해 해석된 스키마를 `context.metadata.__resolvedSchema`에 기록할 뿐입니다. 실제로 쿼리를 특정 스키마로 라우팅하려면 아래의 멀티 테넌트 예제처럼 `executor.withSchema('...')`를 사용하세요.
:::

**허용된 스키마 화이트리스트와 함께 사용:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**스키마 화이트리스트를 사용한 멀티 테넌트:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**동적 스키마 해석(쿼리별 메타데이터):**

`resolveSchema`를 사용하면 유효성 검증 및 하위 플러그인이 소비할 수 있도록 쿼리별 *해석된 스키마*를 계산할 수 있습니다. SQL이 실행되는 대상 스키마 자체를 변경하지는 않습니다:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

해석된 값은 `allowedSchemas`를 기준으로 검증되며(`strictValidation` 설정에 따라 예외를 발생시키거나 폴백함) `context.metadata.__resolvedSchema`에 저장되어, 보안 또는 필터링 플러그인이 `getResolvedSchema()`를 통해 이를 읽을 수 있습니다. 실제 스키마 라우팅이 필요한 경우 `executor.withSchema()`와 함께 사용하세요.

**스키마 유효성 검증과 함께 사용:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

쿼리 컨텍스트 메타데이터에서 해석된 스키마를 조회하는 유틸리티 함수입니다.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

다른 플러그인에서 해석된 스키마에 접근할 때 사용됩니다:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

스키마 유효성 검증에 실패할 때 발생하는 에러입니다.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**예제:**

`interceptQuery`에서 예외가 발생하면 executor는 해당 에러를 일반 `Error`로 감싸고 원본 에러를 `error.cause`에 저장합니다([interceptQuery에서의 에러 래핑](#plugin) 참조). 따라서 `error.cause`를 확인해야 합니다:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

`createExecutor()` 실행 중(즉, 유효하지 않은 `defaultSchema` 등 `onInit`에서 발생한 경우)에는 대신 `INITIALIZATION_FAILED` 타입의 `PluginValidationError`로 표면화됩니다.

### 플러그인 상세 정보 {#plugin-details}

- **이름:** `@kysera/schema`
- **버전:** `1.0.0`
- **우선순위:** `1100` (CONTEXT 계층 — 1000인 SECURITY/RLS보다 의도적으로 높음)

CONTEXT 계층 우선순위는 RLS(우선순위 1000) 같은 보안 플러그인이나 soft-delete(우선순위 500) 같은 필터 플러그인이 쿼리를 처리하기 전에 스키마 컨텍스트가 먼저 해석되도록 보장하므로, 해당 플러그인들이 `metadata.__resolvedSchema`를 읽을 수 있습니다.

## 관련 문서 {#see-also}

- [Repository API](/ko/docs/api/repository) - 리포지토리 패턴 레퍼런스
- [DAL API](/ko/docs/api/dal) - 함수형 데이터 액세스 계층(DAL) 레퍼런스
- [플러그인 개요](/ko/docs/plugins/overview) - 플러그인 시스템 개요
- [플러그인 작성 가이드](/ko/docs/plugins/authoring-guide) - 커스텀 플러그인 만들기
- [Soft Delete 플러그인](/ko/docs/api/soft-delete) - 소프트 삭제(Soft Delete) 기능
- [RLS 플러그인](/ko/docs/api/rls) - 행 수준 보안(Row-Level Security)
