---
title: "查詢運算子"
description: "支援型別安全與高表達力篩選的 MongoDB 風格查詢運算子"
slug: "/zh-tw/docs/api/repository/operators"
locale: "zh-tw"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# 查詢運算子 {#query-operators}

Kysera Repository 提供 MongoDB 風格的查詢運算子，實現型別安全且具高度表達力的篩選功能。這些運算子讓您能撰寫複雜查詢，同時維持完整的 TypeScript 型別安全。

## 概覽 {#overview}

您不需要撰寫原始 SQL 條件，可以直接使用直覺的運算子：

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

## FindOptions 介面 {#findoptions-interface}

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

## 支援的運算子 {#supported-operators}

### 比較運算子 {#comparison-operators}

| 運算子 | 對應 SQL | 說明 |
| --- | --- | --- |
| `$eq` | `=` | 等於（明確形式） |
| `$ne` | `<>` 或 `IS NOT` | 不等於 |
| `$gt` | `>` | 大於 |
| `$gte` | `>=` | 大於或等於 |
| `$lt` | `<` | 小於 |
| `$lte` | `<=` | 小於或等於 |

:::info{title="MongoDB NULL 語意"}
`$ne` 與 `$nin` 遵循 MongoDB 語意：該欄位為 `NULL` 的資料列**會被匹配**。
Kysera 會將 `$ne` 編譯為 `(col <> ? OR col IS NULL)`，並將 `$nin` 編譯為
`(col NOT IN (...) OR col IS NULL)`——純 SQL 的 `<>` / `NOT IN` 會直接忽略
NULL 資料列。若要同時排除 NULL，請將 `null` 加入清單（`$nin: [x, null]`）或
搭配 `$isNotNull: true`。對稱地，`$in: [x, null]` 會匹配 NULL 資料列，
而 `$ne: null` 則會編譯為 `IS NOT NULL`。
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

### 陣列運算子 {#array-operators}

| 運算子 | 對應 SQL | 說明 |
| --- | --- | --- |
| `$in` | `IN (...)` | 值位於陣列中 |
| `$nin` | `NOT IN (...)` | 值不位於陣列中 |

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

### 字串運算子 {#string-operators}

| 運算子 | 對應 SQL | 說明 |
| --- | --- | --- |
| `$like` | `LIKE` | SQL LIKE 模式（使用 `%` 作為萬用字元） |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | 大小寫不敏感的 LIKE（所有方言皆適用） |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | 包含子字串（自動跳脫） |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | 以指定值開頭（自動跳脫） |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | 以指定值結尾（自動跳脫） |

**LIKE 跳脫處理：**

`$contains`、`$startsWith` 與 `$endsWith` 運算子會自動跳脫所提供值中的特殊 LIKE 字元（`%`、`_`、`\`）。這能避免使用者輸入被解讀為萬用字元模式。產生的 SQL 會使用 `ESCAPE '\'` 子句。

例如，`{ title: { $contains: '100%' } }` 會匹配字面字串 `100%`，而不是將 `%` 視為萬用字元。

`$like` 與 `$ilike` 運算子**不會**跳脫特殊字元，讓您能刻意使用 `%` 與 `_` 作為萬用字元。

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

### Null 運算子 {#null-operators}

| 運算子 | 對應 SQL | 說明 |
| --- | --- | --- |
| `$isNull` | `IS NULL` / `IS NOT NULL` | 檢查值是否為 NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | 檢查值是否不為 NULL |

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

### 範圍運算子 {#range-operator}

| 運算子 | 對應 SQL | 說明 |
| --- | --- | --- |
| `$between` | `>= AND <=` | 值介於範圍內（含上下界） |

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

### 邏輯運算子 {#logical-operators}

| 運算子 | 對應 SQL | 說明 |
| --- | --- | --- |
| `$or` | `OR` | 任一條件為真即匹配 |
| `$and` | `AND` | 所有條件皆為真才匹配 |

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

## 組合運算子 {#combining-operators}

### 同一欄位的多個運算子 {#multiple-operators-on-same-field}

您可以對同一個欄位套用多個運算子：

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

### 混合簡單條件與運算子條件 {#mixing-simple-and-operator-conditions}

簡單的相等條件與運算子可以混合使用：

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### 複雜巢狀查詢 {#complex-nested-queries}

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

### 單欄位排序 {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### 多欄位排序 {#multi-column-sort}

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

## 分頁 {#pagination}

### Limit 與 Offset {#limit-and-offset}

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

### 搭配 findAndCount {#with-findandcount}

適用於需要總筆數的分頁 UI：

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

## 欄位選取 {#column-selection}

選取特定欄位以獲得更佳效能：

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

## 支援運算子的方法 {#methods-with-operator-support}

### find() {#find}

回傳符合條件的實體陣列：

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

回傳單一實體或 null：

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

回傳符合條件的記錄筆數：

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

若存在任何符合條件的記錄則回傳 true：

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

同時回傳項目清單與總筆數（適用於分頁）：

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

## 資料庫相容性 {#database-compatibility}

| 運算子 | PostgreSQL | MySQL | SQLite | MSSQL |
| --- | --- | --- | --- | --- |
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

:::info{title="可攜式的大小寫不敏感比對"}
`$ilike` 運算子適用於所有支援的方言：Kysera 會將它編譯為
`LOWER(col) LIKE LOWER(?)`，而非依賴 PostgreSQL 原生的 `ILIKE`。
若您明確需要原生 `ILIKE`（例如為了命中 PostgreSQL 的 trigram 索引），
請降至 DAL 或原生 Kysely 層自行撰寫該條件。
:::

## 型別定義 {#type-definitions}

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

### 運算子介面 {#operator-interfaces}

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

`find()` 的回傳型別——使用 `select` 時會縮小為 `Pick<Entity, Columns>[]`，
否則為 `Entity[]`：

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

所有有效運算子名稱的聯集型別，衍生自匯出的 `ALL_OPERATORS`
常數（同時也匯出了 `COMPARISON_OPERATORS`、`ARRAY_OPERATORS`、`STRING_OPERATORS`、
`NULL_OPERATORS`、`RANGE_OPERATORS` 與 `LOGICAL_OPERATORS`）：

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## 錯誤處理 {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

當使用無效的運算子時拋出：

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

當有效的運算子接收到格式不正確的值時拋出：

- `$in` / `$nin` — 值不是陣列
- `$like`、`$ilike`、`$contains`、`$startsWith`、`$endsWith` — 值不是字串
- `$isNull` / `$isNotNull` — 值不是布林值
- `$between` — 值不是雙元素元組（two-element tuple）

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

格式錯誤的值在設計上會明確失敗：靜默忽略該篩選條件（舊有行為）
會讓一個拼寫錯誤變成未經篩選的查詢，進而回傳整張資料表——這會造成資料外洩風險。

### 驗證輔助函式 {#validation-helpers}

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

## 最佳實務 {#best-practices}

### 1. 使用型別安全的運算子 {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. 優先使用特定運算子而非原始 LIKE {#2-prefer-specific-operators-over-raw-like}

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

### 3. 使用欄位選取以提升效能 {#3-use-column-selection-for-performance}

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

### 4. 搭配索引使用 {#4-combine-with-indexes}

確保您的資料庫針對運算子所使用的欄位建立適當的索引：

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## 延伸閱讀 {#see-also}

- [Repository API 參考](/zh-tw/docs/api/repository) - 完整的 Repository 文件
- [分頁指南](/zh-tw/docs/guides/pagination) - 分頁模式
- [DAL 與 Repository 的比較](/zh-tw/docs/guides/dal-vs-repository) - 何時使用哪種模式
