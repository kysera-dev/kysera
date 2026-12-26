---
title: "Оператори запитів"
description: "Оператори запитів у стилі MongoDB для типобезпечної та виразної фільтрації"
slug: "/uk/docs/api/repository/operators"
locale: "uk"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Оператори запитів {#query-operators}

Kysera Repository надає оператори запитів у стилі MongoDB для типобезпечної та виразної фільтрації. Ці оператори дозволяють будувати складні запити, зберігаючи повну безпеку типів TypeScript.

## Огляд {#overview}

Замість написання сирих SQL-умов ви можете використовувати інтуїтивно зрозумілі оператори:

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

## Інтерфейс FindOptions {#findoptions-interface}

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

## Підтримувані оператори {#supported-operators}

### Оператори порівняння {#comparison-operators}

| Оператор | SQL-еквівалент | Опис |
|----------|----------------|------|
| `$eq` | `=` | Дорівнює (явна форма) |
| `$ne` | `<>` або `IS NOT` | Не дорівнює |
| `$gt` | `>` | Більше ніж |
| `$gte` | `>=` | Більше або дорівнює |
| `$lt` | `<` | Менше ніж |
| `$lte` | `<=` | Менше або дорівнює |

:::info{title="Семантика NULL у MongoDB"}
`$ne` та `$nin` дотримуються семантики MongoDB: рядки, де значення стовпця є `NULL`, **відповідають умові**.
Kysera компілює `$ne` у `(col <> ? OR col IS NULL)`, а `$nin` — у
`(col NOT IN (...) OR col IS NULL)`, тоді як звичайні SQL `<>` / `NOT IN` просто відкинули б
рядки з NULL. Щоб також виключити NULL, додайте `null` до списку (`$nin: [x, null]`) або
поєднайте умову з `$isNotNull: true`. Симетрично, `$in: [x, null]` знаходить рядки з NULL,
а `$ne: null` компілюється в `IS NOT NULL`.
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

### Оператори для масивів {#array-operators}

| Оператор | SQL-еквівалент | Опис |
|----------|----------------|------|
| `$in` | `IN (...)` | Значення міститься в масиві |
| `$nin` | `NOT IN (...)` | Значення не міститься в масиві |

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

### Рядкові оператори {#string-operators}

| Оператор | SQL-еквівалент | Опис |
|----------|----------------|------|
| `$like` | `LIKE` | Шаблон SQL LIKE (використовуйте `%` як символ підстановки) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | Регістронезалежний LIKE (усі діалекти) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Містить підрядок (автоматичне екранування) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Починається зі значення (автоматичне екранування) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Закінчується значенням (автоматичне екранування) |

**Екранування LIKE:**

Оператори `$contains`, `$startsWith` і `$endsWith` автоматично екранують спеціальні символи LIKE (`%`, `_`, `\`) у переданому значенні. Це запобігає інтерпретації користувацького вводу як шаблонів підстановки. Згенерований SQL використовує вираз `ESCAPE '\'`.

Наприклад, `{ title: { $contains: '100%' } }` шукатиме буквальний рядок `100%`, а не трактуватиме `%` як символ підстановки.

Оператори `$like` та `$ilike` **не** екранують спеціальні символи, що дозволяє навмисно використовувати `%` та `_` як символи підстановки.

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

### Оператори перевірки на NULL {#null-operators}

| Оператор | SQL-еквівалент | Опис |
|----------|----------------|------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Перевірка, чи є значення NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Перевірка, чи значення не є NULL |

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

### Оператор діапазону {#range-operator}

| Оператор | SQL-еквівалент | Опис |
|----------|----------------|------|
| `$between` | `>= AND <=` | Значення входить у діапазон (включно) |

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

### Логічні оператори {#logical-operators}

| Оператор | SQL-еквівалент | Опис |
|----------|----------------|------|
| `$or` | `OR` | Відповідає, якщо істинна хоча б одна умова |
| `$and` | `AND` | Відповідає, якщо істинні всі умови |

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

## Комбінування операторів {#combining-operators}

### Кілька операторів для одного поля {#multiple-operators-on-same-field}

Ви можете застосовувати кілька операторів до одного й того самого поля:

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

### Поєднання простих умов та операторів {#mixing-simple-and-operator-conditions}

Просту перевірку на рівність та оператори можна поєднувати:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Складні вкладені запити {#complex-nested-queries}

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

## Сортування {#sorting}

### Сортування за одним стовпцем {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Сортування за кількома стовпцями {#multi-column-sort}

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

## Пагінація {#pagination}

### Limit та Offset {#limit-and-offset}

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

### З findAndCount {#with-findandcount}

Для інтерфейсу пагінації, якому потрібна загальна кількість записів:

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

## Вибір стовпців {#column-selection}

Обирайте конкретні стовпці для кращої продуктивності:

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

## Методи з підтримкою операторів {#methods-with-operator-support}

### find() {#find}

Повертає масив сутностей, що відповідають умовам:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Повертає одну сутність або null:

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

Повертає кількість записів, що відповідають умовам:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Повертає true, якщо існує хоча б один відповідний запис:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Повертає як елементи, так і загальну кількість (корисно для пагінації):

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

## Сумісність із базами даних {#database-compatibility}

| Оператор | PostgreSQL | MySQL | SQLite | MSSQL |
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

:::info{title="Портативний регістронезалежний пошук"}
Оператор `$ilike` працює в кожному підтримуваному діалекті: Kysera компілює його в
`LOWER(col) LIKE LOWER(?)`, не покладаючись на нативний `ILIKE` у PostgreSQL.
Якщо вам потрібен саме нативний `ILIKE` (наприклад, щоб задіяти триграмний індекс
PostgreSQL), перейдіть на рівень DAL або сирого Kysely і напишіть цю умову
самостійно.
:::

## Визначення типів {#type-definitions}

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

### Інтерфейси операторів {#operator-interfaces}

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

Тип результату `find()` — звужується до `Pick<Entity, Columns>[]`, коли використовується `select`,
і до `Entity[]` в іншому випадку:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Об'єднання всіх допустимих імен операторів, виведене з експортованої константи `ALL_OPERATORS`
(також експортуються `COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` та `LOGICAL_OPERATORS`):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Обробка помилок {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Викидається при використанні недійсного оператора:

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

Викидається, коли дійсний оператор отримує некоректне значення:

- `$in` / `$nin` — значення не є масивом
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — значення не є рядком
- `$isNull` / `$isNotNull` — значення не є булевим значенням
- `$between` — значення не є кортежем із двох елементів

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

Некоректні значення спеціально призводять до явної помилки: тихе відкидання фільтра (стара
поведінка) перетворило б друкарську помилку на невідфільтрований запит, який повертає всю
таблицю — що створює загрозу витоку даних.

### Допоміжні функції валідації {#validation-helpers}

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

## Найкращі практики {#best-practices}

### 1. Використовуйте типобезпечні оператори {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Надавайте перевагу спеціалізованим операторам замість сирого LIKE {#2-prefer-specific-operators-over-raw-like}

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

### 3. Використовуйте вибір стовпців для підвищення продуктивності {#3-use-column-selection-for-performance}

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

### 4. Поєднуйте з індексами {#4-combine-with-indexes}

Переконайтеся, що у вашій базі даних створено відповідні індекси для стовпців, які використовуються в операторах:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Див. також {#see-also}

- [Довідник API Repository](/uk/docs/api/repository) - Повна документація репозиторію
- [Посібник із пагінації](/uk/docs/guides/pagination) - Патерни пагінації
- [DAL проти Repository](/uk/docs/guides/dal-vs-repository) - Коли використовувати кожен із патернів
