---
title: "Operatory zapytań"
description: "Operatory zapytań w stylu MongoDB do bezpiecznego typowo i ekspresywnego filtrowania"
slug: "/pl/docs/api/repository/operators"
locale: "pl"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Operatory zapytań {#query-operators}

Kysera Repository udostępnia operatory zapytań w stylu MongoDB do bezpiecznego typowo i ekspresywnego filtrowania. Operatory te umożliwiają tworzenie złożonych zapytań przy zachowaniu pełnego bezpieczeństwa typów TypeScript.

## Przegląd {#overview}

Zamiast pisać surowe warunki SQL, możesz używać intuicyjnych operatorów:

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

## Interfejs FindOptions {#findoptions-interface}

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

## Obsługiwane operatory {#supported-operators}

### Operatory porównania {#comparison-operators}

| Operator | Odpowiednik SQL | Opis |
|----------|---------------|------|
| `$eq` | `=` | Równe (forma jawna) |
| `$ne` | `<>` lub `IS NOT` | Różne od |
| `$gt` | `>` | Większe niż |
| `$gte` | `>=` | Większe lub równe |
| `$lt` | `<` | Mniejsze niż |
| `$lte` | `<=` | Mniejsze lub równe |

:::info{title="Semantyka wartości NULL w MongoDB"}
`$ne` i `$nin` działają zgodnie z semantyką MongoDB: wiersze, w których kolumna ma wartość `NULL`, **pasują** do warunku.
Kysera kompiluje `$ne` do `(col <> ? OR col IS NULL)`, a `$nin` do
`(col NOT IN (...) OR col IS NULL)` — zwykłe SQL `<>` / `NOT IN` po cichu odfiltrowałoby
wiersze z NULL. Aby wykluczyć również wartości NULL, dodaj `null` do listy (`$nin: [x, null]`) lub
połącz warunek z `$isNotNull: true`. Symetrycznie `$in: [x, null]` dopasowuje wiersze z NULL,
a `$ne: null` kompiluje się do `IS NOT NULL`.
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

### Operatory tablicowe {#array-operators}

| Operator | Odpowiednik SQL | Opis |
|----------|---------------|------|
| `$in` | `IN (...)` | Wartość znajduje się w tablicy |
| `$nin` | `NOT IN (...)` | Wartość nie znajduje się w tablicy |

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

### Operatory tekstowe {#string-operators}

| Operator | Odpowiednik SQL | Opis |
|----------|---------------|------|
| `$like` | `LIKE` | Wzorzec SQL LIKE (użyj `%` jako symbolu wieloznacznego) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE bez rozróżniania wielkości liter (wszystkie dialekty) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Zawiera podciąg znaków (automatyczne eskejpowanie) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Zaczyna się od wartości (automatyczne eskejpowanie) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Kończy się na wartości (automatyczne eskejpowanie) |

**Eskejpowanie w LIKE:**

Operatory `$contains`, `$startsWith` i `$endsWith` automatycznie eskejpują specjalne znaki LIKE (`%`, `_`, `\`) w podanej wartości. Zapobiega to interpretowaniu danych wejściowych użytkownika jako symboli wieloznacznych. Wygenerowany SQL używa klauzuli `ESCAPE '\'`.

Na przykład `{ title: { $contains: '100%' } }` dopasuje dosłowny ciąg `100%`, zamiast traktować `%` jako symbol wieloznaczny.

Operatory `$like` i `$ilike` **nie** eskejpują znaków specjalnych, co pozwala celowo używać `%` i `_` jako symboli wieloznacznych.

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

### Operatory wartości NULL {#null-operators}

| Operator | Odpowiednik SQL | Opis |
|----------|---------------|------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Sprawdza, czy wartość to NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Sprawdza, czy wartość nie jest NULL |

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

### Operator zakresu {#range-operator}

| Operator | Odpowiednik SQL | Opis |
|----------|---------------|------|
| `$between` | `>= AND <=` | Wartość mieści się w zakresie (włącznie) |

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

### Operatory logiczne {#logical-operators}

| Operator | Odpowiednik SQL | Opis |
|----------|---------------|------|
| `$or` | `OR` | Pasuje, jeśli spełniony jest dowolny warunek |
| `$and` | `AND` | Pasuje, jeśli spełnione są wszystkie warunki |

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

## Łączenie operatorów {#combining-operators}

### Wiele operatorów na tym samym polu {#multiple-operators-on-same-field}

Możesz zastosować wiele operatorów dla tego samego pola:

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

### Mieszanie prostych warunków z operatorami {#mixing-simple-and-operator-conditions}

Proste porównania równości i operatory można ze sobą łączyć:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Złożone zapytania zagnieżdżone {#complex-nested-queries}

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

## Sortowanie {#sorting}

### Sortowanie po jednej kolumnie {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Sortowanie po wielu kolumnach {#multi-column-sort}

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

## Paginacja {#pagination}

### Limit i Offset {#limit-and-offset}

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

### Z użyciem findAndCount {#with-findandcount}

Dla interfejsu paginacji, który wymaga łącznej liczby rekordów:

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

## Wybór kolumn {#column-selection}

Wybierz konkretne kolumny, aby uzyskać lepszą wydajność:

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

## Metody obsługujące operatory {#methods-with-operator-support}

### find() {#find}

Zwraca tablicę pasujących encji:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Zwraca pojedynczą encję lub null:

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

Zwraca liczbę pasujących rekordów:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Zwraca true, jeśli istnieje jakikolwiek pasujący rekord:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Zwraca zarówno elementy, jak i łączną liczbę rekordów (przydatne przy paginacji):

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

## Zgodność z bazami danych {#database-compatibility}

| Operator | PostgreSQL | MySQL | SQLite | MSSQL |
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

:::info{title="Przenośne dopasowanie bez rozróżniania wielkości liter"}
Operator `$ilike` działa w każdym obsługiwanym dialekcie: Kysera kompiluje go do
`LOWER(col) LIKE LOWER(?)`, zamiast polegać na natywnym `ILIKE` z PostgreSQL.
Jeśli potrzebujesz konkretnie natywnego `ILIKE` (na przykład, aby wykorzystać indeks
trigramowy w PostgreSQL), zejdź do warstwy DAL lub surowego Kysely i napisz ten warunek
samodzielnie.
:::

## Definicje typów {#type-definitions}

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

### Interfejsy operatorów {#operator-interfaces}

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

Typ zwracany przez `find()` — zawęża się do `Pick<Entity, Columns>[]`, gdy użyte jest `select`, a w przeciwnym razie do `Entity[]`:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Unia wszystkich prawidłowych nazw operatorów, wyprowadzona z eksportowanej stałej `ALL_OPERATORS`
(eksportowane są również `COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` oraz `LOGICAL_OPERATORS`):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Obsługa błędów {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Rzucany, gdy użyto nieprawidłowego operatora:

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

Rzucany, gdy prawidłowy operator otrzyma niepoprawnie sformatowaną wartość:

- `$in` / `$nin` — wartość nie jest tablicą
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — wartość nie jest ciągiem znaków
- `$isNull` / `$isNotNull` — wartość nie jest wartością logiczną (boolean)
- `$between` — wartość nie jest dwuelementową krotką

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

Nieprawidłowe wartości celowo powodują jawny błąd: po cichu odrzucanie filtra (dawne
zachowanie) zamieniałoby literówkę w niefiltrowane zapytanie zwracające całą
tabelę — co stanowiłoby zagrożenie ujawnieniem danych.

### Funkcje pomocnicze walidacji {#validation-helpers}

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

## Dobre praktyki {#best-practices}

### 1. Używaj operatorów bezpiecznych typowo {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Preferuj dedykowane operatory zamiast surowego LIKE {#2-prefer-specific-operators-over-raw-like}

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

### 3. Wybieraj kolumny dla lepszej wydajności {#3-use-column-selection-for-performance}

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

### 4. Łącz z indeksami {#4-combine-with-indexes}

Upewnij się, że baza danych ma odpowiednie indeksy dla kolumn używanych w operatorach:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Zobacz też {#see-also}

- [Dokumentacja API Repository](/pl/docs/api/repository) - Pełna dokumentacja repozytoriów
- [Przewodnik po paginacji](/pl/docs/guides/pagination) - Wzorce paginacji
- [DAL vs Repository](/pl/docs/guides/dal-vs-repository) - Kiedy stosować dany wzorzec
