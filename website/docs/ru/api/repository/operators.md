---
title: "Операторы запросов"
description: "Операторы запросов в стиле MongoDB для типобезопасной и выразительной фильтрации"
slug: "/ru/docs/api/repository/operators"
locale: "ru"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Операторы запросов {#query-operators}

Kysera Repository предоставляет операторы запросов в стиле MongoDB для типобезопасной и выразительной фильтрации. Эти операторы позволяют строить сложные запросы, сохраняя полную типобезопасность TypeScript.

## Обзор {#overview}

Вместо написания сырых SQL-условий можно использовать интуитивно понятные операторы:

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

## Интерфейс FindOptions {#findoptions-interface}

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

## Поддерживаемые операторы {#supported-operators}

### Операторы сравнения {#comparison-operators}

| Оператор | SQL-эквивалент | Описание |
|----------|----------------|----------|
| `$eq` | `=` | Равно (явная форма) |
| `$ne` | `<>` или `IS NOT` | Не равно |
| `$gt` | `>` | Больше |
| `$gte` | `>=` | Больше или равно |
| `$lt` | `<` | Меньше |
| `$lte` | `<=` | Меньше или равно |

:::info{title="Семантика NULL в MongoDB"}
`$ne` и `$nin` следуют семантике MongoDB: строки, в которых значение столбца равно `NULL`, **подпадают под условие**.
Kysera компилирует `$ne` в `(col <> ? OR col IS NULL)`, а `$nin` — в
`(col NOT IN (...) OR col IS NULL)` — обычный SQL-оператор `<>` / `NOT IN` молча отбросил бы
строки с `NULL`. Чтобы исключить и значения `NULL`, добавьте `null` в список (`$nin: [x, null]`) или
комбинируйте с `$isNotNull: true`. Симметрично, `$in: [x, null]` включает строки с `NULL`,
а `$ne: null` компилируется в `IS NOT NULL`.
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

### Операторы массивов {#array-operators}

| Оператор | SQL-эквивалент | Описание |
|----------|----------------|----------|
| `$in` | `IN (...)` | Значение входит в массив |
| `$nin` | `NOT IN (...)` | Значение не входит в массив |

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

### Строковые операторы {#string-operators}

| Оператор | SQL-эквивалент | Описание |
|----------|----------------|----------|
| `$like` | `LIKE` | Шаблон SQL LIKE (используйте `%` как подстановочный знак) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | Регистронезависимый LIKE (все диалекты) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Содержит подстроку (автоэкранирование) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Начинается со значения (автоэкранирование) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Заканчивается значением (автоэкранирование) |

**Экранирование в LIKE:**

Операторы `$contains`, `$startsWith` и `$endsWith` автоматически экранируют специальные символы LIKE (`%`, `_`, `\`) в переданном значении. Это предотвращает интерпретацию пользовательского ввода как подстановочных знаков. В сгенерированном SQL используется конструкция `ESCAPE '\'`.

Например, `{ title: { $contains: '100%' } }` найдёт буквальную строку `100%`, а не будет воспринимать `%` как подстановочный знак.

Операторы `$like` и `$ilike` **не** экранируют специальные символы, что позволяет намеренно использовать `%` и `_` как подстановочные знаки.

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

### Операторы проверки на NULL {#null-operators}

| Оператор | SQL-эквивалент | Описание |
|----------|----------------|----------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Проверка, является ли значение NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Проверка, не является ли значение NULL |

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

### Оператор диапазона {#range-operator}

| Оператор | SQL-эквивалент | Описание |
|----------|----------------|----------|
| `$between` | `>= AND <=` | Значение находится в диапазоне (включительно) |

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

### Логические операторы {#logical-operators}

| Оператор | SQL-эквивалент | Описание |
|----------|----------------|----------|
| `$or` | `OR` | Совпадает, если истинно хотя бы одно условие |
| `$and` | `AND` | Совпадает, если истинны все условия |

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

## Комбинирование операторов {#combining-operators}

### Несколько операторов для одного поля {#multiple-operators-on-same-field}

Вы можете применить несколько операторов к одному и тому же полю:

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

### Сочетание простых условий и операторов {#mixing-simple-and-operator-conditions}

Простую проверку равенства и операторы можно комбинировать:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Сложные вложенные запросы {#complex-nested-queries}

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

## Сортировка {#sorting}

### Сортировка по одному столбцу {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Сортировка по нескольким столбцам {#multi-column-sort}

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

## Пагинация {#pagination}

### Limit и Offset {#limit-and-offset}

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

### С помощью findAndCount {#with-findandcount}

Для интерфейса пагинации, которому требуется общее количество записей:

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

## Выбор столбцов {#column-selection}

Выбирайте только нужные столбцы для повышения производительности:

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

## Методы с поддержкой операторов {#methods-with-operator-support}

### find() {#find}

Возвращает массив подходящих сущностей:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Возвращает одну сущность или `null`:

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

Возвращает количество подходящих записей:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Возвращает `true`, если существует хотя бы одна подходящая запись:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Возвращает как элементы, так и общее количество (полезно для пагинации):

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

## Совместимость с базами данных {#database-compatibility}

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

:::info{title="Переносимое регистронезависимое сопоставление"}
Оператор `$ilike` работает во всех поддерживаемых диалектах: Kysera компилирует его в
`LOWER(col) LIKE LOWER(?)`, а не полагается на нативный `ILIKE` в PostgreSQL.
Если вам нужен именно нативный `ILIKE` (например, чтобы задействовать триграммный
индекс PostgreSQL), спуститесь на уровень DAL или сырого Kysely и напишите это условие
самостоятельно.
:::

## Определения типов {#type-definitions}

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

### Интерфейсы операторов {#operator-interfaces}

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

Тип результата `find()` — сужается до `Pick<Entity, Columns>[]` при использовании `select`,
в противном случае — `Entity[]`:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Объединение всех допустимых имён операторов, выведенное из экспортируемой константы `ALL_OPERATORS`
(также экспортируются `COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` и `LOGICAL_OPERATORS`):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Обработка ошибок {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Выбрасывается при использовании недопустимого оператора:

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

Выбрасывается, когда допустимый оператор получает некорректное значение:

- `$in` / `$nin` — значение не является массивом
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — значение не является строкой
- `$isNull` / `$isNotNull` — значение не является булевым
- `$between` — значение не является кортежем из двух элементов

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

Некорректные значения намеренно приводят к ошибке: молчаливое отбрасывание фильтра (прежнее
поведение) превратило бы опечатку в запрос без фильтрации, возвращающий всю таблицу —
что создаёт угрозу утечки данных.

### Вспомогательные функции валидации {#validation-helpers}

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

## Лучшие практики {#best-practices}

### 1. Используйте типобезопасные операторы {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Предпочитайте специализированные операторы сырому LIKE {#2-prefer-specific-operators-over-raw-like}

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

### 3. Используйте выбор столбцов для повышения производительности {#3-use-column-selection-for-performance}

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

### 4. Комбинируйте с индексами {#4-combine-with-indexes}

Убедитесь, что в вашей базе данных созданы подходящие индексы для столбцов, используемых в операторах:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## См. также {#see-also}

- [Справочник API Repository](/ru/docs/api/repository) — полная документация по репозиториям
- [Руководство по пагинации](/ru/docs/guides/pagination) — паттерны пагинации
- [DAL против Repository](/ru/docs/guides/dal-vs-repository) — когда использовать каждый из паттернов
