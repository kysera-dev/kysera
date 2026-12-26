---
title: "Abfrageoperatoren"
description: "Abfrageoperatoren im MongoDB-Stil für typsicheres, ausdrucksstarkes Filtern"
slug: "/de/docs/api/repository/operators"
locale: "de"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Abfrageoperatoren {#query-operators}

Kysera Repository bietet Abfrageoperatoren im MongoDB-Stil für typsicheres, ausdrucksstarkes Filtern. Diese Operatoren ermöglichen komplexe Abfragen bei voller TypeScript-Typsicherheit.

## Überblick {#overview}

Anstatt rohe SQL-Bedingungen zu schreiben, können Sie intuitive Operatoren verwenden:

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

## FindOptions Interface {#findoptions-interface}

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

## Unterstützte Operatoren {#supported-operators}

### Vergleichsoperatoren {#comparison-operators}

| Operator | SQL-Äquivalent | Beschreibung |
|----------|---------------|-------------|
| `$eq` | `=` | Gleich (explizite Form) |
| `$ne` | `<>` oder `IS NOT` | Ungleich |
| `$gt` | `>` | Größer als |
| `$gte` | `>=` | Größer als oder gleich |
| `$lt` | `<` | Kleiner als |
| `$lte` | `<=` | Kleiner als oder gleich |

:::info{title="MongoDB-NULL-Semantik"}
`$ne` und `$nin` folgen der MongoDB-Semantik: Zeilen, in denen die Spalte `NULL` ist, **stimmen überein**.
Kysera kompiliert `$ne` zu `(col <> ? OR col IS NULL)` und `$nin` zu
`(col NOT IN (...) OR col IS NULL)` — einfaches SQL `<>` / `NOT IN` würde
NULL-Zeilen stillschweigend verwerfen. Um auch NULL-Werte auszuschließen, fügen Sie `null` zur Liste hinzu (`$nin: [x, null]`) oder
kombinieren Sie dies mit `$isNotNull: true`. Symmetrisch dazu trifft `$in: [x, null]` auf NULL-Zeilen zu,
und `$ne: null` wird zu `IS NOT NULL` kompiliert.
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

### Array-Operatoren {#array-operators}

| Operator | SQL-Äquivalent | Beschreibung |
|----------|---------------|-------------|
| `$in` | `IN (...)` | Wert ist im Array enthalten |
| `$nin` | `NOT IN (...)` | Wert ist nicht im Array enthalten |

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

### String-Operatoren {#string-operators}

| Operator | SQL-Äquivalent | Beschreibung |
|----------|---------------|-------------|
| `$like` | `LIKE` | SQL-LIKE-Muster (verwenden Sie `%` als Platzhalter) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE ohne Beachtung der Groß-/Kleinschreibung (alle Dialekte) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Enthält Teilstring (automatisch maskiert) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Beginnt mit Wert (automatisch maskiert) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Endet mit Wert (automatisch maskiert) |

**LIKE-Maskierung:**

Die Operatoren `$contains`, `$startsWith` und `$endsWith` maskieren automatisch spezielle LIKE-Zeichen (`%`, `_`, `\`) im angegebenen Wert. Dies verhindert, dass Benutzereingaben als Platzhaltermuster interpretiert werden. Das generierte SQL verwendet eine `ESCAPE '\'`-Klausel.

Beispielsweise sucht `{ title: { $contains: '100%' } }` nach dem wörtlichen String `100%`, anstatt `%` als Platzhalter zu behandeln.

Die Operatoren `$like` und `$ilike` maskieren Sonderzeichen **nicht**, sodass Sie `%` und `_` gezielt als Platzhalter verwenden können.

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

### Null-Operatoren {#null-operators}

| Operator | SQL-Äquivalent | Beschreibung |
|----------|---------------|-------------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Prüfen, ob der Wert NULL ist |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Prüfen, ob der Wert nicht NULL ist |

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

### Bereichsoperator {#range-operator}

| Operator | SQL-Äquivalent | Beschreibung |
|----------|---------------|-------------|
| `$between` | `>= AND <=` | Wert liegt im Bereich (einschließlich Grenzen) |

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

### Logische Operatoren {#logical-operators}

| Operator | SQL-Äquivalent | Beschreibung |
|----------|---------------|-------------|
| `$or` | `OR` | Trifft zu, wenn mindestens eine Bedingung wahr ist |
| `$and` | `AND` | Trifft zu, wenn alle Bedingungen wahr sind |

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

## Operatoren kombinieren {#combining-operators}

### Mehrere Operatoren auf demselben Feld {#multiple-operators-on-same-field}

Sie können mehrere Operatoren auf dasselbe Feld anwenden:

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

### Einfache Bedingungen und Operator-Bedingungen mischen {#mixing-simple-and-operator-conditions}

Einfache Gleichheitsprüfungen und Operatoren können gemischt werden:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Komplexe verschachtelte Abfragen {#complex-nested-queries}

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

## Sortierung {#sorting}

### Sortierung nach einer Spalte {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Sortierung nach mehreren Spalten {#multi-column-sort}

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

## Paginierung {#pagination}

### Limit und Offset {#limit-and-offset}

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

### Mit findAndCount {#with-findandcount}

Für Paginierungs-UIs, die die Gesamtanzahl benötigen:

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

## Spaltenauswahl {#column-selection}

Wählen Sie bestimmte Spalten für eine bessere Performance aus:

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

## Methoden mit Operator-Unterstützung {#methods-with-operator-support}

### find() {#find}

Gibt ein Array passender Entitäten zurück:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Gibt eine einzelne Entität oder `null` zurück:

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

Gibt die Anzahl der passenden Datensätze zurück:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Gibt `true` zurück, wenn mindestens ein passender Datensatz existiert:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Gibt sowohl die Elemente als auch die Gesamtanzahl zurück (nützlich für Paginierung):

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

## Datenbankkompatibilität {#database-compatibility}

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

:::info{title="Portabler Abgleich ohne Berücksichtigung der Groß-/Kleinschreibung"}
Der Operator `$ilike` funktioniert in jedem unterstützten Dialekt: Kysera kompiliert ihn zu
`LOWER(col) LIKE LOWER(?)`, anstatt sich auf das native `ILIKE` von PostgreSQL zu verlassen.
Wenn Sie gezielt natives `ILIKE` benötigen (z. B. um einen PostgreSQL-Trigramm-Index
zu nutzen), wechseln Sie zum DAL oder zu rohem Kysely und schreiben Sie diese Bedingung
selbst.
:::

## Typdefinitionen {#type-definitions}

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

### Operator-Interfaces {#operator-interfaces}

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

Ergebnistyp von `find()` — wird auf `Pick<Entity, Columns>[]` eingeschränkt, wenn `select`
verwendet wird, andernfalls `Entity[]`:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Union aller gültigen Operatornamen, abgeleitet von der exportierten Konstante `ALL_OPERATORS`
(`COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` und `LOGICAL_OPERATORS` werden ebenfalls exportiert):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Fehlerbehandlung {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Wird ausgelöst, wenn ein ungültiger Operator verwendet wird:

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

Wird ausgelöst, wenn ein gültiger Operator einen fehlerhaft formatierten Wert erhält:

- `$in` / `$nin` — Wert ist kein Array
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — Wert ist kein String
- `$isNull` / `$isNotNull` — Wert ist kein Boolean
- `$between` — Wert ist kein Tupel aus zwei Elementen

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

Fehlerhafte Werte schlagen absichtlich laut fehl: Ein stillschweigendes Verwerfen des Filters (das alte
Verhalten) würde aus einem Tippfehler eine ungefilterte Abfrage machen, die die gesamte
Tabelle zurückgibt — ein Risiko für ungewollte Datenoffenlegung.

### Validierungs-Hilfsfunktionen {#validation-helpers}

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

## Best Practices {#best-practices}

### 1. Typsichere Operatoren verwenden {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Spezifische Operatoren gegenüber rohem LIKE bevorzugen {#2-prefer-specific-operators-over-raw-like}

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

### 3. Spaltenauswahl für bessere Performance verwenden {#3-use-column-selection-for-performance}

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

### 4. Mit Indizes kombinieren {#4-combine-with-indexes}

Stellen Sie sicher, dass Ihre Datenbank über geeignete Indizes für Spalten verfügt, die in Operatoren verwendet werden:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Siehe auch {#see-also}

- [Repository-API-Referenz](/de/docs/api/repository) - Vollständige Repository-Dokumentation
- [Leitfaden zur Paginierung](/de/docs/guides/pagination) - Paginierungsmuster
- [DAL vs. Repository](/de/docs/guides/dal-vs-repository) - Wann welches Muster verwendet werden sollte
