---
title: "Operatori di query"
description: "Operatori di query in stile MongoDB per un filtraggio type-safe ed espressivo"
slug: "/it/docs/api/repository/operators"
locale: "it"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Operatori di query {#query-operators}

Kysera Repository fornisce operatori di query in stile MongoDB per un filtraggio type-safe ed espressivo. Questi operatori consentono query complesse mantenendo la piena type safety di TypeScript.

## Panoramica {#overview}

Invece di scrivere condizioni SQL grezze, puoi utilizzare operatori intuitivi:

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

## Interfaccia FindOptions {#findoptions-interface}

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

## Operatori supportati {#supported-operators}

### Operatori di confronto {#comparison-operators}

| Operatore | Equivalente SQL | Descrizione |
|----------|---------------|-------------|
| `$eq` | `=` | Uguale a (forma esplicita) |
| `$ne` | `<>` o `IS NOT` | Diverso da |
| `$gt` | `>` | Maggiore di |
| `$gte` | `>=` | Maggiore o uguale a |
| `$lt` | `<` | Minore di |
| `$lte` | `<=` | Minore o uguale a |

:::info{title="Semantica NULL in MongoDB"}
`$ne` e `$nin` seguono la semantica di MongoDB: le righe in cui la colonna è `NULL` **corrispondono**.
Kysera compila `$ne` in `(col <> ? OR col IS NULL)` e `$nin` in
`(col NOT IN (...) OR col IS NULL)` — i semplici `<>` / `NOT IN` di SQL escluderebbero
silenziosamente le righe NULL. Per escludere anche i NULL, aggiungi `null` all'elenco (`$nin: [x, null]`) oppure
combina con `$isNotNull: true`. Simmetricamente, `$in: [x, null]` corrisponde alle righe NULL,
e `$ne: null` viene compilato in `IS NOT NULL`.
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

### Operatori per array {#array-operators}

| Operatore | Equivalente SQL | Descrizione |
|----------|---------------|-------------|
| `$in` | `IN (...)` | Il valore è nell'array |
| `$nin` | `NOT IN (...)` | Il valore non è nell'array |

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

### Operatori per stringhe {#string-operators}

| Operatore | Equivalente SQL | Descrizione |
|----------|---------------|-------------|
| `$like` | `LIKE` | Pattern SQL LIKE (usa `%` come carattere jolly) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE case-insensitive (tutti i dialetti) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Contiene la sottostringa (escape automatico) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Inizia con il valore (escape automatico) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Termina con il valore (escape automatico) |

**Escape di LIKE:**

Gli operatori `$contains`, `$startsWith` e `$endsWith` eseguono automaticamente l'escape dei caratteri speciali LIKE (`%`, `_`, `\`) nel valore fornito. Questo impedisce che l'input dell'utente venga interpretato come un pattern con caratteri jolly. L'SQL generato utilizza una clausola `ESCAPE '\'`.

Ad esempio, `{ title: { $contains: '100%' } }` corrisponderà alla stringa letterale `100%` invece di trattare `%` come un carattere jolly.

Gli operatori `$like` e `$ilike` **non** eseguono l'escape dei caratteri speciali, permettendoti di usare intenzionalmente `%` e `_` come caratteri jolly.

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

### Operatori Null {#null-operators}

| Operatore | Equivalente SQL | Descrizione |
|----------|---------------|-------------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Verifica se il valore è NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Verifica se il valore non è NULL |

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

### Operatore di intervallo {#range-operator}

| Operatore | Equivalente SQL | Descrizione |
|----------|---------------|-------------|
| `$between` | `>= AND <=` | Il valore è compreso nell'intervallo (estremi inclusi) |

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

### Operatori logici {#logical-operators}

| Operatore | Equivalente SQL | Descrizione |
|----------|---------------|-------------|
| `$or` | `OR` | Corrisponde se almeno una condizione è vera |
| `$and` | `AND` | Corrisponde se tutte le condizioni sono vere |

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

## Combinazione di operatori {#combining-operators}

### Più operatori sullo stesso campo {#multiple-operators-on-same-field}

Puoi applicare più operatori allo stesso campo:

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

### Combinare condizioni semplici e con operatori {#mixing-simple-and-operator-conditions}

L'uguaglianza semplice e gli operatori possono essere combinati:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Query annidate complesse {#complex-nested-queries}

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

## Ordinamento {#sorting}

### Ordinamento su colonna singola {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Ordinamento su più colonne {#multi-column-sort}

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

## Paginazione {#pagination}

### Limit e Offset {#limit-and-offset}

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

### Con findAndCount {#with-findandcount}

Per interfacce di paginazione che necessitano del conteggio totale:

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

## Selezione delle colonne {#column-selection}

Seleziona colonne specifiche per migliorare le prestazioni:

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

## Metodi con supporto agli operatori {#methods-with-operator-support}

### find() {#find}

Restituisce un array di entità corrispondenti:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Restituisce una singola entità o null:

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

Restituisce il conteggio dei record corrispondenti:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Restituisce true se esiste almeno un record corrispondente:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Restituisce sia gli elementi sia il conteggio totale (utile per la paginazione):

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

## Compatibilità dei database {#database-compatibility}

| Operatore | PostgreSQL | MySQL | SQLite | MSSQL |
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

:::info{title="Corrispondenza case-insensitive portabile"}
L'operatore `$ilike` funziona su tutti i dialetti supportati: Kysera lo compila in
`LOWER(col) LIKE LOWER(?)` invece di fare affidamento sull'`ILIKE` nativo di PostgreSQL.
Se hai bisogno nello specifico dell'`ILIKE` nativo (ad esempio, per sfruttare un indice
trigramma di PostgreSQL), scendi al livello DAL o Kysely grezzo e scrivi direttamente
quella condizione.
:::

## Definizioni dei tipi {#type-definitions}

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

### Interfacce degli operatori {#operator-interfaces}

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

Tipo di risultato di `find()` — si restringe a `Pick<Entity, Columns>[]` quando viene usato
`select`, altrimenti `Entity[]`:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Unione di tutti i nomi di operatori validi, derivata dalla costante esportata `ALL_OPERATORS`
(sono esportate anche `COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` e `LOGICAL_OPERATORS`):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Gestione degli errori {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Generato quando viene utilizzato un operatore non valido:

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

Generato quando un operatore valido riceve un valore malformato:

- `$in` / `$nin` — il valore non è un array
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — il valore non è una stringa
- `$isNull` / `$isNotNull` — il valore non è un booleano
- `$between` — il valore non è una tupla di due elementi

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

I valori malformati falliscono in modo esplicito per progettazione: ignorare silenziosamente il filtro (il vecchio
comportamento) trasformerebbe un errore di battitura in una query non filtrata che restituisce l'intera
tabella — un rischio di esposizione dei dati.

### Helper di validazione {#validation-helpers}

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

## Best practice {#best-practices}

### 1. Usa operatori type-safe {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Preferisci operatori specifici rispetto a LIKE grezzo {#2-prefer-specific-operators-over-raw-like}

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

### 3. Usa la selezione delle colonne per le prestazioni {#3-use-column-selection-for-performance}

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

### 4. Combina con gli indici {#4-combine-with-indexes}

Assicurati che il tuo database disponga di indici appropriati per le colonne utilizzate negli operatori:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Vedi anche {#see-also}

- [Riferimento API Repository](/it/docs/api/repository) - Documentazione completa del repository
- [Guida alla paginazione](/it/docs/guides/pagination) - Pattern di paginazione
- [DAL vs Repository](/it/docs/guides/dal-vs-repository) - Quando usare ciascun pattern
