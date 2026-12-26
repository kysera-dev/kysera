---
title: "クエリ演算子"
description: "型安全で表現力豊かなフィルタリングのための MongoDB スタイルのクエリ演算子"
slug: "/ja/docs/api/repository/operators"
locale: "ja"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# クエリ演算子 {#query-operators}

Kysera Repository は、型安全で表現力豊かなフィルタリングのための MongoDB スタイルのクエリ演算子を提供します。これらの演算子により、TypeScript の完全な型安全性を維持したまま複雑なクエリを記述できます。

## 概要 {#overview}

生の SQL 条件を記述する代わりに、直感的な演算子を使用できます。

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

## FindOptions インターフェース {#findoptions-interface}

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

## サポートされている演算子 {#supported-operators}

### 比較演算子 {#comparison-operators}

| 演算子 | SQL での相当表現 | 説明 |
|----------|---------------|-------------|
| `$eq` | `=` | 等しい（明示的な形式） |
| `$ne` | `<>` または `IS NOT` | 等しくない |
| `$gt` | `>` | より大きい |
| `$gte` | `>=` | 以上 |
| `$lt` | `<` | より小さい |
| `$lte` | `<=` | 以下 |

:::info{title="MongoDB の NULL セマンティクス"}
`$ne` および `$nin` は MongoDB のセマンティクスに従います。つまり、カラムが `NULL` の行も**一致します**。Kysera は `$ne` を `(col <> ? OR col IS NULL)` に、`$nin` を `(col NOT IN (...) OR col IS NULL)` にコンパイルします。通常の SQL の `<>` や `NOT IN` では NULL の行が暗黙的に除外されてしまうためです。NULL も除外したい場合は、リストに `null` を追加する（`$nin: [x, null]`）か、`$isNotNull: true` と組み合わせてください。対称的に、`$in: [x, null]` は NULL の行に一致し、`$ne: null` は `IS NOT NULL` にコンパイルされます。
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

### 配列演算子 {#array-operators}

| 演算子 | SQL での相当表現 | 説明 |
|----------|---------------|-------------|
| `$in` | `IN (...)` | 値が配列に含まれる |
| `$nin` | `NOT IN (...)` | 値が配列に含まれない |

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

### 文字列演算子 {#string-operators}

| 演算子 | SQL での相当表現 | 説明 |
|----------|---------------|-------------|
| `$like` | `LIKE` | SQL の LIKE パターン（ワイルドカードには `%` を使用） |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | 大文字・小文字を区別しない LIKE（全ダイアレクト対応） |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | 部分文字列を含む（自動エスケープ） |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | 指定した値で始まる（自動エスケープ） |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | 指定した値で終わる（自動エスケープ） |

**LIKE のエスケープ処理:**

`$contains`、`$startsWith`、および `$endsWith` 演算子は、指定された値に含まれる LIKE の特殊文字（`%`、`_`、`\`）を自動的にエスケープします。これにより、ユーザー入力がワイルドカードパターンとして解釈されるのを防ぎます。生成される SQL では `ESCAPE '\'` 句が使用されます。

たとえば、`{ title: { $contains: '100%' } }` は `%` をワイルドカードとして扱うのではなく、リテラル文字列 `100%` に一致します。

`$like` および `$ilike` 演算子は特殊文字をエスケープ**しない**ため、意図的に `%` や `_` をワイルドカードとして使用できます。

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

### NULL 演算子 {#null-operators}

| 演算子 | SQL での相当表現 | 説明 |
|----------|---------------|-------------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | 値が NULL かどうかを判定する |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | 値が NOT NULL かどうかを判定する |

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

### 範囲演算子 {#range-operator}

| 演算子 | SQL での相当表現 | 説明 |
|----------|---------------|-------------|
| `$between` | `>= AND <=` | 値が範囲内にある（境界値を含む） |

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

### 論理演算子 {#logical-operators}

| 演算子 | SQL での相当表現 | 説明 |
|----------|---------------|-------------|
| `$or` | `OR` | いずれかの条件が真であれば一致する |
| `$and` | `AND` | すべての条件が真であれば一致する |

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

## 演算子の組み合わせ {#combining-operators}

### 同じフィールドへの複数演算子の適用 {#multiple-operators-on-same-field}

同じフィールドに対して複数の演算子を適用できます。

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

### 単純条件と演算子条件の混在 {#mixing-simple-and-operator-conditions}

単純な等価条件と演算子を混在させることができます。

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### 複雑なネストされたクエリ {#complex-nested-queries}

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

## ソート {#sorting}

### 単一カラムでのソート {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### 複数カラムでのソート {#multi-column-sort}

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

## ページネーション {#pagination}

### Limit と Offset {#limit-and-offset}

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

### findAndCount との併用 {#with-findandcount}

総件数が必要なページネーション UI 向けです。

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

## カラム選択 {#column-selection}

パフォーマンス向上のために特定のカラムを選択します。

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

## 演算子をサポートするメソッド {#methods-with-operator-support}

### find() {#find}

一致するエンティティの配列を返します。

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

単一のエンティティまたは null を返します。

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

一致するレコードの件数を返します。

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

一致するレコードが 1 件以上存在する場合に true を返します。

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

取得アイテムと総件数の両方を返します（ページネーションに便利です）。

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

## データベース互換性 {#database-compatibility}

| 演算子 | PostgreSQL | MySQL | SQLite | MSSQL |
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

:::info{title="ポータブルな大文字・小文字を区別しないマッチング"}
`$ilike` 演算子はサポートされているすべてのダイアレクトで動作します。Kysera は PostgreSQL ネイティブの `ILIKE` に依存せず、`LOWER(col) LIKE LOWER(?)` にコンパイルします。たとえば PostgreSQL のトライグラムインデックスを活用する目的などでネイティブの `ILIKE` が特に必要な場合は、DAL または生の Kysely に降りてその条件を直接記述してください。
:::

## 型定義 {#type-definitions}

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

### 演算子インターフェース {#operator-interfaces}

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

`find()` の戻り値型です。`select` が指定された場合は `Pick<Entity, Columns>[]` に絞り込まれ、それ以外の場合は `Entity[]` になります。

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

エクスポートされている `ALL_OPERATORS` 定数から導出される、有効なすべての演算子名のユニオン型です（`COMPARISON_OPERATORS`、`ARRAY_OPERATORS`、`STRING_OPERATORS`、`NULL_OPERATORS`、`RANGE_OPERATORS`、および `LOGICAL_OPERATORS` もエクスポートされています）。

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## エラーハンドリング {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

無効な演算子が使用されたときにスローされます。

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

有効な演算子に不正な形式の値が渡されたときにスローされます。

- `$in` / `$nin` — 値が配列ではない
- `$like`、`$ilike`、`$contains`、`$startsWith`、`$endsWith` — 値が文字列ではない
- `$isNull` / `$isNotNull` — 値が真偽値ではない
- `$between` — 値が 2 要素のタプルではない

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

不正な形式の値は設計上、明示的にエラーを発生させます。以前の挙動のようにフィルタを黙って無視すると、タイプミスがフィルタなしのクエリに変わってしまい、テーブル全体が返されるというデータ露出のリスクにつながるためです。

### バリデーションヘルパー {#validation-helpers}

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

## ベストプラクティス {#best-practices}

### 1. 型安全な演算子を使用する {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. 生の LIKE よりも専用の演算子を優先する {#2-prefer-specific-operators-over-raw-like}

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

### 3. パフォーマンスのためにカラム選択を活用する {#3-use-column-selection-for-performance}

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

### 4. インデックスと組み合わせる {#4-combine-with-indexes}

演算子で使用するカラムに対して、データベースに適切なインデックスが設定されていることを確認してください。

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## 関連項目 {#see-also}

- [Repository API リファレンス](/ja/docs/api/repository) - Repository の完全なドキュメント
- [ページネーションガイド](/ja/docs/guides/pagination) - ページネーションのパターン
- [DAL と Repository の使い分け](/ja/docs/guides/dal-vs-repository) - 各パターンを使用するタイミング
