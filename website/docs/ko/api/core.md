---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "코어 유틸리티 패키지 API 레퍼런스"
slug: "/ko/docs/api/core"
locale: "ko"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Kysely를 사용한 데이터베이스 작업을 위한 최소한의 코어 유틸리티입니다.

**버전:** 0.10.7

## 설치 {#installation}

```bash
npm install @kysera/core
```

## 개요 {#overview}

**의존성:** `@kysera/executor` (런타임 의존성으로 선언되어 있지만 타입 임포트 전용으로만 사용되며, 런타임 코드 경로는 추가되지 않습니다) (피어 의존성: kysely >=0.29.0)
**지원 데이터베이스:** PostgreSQL, MySQL, SQLite, MSSQL

## 내보내기 {#exports}

```typescript
// Error handling
export * from './errors'
export * from './error-codes'

// Pagination
export * from './pagination'

// Query Helpers
export * from './helpers'

// Types and Logger
export * from './types'
export * from './logger'

// Cursor Security (only the type is re-exported from main entry)
export type { CursorSecurityOptions } from './cursor-crypto'
// Functions available via '@kysera/core/cursor-crypto' subpath import

// Dialect Detection
export * from './dialect-detection'

// Plugin Base Utilities
export * from './plugin-base'

// Version
export * from './version'
```

:::info{title="별도 패키지로 분리된 모듈"}
더 나은 트리 셰이킹과 관심사 분리를 위해 다음 모듈들은 전용 패키지로 이동되었습니다:

- **디버그 유틸리티** → [`@kysera/debug`](/ko/docs/api/debug)
- **헬스 체크, 재시도, 서킷 브레이커, 종료 처리** → [`@kysera/infra`](/ko/docs/api/infra)
- **테스팅 유틸리티** → [`@kysera/testing`](/ko/docs/api/testing)
  :::

## 모듈 {#modules}

### [에러](/ko/docs/api/core/errors) {#errors}

타입이 지정된 에러를 제공하는 멀티 데이터베이스 에러 파싱입니다.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

통합 에러 코드 시스템도 임포트할 수 있습니다:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` - 모든 통합 에러 코드(`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*` 등)가 포함된 상수 객체
- `ErrorCode` - 모든 코드 문자열의 유니온 타입
- `isValidErrorCode(code)` - 알 수 없는 문자열을 위한 타입 가드
- `getErrorCategory(code)` - 코드의 카테고리 접두사 반환(예: `'DB'`, `'VALIDATION'`, 접두사가 없으면 `'UNKNOWN'`)

### [페이지네이션](/ko/docs/api/core/pagination) {#pagination}

구성 가능한 범위 제한을 지원하는 오프셋 및 커서 기반 페이지네이션입니다.

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(query, { page: 1, limit: 20 })

// Cursor pagination
const result = await paginateCursor(query, {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20
})
```

**페이지네이션 제한** (내부 상수 — 자동으로 적용되며 내보내지지 않습니다):
- 최대 페이지 번호: 1,000,000
- 페이지당 최대 항목 수: 10,000
- 기본 제한(limit): 20개 항목
- `limit: 0`은 특수 케이스로 처리됩니다: 행을 조회하지 않으며(`data: []`), `paginate()`는 여전히 COUNT 쿼리를 실행하고 `totalPages: 0`을 반환합니다
- 이러한 제한은 과도한 데이터베이스 부하와 메모리 사용을 방지합니다

### 쿼리 헬퍼 {#query-helpers}

일반적인 쿼리 패턴을 위한 경량 유틸리티 함수입니다.

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Lightweight offset pagination (without COUNT(*))
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Date range filtering
const posts = await applyDateRange(db.selectFrom('posts').selectAll(), 'created_at', {
  from: new Date('2024-01-01'),
  to: new Date('2024-12-31')
}).execute()

// Combine helpers for paginated date-filtered results
const analytics = await applyOffset(
  applyDateRange(db.selectFrom('events').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: startDate,
    to: endDate
  }),
  { limit: 100, offset: 0 }
).execute()
```

### [로거](/ko/docs/api/core/logger) {#logger}

구성 가능한 로깅 인터페이스입니다.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### 커서 보안 {#cursor-security}

HMAC 서명 및 AES-256-GCM 암호화를 사용하여 페이지네이션 커서를 보호하기 위한 암호화 함수입니다.

:::caution{title="비밀 키 길이 요구 사항"}
모든 커서 암호화(cursor-crypto) 함수는 비밀 키(secret)가 32자보다 짧으면 **예외를 발생(throw)**시킵니다. 강력한 비밀 키를 생성하여(예: `openssl rand -hex 32`) 구성을 통해 제공하세요.
:::

```typescript
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'

// Secret must be at least 32 characters (throws otherwise)
const secret = process.env.CURSOR_SECRET! // e.g. 64 hex chars from `openssl rand -hex 32`

// Sign a cursor with HMAC
const signed = signCursor(cursor, secret)

// Verify and extract cursor
const original = verifyCursor(signed, secret)

// Encrypt cursor with AES-256-GCM
const encrypted = encryptCursor(cursor, secret)

// Decrypt cursor
const decrypted = decryptCursor(encrypted, secret)
```

**내보내기:**
- `signCursor(cursor, secret, algorithm?)` - HMAC으로 커서 서명
- `verifyCursor(signedCursor, secret, algorithm?)` - 커서 검증 및 추출
- `encryptCursor(cursor, secret)` - AES-256-GCM으로 커서 암호화
- `decryptCursor(encryptedCursor, secret)` - 커서 복호화
- `CursorSecurityOptions` - 보안 옵션 타입

**CursorSecurityOptions** (`security` 옵션을 통해 `paginateCursor`에서 사용):

```typescript
interface CursorSecurityOptions {
  /** Secret key for signing/encryption - MUST be at least 32 characters (functions throw otherwise) */
  secret: string
  /** Enable AES-256-GCM encryption in addition to HMAC signing (default: false) */
  encrypt?: boolean
  /** HMAC algorithm for signing (default: 'sha256') */
  algorithm?: 'sha256' | 'sha384' | 'sha512'
}
```

### 방언(Dialect) 감지 {#dialect-detection}

Kysely 인스턴스로부터 데이터베이스 방언(dialect)을 자동으로 감지합니다.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**내보내기:**
- `detectDialect(executor)` - Kysely 인스턴스에서 데이터베이스 방언 감지
- `Dialect` - 지원되는 방언 타입

### 버전 {#version}

패키지 버전 정보입니다.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**내보내기:**
- `VERSION` - 현재 패키지 버전 상수

## 타입 {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

일반 Kysely 인스턴스와 트랜잭션뿐만 아니라 플러그인을 지원하는 실행기(executor)도 함께 받아야 하는 함수에 사용하는 올바른 파라미터 타입입니다. `@kysera/executor`의 `KyseraExecutor`가 전달될 수 있는 곳에서는 `Executor<DB>` 대신 이 타입을 사용하세요:

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### 공통 인터페이스 {#common-interfaces}

```typescript
interface Timestamps {
  created_at: Date
  updated_at?: Date
}

interface SoftDelete {
  deleted_at: Date | null
}

interface AuditFields {
  created_by?: number
  updated_by?: number
}
```

### Logger 인터페이스 {#logger-interface}

```typescript
interface KyseraLogger {
  trace(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
  fatal(message: string, ...args: unknown[]): void
}
```

### 쿼리 헬퍼 인터페이스 {#query-helper-interfaces}

```typescript
interface OffsetOptions {
  /** Maximum rows to return (max: 100). No default - omitting it applies no LIMIT */
  limit?: number
  /** Rows to skip (default: 0) */
  offset?: number
  /** Database dialect - lets the SQLite OFFSET workaround be skipped for other databases */
  dialect?: Dialect
}

interface DateRangeOptions {
  /** Start of date range (inclusive) */
  from?: Date
  /** End of date range (inclusive) */
  to?: Date
}
```

## 쿼리 헬퍼 API {#query-helpers-api}

### applyOffset {#applyoffset}

전체 개수를 세지 않고 쿼리에 limit/offset을 적용합니다. `paginate()`의 경량 대안입니다.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**특징:**

- COUNT(\*) 쿼리 없음 (대용량 테이블에서 paginate보다 약 50% 빠름)
- 기본 limit 없음 — `limit`을 생략하면 쿼리에 제한이 적용되지 않으며, 제공될 경우 1~100 범위로 제한(clamp)됩니다(의도치 않은 대용량 쿼리 방지)
- offset은 음수가 아니어야 합니다
- SQLite 호환: `limit` 없이 `offset`을 사용할 때 SQLite는 OFFSET과 함께 LIMIT을 요구하므로 큰 LIMIT이 자동으로 추가됩니다. 이 우회 처리는 방언을 알 수 없는 경우에도 안전 기본값으로 적용됩니다 — 알려진 비-SQLite 데이터베이스에서 이를 건너뛰려면 `dialect`를 전달하세요

**사용 사례:** 무한 스크롤, "더 보기" 버튼, 전체 개수가 필요 없는 단순 목록.

### formatTimestampForDb {#formattimestampfordb}

`Date`를 데이터베이스와 호환되는 타임스탬프 문자열로 포맷합니다.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**방언별 출력:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — 이 데이터베이스들은 DATETIME/TIMESTAMP 컬럼에서 ISO 8601의 `T` 구분자와 `Z` 접미사를 거부합니다
- `postgres` / `sqlite` (및 기본값): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**예제:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

타임스탬프를 수동으로 작성할 때 `new Date().toISOString()` 대신 이 함수를 사용하면 모든 방언에서 포맷이 올바르게 유지됩니다.

### applyDateRange {#applydaterange}

쿼리에 날짜 범위 필터를 적용합니다.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**특징:**

- 양쪽 경계 모두 포함(`>=` 및 `<=`)
- Date 객체 처리(ISO 문자열로 변환)
- from과 to가 모두 제공되지 않으면 쿼리를 변경하지 않고 그대로 반환

### executeCount {#executecount}

카운트 쿼리를 실행하고 숫자 결과를 반환합니다.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**예제:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

그룹화된 카운트 쿼리를 실행하고 그룹별 개수를 반환합니다.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**예제:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

`id` 컬럼을 오름차순으로 사용하는 간단한 커서 기반 페이지네이션입니다. `paginateCursor`의 편의 래퍼(wrapper)입니다.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**예제:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## 플러그인 기본 유틸리티 {#plugin-base-utilities}

코어 패키지는 Kysera 플러그인을 생성하기 위한 기본 추상화를 제공하여 보일러플레이트를 줄이고 플러그인 생태계 전반에서 일관된 동작을 보장합니다.

### BasePluginOptions {#basepluginoptions}

모든 Kysera 플러그인이 공유하는 공통 옵션입니다.

```typescript
import type { BasePluginOptions, BasePluginOptionsWithPrimaryKey } from '@kysera/core'

// Define plugin-specific options by extending base options
interface MyPluginOptions extends BasePluginOptions {
  customOption: string
  anotherOption?: number
}

// With primary key support
interface AuditPluginOptions extends BasePluginOptionsWithPrimaryKey {
  auditTable?: string
  captureOldValues?: boolean
}
```

**BasePluginOptions 인터페이스:**

```typescript
interface BasePluginOptions extends TableFilterConfig {
  /** Logger for plugin operations. @default silentLogger */
  logger?: KyseraLogger
  /** Tables to apply plugin to (whitelist) */
  tables?: string[]
  /** Tables to exclude from plugin processing */
  excludeTables?: string[]
}

interface BasePluginOptionsWithPrimaryKey extends BasePluginOptions {
  /** Primary key column name. @default 'id' */
  primaryKeyColumn?: string
}
```

### createPluginConfig() {#createpluginconfig}

기본값이 적용되어 해석된 플러그인 구성을 생성합니다.

```typescript standalone
import { createPluginConfig, type BasePluginOptionsWithPrimaryKey } from '@kysera/core'
import { softDeletePlugin } from '@kysera/soft-delete'

interface SoftDeleteOptions extends BasePluginOptionsWithPrimaryKey {
  deletedAtColumn?: string
}

function configureSoftDelete(options: SoftDeleteOptions = {}) {
  const config = createPluginConfig('soft-delete', options)
  config.logger.debug('Initializing soft-delete plugin')
  // Keep the resolved table selection and primary key (default: id).
  return softDeletePlugin({ ...options, primaryKeyColumn: config.primaryKeyColumn })
}
```

**반환값:**

```typescript
interface ResolvedPluginConfig {
  readonly name: string
  readonly logger: KyseraLogger
  readonly tables: string[] | undefined
  readonly excludeTables: string[]
  readonly primaryKeyColumn: string
}
```

### shouldApplyToTable() {#shouldapplytotable}

화이트리스트/블랙리스트 구성을 준수하여 플러그인이 특정 테이블을 처리해야 하는지 확인합니다. 커스텀 플러그인에서 테이블 필터링을 직접 구현하는 대신 이 함수를 사용하세요.

<!-- doc-snippet: skip -->
```typescript
function shouldApplyToTable(tableName: string, config: TableFilterConfig): boolean

interface TableFilterConfig {
  /** Tables to apply to (whitelist). When non-empty, takes precedence over excludeTables */
  tables?: string[]
  /** Tables to exclude (blacklist). Only consulted when no whitelist is set */
  excludeTables?: string[]
}
```

**규칙:** 비어 있지 않은 `tables` 화이트리스트가 우선 적용됩니다(나열된 테이블만 일치하며 `excludeTables`는 무시됨). 그렇지 않으면 비어 있지 않은 `excludeTables` 블랙리스트가 해당 항목을 제외합니다. 둘 다 설정되지 않았거나 빈 배열인 경우 모든 테이블이 일치합니다.

**예제:**

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { shouldApplyToTable, type TableFilterConfig } from '@kysera/core'

const config: TableFilterConfig = { excludeTables: ['migrations', 'audit_logs'] }

shouldApplyToTable('users', config)      // true
shouldApplyToTable('migrations', config) // false

const logPlugin: Plugin = {
  name: 'query-log',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (shouldApplyToTable(context.table, config)) console.log(context.operation, context.table)
    return qb
  }
}
```

`BasePluginOptions`가 `TableFilterConfig`를 확장하므로 `createPluginConfig()`로 생성된 구성 객체를 바로 전달할 수 있습니다.

### createPluginMetadata() {#createpluginmetadata}

선택적 기본값을 사용하여 플러그인 메타데이터를 생성합니다.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**반환값:**

```typescript
interface PluginMetadata {
  name: string
  version: string
  dependencies?: readonly string[]
  priority?: number
  conflictsWith?: readonly string[]
}
```

### PLUGIN_PRIORITIES {#plugin_priorities}

다양한 플러그인 유형에 권장되는 우선순위 값입니다. 우선순위가 높을수록 먼저 실행됩니다.

```typescript standalone
import { PLUGIN_PRIORITIES, type PluginPriority } from '@kysera/core'

const priorities = {
  CONTEXT: 1100,   // Schema routing, request scoping - run before security
  SECURITY: 1000,  // RLS, auth filters - run first among enforcement tiers
  FILTER: 500,     // Soft delete, tenant isolation
  TRANSFORM: 100,  // Timestamps, data transformation
  AUDIT: 50,       // Audit logging, change tracking
  DEFAULT: 0,      // Default priority
  DEBUG: -100      // Query logging, profiling - run last
} satisfies Record<keyof typeof PLUGIN_PRIORITIES, PluginPriority>
```

**실행 순서:**

1. **CONTEXT (1100)** - 스키마 라우팅, 요청 스코핑(예: `@kysera/executor`의 `schemaPlugin`) — 보안 플러그인이 해석된 컨텍스트(예: `metadata.__resolvedSchema`)를 읽을 수 있도록 보안 플러그인보다 먼저 실행됩니다
2. **SECURITY (1000)** - RLS, 인증 필터
3. **FILTER (500)** - 소프트 삭제(soft delete), 테넌트 격리
4. **TRANSFORM (100)** - 타임스탬프, 데이터 변환
5. **AUDIT (50)** - 감사 로깅, 변경 추적
6. **DEFAULT (0)** - 명시적 우선순위가 없는 플러그인
7. **DEBUG (-100)** - 쿼리 로깅, 프로파일링

**예제:**

```typescript standalone
import { PLUGIN_PRIORITIES, createPluginMetadata } from '@kysera/core'

// Security plugin - runs first
const rlsMetadata = createPluginMetadata('rls', '1.0.0', {
  priority: PLUGIN_PRIORITIES.SECURITY
})

// Audit plugin - runs after transforms
const auditMetadata = createPluginMetadata('audit', '1.0.0', {
  priority: PLUGIN_PRIORITIES.AUDIT
})
```

## 마이그레이션 가이드 {#migration-guide}

이러한 유틸리티가 `@kysera/core`에 있던 이전 버전에서 업그레이드하는 경우:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
