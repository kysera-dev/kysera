---
title: "페이지네이션"
description: "페이지네이션 유틸리티 API 레퍼런스"
slug: "/ko/docs/api/core/pagination"
locale: "ko"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# 페이지네이션 {#pagination}

오프셋 기반 및 커서 기반 페이지네이션 유틸리티입니다.

## paginate {#paginate}

쿼리를 위한 오프셋 기반 페이지네이션입니다.

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### 개수 조회 전략 {#count-strategies}

대규모 테이블에서는 `total`을 구하기 위한 `COUNT(*)`가 실제 페이지를 조회하는 것보다 더 많은 비용이 들 수 있습니다. `count` 옵션으로 전략을 선택할 수 있습니다:

| 모드 | 동작 |
| --- | --- |
| `'exact'` (기본값) | `COUNT(*)`를 실행합니다. 기존의 기본 동작과 동일합니다. |
| `'none'` | 개수 조회를 완전히 생략합니다. `total`/`totalPages`는 생략되며, `hasNext`는 `limit + 1`개의 행을 조회하여 판별합니다. |
| `'estimated'` | PostgreSQL 전용: 개수를 세는 대신 쿼리의 기본 테이블에 대한 플래너 통계(`pg_class.reltuples`)를 읽습니다. 다른 방언, 단일 테이블 FROM이 아닌 경우, 한 번도 분석(analyze)되지 않은 테이블(`reltuples = -1`), 또는 추정 쿼리가 실패한 경우에는 `'exact'`로 폴백합니다. `hasNext`는 여전히 `limit + 1` 조회를 통해 판별합니다. |

`count`를 전달하면 실제로 결과를 생성한 전략이 `pagination.countMode`로 보고됩니다(`'estimated'` 요청이 폴백된 경우 `'exact'`로 보고됨).

:::caution{title="추정 개수는 전체 테이블 통계입니다"}
`'estimated'`는 ANALYZE 또는 autovacuum이 마지막으로 확인한 기본 테이블의 행 수를 반영하므로, `WHERE`/`JOIN` 절을 무시하며 최신 상태가 아닐 수 있습니다.
UI 힌트("~12,400개의 결과") 용도로만 사용하고 정확성이 중요한 로직에는 절대 사용하지 마세요. 또한 통계는 테이블 전체 단위이므로 행 수준 보안(RLS)이 적용된 환경에서는 호출자에게 보이는 행 범위로 제한되지 않습니다.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### 예제 {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

대규모 데이터셋을 효율적으로 처리하기 위한 커서 기반 페이지네이션입니다.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="커서 보안"}
`security` 옵션을 사용하면 변조를 방지하기 위해 커서에 HMAC 서명 및/또는 AES-256-GCM 암호화를 적용할 수 있습니다. 자세한 내용은 [@kysera/core의 커서 보안 섹션](/ko/docs/api/core#cursor-security)을 참고하세요.
:::

### 예제 {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### 결과 {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## 커서 형식 {#cursor-format}

커서는 base64로 인코딩됩니다:

- **단일 컬럼:** `base64(column):base64(value)`
- **다중 컬럼:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## 성능 비교 {#performance-comparison}

| 방식 | 시간 복잡도 | 사용 사례 |
| ---- | ----------- | --------- |
| 오프셋 | 높은 페이지에서 O(n) | 소규모 데이터셋, 페이지 번호 필요 시 |
| 커서 | 인덱스 사용 시 O(log n) | 대규모 데이터셋, 무한 스크롤 |

### 오프셋 기반을 사용해야 하는 경우 {#when-to-use-offset}

- 페이지 번호가 필요한 경우 (예: "10페이지 중 3페이지")
- 소규모~중규모 데이터셋 (< 10,000행)
- 임의 페이지 접근이 필요한 경우

### 커서 기반을 사용해야 하는 경우 {#when-to-use-cursor}

- 대규모 데이터셋 (> 10,000행)
- 무한 스크롤 UI
- 실시간 데이터 (페이지네이션 도중 삽입/삭제 발생)
- 순차 접근만 필요한 경우

## 데이터베이스 최적화 {#database-optimizations}

### 다중 컬럼 커서 조건 {#multi-column-cursor-conditions}

다중 컬럼 커서는 모든 방언에서 동일한 형태의 복합 비교 조건을 생성합니다:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

각 ORDER BY 컬럼마다 하나의 OR 분기가 추가됩니다. 즉, 현재 컬럼에는 엄격한 비교를, 앞선 모든 컬럼에는 동등 비교를 적용합니다. 아래와 같이 일치하는 복합 인덱스를 생성하면 이러한 조회를 빠르게 유지할 수 있습니다.

### 인덱싱 {#indexing}

커서 페이지네이션을 위해 복합 인덱스를 생성하세요:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

`id` 컬럼을 오름차순으로 사용하는 간편 커서 페이지네이션입니다. `paginateCursor`의 편의 래퍼입니다.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

내부적으로 `orderBy: [{ column: 'id', direction: 'asc' }]`와 함께 `paginateCursor`를 호출합니다. 테이블에 `id` 컬럼이 있어야 합니다.

## 모범 사례 {#best-practices}

### 1. 항상 타이브레이커(Tie-Breaker) 포함하기 {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. 적절한 인덱스 생성하기 {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. 최대 페이지 크기 제한하기 {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## 데이터베이스별 동작 {#database-specific-behavior}

### 지원되는 데이터베이스 {#supported-databases}

Kysera 페이지네이션은 PostgreSQL, MySQL, SQLite, MSSQL을 지원합니다. 방언은 보통 자동 감지되지만 명시적으로 지정할 수도 있습니다.

### MSSQL 전용 요구사항 {#mssql-specific-requirements}

MSSQL에는 오프셋 페이지네이션에 대한 특정 요구사항이 있습니다:

#### 오프셋 페이지네이션 {#offset-pagination}

MSSQL은 오프셋 페이지네이션을 사용할 때 `ORDER BY` 절을 필수로 요구합니다. Kysera는 `OFFSET/FETCH NEXT` 구문을 사용합니다:

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**중요:** MSSQL에서 `ORDER BY` 절 없이 오프셋 페이지네이션을 시도하면 쿼리가 실패합니다.

#### 커서 페이지네이션 {#cursor-pagination}

MSSQL 커서 페이지네이션은 효율적인 쿼리를 위해 `TOP` 절을 사용합니다:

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
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL은 표준 `LIMIT` 구문을 사용하며, 다중 컬럼 커서는 다른 방언과 동일한 복합 조건을 생성합니다:

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(`hasNext`를 계산하기 위해 `limit: 20`에 대해 추가 행인 `LIMIT 21`을 조회한 뒤 버립니다.)

### MySQL 및 SQLite {#mysql-and-sqlite}

MySQL과 SQLite는 표준 `LIMIT/OFFSET` 구문을 사용합니다:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### 자동 감지 vs 명시적 방언 지정 {#auto-detection-vs-explicit-dialect}

dialect 매개변수는 선택 사항입니다. Kysera는 일반적으로 Kysely 인스턴스에서 데이터베이스 유형을 자동으로 감지하지만, 필요 시 재정의할 수 있습니다:

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
