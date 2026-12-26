---
title: "Opérateurs de requête"
description: "Opérateurs de requête inspirés de MongoDB pour un filtrage expressif et sûr au niveau des types"
slug: "/fr/docs/api/repository/operators"
locale: "fr"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Opérateurs de requête {#query-operators}

Kysera Repository fournit des opérateurs de requête inspirés de MongoDB pour un filtrage expressif et sûr au niveau des types. Ces opérateurs permettent d'écrire des requêtes complexes tout en conservant une sûreté de typage TypeScript complète.

## Aperçu {#overview}

Au lieu d'écrire des conditions SQL brutes, vous pouvez utiliser des opérateurs intuitifs :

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

## Interface FindOptions {#findoptions-interface}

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

## Opérateurs pris en charge {#supported-operators}

### Opérateurs de comparaison {#comparison-operators}

| Opérateur | Équivalent SQL | Description |
|----------|---------------|-------------|
| `$eq` | `=` | Égal à (forme explicite) |
| `$ne` | `<>` ou `IS NOT` | Différent de |
| `$gt` | `>` | Supérieur à |
| `$gte` | `>=` | Supérieur ou égal à |
| `$lt` | `<` | Inférieur à |
| `$lte` | `<=` | Inférieur ou égal à |

:::info{title="Sémantique NULL de MongoDB"}
`$ne` et `$nin` suivent la sémantique de MongoDB : les lignes où la colonne vaut `NULL` **correspondent**.
Kysera compile `$ne` en `(col <> ? OR col IS NULL)` et `$nin` en
`(col NOT IN (...) OR col IS NULL)` — en SQL standard, `<>` / `NOT IN` ignoreraient silencieusement
les lignes NULL. Pour exclure également les valeurs NULL, ajoutez `null` à la liste (`$nin: [x, null]`) ou
combinez avec `$isNotNull: true`. Symétriquement, `$in: [x, null]` correspond aux lignes NULL,
et `$ne: null` est compilé en `IS NOT NULL`.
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

### Opérateurs de tableau {#array-operators}

| Opérateur | Équivalent SQL | Description |
|----------|---------------|-------------|
| `$in` | `IN (...)` | La valeur est présente dans le tableau |
| `$nin` | `NOT IN (...)` | La valeur n'est pas présente dans le tableau |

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

### Opérateurs de chaîne de caractères {#string-operators}

| Opérateur | Équivalent SQL | Description |
|----------|---------------|-------------|
| `$like` | `LIKE` | Motif SQL LIKE (utilisez `%` comme caractère générique) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE insensible à la casse (tous les dialectes) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Contient la sous-chaîne (échappement automatique) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Commence par la valeur (échappement automatique) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Se termine par la valeur (échappement automatique) |

**Échappement LIKE :**

Les opérateurs `$contains`, `$startsWith` et `$endsWith` échappent automatiquement les caractères spéciaux LIKE (`%`, `_`, `\`) dans la valeur fournie. Cela évite que les entrées utilisateur ne soient interprétées comme des motifs génériques. Le SQL généré utilise une clause `ESCAPE '\'`.

Par exemple, `{ title: { $contains: '100%' } }` correspondra à la chaîne littérale `100%` au lieu de traiter `%` comme un caractère générique.

Les opérateurs `$like` et `$ilike` n'échappent **pas** les caractères spéciaux, ce qui vous permet d'utiliser volontairement `%` et `_` comme caractères génériques.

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

### Opérateurs de valeur nulle {#null-operators}

| Opérateur | Équivalent SQL | Description |
|----------|---------------|-------------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Vérifie si la valeur est NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Vérifie si la valeur n'est pas NULL |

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

### Opérateur d'intervalle {#range-operator}

| Opérateur | Équivalent SQL | Description |
|----------|---------------|-------------|
| `$between` | `>= AND <=` | La valeur est comprise dans l'intervalle (inclus) |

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

### Opérateurs logiques {#logical-operators}

| Opérateur | Équivalent SQL | Description |
|----------|---------------|-------------|
| `$or` | `OR` | Correspond si au moins une condition est vraie |
| `$and` | `AND` | Correspond si toutes les conditions sont vraies |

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

## Combinaison d'opérateurs {#combining-operators}

### Plusieurs opérateurs sur un même champ {#multiple-operators-on-same-field}

Vous pouvez appliquer plusieurs opérateurs au même champ :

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

### Mélange de conditions simples et d'opérateurs {#mixing-simple-and-operator-conditions}

L'égalité simple et les opérateurs peuvent être combinés :

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Requêtes imbriquées complexes {#complex-nested-queries}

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

## Tri {#sorting}

### Tri sur une seule colonne {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Tri multicolonne {#multi-column-sort}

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

## Pagination {#pagination}

### Limite et décalage {#limit-and-offset}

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

### Avec findAndCount {#with-findandcount}

Pour une interface de pagination nécessitant le nombre total :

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

## Sélection de colonnes {#column-selection}

Sélectionnez des colonnes spécifiques pour de meilleures performances :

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

## Méthodes prenant en charge les opérateurs {#methods-with-operator-support}

### find() {#find}

Retourne un tableau d'entités correspondantes :

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Retourne une seule entité ou null :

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

Retourne le nombre d'enregistrements correspondants :

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Retourne true si au moins un enregistrement correspondant existe :

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Retourne à la fois les éléments et le nombre total (utile pour la pagination) :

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

## Compatibilité avec les bases de données {#database-compatibility}

| Opérateur | PostgreSQL | MySQL | SQLite | MSSQL |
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

:::info{title="Correspondance portable insensible à la casse"}
L'opérateur `$ilike` fonctionne sur tous les dialectes pris en charge : Kysera le compile en
`LOWER(col) LIKE LOWER(?)` plutôt que de s'appuyer sur l'opérateur natif `ILIKE` de PostgreSQL.
Si vous avez spécifiquement besoin de `ILIKE` natif (par exemple, pour exploiter un index
trigramme PostgreSQL), passez au DAL ou à Kysely brut et écrivez cette condition
vous-même.
:::

## Définitions de types {#type-definitions}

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

### Interfaces des opérateurs {#operator-interfaces}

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

Type de retour de `find()` — restreint à `Pick<Entity, Columns>[]` lorsque `select` est
utilisé, et `Entity[]` sinon :

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

Union de tous les noms d'opérateurs valides, dérivée de la constante exportée `ALL_OPERATORS`
(`COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` et `LOGICAL_OPERATORS` sont également exportées) :

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Gestion des erreurs {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Levée lorsqu'un opérateur invalide est utilisé :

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

Levée lorsqu'un opérateur valide reçoit une valeur mal formée :

- `$in` / `$nin` — la valeur n'est pas un tableau
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — la valeur n'est pas une chaîne de caractères
- `$isNull` / `$isNotNull` — la valeur n'est pas un booléen
- `$between` — la valeur n'est pas un tuple à deux éléments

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

Les valeurs mal formées échouent explicitement par conception : ignorer silencieusement le filtre (l'ancien
comportement) transformerait une faute de frappe en une requête non filtrée qui retourne toute la
table — un risque d'exposition de données.

### Assistants de validation {#validation-helpers}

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

## Bonnes pratiques {#best-practices}

### 1. Utiliser des opérateurs sûrs au niveau des types {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Privilégier les opérateurs spécifiques au LIKE brut {#2-prefer-specific-operators-over-raw-like}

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

### 3. Utiliser la sélection de colonnes pour les performances {#3-use-column-selection-for-performance}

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

### 4. Combiner avec des index {#4-combine-with-indexes}

Assurez-vous que votre base de données dispose d'index appropriés pour les colonnes utilisées dans les opérateurs :

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Voir aussi {#see-also}

- [Référence de l'API Repository](/fr/docs/api/repository) - Documentation complète du repository
- [Guide de pagination](/fr/docs/guides/pagination) - Modèles de pagination
- [DAL vs Repository](/fr/docs/guides/dal-vs-repository) - Quand utiliser chaque modèle
