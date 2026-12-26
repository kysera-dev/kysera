---
title: "쿼리 연산자"
description: "타입 안전하고 표현력이 풍부한 필터링을 위한 MongoDB 스타일의 쿼리 연산자"
slug: "/ko/docs/api/repository/operators"
locale: "ko"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# 쿼리 연산자 {#query-operators}

Kysera Repository는 타입 안전하고 표현력이 풍부한 필터링을 위해 MongoDB 스타일의 쿼리 연산자를 제공합니다. 이러한 연산자를 사용하면 완전한 TypeScript 타입 안전성을 유지하면서도 복잡한 쿼리를 작성할 수 있습니다.

## 개요 {#overview}

원시 SQL 조건을 직접 작성하는 대신 직관적인 연산자를 사용할 수 있습니다:

<!-- doc-snippet: skip -->
```typescript
// Without operators (simple equality only)
const users = await repo.find({ where: { status: 'active' } })

// With operators (full flexibility)
const users = await repo.find({
  where: {
    age: { $gte: 18, $lte: 65 },
    status: { $in: ['active', 'verified'] },
    email: { $like: '%@company.com' }
  },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})
```

## FindOptions 인터페이스 {#findoptions-interface}

```typescript
interface FindOptions<Entity, Cols extends keyof Entity = keyof Entity> {
  /** Filter conditions with operator support (plain records allowed for dynamic conditions) */
  where?: WhereClause<Entity> | Record<string, unknown>
  /** Column to sort by (single column shorthand; strings are validated as plain SQL identifiers) */
  orderBy?: keyof Entity | string
  /** Sort direction (used with orderBy) */
  orderDirection?: 'asc' | 'desc'
  /** Multiple sort specifications */
  sort?: Array<{ column: keyof Entity; direction: 'asc' | 'desc' }>
  /** Columns to select (type-safe column selection) */
  select?: Cols[]
  /** Maximum number of results */
  limit?: number
  /** Number of results to skip */
  offset?: number
}
```

## 지원되는 연산자 {#supported-operators}

### 비교 연산자 {#comparison-operators}

| 연산자 | 대응하는 SQL | 설명 |
|--------|--------------|------|
| `$eq` | `=` | 같음 (명시적 형태) |
| `$ne` | `<>` 또는 `IS NOT` | 같지 않음 |
| `$gt` | `>` | 초과 |
| `$gte` | `>=` | 이상 |
| `$lt` | `<` | 미만 |
| `$lte` | `<=` | 이하 |

:::info{title="MongoDB NULL 의미론"}
`$ne`와 `$nin`은 MongoDB의 의미론을 따릅니다. 즉, 컬럼 값이 `NULL`인 행도 **일치**합니다.
Kysera는 `$ne`를 `(col <> ? OR col IS NULL)`로, `$nin`을
`(col NOT IN (...) OR col IS NULL)`로 컴파일합니다. 일반 SQL의 `<>` / `NOT IN`은
NULL 행을 조용히 제외해 버리기 때문입니다. NULL도 함께 제외하려면 목록에 `null`을 추가하거나(`$nin: [x, null]`)
`$isNotNull: true`와 조합하세요. 대칭적으로 `$in: [x, null]`은 NULL 행과 일치하며,
`$ne: null`은 `IS NOT NULL`로 컴파일됩니다.
:::

```typescript
// Explicit equality
const user = await repo.find({ where: { id: { $eq: 5 } } })

// Not equal
const nonAdmins = await repo.find({ where: { role: { $ne: 'admin' } } })

// Range comparison
const adults = await repo.find({
  where: {
    age: { $gte: 18 }
  }
})

// Combined range (implicit AND)
const workingAge = await repo.find({
  where: {
    age: { $gte: 18, $lte: 65 }
  }
})
```

### 배열 연산자 {#array-operators}

| 연산자 | 대응하는 SQL | 설명 |
|--------|--------------|------|
| `$in` | `IN (...)` | 값이 배열에 포함됨 |
| `$nin` | `NOT IN (...)` | 값이 배열에 포함되지 않음 |

```typescript
// Find users with specific statuses
const activeUsers = await repo.find({
  where: {
    status: { $in: ['active', 'verified', 'premium'] }
  }
})

// Exclude certain roles
const regularUsers = await repo.find({
  where: {
    role: { $nin: ['admin', 'superadmin', 'moderator'] }
  }
})

// Empty array handling
const noMatch = await repo.find({
  where: { status: { $in: [] } }  // Returns empty array
})

const allMatch = await repo.find({
  where: { status: { $nin: [] } }  // Returns all records
})
```

### 문자열 연산자 {#string-operators}

| 연산자 | 대응하는 SQL | 설명 |
|--------|--------------|------|
| `$like` | `LIKE` | SQL LIKE 패턴 (와일드카드로 `%` 사용) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | 대소문자 구분 없는 LIKE (모든 방언 지원) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | 부분 문자열 포함 (자동 이스케이프) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | 지정된 값으로 시작 (자동 이스케이프) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | 지정된 값으로 끝남 (자동 이스케이프) |

**LIKE 이스케이프 처리:**

`$contains`, `$startsWith`, `$endsWith` 연산자는 전달된 값에 포함된 특수 LIKE 문자(`%`, `_`, `\`)를 자동으로 이스케이프합니다. 이를 통해 사용자 입력이 와일드카드 패턴으로 해석되는 것을 방지합니다. 생성되는 SQL에는 `ESCAPE '\'` 절이 사용됩니다.

예를 들어 `{ title: { $contains: '100%' } }`는 `%`를 와일드카드로 취급하지 않고 리터럴 문자열 `100%`와 일치하는 항목을 찾습니다.

`$like`와 `$ilike` 연산자는 특수 문자를 이스케이프하지 **않으므로**, 의도적으로 `%`와 `_`를 와일드카드로 사용할 수 있습니다.

```typescript
// LIKE pattern (no escaping - wildcards work)
const gmailUsers = await repo.find({
  where: {
    email: { $like: '%@gmail.com' }
  }
})

// Case-insensitive search (all dialects, no escaping)
const johns = await repo.find({
  where: {
    name: { $ilike: '%john%' }
  }
})

// Contains substring (special characters are escaped)
const searchResults = await repo.find({
  where: {
    title: { $contains: 'typescript' }
  }
})

// Starts with (special characters are escaped)
const prefixedCodes = await repo.find({
  where: {
    code: { $startsWith: 'PRE_' }
    // Matches literal 'PRE_...', does NOT treat _ as wildcard
  }
})

// Ends with (special characters are escaped)
const pdfFiles = await repo.find({
  where: {
    filename: { $endsWith: '.pdf' }
  }
})
```

### NULL 연산자 {#null-operators}

| 연산자 | 대응하는 SQL | 설명 |
|--------|--------------|------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | 값이 NULL인지 확인 |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | 값이 NULL이 아닌지 확인 |

```typescript
// Find records with NULL value
const unverified = await repo.find({
  where: {
    verifiedAt: { $isNull: true }
  }
})

// Find records with non-NULL value
const verified = await repo.find({
  where: {
    verifiedAt: { $isNotNull: true }
  }
})

// Alternative: $isNull: false is equivalent to $isNotNull: true
const alsoVerified = await repo.find({
  where: {
    verifiedAt: { $isNull: false }
  }
})

// Direct null comparison (simple equality)
const nullMiddleName = await repo.find({
  where: { middleName: null }  // Uses IS NULL
})
```

### 범위 연산자 {#range-operator}

| 연산자 | 대응하는 SQL | 설명 |
|--------|--------------|------|
| `$between` | `>= AND <=` | 값이 범위 내에 있음 (양 끝 포함) |

```typescript
// Price range
const affordableProducts = await repo.find({
  where: {
    price: { $between: [10, 100] }
  }
})

// Date range
const thisMonthOrders = await repo.find({
  where: {
    createdAt: { $between: [startOfMonth, endOfMonth] }
  }
})

// ID range
const batchRecords = await repo.find({
  where: {
    id: { $between: [1000, 2000] }
  }
})
```

### 논리 연산자 {#logical-operators}

| 연산자 | 대응하는 SQL | 설명 |
|--------|--------------|------|
| `$or` | `OR` | 조건 중 하나라도 참이면 일치 |
| `$and` | `AND` | 모든 조건이 참이면 일치 |

```typescript
// OR conditions
const priorityUsers = await repo.find({
  where: {
    $or: [
      { role: 'admin' },
      { role: 'moderator' },
      { isPremium: true }
    ]
  }
})

// AND conditions (explicit)
const qualifiedApplicants = await repo.find({
  where: {
    $and: [
      { age: { $gte: 18 } },
      { hasLicense: true },
      { experienceYears: { $gte: 2 } }
    ]
  }
})

// Nested logical operators
const complexQuery = await repo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { role: 'user' },
          { verifiedAt: { $isNotNull: true } }
        ]
      }
    ]
  }
})
```

## 연산자 조합하기 {#combining-operators}

### 동일 필드에 여러 연산자 적용 {#multiple-operators-on-same-field}

동일한 필드에 여러 연산자를 함께 적용할 수 있습니다:

```typescript
// Age range with explicit operators
const targetAudience = await repo.find({
  where: {
    age: { $gte: 25, $lte: 45 }
  }
})

// Exclude specific values from range
const filteredProducts = await repo.find({
  where: {
    price: { $gte: 10, $lte: 100 },
    category: { $nin: ['discontinued', 'draft'] }
  }
})
```

### 단순 조건과 연산자 조건 혼합 {#mixing-simple-and-operator-conditions}

단순 동등 비교와 연산자를 함께 사용할 수 있습니다:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### 복잡한 중첩 쿼리 {#complex-nested-queries}

```typescript
const advancedSearch = await repo.find({
  where: {
    // Implicit AND between top-level conditions
    deletedAt: { $isNull: true },
    $or: [
      // Premium users
      { tier: 'premium' },
      // Or verified users created recently
      {
        $and: [
          { verifiedAt: { $isNotNull: true } },
          { createdAt: { $gte: thirtyDaysAgo } }
        ]
      },
      // Or admins
      { role: 'admin' }
    ]
  }
})
```

## 정렬 {#sorting}

### 단일 컬럼 정렬 {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### 다중 컬럼 정렬 {#multi-column-sort}

```typescript
const sortedUsers = await repo.find({
  where: { status: 'active' },
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' },
    { column: 'createdAt', direction: 'desc' }
  ]
})
```

## 페이지네이션 {#pagination}

### Limit 및 Offset {#limit-and-offset}

```typescript
// First page
const page1 = await repo.find({
  where: { status: 'active' },
  orderBy: 'id',
  limit: 20,
  offset: 0
})

// Second page
const page2 = await repo.find({
  where: { status: 'active' },
  orderBy: 'id',
  limit: 20,
  offset: 20
})
```

### findAndCount와 함께 사용하기 {#with-findandcount}

전체 개수가 필요한 페이지네이션 UI용:

```typescript
const { items, total } = await repo.findAndCount({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10,
  offset: 0
})

const totalPages = Math.ceil(total / 10)
console.log(`Showing ${items.length} of ${total} results (${totalPages} pages)`)
```

## 컬럼 선택 {#column-selection}

더 나은 성능을 위해 특정 컬럼만 선택합니다:

```typescript
// Select only needed columns
const userEmails = await repo.find({
  where: { status: 'active' },
  select: ['id', 'email', 'name']
})
// Returns: Pick<User, 'id' | 'email' | 'name'>[]

// Combine with operators and sorting
const lightweightList = await repo.find({
  where: {
    role: { $in: ['user', 'member'] },
    deletedAt: { $isNull: true }
  },
  select: ['id', 'name', 'avatarUrl'],
  orderBy: 'name',
  limit: 100
})
```

## 연산자를 지원하는 메서드 {#methods-with-operator-support}

### find() {#find}

일치하는 엔티티 배열을 반환합니다:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

단일 엔티티 또는 null을 반환합니다:

```typescript
const user = await repo.findOne({
  where: {
    email: { $like: 'admin%' },
    status: 'active'
  },
  orderBy: 'createdAt',
  orderDirection: 'desc'  // Gets the most recent match
})
```

### count() {#count}

일치하는 레코드의 개수를 반환합니다:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

일치하는 레코드가 하나라도 존재하면 true를 반환합니다:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

항목 목록과 전체 개수를 모두 반환합니다(페이지네이션에 유용):

```typescript
const { items, total } = await repo.findAndCount({
  where: {
    category: { $in: ['electronics', 'books'] },
    price: { $lte: 100 }
  },
  orderBy: 'price',
  orderDirection: 'asc',
  limit: 20,
  offset: 0
})
```

## 데이터베이스 호환성 {#database-compatibility}

| 연산자 | PostgreSQL | MySQL | SQLite | MSSQL |
|--------|------------|-------|--------|-------|
| `$eq` | ✓ | ✓ | ✓ | ✓ |
| `$ne` | ✓ | ✓ | ✓ | ✓ |
| `$gt` | ✓ | ✓ | ✓ | ✓ |
| `$gte` | ✓ | ✓ | ✓ | ✓ |
| `$lt` | ✓ | ✓ | ✓ | ✓ |
| `$lte` | ✓ | ✓ | ✓ | ✓ |
| `$in` | ✓ | ✓ | ✓ | ✓ |
| `$nin` | ✓ | ✓ | ✓ | ✓ |
| `$like` | ✓ | ✓ | ✓ | ✓ |
| `$ilike` | ✓ | ✓ | ✓ | ✓ |
| `$contains` | ✓ | ✓ | ✓ | ✓ |
| `$startsWith` | ✓ | ✓ | ✓ | ✓ |
| `$endsWith` | ✓ | ✓ | ✓ | ✓ |
| `$between` | ✓ | ✓ | ✓ | ✓ |
| `$isNull` | ✓ | ✓ | ✓ | ✓ |
| `$isNotNull` | ✓ | ✓ | ✓ | ✓ |
| `$or` | ✓ | ✓ | ✓ | ✓ |
| `$and` | ✓ | ✓ | ✓ | ✓ |

:::info{title="이식 가능한 대소문자 구분 없는 일치"}
`$ilike` 연산자는 지원되는 모든 방언에서 동작합니다. Kysera는 PostgreSQL의 네이티브 `ILIKE`에 의존하는 대신
`LOWER(col) LIKE LOWER(?)`로 컴파일합니다.
PostgreSQL 트라이그램(trigram) 인덱스를 활용하는 등 네이티브 `ILIKE`가 꼭 필요한 경우에는
DAL이나 원시 Kysely로 내려가 해당 조건을 직접 작성하세요.
:::

## 타입 정의 {#type-definitions}

### WhereClause {#whereclause}

```typescript
type WhereClause<Entity> = {
  [K in keyof Entity]?: ConditionValue<Entity[K]>
} & {
  $or?: WhereClause<Entity>[]
  $and?: WhereClause<Entity>[]
}
```

### ConditionValue {#conditionvalue}

```typescript
type ConditionValue<T> =
  | T  // Direct value (equality shorthand)
  | ComparisonOperators<T>
  & ArrayOperators<T>
  & (T extends string ? StringOperators : object)
  & NullOperators
  & RangeOperator<T>
```

### 연산자 인터페이스 {#operator-interfaces}

```typescript
interface ComparisonOperators<T> {
  $eq?: T
  $ne?: T
  $gt?: T
  $gte?: T
  $lt?: T
  $lte?: T
}

interface ArrayOperators<T> {
  $in?: T[]
  $nin?: T[]
}

interface StringOperators {
  $like?: string
  $ilike?: string
  $contains?: string
  $startsWith?: string
  $endsWith?: string
}

interface NullOperators {
  $isNull?: boolean
  $isNotNull?: boolean
}

interface RangeOperator<T> {
  $between?: [T, T]
}
```

### FindResult {#findresult}

`find()`의 반환 타입으로, `select`를 사용하면 `Pick<Entity, Columns>[]`로 좁혀지고 그렇지 않으면 `Entity[]`가 됩니다:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

내보내진 `ALL_OPERATORS` 상수에서 파생된 모든 유효한 연산자 이름의 유니온 타입입니다(`COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`, `NULL_OPERATORS`, `RANGE_OPERATORS`, `LOGICAL_OPERATORS`도 함께 내보내집니다):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## 오류 처리 {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

유효하지 않은 연산자가 사용되었을 때 발생합니다:

```typescript
import { InvalidOperatorError } from '@kysera/repository'

try {
  await repo.find({
    where: {
      status: { $regex: '.*active.*' }  // Invalid operator!
    }
  })
} catch (error) {
  if (error instanceof InvalidOperatorError) {
    console.log(error.operator)  // '$regex'
    console.log(error.field)     // 'status'
    console.log(error.message)   // 'Invalid operator "$regex" for field "status". Valid operators: $eq, $ne, ...'
  }
}
```

### InvalidOperatorValueError {#invalidoperatorvalueerror}

유효한 연산자에 잘못된 형식의 값이 전달되었을 때 발생합니다:

- `$in` / `$nin` — 값이 배열이 아님
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — 값이 문자열이 아님
- `$isNull` / `$isNotNull` — 값이 불리언이 아님
- `$between` — 값이 2개 요소로 이루어진 튜플이 아님

```typescript
import { InvalidOperatorValueError } from '@kysera/repository'

try {
  await repo.find({
    where: {
      age: { $between: [18] }  // Malformed: needs [min, max]
    }
  })
} catch (error) {
  if (error instanceof InvalidOperatorValueError) {
    console.log(error.operator)  // '$between'
    console.log(error.field)     // 'age'
  }
}
```

잘못된 형식의 값은 의도적으로 즉시 오류를 발생시킵니다. 이전 동작처럼 필터를 조용히 무시하면 오타 하나가 테이블 전체를 반환하는 필터 없는 쿼리로 바뀌어 데이터 노출 위험을 초래할 수 있기 때문입니다.

### 유효성 검사 헬퍼 {#validation-helpers}

```typescript
import {
  isOperatorObject,
  isValidOperator,
  isLogicalOperator,
  hasOperators,
  validateOperators
} from '@kysera/repository'

// Check if value is an operator object
isOperatorObject({ $eq: 5 })  // true
isOperatorObject('active')    // false

// Check if operator is valid
isValidOperator('$gte')       // true
isValidOperator('$regex')     // false

// Check if key is a logical operator
isLogicalOperator('$or')      // true
isLogicalOperator('$eq')      // false

// Check if where clause uses any operators
hasOperators({ status: 'active' })           // false
hasOperators({ status: { $eq: 'active' } })  // true

// Validate all operators in a where clause (throws on invalid)
validateOperators({ age: { $gte: 18, $invalid: 5 } })  // throws InvalidOperatorError
```

## 모범 사례 {#best-practices}

### 1. 타입 안전한 연산자 사용 {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. 원시 LIKE 대신 전용 연산자 사용 권장 {#2-prefer-specific-operators-over-raw-like}

<!-- doc-snippet: skip -->
```typescript
// Good: Clear intent
const results = await repo.find({
  where: { email: { $endsWith: '@company.com' } }
})

// Less clear: Manual pattern
const results = await repo.find({
  where: { email: { $like: '%@company.com' } }
})
```

### 3. 성능을 위한 컬럼 선택 사용 {#3-use-column-selection-for-performance}

<!-- doc-snippet: skip -->
```typescript
// Good: Only fetch needed columns
const ids = await repo.find({
  where: { status: 'active' },
  select: ['id']
})

// Avoid: Fetching all columns when not needed
const users = await repo.find({
  where: { status: 'active' }
})
const ids = users.map(u => u.id)
```

### 4. 인덱스와 함께 사용 {#4-combine-with-indexes}

연산자에서 사용하는 컬럼에 적절한 데이터베이스 인덱스가 설정되어 있는지 확인하세요:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## 참고 {#see-also}

- [Repository API 레퍼런스](/ko/docs/api/repository) - 전체 Repository 문서
- [페이지네이션 가이드](/ko/docs/guides/pagination) - 페이지네이션 패턴
- [DAL vs Repository](/ko/docs/guides/dal-vs-repository) - 각 패턴을 사용해야 하는 경우
