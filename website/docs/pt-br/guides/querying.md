---
title: "Consultando Dados"
description: "Guia para consultar dados com operadores, ordenação e paginação"
slug: "/pt-br/docs/guides/querying"
locale: "pt-br"
canonicalId: "guides/querying"
canonicalSha256: "b4f91015854dd399"
---

# Consultando Dados {#querying-data}

Este guia explica como consultar dados com eficiência usando os operadores no estilo MongoDB, a ordenação e os recursos de paginação do Kysera Repository.

## Consultas Básicas {#basic-queries}

### Igualdade Simples {#simple-equality}

A forma mais simples de consulta usa igualdade direta:

```typescript
// Find all active users
const activeUsers = await userRepo.find({
  where: { status: 'active' }
})

// Find user by email
const user = await userRepo.findOne({
  where: { email: 'alice@example.com' }
})
```

### Múltiplas Condições {#multiple-conditions}

Múltiplas condições são combinadas com AND:

```typescript
// Find active premium users
const premiumUsers = await userRepo.find({
  where: {
    status: 'active',
    tier: 'premium',
    verified: true
  }
})
```

## Usando Operadores {#using-operators}

### Consultas de Comparação {#comparison-queries}

```typescript
// Users 18 and older
const adults = await userRepo.find({
  where: { age: { $gte: 18 } }
})

// Products under $50
const affordable = await productRepo.find({
  where: { price: { $lt: 50 } }
})

// Orders from the last 30 days
const recentOrders = await orderRepo.find({
  where: {
    createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
  }
})
```

### Consultas IN {#in-queries}

```typescript
// Find users with specific roles
const staffMembers = await userRepo.find({
  where: {
    role: { $in: ['admin', 'moderator', 'support'] }
  }
})

// Exclude certain statuses
const visiblePosts = await postRepo.find({
  where: {
    status: { $nin: ['draft', 'archived', 'deleted'] }
  }
})
```

:::info{title="Semântica de NULL no MongoDB"}
`$ne` e `$nin` seguem a semântica do MongoDB: linhas onde a coluna é `NULL`
**correspondem** (`$ne: 30` retorna linhas com `age = 40` *e* linhas com `age IS NULL`).
Um `<>` / `NOT IN` puro em SQL descartaria silenciosamente as linhas NULL — o Kysera compila
`(col <> ? OR col IS NULL)` para você. Para excluir também os NULLs, adicione `null` à
lista (`$nin: [30, null]`) ou combine com `$isNotNull: true`. Simetricamente,
`$in: [40, null]` também corresponde a linhas NULL.
:::

:::warning{title="Valores de operador malformados lançam erro"}
Um operador válido com um valor malformado (`$between: [30]`, `$isNull: 'yes'`,
`$contains: null`, `$in: 'oops'`) lança `InvalidOperatorValueError` em vez de
descartar o filtro silenciosamente. Um filtro descartado silenciosamente retornaria a tabela
inteira — um risco de exposição de dados.
:::

### Busca de Texto {#text-search}

```typescript
// Email domain search
const companyUsers = await userRepo.find({
  where: {
    email: { $endsWith: '@company.com' }
  }
})

// Title contains keyword
const searchResults = await postRepo.find({
  where: {
    title: { $contains: 'typescript' }
  }
})

// Case-insensitive search (all dialects)
const nameSearch = await userRepo.find({
  where: {
    name: { $ilike: '%john%' }
  }
})
```

:::info{title="$ilike portável"}
`$ilike` compila para `LOWER(column) LIKE LOWER(pattern)`, o que funciona em todos
os dialetos suportados (a palavra-chave nativa `ILIKE` do PostgreSQL não existe no
MySQL/SQLite/MSSQL). Se você precisar do `ILIKE` nativo do PostgreSQL (por exemplo, para índices
trigram), recorra à DAL ou a uma consulta bruta do Kysely.
:::

:::info{title="Escape de padrões LIKE"}
Os operadores `$contains`, `$startsWith` e `$endsWith` escapam automaticamente caracteres especiais de LIKE (`%`, `_`, `\`) na entrada do usuário e adicionam uma cláusula `ESCAPE '\'` ao SQL gerado. Isso evita correspondências indesejadas com curingas quando a entrada do usuário contém esses caracteres.

Os operadores `$like` e `$ilike` repassam o padrão como está, então você mesmo controla os curingas.
:::

### Verificações de NULL {#null-checks}

```typescript
// Users who haven't verified email
const unverified = await userRepo.find({
  where: {
    emailVerifiedAt: { $isNull: true }
  }
})

// Posts with featured image
const featuredPosts = await postRepo.find({
  where: {
    featuredImageUrl: { $isNotNull: true }
  }
})
```

### Consultas de Intervalo {#range-queries}

```typescript
// Products in price range
const midRange = await productRepo.find({
  where: {
    price: { $between: [25, 75] }
  }
})

// Events this week
const thisWeekEvents = await eventRepo.find({
  where: {
    startDate: { $between: [startOfWeek, endOfWeek] }
  }
})
```

## Consultas Complexas {#complex-queries}

### Condições OR {#or-conditions}

```typescript
// Find admins or verified users
const privilegedUsers = await userRepo.find({
  where: {
    $or: [
      { role: 'admin' },
      { verified: true }
    ]
  }
})
```

### Lógica Aninhada {#nested-logic}

```typescript
// Active users who are either admin OR (verified AND created recently)
const targetUsers = await userRepo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { verified: true },
          { createdAt: { $gte: lastMonth } }
        ]
      }
    ]
  }
})
```

### Exemplo do Mundo Real: Busca de Produtos em E-commerce {#real-world-example-e-commerce-product-search}

```typescript
interface ProductSearchParams {
  query?: string
  categories?: string[]
  minPrice?: number
  maxPrice?: number
  inStock?: boolean
  sortBy?: 'price' | 'rating' | 'newest'
  sortDir?: 'asc' | 'desc'
  page?: number
  pageSize?: number
}

async function searchProducts(params: ProductSearchParams) {
  const {
    query,
    categories,
    minPrice,
    maxPrice,
    inStock,
    sortBy = 'newest',
    sortDir = 'desc',
    page = 1,
    pageSize = 20
  } = params

  // Build where clause dynamically
  const where: WhereClause<Product> = {
    status: 'published',
    deletedAt: { $isNull: true }
  }

  if (query) {
    where.name = { $contains: query }
  }

  if (categories?.length) {
    where.category = { $in: categories }
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    where.price = {}
    if (minPrice !== undefined) where.price.$gte = minPrice
    if (maxPrice !== undefined) where.price.$lte = maxPrice
  }

  if (inStock) {
    where.stockQuantity = { $gt: 0 }
  }

  // Map sort field
  const orderByMap = {
    price: 'price',
    rating: 'averageRating',
    newest: 'createdAt'
  } as const

  return productRepo.findAndCount({
    where,
    orderBy: orderByMap[sortBy],
    orderDirection: sortDir,
    limit: pageSize,
    offset: (page - 1) * pageSize
  })
}
```

## Ordenação {#sorting}

### Coluna Única {#single-column}

```typescript
// Newest first
const recentPosts = await postRepo.find({
  where: { status: 'published' },
  orderBy: 'createdAt',
  orderDirection: 'desc'
})

// Alphabetical
const sortedUsers = await userRepo.find({
  orderBy: 'name',
  orderDirection: 'asc'
})
```

### Múltiplas Colunas {#multiple-columns}

```typescript
// Sort by last name, then first name
const sortedContacts = await contactRepo.find({
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' }
  ]
})

// Sort by priority (desc), then date (asc)
const sortedTasks = await taskRepo.find({
  where: { status: 'pending' },
  sort: [
    { column: 'priority', direction: 'desc' },
    { column: 'dueDate', direction: 'asc' }
  ]
})
```

## Paginação {#pagination}

### Paginação Baseada em Offset {#offset-based-pagination}

Ideal para: Painéis administrativos, gerenciamento de conteúdo, conjuntos de dados menores.

```typescript
async function getPaginatedUsers(page: number, pageSize: number = 20) {
  const { items, total } = await userRepo.findAndCount({
    where: { status: 'active' },
    orderBy: 'createdAt',
    orderDirection: 'desc',
    limit: pageSize,
    offset: (page - 1) * pageSize
  })

  return {
    users: items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
      hasNext: page * pageSize < total,
      hasPrev: page > 1
    }
  }
}
```

### Paginação Baseada em Cursor {#cursor-based-pagination}

Ideal para: Rolagem infinita, feeds em tempo real, grandes conjuntos de dados.

```typescript
async function getUserFeed(cursor?: { id: number; createdAt: Date }) {
  const result = await userRepo.paginateCursor({
    limit: 20,
    orderBy: 'createdAt',
    orderDirection: 'desc',
    cursor: cursor ? { value: cursor.createdAt, id: cursor.id } : null
  })

  return {
    users: result.items,
    nextCursor: result.nextCursor,
    hasMore: result.hasMore
  }
}

// Usage
const page1 = await getUserFeed()
// User scrolls down...
const page2 = await getUserFeed(page1.nextCursor)
```

## Seleção de Colunas {#column-selection}

Selecione apenas as colunas de que você precisa para obter melhor desempenho:

```typescript
// Get only IDs
const userIds = await userRepo.find({
  where: { status: 'active' },
  select: ['id']
})

// Get display info only
const userList = await userRepo.find({
  where: { status: 'active' },
  select: ['id', 'name', 'avatarUrl'],
  orderBy: 'name',
  limit: 100
})

// TypeScript knows the return type
// userList: Pick<User, 'id' | 'name' | 'avatarUrl'>[]
```

## Contagem e Existência {#counting-and-existence}

### Contar Registros {#count-records}

```typescript
// Total active users
const totalActive = await userRepo.count({
  where: { status: 'active' }
})

// Pending orders
const pendingCount = await orderRepo.count({
  where: {
    status: 'pending',
    createdAt: { $gte: today }
  }
})
```

### Verificar Existência {#check-existence}

```typescript
// Check if email is taken
const emailExists = await userRepo.exists({
  where: { email: 'test@example.com' }
})

if (emailExists) {
  throw new Error('Email already registered')
}

// Check if user has any orders
const hasOrders = await orderRepo.exists({
  where: { userId: user.id }
})
```

## Trabalhando com Transações {#working-with-transactions}

Os operadores funcionam perfeitamente dentro de transações:

```typescript standalone
import { createSimpleRepository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; status: string; balance: number; last_login_at: Date }
  orders: { id: number; user_id: number; type: string; amount: number }
}

function createBonuses(db: Kysely<Database>, cutoff: Date) {
  const users = createSimpleRepository(db, 'users', row => row)
  const orders = createSimpleRepository(db, 'orders', row => row)
  return users.transaction(async trx => {
    const eligible = await users.withTransaction(trx).find({
      where: {
        status: 'active', balance: { $gte: 100 }, last_login_at: { $gte: cutoff }
      }
    })
    const txOrders = orders.withTransaction(trx)
    for (const user of eligible) {
      await txOrders.create({ user_id: user.id, type: 'bonus', amount: 10 })
    }
  })
}
```

## Dicas de Desempenho {#performance-tips}

### 1. Use Índices {#1-use-indexes}

Garanta que seu banco de dados tenha índices nas colunas usadas em `where`, `orderBy` e `sort`:

```sql
-- Single column indexes
CREATE INDEX idx_users_status ON users(status);
CREATE INDEX idx_users_email ON users(email);

-- Composite index for common query patterns
CREATE INDEX idx_orders_user_status ON orders(user_id, status);
CREATE INDEX idx_products_category_price ON products(category, price);
```

### 2. Limite os Resultados {#2-limit-results}

Sempre use `limit` quando não precisar de todos os registros:

<!-- doc-snippet: skip -->
```typescript
// Good
const recent = await postRepo.find({
  where: { status: 'published' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})

// Avoid (fetches all records)
const all = await postRepo.find({
  where: { status: 'published' }
})
const recent = all.slice(0, 10)
```

### 3. Selecione Apenas as Colunas Necessárias {#3-select-only-needed-columns}

<!-- doc-snippet: skip -->
```typescript
// Good - only fetch what you need
const list = await userRepo.find({
  select: ['id', 'name'],
  limit: 100
})

// Avoid - fetching all columns including large text fields
const list = await userRepo.find({ limit: 100 })
```

### 4. Use count() em Vez de find().length {#4-use-count-instead-of-findlength}

<!-- doc-snippet: skip -->
```typescript
// Good
const count = await userRepo.count({
  where: { status: 'active' }
})

// Avoid
const users = await userRepo.find({
  where: { status: 'active' }
})
const count = users.length
```

## Veja Também {#see-also}

- [Referência de Operadores de Consulta](/pt-br/docs/api/repository/operators) - Documentação completa de operadores
- [Guia de Paginação](/pt-br/docs/guides/pagination) - Padrões de paginação em profundidade
- [API do Repository](/pt-br/docs/api/repository) - Documentação completa do repository
