---
title: "Toán tử truy vấn"
description: "Các toán tử truy vấn theo phong cách MongoDB giúp lọc dữ liệu biểu cảm và an toàn kiểu"
slug: "/vi/docs/api/repository/operators"
locale: "vi"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Toán tử truy vấn {#query-operators}

Kysera Repository cung cấp các toán tử truy vấn theo phong cách MongoDB để lọc dữ liệu một cách biểu cảm và an toàn kiểu. Các toán tử này cho phép viết các truy vấn phức tạp mà vẫn duy trì đầy đủ an toàn kiểu trong TypeScript.

## Tổng quan {#overview}

Thay vì viết các điều kiện SQL thô, bạn có thể sử dụng các toán tử trực quan:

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

## Giao diện FindOptions {#findoptions-interface}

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

## Các toán tử được hỗ trợ {#supported-operators}

### Toán tử so sánh {#comparison-operators}

| Toán tử | Tương đương SQL | Mô tả |
|---------|-----------------|-------|
| `$eq` | `=` | Bằng (dạng tường minh) |
| `$ne` | `<>` hoặc `IS NOT` | Không bằng |
| `$gt` | `>` | Lớn hơn |
| `$gte` | `>=` | Lớn hơn hoặc bằng |
| `$lt` | `<` | Nhỏ hơn |
| `$lte` | `<=` | Nhỏ hơn hoặc bằng |

:::info{title="Ngữ nghĩa NULL theo phong cách MongoDB"}
`$ne` và `$nin` tuân theo ngữ nghĩa của MongoDB: các hàng có cột mang giá trị `NULL` vẫn **khớp**.
Kysera biên dịch `$ne` thành `(col <> ? OR col IS NULL)` và `$nin` thành
`(col NOT IN (...) OR col IS NULL)` — trong khi SQL thuần `<>` / `NOT IN` sẽ âm thầm loại bỏ
các hàng NULL. Để loại trừ cả giá trị NULL, hãy thêm `null` vào danh sách (`$nin: [x, null]`) hoặc
kết hợp với `$isNotNull: true`. Tương xứng với đó, `$in: [x, null]` khớp với các hàng NULL,
và `$ne: null` được biên dịch thành `IS NOT NULL`.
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

### Toán tử mảng {#array-operators}

| Toán tử | Tương đương SQL | Mô tả |
|---------|-----------------|-------|
| `$in` | `IN (...)` | Giá trị nằm trong mảng |
| `$nin` | `NOT IN (...)` | Giá trị không nằm trong mảng |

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

### Toán tử chuỗi {#string-operators}

| Toán tử | Tương đương SQL | Mô tả |
|---------|-----------------|-------|
| `$like` | `LIKE` | Mẫu SQL LIKE (dùng `%` cho ký tự đại diện) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE không phân biệt hoa thường (mọi dialect) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Chứa chuỗi con (tự động escape) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Bắt đầu bằng giá trị (tự động escape) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Kết thúc bằng giá trị (tự động escape) |

**Escape trong LIKE:**

Các toán tử `$contains`, `$startsWith` và `$endsWith` tự động escape các ký tự LIKE đặc biệt (`%`, `_`, `\`) trong giá trị truyền vào. Điều này ngăn dữ liệu đầu vào của người dùng bị hiểu nhầm thành các mẫu ký tự đại diện. Câu SQL được sinh ra sử dụng mệnh đề `ESCAPE '\'`.

Ví dụ, `{ title: { $contains: '100%' } }` sẽ khớp với chuỗi nguyên văn `100%` thay vì coi `%` là ký tự đại diện.

Các toán tử `$like` và `$ilike` **không** escape ký tự đặc biệt, cho phép bạn chủ đích sử dụng `%` và `_` làm ký tự đại diện.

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

### Toán tử Null {#null-operators}

| Toán tử | Tương đương SQL | Mô tả |
|---------|-----------------|-------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Kiểm tra giá trị có phải NULL hay không |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Kiểm tra giá trị có khác NULL hay không |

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

### Toán tử khoảng {#range-operator}

| Toán tử | Tương đương SQL | Mô tả |
|---------|-----------------|-------|
| `$between` | `>= AND <=` | Giá trị nằm trong khoảng (bao gồm hai đầu) |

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

### Toán tử logic {#logical-operators}

| Toán tử | Tương đương SQL | Mô tả |
|---------|-----------------|-------|
| `$or` | `OR` | Khớp nếu có ít nhất một điều kiện đúng |
| `$and` | `AND` | Khớp nếu tất cả điều kiện đều đúng |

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

## Kết hợp các toán tử {#combining-operators}

### Nhiều toán tử trên cùng một trường {#multiple-operators-on-same-field}

Bạn có thể áp dụng nhiều toán tử cho cùng một trường:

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

### Trộn điều kiện đơn giản và toán tử {#mixing-simple-and-operator-conditions}

Có thể kết hợp phép so sánh bằng đơn giản với các toán tử:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Truy vấn lồng nhau phức tạp {#complex-nested-queries}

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

## Sắp xếp {#sorting}

### Sắp xếp theo một cột {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Sắp xếp theo nhiều cột {#multi-column-sort}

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

## Phân trang {#pagination}

### Limit và Offset {#limit-and-offset}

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

### Với findAndCount {#with-findandcount}

Dành cho giao diện phân trang cần tổng số bản ghi:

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

## Chọn cột {#column-selection}

Chọn các cột cụ thể để đạt hiệu năng tốt hơn:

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

## Các phương thức hỗ trợ toán tử {#methods-with-operator-support}

### find() {#find}

Trả về mảng các thực thể khớp điều kiện:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Trả về một thực thể duy nhất hoặc null:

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

Trả về số lượng bản ghi khớp điều kiện:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Trả về true nếu tồn tại ít nhất một bản ghi khớp điều kiện:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Trả về cả danh sách mục và tổng số lượng (hữu ích cho phân trang):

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

## Khả năng tương thích cơ sở dữ liệu {#database-compatibility}

| Toán tử | PostgreSQL | MySQL | SQLite | MSSQL |
|---------|------------|-------|--------|-------|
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

:::info{title="So khớp không phân biệt hoa thường đa dialect"}
Toán tử `$ilike` hoạt động trên mọi dialect được hỗ trợ: Kysera biên dịch nó thành
`LOWER(col) LIKE LOWER(?)` thay vì phụ thuộc vào `ILIKE` gốc của PostgreSQL.
Nếu bạn đặc biệt cần `ILIKE` gốc (ví dụ để tận dụng chỉ mục trigram của PostgreSQL),
hãy xuống tầng DAL hoặc Kysely thuần và tự viết điều kiện đó.
:::

## Định nghĩa kiểu {#type-definitions}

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

### Các interface toán tử {#operator-interfaces}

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

Kiểu trả về của `find()` — thu hẹp thành `Pick<Entity, Columns>[]` khi sử dụng `select`,
hoặc `Entity[]` trong trường hợp ngược lại:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Kiểu hợp (union) của tất cả tên toán tử hợp lệ, được suy xuất từ hằng số `ALL_OPERATORS` đã export
(`COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` và `LOGICAL_OPERATORS` cũng được export):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Xử lý lỗi {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Được ném ra khi sử dụng một toán tử không hợp lệ:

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

Được ném ra khi một toán tử hợp lệ nhận giá trị sai định dạng:

- `$in` / `$nin` — giá trị không phải là mảng
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — giá trị không phải là chuỗi
- `$isNull` / `$isNotNull` — giá trị không phải là boolean
- `$between` — giá trị không phải là tuple gồm hai phần tử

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

Giá trị sai định dạng sẽ chủ động báo lỗi ngay theo thiết kế: việc âm thầm bỏ qua bộ lọc (hành vi cũ)
sẽ biến một lỗi gõ nhầm thành truy vấn không lọc và trả về toàn bộ bảng — một rủi ro lộ lọt dữ liệu.

### Các hàm hỗ trợ xác thực {#validation-helpers}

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

## Thực hành tốt nhất {#best-practices}

### 1. Sử dụng toán tử an toàn kiểu {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Ưu tiên toán tử chuyên biệt thay cho LIKE thô {#2-prefer-specific-operators-over-raw-like}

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

### 3. Sử dụng chọn cột để tối ưu hiệu năng {#3-use-column-selection-for-performance}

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

### 4. Kết hợp với chỉ mục {#4-combine-with-indexes}

Đảm bảo cơ sở dữ liệu của bạn có các chỉ mục phù hợp cho những cột được dùng trong toán tử:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Xem thêm {#see-also}

- [Tài liệu tham khảo Repository API](/vi/docs/api/repository) - Tài liệu đầy đủ về repository
- [Hướng dẫn phân trang](/vi/docs/guides/pagination) - Các mẫu thiết kế phân trang
- [DAL so với Repository](/vi/docs/guides/dal-vs-repository) - Khi nào nên dùng từng mẫu thiết kế
