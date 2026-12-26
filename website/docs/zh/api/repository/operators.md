---
title: "查询操作符"
description: "用于类型安全且富有表现力的数据过滤的 MongoDB 风格查询操作符"
slug: "/zh/docs/api/repository/operators"
locale: "zh"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# 查询操作符 {#query-operators}

Kysera Repository 提供了 MongoDB 风格的查询操作符，用于类型安全且富有表现力的数据过滤。这些操作符支持构建复杂查询，同时保持完整的 TypeScript 类型安全。

## 概述 {#overview}

无需编写原生 SQL 条件，你可以使用直观的操作符：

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

## FindOptions 接口 {#findoptions-interface}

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

## 支持的操作符 {#supported-operators}

### 比较操作符 {#comparison-operators}

| 操作符 | SQL 等价写法 | 说明 |
|----------|---------------|-------------|
| `$eq` | `=` | 等于（显式形式） |
| `$ne` | `<>` 或 `IS NOT` | 不等于 |
| `$gt` | `>` | 大于 |
| `$gte` | `>=` | 大于或等于 |
| `$lt` | `<` | 小于 |
| `$lte` | `<=` | 小于或等于 |

:::info{title="MongoDB NULL 语义"}
`$ne` 和 `$nin` 遵循 MongoDB 语义：该列值为 `NULL` 的行也会**匹配**。
Kysera 会将 `$ne` 编译为 `(col <> ? OR col IS NULL)`，将 `$nin` 编译为
`(col NOT IN (...) OR col IS NULL)`——而普通的 SQL `<>` / `NOT IN` 会静默丢弃
NULL 行。如果还需要排除 NULL，请将 `null` 加入列表中（`$nin: [x, null]`）或
结合 `$isNotNull: true` 使用。对称地，`$in: [x, null]` 会匹配 NULL 行，
而 `$ne: null` 会编译为 `IS NOT NULL`。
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

### 数组操作符 {#array-operators}

| 操作符 | SQL 等价写法 | 说明 |
|----------|---------------|-------------|
| `$in` | `IN (...)` | 值在数组中 |
| `$nin` | `NOT IN (...)` | 值不在数组中 |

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

### 字符串操作符 {#string-operators}

| 操作符 | SQL 等价写法 | 说明 |
|----------|---------------|-------------|
| `$like` | `LIKE` | SQL LIKE 模式（使用 `%` 作为通配符） |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | 不区分大小写的 LIKE（支持所有方言） |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | 包含子串（自动转义） |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | 以指定值开头（自动转义） |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | 以指定值结尾（自动转义） |

**LIKE 转义：**

`$contains`、`$startsWith` 和 `$endsWith` 操作符会自动转义传入值中的特殊 LIKE 字符（`%`、`_`、`\`）。这可以防止用户输入被解释为通配符模式。生成的 SQL 会使用 `ESCAPE '\'` 子句。

例如，`{ title: { $contains: '100%' } }` 将匹配字面字符串 `100%`，而不会把 `%` 当作通配符处理。

`$like` 和 `$ilike` 操作符**不会**转义特殊字符，从而允许你主动使用 `%` 和 `_` 作为通配符。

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

### Null 操作符 {#null-operators}

| 操作符 | SQL 等价写法 | 说明 |
|----------|---------------|-------------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | 检查值是否为 NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | 检查值是否不为 NULL |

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

### 范围操作符 {#range-operator}

| 操作符 | SQL 等价写法 | 说明 |
|----------|---------------|-------------|
| `$between` | `>= AND <=` | 值在指定范围内（闭区间） |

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

### 逻辑操作符 {#logical-operators}

| 操作符 | SQL 等价写法 | 说明 |
|----------|---------------|-------------|
| `$or` | `OR` | 任意条件为真时匹配 |
| `$and` | `AND` | 所有条件均为真时匹配 |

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

## 组合操作符 {#combining-operators}

### 同一字段上的多个操作符 {#multiple-operators-on-same-field}

你可以对同一个字段应用多个操作符：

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

### 混合使用简单条件与操作符条件 {#mixing-simple-and-operator-conditions}

简单等值条件与操作符条件可以混合使用：

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### 复杂嵌套查询 {#complex-nested-queries}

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

## 排序 {#sorting}

### 单列排序 {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### 多列排序 {#multi-column-sort}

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

## 分页 {#pagination}

### Limit 与 Offset {#limit-and-offset}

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

### 配合 findAndCount 使用 {#with-findandcount}

适用于需要总记录数的分页 UI：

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

## 列选择 {#column-selection}

只选择特定列以获得更好的性能：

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

## 支持操作符的方法 {#methods-with-operator-support}

### find() {#find}

返回匹配实体的数组：

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

返回单个实体或 null：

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

返回匹配记录的数量：

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

如果存在任意匹配记录则返回 true：

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

同时返回数据项与总记录数（适用于分页）：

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

## 数据库兼容性 {#database-compatibility}

| 操作符 | PostgreSQL | MySQL | SQLite | MSSQL |
|----------|------------|-------|--------|-------|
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

:::info{title="跨方言的大小写不敏感匹配"}
`$ilike` 操作符适用于所有受支持的方言：Kysera 会将其编译为
`LOWER(col) LIKE LOWER(?)`，而不是依赖 PostgreSQL 原生的 `ILIKE`。
如果你明确需要原生 `ILIKE`（例如为了命中 PostgreSQL 的 trigram 索引），
请下沉到 DAL 或原生 Kysely 自行编写该条件。
:::

## 类型定义 {#type-definitions}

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

### 操作符接口 {#operator-interfaces}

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

`find()` 的返回类型——当使用 `select` 时收窄为 `Pick<Entity, Columns>[]`，否则为 `Entity[]`：

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

所有合法操作符名称的联合类型，派生自导出的 `ALL_OPERATORS` 常量（同时还导出了 `COMPARISON_OPERATORS`、`ARRAY_OPERATORS`、`STRING_OPERATORS`、`NULL_OPERATORS`、`RANGE_OPERATORS` 和 `LOGICAL_OPERATORS`）：

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## 错误处理 {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

当使用无效操作符时抛出：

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

当合法操作符接收到格式错误的值时抛出：

- `$in` / `$nin` —— 值不是数组
- `$like`、`$ilike`、`$contains`、`$startsWith`、`$endsWith` —— 值不是字符串
- `$isNull` / `$isNotNull` —— 值不是布尔值
- `$between` —— 值不是二元元组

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

对格式错误的值显式报错是刻意设计的：静默丢弃过滤条件（旧行为）会把拼写错误变成返回整张表的无过滤查询——这会带来数据暴露风险。

### 校验辅助函数 {#validation-helpers}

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

## 最佳实践 {#best-practices}

### 1. 使用类型安全的操作符 {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. 优先使用特定操作符而非原生 LIKE {#2-prefer-specific-operators-over-raw-like}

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

### 3. 使用列选择提升性能 {#3-use-column-selection-for-performance}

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

### 4. 配合索引使用 {#4-combine-with-indexes}

确保数据库为操作符中使用的列建立了适当的索引：

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## 另请参阅 {#see-also}

- [Repository API 参考](/zh/docs/api/repository) - 完整的 Repository 文档
- [分页指南](/zh/docs/guides/pagination) - 分页模式
- [DAL 与 Repository 对比](/zh/docs/guides/dal-vs-repository) - 何时使用各自的模式
