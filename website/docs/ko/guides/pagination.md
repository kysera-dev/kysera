---
title: "페이지네이션"
description: "페이지네이션 전략과 구현 방법"
slug: "/ko/docs/guides/pagination"
locale: "ko"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# 페이지네이션 {#pagination}

Kysera를 사용한 효율적인 페이지네이션 구현 방법입니다.

## 경량 오프셋 (applyOffset) {#lightweight-offset-applyoffset}

전체 개수가 필요하지 않을 때는 `applyOffset`을 사용하여 약 50%의 성능 향상을 얻을 수 있습니다:

```typescript
import { applyOffset } from '@kysera/core'

// Simple pagination without COUNT(*)
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Infinite scroll pattern
async function loadMore(offset: number) {
  const posts = await applyOffset(
    db.selectFrom('posts').selectAll().where('published', '=', true).orderBy('created_at', 'desc'),
    { limit: 20, offset }
  ).execute()

  return {
    posts,
    hasMore: posts.length === 20 // If full page, might be more
  }
}
```

**주요 특징:**

- COUNT(\*) 쿼리 미실행
- Limit: 1-100 (자동 범위 제한; `applyOffset`은 내부 최대값 100 사용)
- PostgreSQL, MySQL, SQLite 및 MSSQL과 호환

**범위 검증:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## 오프셋 페이지네이션 {#offset-pagination}

전체 개수를 포함하는 전통적인 페이지 기반 페이지네이션입니다.

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('posts').selectAll().where('status', '=', 'published'),
  { page: 1, limit: 20 }
)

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

### 범위 검증 {#bounds-checking}

Kysera는 성능 저하를 방지하기 위해 안전한 제한값을 자동으로 적용합니다:

```typescript
// Page bounds (internal max = 1,000,000)
paginate(query, { page: 0 }) // Uses page 1 (minimum)
paginate(query, { page: 15000 }) // Uses page 15000 (within bounds)
paginate(query, { page: 2_000_000 }) // Uses page 1,000,000 (max)
paginate(query, { page: -5 }) // Uses page 1 (minimum)

// Limit bounds (internal max = 10,000 for paginate/paginateCursor)
paginate(query, { page: 1, limit: 0 }) // Uses limit 0 (special case: no results)
paginate(query, { page: 1, limit: 20000 }) // Uses limit 10,000 (max)
paginate(query, { page: 1, limit: -10 }) // Uses limit 1 (minimum)

// MSSQL requires ORDER BY for offset pagination
paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

**중요:** 오프셋 페이지네이션에서 높은 페이지 번호를 사용하면 많은 행을 건너뛰어 성능이 저하될 수 있습니다. 대용량 데이터셋이나 높은 페이지 번호에는 대신 커서 페이지네이션을 사용하세요.

### 사용 시점 {#when-to-use}

- 페이지 번호가 필요한 경우 (예: "10페이지 중 3페이지")
- 소규모~중규모 데이터셋
- 임의 페이지 접근이 필요한 경우
- 관리자 패널, 단순한 목록

### 장단점 {#pros-and-cons}

| 장점 | 단점 |
| --- | --- |
| 구현이 간단함 | 높은 페이지에서 O(n) |
| 페이지 번호 제공 | 데이터 변경 시 일관성 저하 |
| 임의 페이지로 바로 이동 가능 | 성능 저하 |
| 내장 범위 제한 | 페이지당 최대 10,000행 제한 |

## 커서 페이지네이션 {#cursor-pagination}

효율적인 키셋(keyset) 기반 페이지네이션입니다.

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Always include unique tie-breaker
  ],
  limit: 20
})

// Next page
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### 범위 검증 {#bounds-checking-1}

커서 페이지네이션 역시 안전을 위해 limit 범위를 강제합니다:

<!-- doc-snippet: skip -->
```typescript
// Limit bounds automatically enforced (internal max = 10,000)
paginateCursor(query, { orderBy: [...], limit: 0 }) // Uses 0 (special case: no results)
paginateCursor(query, { orderBy: [...], limit: 20000 }) // Uses 10,000 (max)
paginateCursor(query, { orderBy: [...], limit: -10 }) // Uses 1 (minimum)

// No page limit - cursor pagination scales to any dataset size
const millionthPage = await paginateCursor(query, {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  cursor: lastCursor // Still O(log n) performance!
})

// MSSQL uses TOP clause for cursor pagination
paginateCursor(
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
```

### 사용 시점 {#when-to-use-1}

- 대용량 데이터셋
- 무한 스크롤 UI
- 실시간 데이터 (삽입/삭제가 빈번한 경우)
- API 응답
- 모바일 앱
- 데이터셋 크기와 무관하게 일관된 성능이 필요한 경우

### 장단점 {#pros-and-cons-1}

| 장점 | 단점 |
| --- | --- |
| 인덱스 사용 시 O(log n) | 페이지 번호 없음 |
| 데이터 변경에도 안정적 | 순차 접근만 가능 |
| 일관된 성능 | 구현 복잡도 증가 |
| 페이지 수 제한 없음 | 고유한 정렬 기준 필요 |

## 리포지토리 페이지네이션 {#repository-pagination}

리포지토리 메서드 사용 예시:

```typescript
// Offset
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})

// Cursor
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
```

## API 구현 {#api-implementation}

### 오프셋 기반 REST API {#rest-api-with-offset}

```typescript
app.get('/posts', async (req, res) => {
  const page = parseInt(req.query.page) || 1
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const result = await paginate(db.selectFrom('posts').selectAll(), { page, limit })

  res.json({
    data: result.data,
    meta: {
      page: result.pagination.page,
      limit: result.pagination.limit,
      total: result.pagination.total,
      totalPages: result.pagination.totalPages
    },
    links: {
      self: `/posts?page=${page}&limit=${limit}`,
      first: `/posts?page=1&limit=${limit}`,
      last: `/posts?page=${result.pagination.totalPages}&limit=${limit}`,
      next: result.pagination.hasNext ? `/posts?page=${page + 1}&limit=${limit}` : null,
      prev: result.pagination.hasPrev ? `/posts?page=${page - 1}&limit=${limit}` : null
    }
  })
})
```

### 커서 기반 REST API {#rest-api-with-cursor}

```typescript
app.get('/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit,
    cursor
  })

  res.json({
    data: result.data,
    meta: {
      hasMore: result.pagination.hasNext
    },
    cursors: {
      next: result.pagination.nextCursor,
      prev: result.pagination.prevCursor
    }
  })
})
```

## 날짜 범위 필터링 {#date-range-filtering}

필터링된 결과를 위해 페이지네이션과 함께 결합할 수 있습니다:

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Get posts from last month, paginated
const result = await applyOffset(
  applyDateRange(db.selectFrom('posts').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: new Date('2024-01-01'),
    to: new Date('2024-01-31')
  }),
  { limit: 50 }
).execute()

// Last N days helper
function getLastNDays(days: number) {
  const now = new Date()
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { from, to: now }
}

const recentPosts = await applyDateRange(
  db.selectFrom('posts').selectAll(),
  'created_at',
  getLastNDays(7)
).execute()
```

## 데이터베이스별 동작 {#database-specific-behavior}

### 지원 데이터베이스 {#supported-databases}

Kysera 페이지네이션은 **PostgreSQL**, **MySQL**, **SQLite** 및 **MSSQL**을 지원합니다. 방언(dialect)은 **자동 감지되지 않습니다**: `paginate`와 `paginateCursor`는 `dialect` 옵션만 읽으며 기본값으로 표준 `LIMIT/OFFSET` SQL을 생성합니다. MSSQL에서는 올바른 SQL을 생성하기 위해 **반드시** `dialect: 'mssql'`을 전달해야 합니다.

### MSSQL 요구 사항 및 최적화 {#mssql-requirements-and-optimizations}

MSSQL에는 페이지네이션을 위한 고유한 요구 사항과 최적화가 있습니다:

#### 오프셋 페이지네이션 {#offset-pagination-1}

MSSQL에서는 오프셋 페이지네이션을 사용할 때 `ORDER BY` 절이 **필수**입니다. Kysera는 MSSQL의 `OFFSET/FETCH NEXT` 문법을 사용합니다:

<!-- doc-snippet: skip -->
```typescript
import { paginate } from '@kysera/core'

// CORRECT: ORDER BY required for MSSQL
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required!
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

// WRONG: Will fail without ORDER BY
const result = await paginate(
  db.selectFrom('users').selectAll(), // Missing ORDER BY
  { page: 1, limit: 20, dialect: 'mssql' }
)
// Kysera emits the OFFSET/FETCH SQL as-is; SQL Server rejects it:
// "Invalid usage of the option NEXT in the FETCH statement."
```

#### 커서 페이지네이션 {#cursor-pagination-1}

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

**왜 limit 20에 TOP 21을 사용하나요?** 다음 페이지 존재 여부(`hasNext`)를 판별하기 위해 1개의 행을 추가로 조회하기 때문입니다.

### 다중 컬럼 커서 조건 {#multi-column-cursor-conditions}

다중 컬럼 커서는 컬럼 정렬 방향과 무관하게 모든 방언에서 동일한 SQL 형태의 복합 `OR` 조건을 생성합니다:

```typescript
// All columns DESC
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

// Generated SQL (PostgreSQL shown):
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21

// Mixed directions work the same way - each column gets its own operator
const mixed = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'asc' } // asc compares with >, desc with <
    ],
    limit: 20
  }
)

// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id > $2)
// ORDER BY created_at DESC, id ASC
// LIMIT 21
```

`ORDER BY`와 일치하는 다중 컬럼 인덱스가 있으면, 이러한 복합 조건은 어떤 깊이에서도 효율적으로 동작합니다.

### MySQL 및 SQLite {#mysql-and-sqlite}

MySQL과 SQLite는 표준 `LIMIT/OFFSET` 문법을 사용합니다:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

두 데이터베이스 모두 표준 `WHERE` 절을 사용한 커서 페이지네이션을 지원합니다:

```typescript
// MySQL cursor pagination
const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [{ column: 'id', direction: 'asc' }],
    limit: 20,
    dialect: 'mysql'
  }
)

// MySQL query:
// SELECT * FROM posts
// WHERE id > ?
// ORDER BY id ASC
// LIMIT 20
```

### 방언(Dialect) 지정 {#specifying-the-dialect}

SQL 생성을 제어하는 것은 `dialect` 옵션입니다. `paginate`와 `paginateCursor`는 Kysely 인스턴스를 검사하지 않습니다. 생략하면 표준 `LIMIT/OFFSET` SQL을 출력하며, 이는 PostgreSQL, MySQL, SQLite에서 동작합니다. MSSQL은 예외이므로 명시적으로 `dialect: 'mssql'`을 전달해야 하며, 그렇지 않으면 생성된 SQL이 서버에서 실패합니다:

```typescript
// PostgreSQL / MySQL / SQLite: no dialect needed
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20 }
)

// MSSQL: dialect is REQUIRED
const mssqlResult = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

런타임에 방언을 추론하려면(예: 다중 데이터베이스 코드) `@kysera/core`의 `detectDialect`를 사용하세요:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## 데이터베이스 최적화 {#database-optimization}

### 커서 페이지네이션용 인덱스 {#indexes-for-cursor-pagination}

```sql
-- PostgreSQL / MySQL / MSSQL
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

-- Multi-column (recommended for cursor pagination)
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- With filtering (all databases)
CREATE INDEX idx_posts_status_created ON posts (status, created_at DESC, id DESC);

-- MSSQL with INCLUDE columns (for covering index)
CREATE INDEX idx_posts_cursor_mssql ON posts (created_at DESC, id DESC)
INCLUDE (title, content, author_id);
```

### 부분 인덱스 {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## 커서 보안 {#cursor-security}

서명과 암호화를 통해 커서 변조를 방지합니다.

### 커서 보안이 중요한 이유 {#why-cursor-security-matters}

커서는 클라이언트에서 디코딩 및 수정할 수 있는 base64 인코딩 값입니다. 보호 조치가 없으면 악의적인 사용자가 다음과 같은 행위를 할 수 있습니다:

- 커서 값을 변조하여 권한이 없는 데이터에 접근
- 결과 집합의 임의 위치로 건너뛰기
- 페이지네이션 제한 우회
- 권한 범위 밖의 데이터 접근

### HMAC 서명 (권장) {#hmac-signing-recommended}

변조 여부를 감지하기 위해 HMAC으로 커서에 서명합니다:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!, // Minimum 32 characters
    algorithm: 'sha256' // Default: sha256, options: sha256 | sha384 | sha512
  }
})

// Cursor format: base64-cursor.signature
// Example: aWQ=:MTA=.a1b2c3d4e5f6...

// Next page with same security options
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor,
  security: {
    secret: process.env.CURSOR_SECRET!,
    algorithm: 'sha256'
  }
})
```

**변조된 커서는 `BadRequestError`를 발생시킵니다:**

<!-- doc-snippet: skip -->
```typescript
try {
  await paginateCursor(query, {
    orderBy: [...],
    cursor: tamperedCursor,
    security: { secret: process.env.CURSOR_SECRET! }
  })
} catch (error) {
  // BadRequestError: Invalid cursor signature: cursor has been tampered with
}
```

### AES-256-GCM 암호화 (최고 보안) {#aes-256-gcm-encryption-maximum-security}

커서 내용을 완전히 숨기기 위해 암호화합니다:

```typescript
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!,
    encrypt: true, // Enable AES-256-GCM encryption
    algorithm: 'sha384' // Optional: defaults to sha256
  }
})

// Cursor format: iv.encrypted.authTag.signature
// Values are completely hidden from client
```

**암호화의 장점:**

- 클라이언트에서 커서를 디코딩할 수 없음
- 페이지네이션 상태를 완전히 숨김
- 정보 유출 방지
- HMAC 서명을 통해 변조 감지도 유지

**성능 고려 사항:**

| 방식 | 속도 | 보안 수준 | 커서 크기 |
| --- | --- | --- | --- |
| 보안 미적용 | 가장 빠름 | 없음 | 가장 작음 |
| HMAC 서명 | 빠름 | 높음 | +64바이트 |
| AES-256-GCM | 양호 | 최고 | +128바이트 |

### 보안을 적용한 API 구현 {#api-implementation-with-security}

```typescript
import { paginateCursor } from '@kysera/core'
import { BadRequestError } from '@kysera/core'

const CURSOR_SECRET = process.env.CURSOR_SECRET! // Set in environment

app.get('/api/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  try {
    const result = await paginateCursor(
      db.selectFrom('posts').selectAll(),
      {
        orderBy: [
          { column: 'created_at', direction: 'desc' },
          { column: 'id', direction: 'desc' }
        ],
        limit,
        cursor,
        security: {
          secret: CURSOR_SECRET,
          encrypt: true // Optional: use encryption for sensitive data
        }
      }
    )

    res.json({
      data: result.data,
      cursors: {
        next: result.pagination.nextCursor,
        prev: result.pagination.prevCursor
      }
    })
  } catch (error) {
    if (error instanceof BadRequestError) {
      // Tampered cursor detected
      return res.status(400).json({ error: 'Invalid cursor' })
    }
    throw error
  }
})
```

### 비밀 키 관리 {#secret-key-management}

**모범 사례:**

<!-- doc-snippet: skip -->
```typescript
// ✅ Good: Environment variable
const secret = process.env.CURSOR_SECRET!

// ✅ Good: Key management service
const secret = await kms.getSecret('cursor-secret')

// ❌ Bad: Hard-coded secret
const secret = 'my-secret-key-12345' // Don't do this!

// ❌ Bad: Short secret
const secret = 'short' // Minimum 32 characters required
```

**안전한 비밀 키 생성:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**환경 변수에 추가:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### 알고리즘 선택 {#algorithm-selection}

보안 요구 사항에 따라 HMAC 알고리즘을 선택하세요:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### 서명되지 않은 커서에서 마이그레이션 {#migration-from-unsigned-cursors}

전환 시 기존 커서는 만료 처리하세요. 클라이언트에게 페이지네이션을 처음부터 다시 시작하도록 안내하고 비밀 키는 서버에 보관하세요. 유효하지 않은 서명은 거부해야 합니다. 검증 없이 재시도하면 무결성 검사를 조용히 무력화하게 됩니다.

```typescript standalone
import type { Kysely } from 'kysely'
import { paginateCursor } from '@kysera/core'

interface Database { posts: { id: number; tenant_id: number } }

function listPosts(db: Kysely<Database>, tenantId: number, secret: string, cursor?: string) {
  if (!secret) throw new Error('Missing cursor secret')
  // Old clients should restart at page one, without their legacy cursor.
  const query = db.selectFrom('posts').where('tenant_id', '=', tenantId).select('id')
  return paginateCursor(query, {
    orderBy: [{ column: 'id', direction: 'asc' }],
    cursor,
    limit: 20,
    security: { secret }
  })
}
```

## 모범 사례 {#best-practices}

### 1. 항상 타이브레이커(Tie-Breaker) 포함 {#1-always-include-tie-breaker}

```typescript
// Good: Unique tie-breaker prevents duplicates
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique!
  ]
}

// Bad: May have inconsistent results
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. 최대 페이지 크기 제한 {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. 대용량 데이터셋에는 커서 사용 {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. 전체 개수 캐싱 {#4-cache-total-count}

이 개수는 테넌트 내에서 공개됩니다. 캐시 키에 모든 가시성 제약 조건을 포함하고, 장시간 실행되는 프로세스에서는 캐시 크기를 제한하며, 정확한 최신성이 중요한 경우 쓰기 작업 시 캐시를 무효화하세요.

오프셋 페이지네이션에서는 전체 개수 쿼리 비용이 클 수 있습니다:

```typescript standalone
import type { Kysely } from 'kysely'

interface Database { posts: { id: number; tenant_id: number; status: string } }

function createCounter(db: Kysely<Database>) {
  const counts = new Map<number, { count: bigint; until: number }>()
  return async (tenantId: number) => {
    const cached = counts.get(tenantId)
    if (cached && cached.until > Date.now()) return cached.count
    const result = await db.selectFrom('posts')
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'published')
      .select(eb => eb.fn.count('id').as('total'))
      .executeTakeFirstOrThrow()
    const count = BigInt(result.total)
    counts.set(tenantId, { count, until: Date.now() + 60000 })
    return count
  }
}
```

### 5. 지연 페이지네이션(Deferred Pagination) 고려 {#5-consider-deferred-pagination}

복잡한 쿼리의 경우 ID를 먼저 조회하세요:

```typescript
// Get just IDs (fast with index)
const ids = await db
  .selectFrom('posts')
  .select('id')
  .orderBy('created_at', 'desc')
  .limit(20)
  .offset(offset)
  .execute()

// Fetch full records
const posts = await db
  .selectFrom('posts')
  .selectAll()
  .where(
    'id',
    'in',
    ids.map(r => r.id)
  )
  .execute()
```
