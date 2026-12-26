---
title: "Operadores de consulta"
description: "Operadores de consulta al estilo de MongoDB para un filtrado expresivo y con seguridad de tipos"
slug: "/es/docs/api/repository/operators"
locale: "es"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Operadores de consulta {#query-operators}

Kysera Repository ofrece operadores de consulta al estilo de MongoDB para un filtrado expresivo y con seguridad de tipos. Estos operadores permiten crear consultas complejas manteniendo una seguridad de tipos completa en TypeScript.

## Descripción general {#overview}

En lugar de escribir condiciones SQL sin procesar, puedes usar operadores intuitivos:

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

## Interfaz FindOptions {#findoptions-interface}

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

## Operadores compatibles {#supported-operators}

### Operadores de comparación {#comparison-operators}

| Operador | Equivalente SQL | Descripción |
|----------|---------------|-------------|
| `$eq` | `=` | Igual a (forma explícita) |
| `$ne` | `<>` o `IS NOT` | Distinto de |
| `$gt` | `>` | Mayor que |
| `$gte` | `>=` | Mayor o igual que |
| `$lt` | `<` | Menor que |
| `$lte` | `<=` | Menor o igual que |

:::info{title="Semántica de NULL en MongoDB"}
`$ne` y `$nin` siguen la semántica de MongoDB: las filas donde la columna es `NULL` **coinciden**.
Kysera compila `$ne` a `(col <> ? OR col IS NULL)` y `$nin` a
`(col NOT IN (...) OR col IS NULL)` — en SQL estándar, `<>` / `NOT IN` descartarían silenciosamente
las filas con valores NULL. Para excluir también los valores NULL, añade `null` a la lista (`$nin: [x, null]`) o
combínalo con `$isNotNull: true`. De forma simétrica, `$in: [x, null]` coincide con filas NULL,
y `$ne: null` se compila a `IS NOT NULL`.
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

### Operadores de array {#array-operators}

| Operador | Equivalente SQL | Descripción |
|----------|---------------|-------------|
| `$in` | `IN (...)` | El valor está en el array |
| `$nin` | `NOT IN (...)` | El valor no está en el array |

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

### Operadores de cadena {#string-operators}

| Operador | Equivalente SQL | Descripción |
|----------|---------------|-------------|
| `$like` | `LIKE` | Patrón LIKE de SQL (usa `%` como comodín) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE sin distinción de mayúsculas/minúsculas (todos los dialectos) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Contiene la subcadena (escapado automáticamente) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Comienza con el valor (escapado automáticamente) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Termina con el valor (escapado automáticamente) |

**Escapado de LIKE:**

Los operadores `$contains`, `$startsWith` y `$endsWith` escapan automáticamente los caracteres especiales de LIKE (`%`, `_`, `\`) en el valor proporcionado. Esto evita que la entrada del usuario se interprete como patrones comodín. El SQL generado utiliza una cláusula `ESCAPE '\'`.

Por ejemplo, `{ title: { $contains: '100%' } }` coincidirá con la cadena literal `100%` en lugar de tratar `%` como un comodín.

Los operadores `$like` y `$ilike` **no** escapan los caracteres especiales, lo que te permite usar `%` y `_` como comodines de forma intencional.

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

### Operadores NULL {#null-operators}

| Operador | Equivalente SQL | Descripción |
|----------|---------------|-------------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Comprueba si el valor es NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Comprueba si el valor es NOT NULL |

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

### Operador de rango {#range-operator}

| Operador | Equivalente SQL | Descripción |
|----------|---------------|-------------|
| `$between` | `>= AND <=` | El valor está dentro del rango (inclusivo) |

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

### Operadores lógicos {#logical-operators}

| Operador | Equivalente SQL | Descripción |
|----------|---------------|-------------|
| `$or` | `OR` | Coincide si alguna condición es verdadera |
| `$and` | `AND` | Coincide si todas las condiciones son verdaderas |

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

## Combinación de operadores {#combining-operators}

### Múltiples operadores en el mismo campo {#multiple-operators-on-same-field}

Puedes aplicar múltiples operadores al mismo campo:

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

### Mezcla de condiciones simples y con operadores {#mixing-simple-and-operator-conditions}

Se pueden mezclar igualdades simples y operadores:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Consultas anidadas complejas {#complex-nested-queries}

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

## Ordenación {#sorting}

### Ordenación por una sola columna {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Ordenación por múltiples columnas {#multi-column-sort}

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

## Paginación {#pagination}

### Limit y Offset {#limit-and-offset}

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

Para interfaces de paginación que necesitan el conteo total:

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

## Selección de columnas {#column-selection}

Selecciona columnas específicas para obtener un mejor rendimiento:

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

## Métodos compatibles con operadores {#methods-with-operator-support}

### find() {#find}

Devuelve un array con las entidades coincidentes:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Devuelve una única entidad o null:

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

Devuelve el conteo de registros coincidentes:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Devuelve true si existe algún registro coincidente:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Devuelve tanto los elementos como el conteo total (útil para paginación):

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

## Compatibilidad con bases de datos {#database-compatibility}

| Operador | PostgreSQL | MySQL | SQLite | MSSQL |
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

:::info{title="Coincidencia portable sin distinción de mayúsculas y minúsculas"}
El operador `$ilike` funciona en todos los dialectos compatibles: Kysera lo compila a
`LOWER(col) LIKE LOWER(?)` en lugar de depender del `ILIKE` nativo de PostgreSQL.
Si necesitas específicamente `ILIKE` nativo (por ejemplo, para aprovechar un índice trigram de PostgreSQL),
baja al nivel de DAL o Kysely sin procesar y escribe esa condición
tú mismo.
:::

## Definiciones de tipos {#type-definitions}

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

### Interfaces de operadores {#operator-interfaces}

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

Tipo de resultado de `find()` — se restringe a `Pick<Entity, Columns>[]` cuando se usa `select`,
y a `Entity[]` en caso contrario:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Unión de todos los nombres de operadores válidos, derivada de la constante exportada `ALL_OPERATORS`
(también se exportan `COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` y `LOGICAL_OPERATORS`):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Manejo de errores {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Se lanza cuando se utiliza un operador no válido:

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

Se lanza cuando un operador válido recibe un valor mal formado:

- `$in` / `$nin` — el valor no es un array
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — el valor no es una cadena
- `$isNull` / `$isNotNull` — el valor no es un booleano
- `$between` — el valor no es una tupla de dos elementos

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

Los valores mal formados fallan de forma explícita por diseño: descartar el filtro silenciosamente (el comportamiento anterior)
convertiría un error tipográfico en una consulta sin filtrar que devolvería toda la
tabla, lo que supone un riesgo de exposición de datos.

### Helpers de validación {#validation-helpers}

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

## Mejores prácticas {#best-practices}

### 1. Usa operadores con seguridad de tipos {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Prefiere operadores específicos frente a LIKE sin procesar {#2-prefer-specific-operators-over-raw-like}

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

### 3. Usa selección de columnas para mejorar el rendimiento {#3-use-column-selection-for-performance}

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

### 4. Combina con índices {#4-combine-with-indexes}

Asegúrate de que tu base de datos tenga índices adecuados para las columnas utilizadas en los operadores:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Véase también {#see-also}

- [Referencia de la API de Repository](/es/docs/api/repository) - Documentación completa del repositorio
- [Guía de paginación](/es/docs/guides/pagination) - Patrones de paginación
- [DAL vs Repository](/es/docs/guides/dal-vs-repository) - Cuándo usar cada patrón
