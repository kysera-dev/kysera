---
title: "Operadores de Consulta"
description: "Operadores de consulta no estilo MongoDB para filtragem expressiva e com segurança de tipos"
slug: "/pt-br/docs/api/repository/operators"
locale: "pt-br"
canonicalId: "api/repository/operators"
canonicalSha256: "8c99fc67a79311ef"
---

# Operadores de Consulta {#query-operators}

O Kysera Repository fornece operadores de consulta no estilo MongoDB para filtragem expressiva e com segurança de tipos. Esses operadores permitem consultas complexas mantendo total segurança de tipos em TypeScript.

## Visão Geral {#overview}

Em vez de escrever condições SQL brutas, você pode usar operadores intuitivos:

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

## Operadores Suportados {#supported-operators}

### Operadores de Comparação {#comparison-operators}

| Operador | Equivalente SQL | Descrição |
|----------|-----------------|-----------|
| `$eq` | `=` | Igual a (forma explícita) |
| `$ne` | `<>` ou `IS NOT` | Diferente de |
| `$gt` | `>` | Maior que |
| `$gte` | `>=` | Maior ou igual a |
| `$lt` | `<` | Menor que |
| `$lte` | `<=` | Menor ou igual a |

:::info{title="Semântica de NULL no MongoDB"}
`$ne` e `$nin` seguem a semântica do MongoDB: linhas em que a coluna é `NULL` **correspondem**.
O Kysera compila `$ne` para `(col <> ? OR col IS NULL)` e `$nin` para
`(col NOT IN (...) OR col IS NULL)` — SQL puro com `<>` / `NOT IN` descartaria
silenciosamente as linhas `NULL`. Para excluir também valores NULL, adicione `null` à lista (`$nin: [x, null]`) ou
combine com `$isNotNull: true`. Simetricamente, `$in: [x, null]` corresponde a linhas NULL,
e `$ne: null` compila para `IS NOT NULL`.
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

### Operadores de Array {#array-operators}

| Operador | Equivalente SQL | Descrição |
|----------|-----------------|-----------|
| `$in` | `IN (...)` | O valor está no array |
| `$nin` | `NOT IN (...)` | O valor não está no array |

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

### Operadores de String {#string-operators}

| Operador | Equivalente SQL | Descrição |
|----------|-----------------|-----------|
| `$like` | `LIKE` | Padrão SQL LIKE (use `%` para curingas) |
| `$ilike` | `LOWER(col) LIKE LOWER(?)` | LIKE sem distinção entre maiúsculas e minúsculas (todos os dialetos) |
| `$contains` | `LIKE '%...%' ESCAPE '\'` | Contém a substring (escape automático) |
| `$startsWith` | `LIKE '...%' ESCAPE '\'` | Começa com o valor (escape automático) |
| `$endsWith` | `LIKE '%...' ESCAPE '\'` | Termina com o valor (escape automático) |

**Escape de LIKE:**

Os operadores `$contains`, `$startsWith` e `$endsWith` fazem automaticamente o escape de caracteres especiais de LIKE (`%`, `_`, `\`) no valor fornecido. Isso impede que a entrada do usuário seja interpretada como padrões curinga. O SQL gerado usa uma cláusula `ESCAPE '\'`.

Por exemplo, `{ title: { $contains: '100%' } }` corresponderá à string literal `100%`, em vez de tratar `%` como um curinga.

Os operadores `$like` e `$ilike` **não** fazem escape de caracteres especiais, permitindo que você use `%` e `_` como curingas intencionalmente.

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

### Operadores de Null {#null-operators}

| Operador | Equivalente SQL | Descrição |
|----------|-----------------|-----------|
| `$isNull` | `IS NULL` / `IS NOT NULL` | Verifica se o valor é NULL |
| `$isNotNull` | `IS NOT NULL` / `IS NULL` | Verifica se o valor não é NULL |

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

### Operador de Intervalo {#range-operator}

| Operador | Equivalente SQL | Descrição |
|----------|-----------------|-----------|
| `$between` | `>= AND <=` | O valor está dentro do intervalo (inclusivo) |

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

### Operadores Lógicos {#logical-operators}

| Operador | Equivalente SQL | Descrição |
|----------|-----------------|-----------|
| `$or` | `OR` | Corresponde se qualquer condição for verdadeira |
| `$and` | `AND` | Corresponde se todas as condições forem verdadeiras |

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

## Combinando Operadores {#combining-operators}

### Múltiplos Operadores no Mesmo Campo {#multiple-operators-on-same-field}

Você pode aplicar múltiplos operadores ao mesmo campo:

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

### Misturando Condições Simples e com Operadores {#mixing-simple-and-operator-conditions}

Igualdade simples e operadores podem ser combinados:

```typescript
const results = await repo.find({
  where: {
    status: 'active',  // Simple equality
    role: { $in: ['user', 'member'] },  // Operator
    age: { $gte: 18 }  // Operator
  }
})
```

### Consultas Aninhadas Complexas {#complex-nested-queries}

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

## Ordenação {#sorting}

### Ordenação por Coluna Única {#single-column-sort}

```typescript
const recentUsers = await repo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})
```

### Ordenação por Múltiplas Colunas {#multi-column-sort}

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

## Paginação {#pagination}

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

### Com findAndCount {#with-findandcount}

Para interfaces de paginação que precisam da contagem total:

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

## Seleção de Colunas {#column-selection}

Selecione colunas específicas para obter melhor desempenho:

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

## Métodos com Suporte a Operadores {#methods-with-operator-support}

### find() {#find}

Retorna um array das entidades correspondentes:

```typescript
const users = await repo.find({
  where: { status: { $in: ['active', 'pending'] } },
  orderBy: 'createdAt',
  limit: 50
})
```

### findOne() {#findone}

Retorna uma única entidade ou null:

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

Retorna a contagem dos registros correspondentes:

```typescript
const activeCount = await repo.count({
  where: {
    status: 'active',
    deletedAt: { $isNull: true }
  }
})
```

### exists() {#exists}

Retorna true se existir algum registro correspondente:

```typescript
const hasAdmins = await repo.exists({
  where: {
    role: 'admin',
    status: 'active'
  }
})
```

### findAndCount() {#findandcount}

Retorna tanto os itens quanto a contagem total (útil para paginação):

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

## Compatibilidade de Bancos de Dados {#database-compatibility}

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

:::info{title="Correspondência portável sem distinção entre maiúsculas e minúsculas"}
O operador `$ilike` funciona em todos os dialetos suportados: o Kysera o compila para
`LOWER(col) LIKE LOWER(?)` em vez de depender do `ILIKE` nativo do PostgreSQL.
Se você precisar especificamente do `ILIKE` nativo (por exemplo, para aproveitar um índice
trigram do PostgreSQL), desça para o DAL ou para o Kysely puro e escreva essa condição
diretamente.
:::

## Definições de Tipos {#type-definitions}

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

### Interfaces de Operadores {#operator-interfaces}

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

Tipo de retorno de `find()` — restringe para `Pick<Entity, Columns>[]` quando `select` é
usado, ou `Entity[]` caso contrário:

```typescript
type FindResult<Entity, Columns extends keyof Entity> = [Columns] extends [keyof Entity]
  ? Pick<Entity, Columns>[]
  : Entity[]
```

### OperatorKey {#operatorkey}

União de todos os nomes de operadores válidos, derivada da constante exportada `ALL_OPERATORS`
(`COMPARISON_OPERATORS`, `ARRAY_OPERATORS`, `STRING_OPERATORS`,
`NULL_OPERATORS`, `RANGE_OPERATORS` e `LOGICAL_OPERATORS` também são exportados):

```typescript
type OperatorKey = (typeof ALL_OPERATORS)[number]
// '$eq' | '$ne' | '$gt' | '$gte' | '$lt' | '$lte' | '$in' | '$nin'
// | '$like' | '$ilike' | '$contains' | '$startsWith' | '$endsWith'
// | '$isNull' | '$isNotNull' | '$between' | '$or' | '$and'
```

## Tratamento de Erros {#error-handling}

### InvalidOperatorError {#invalidoperatorerror}

Lançado quando um operador inválido é usado:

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

Lançado quando um operador válido recebe um valor malformado:

- `$in` / `$nin` — o valor não é um array
- `$like`, `$ilike`, `$contains`, `$startsWith`, `$endsWith` — o valor não é uma string
- `$isNull` / `$isNotNull` — o valor não é um booleano
- `$between` — o valor não é uma tupla de dois elementos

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

Valores malformados falham explicitamente por design: ignorar o filtro silenciosamente (o comportamento
antigo) transformaria um erro de digitação em uma consulta sem filtro que retorna a tabela
inteira — um risco de exposição de dados.

### Auxiliares de Validação {#validation-helpers}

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

## Boas Práticas {#best-practices}

### 1. Use Operadores com Segurança de Tipos {#1-use-type-safe-operators}

```typescript standalone
import type { WhereClause } from '@kysera/repository'

interface User { age: number; status: 'active' | 'pending' | 'disabled' }

// Type-safe where clause
const where: WhereClause<User> = {
  age: { $gte: 18 },  // TypeScript knows 'age' exists on User
  status: { $in: ['active', 'pending'] }
}
```

### 2. Prefira Operadores Específicos em Vez de LIKE Bruto {#2-prefer-specific-operators-over-raw-like}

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

### 3. Use Seleção de Colunas para Desempenho {#3-use-column-selection-for-performance}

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

### 4. Combine com Índices {#4-combine-with-indexes}

Garanta que seu banco de dados tenha índices apropriados para as colunas usadas em operadores:

```sql
-- Index for status lookups
CREATE INDEX idx_users_status ON users(status);

-- Composite index for common query patterns
CREATE INDEX idx_users_status_created ON users(status, created_at DESC);
```

## Veja Também {#see-also}

- [Referência da API do Repository](/pt-br/docs/api/repository) - Documentação completa do repository
- [Guia de Paginação](/pt-br/docs/guides/pagination) - Padrões de paginação
- [DAL vs Repository](/pt-br/docs/guides/dal-vs-repository) - Quando usar cada padrão
