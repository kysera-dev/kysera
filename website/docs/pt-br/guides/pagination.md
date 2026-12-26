---
title: "Paginação"
description: "Estratégias e implementação de paginação"
slug: "/pt-br/docs/guides/pagination"
locale: "pt-br"
canonicalId: "guides/pagination"
canonicalSha256: "284b9547681683b0"
---

# Paginação {#pagination}

Implementando paginação eficiente com o Kysera.

## Offset Leve (applyOffset) {#lightweight-offset-applyoffset}

Quando você não precisa da contagem total, use `applyOffset` para obter um ganho de desempenho de ~50%:

```typescript
import { applyOffset } from '@kysera/core'

// Simple pagination without COUNT(*)
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Infinite scroll pattern
async function loadMore(offset: number) {
  const posts = await applyOffset(
    db.selectFrom('posts').selectAll().where('published', '=', true).orderBy('created_at', 'desc'),
    { limit: 20, offset }
  ).execute()

  return {
    posts,
    hasMore: posts.length === 20 // If full page, might be more
  }
}
```

**Principais recursos:**

- Sem consulta COUNT(\*)
- Limite: 1-100 (limitado automaticamente; `applyOffset` usa um máximo interno de 100)
- Compatível com PostgreSQL, MySQL, SQLite e MSSQL

**Verificação de limites:**

```typescript
// Limit is automatically clamped to valid range
applyOffset(query, { limit: 0 }) // Uses 1 (minimum)
applyOffset(query, { limit: 20000 }) // Uses 100 (internal max for applyOffset)
applyOffset(query, { limit: -5 }) // Uses 1 (minimum)
```

## Paginação por Offset {#offset-pagination}

Paginação tradicional baseada em páginas com contagem total.

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('posts').selectAll().where('status', '=', 'published'),
  { page: 1, limit: 20 }
)

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

### Verificação de Limites {#bounds-checking}

O Kysera impõe limites seguros automaticamente para evitar problemas de desempenho:

```typescript
// Page bounds (internal max = 1,000,000)
paginate(query, { page: 0 }) // Uses page 1 (minimum)
paginate(query, { page: 15000 }) // Uses page 15000 (within bounds)
paginate(query, { page: 2_000_000 }) // Uses page 1,000,000 (max)
paginate(query, { page: -5 }) // Uses page 1 (minimum)

// Limit bounds (internal max = 10,000 for paginate/paginateCursor)
paginate(query, { page: 1, limit: 0 }) // Uses limit 0 (special case: no results)
paginate(query, { page: 1, limit: 20000 }) // Uses limit 10,000 (max)
paginate(query, { page: 1, limit: -10 }) // Uses limit 1 (minimum)

// MSSQL requires ORDER BY for offset pagination
paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

**Importante:** Números de página altos com paginação por offset podem pular muitas linhas e degradar o desempenho. Para grandes conjuntos de dados ou números de página altos, use paginação por cursor.

### Quando Usar {#when-to-use}

- Necessidade de números de página (ex.: "Página 3 de 10")
- Conjuntos de dados pequenos a médios
- Necessidade de acesso aleatório a páginas
- Painéis administrativos, listas simples

### Prós e Contras {#pros-and-cons}

| Prós                         | Contras                                       |
| ---------------------------- | --------------------------------------------- |
| Simples de implementar       | O(n) em páginas altas                         |
| Números de página            | Inconsistente com alterações nos dados        |
| Ir para qualquer página      | Desempenho degrada                            |
| Limites integrados           | Limite máximo de 10.000 linhas por página     |

## Paginação por Cursor {#cursor-pagination}

Paginação eficiente baseada em keyset.

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Always include unique tie-breaker
  ],
  limit: 20
})

// Next page
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Verificação de Limites {#bounds-checking-1}

A paginação por cursor também impõe limites por segurança:

<!-- doc-snippet: skip -->
```typescript
// Limit bounds automatically enforced (internal max = 10,000)
paginateCursor(query, { orderBy: [...], limit: 0 }) // Uses 0 (special case: no results)
paginateCursor(query, { orderBy: [...], limit: 20000 }) // Uses 10,000 (max)
paginateCursor(query, { orderBy: [...], limit: -10 }) // Uses 1 (minimum)

// No page limit - cursor pagination scales to any dataset size
const millionthPage = await paginateCursor(query, {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  cursor: lastCursor // Still O(log n) performance!
})

// MSSQL uses TOP clause for cursor pagination
paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql'
  }
)
```

### Quando Usar {#when-to-use-1}

- Grandes conjuntos de dados
- UI com rolagem infinita
- Dados em tempo real (inserções/exclusões frequentes)
- Respostas de API
- Aplicativos móveis
- Quando você precisa de desempenho consistente em qualquer tamanho de conjunto de dados

### Prós e Contras {#pros-and-cons-1}

| Prós                            | Contras                          |
| ------------------------------- | -------------------------------- |
| O(log n) com índice             | Sem números de página            |
| Estável com alterações de dados | Apenas acesso sequencial         |
| Desempenho consistente          | Mais complexo                    |
| Sem limite de página            | Requer ordenação única           |

## Paginação em Repositórios {#repository-pagination}

Usando métodos de repositório:

```typescript
// Offset
const page = await userRepo.paginate({
  limit: 20,
  offset: 0,
  orderBy: 'created_at',
  orderDirection: 'desc'
})

// Cursor
const result = await userRepo.paginateCursor({
  limit: 20,
  cursor: null,
  orderBy: 'created_at',
  orderDirection: 'desc'
})
```

## Implementação de API {#api-implementation}

### API REST com Offset {#rest-api-with-offset}

```typescript
app.get('/posts', async (req, res) => {
  const page = parseInt(req.query.page) || 1
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)

  const result = await paginate(db.selectFrom('posts').selectAll(), { page, limit })

  res.json({
    data: result.data,
    meta: {
      page: result.pagination.page,
      limit: result.pagination.limit,
      total: result.pagination.total,
      totalPages: result.pagination.totalPages
    },
    links: {
      self: `/posts?page=${page}&limit=${limit}`,
      first: `/posts?page=1&limit=${limit}`,
      last: `/posts?page=${result.pagination.totalPages}&limit=${limit}`,
      next: result.pagination.hasNext ? `/posts?page=${page + 1}&limit=${limit}` : null,
      prev: result.pagination.hasPrev ? `/posts?page=${page - 1}&limit=${limit}` : null
    }
  })
})
```

### API REST com Cursor {#rest-api-with-cursor}

```typescript
app.get('/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit,
    cursor
  })

  res.json({
    data: result.data,
    meta: {
      hasMore: result.pagination.hasNext
    },
    cursors: {
      next: result.pagination.nextCursor,
      prev: result.pagination.prevCursor
    }
  })
})
```

## Filtragem por Intervalo de Datas {#date-range-filtering}

Combine com paginação para obter resultados filtrados:

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Get posts from last month, paginated
const result = await applyOffset(
  applyDateRange(db.selectFrom('posts').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: new Date('2024-01-01'),
    to: new Date('2024-01-31')
  }),
  { limit: 50 }
).execute()

// Last N days helper
function getLastNDays(days: number) {
  const now = new Date()
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  return { from, to: now }
}

const recentPosts = await applyDateRange(
  db.selectFrom('posts').selectAll(),
  'created_at',
  getLastNDays(7)
).execute()
```

## Comportamento Específico por Banco de Dados {#database-specific-behavior}

### Bancos de Dados Suportados {#supported-databases}

A paginação do Kysera oferece suporte a **PostgreSQL**, **MySQL**, **SQLite** e **MSSQL**. O dialeto **não** é detectado automaticamente: `paginate` e `paginateCursor` apenas leem a opção `dialect` e usam por padrão o SQL padrão `LIMIT/OFFSET`. No MSSQL, você **deve** passar `dialect: 'mssql'` para obter um SQL válido.

### Requisitos e Otimizações do MSSQL {#mssql-requirements-and-optimizations}

O MSSQL possui requisitos e otimizações específicos para paginação:

#### Paginação por Offset {#offset-pagination-1}

O MSSQL **exige** uma cláusula `ORDER BY` ao usar paginação por offset. O Kysera usa a sintaxe `OFFSET/FETCH NEXT` do MSSQL:

<!-- doc-snippet: skip -->
```typescript
import { paginate } from '@kysera/core'

// CORRECT: ORDER BY required for MSSQL
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required!
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY

// WRONG: Will fail without ORDER BY
const result = await paginate(
  db.selectFrom('users').selectAll(), // Missing ORDER BY
  { page: 1, limit: 20, dialect: 'mssql' }
)
// Kysera emits the OFFSET/FETCH SQL as-is; SQL Server rejects it:
// "Invalid usage of the option NEXT in the FETCH statement."
```

#### Paginação por Cursor {#cursor-pagination-1}

A paginação por cursor no MSSQL usa a cláusula `TOP` para consultas eficientes:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

**Por que TOP 21 para limite 20?** A linha extra é buscada para determinar se há uma próxima página (`hasNext`).

### Condições de Cursor com Múltiplas Colunas {#multi-column-cursor-conditions}

Cursores de múltiplas colunas geram condições OR compostas — o mesmo formato de SQL em todos os dialetos, independentemente da direção das colunas:

```typescript
// All columns DESC
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL (PostgreSQL shown):
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21

// Mixed directions work the same way - each column gets its own operator
const mixed = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'asc' } // asc compares with >, desc with <
    ],
    limit: 20
  }
)

// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id > $2)
// ORDER BY created_at DESC, id ASC
// LIMIT 21
```

Com um índice de múltiplas colunas correspondente ao seu ORDER BY, essas condições compostas permanecem eficientes em qualquer profundidade.

### MySQL e SQLite {#mysql-and-sqlite}

MySQL e SQLite usam a sintaxe padrão `LIMIT/OFFSET`:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

Ambos oferecem suporte à paginação por cursor com cláusulas WHERE padrão:

```typescript
// MySQL cursor pagination
const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [{ column: 'id', direction: 'asc' }],
    limit: 20,
    dialect: 'mysql'
  }
)

// MySQL query:
// SELECT * FROM posts
// WHERE id > ?
// ORDER BY id ASC
// LIMIT 20
```

### Especificando o Dialeto {#specifying-the-dialect}

A opção `dialect` é o que controla a geração de SQL — `paginate` e `paginateCursor` nunca inspecionam sua instância do Kysely. Quando omitida, emitem SQL padrão `LIMIT/OFFSET`, que funciona no PostgreSQL, MySQL e SQLite. O MSSQL é a exceção: você deve passar `dialect: 'mssql'` explicitamente, ou o SQL gerado falhará no servidor:

```typescript
// PostgreSQL / MySQL / SQLite: no dialect needed
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20 }
)

// MSSQL: dialect is REQUIRED
const mssqlResult = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

Para derivar o dialeto em tempo de execução (por exemplo, em código multi-banco de dados), use `detectDialect` de `@kysera/core`:

```typescript
import { detectDialect, paginate } from '@kysera/core'

const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id'),
  { page: 1, limit: 20, dialect }
)
```

## Otimização de Banco de Dados {#database-optimization}

### Índices para Paginação por Cursor {#indexes-for-cursor-pagination}

```sql
-- PostgreSQL / MySQL / MSSQL
CREATE INDEX idx_posts_created_at ON posts (created_at DESC);

-- Multi-column (recommended for cursor pagination)
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- With filtering (all databases)
CREATE INDEX idx_posts_status_created ON posts (status, created_at DESC, id DESC);

-- MSSQL with INCLUDE columns (for covering index)
CREATE INDEX idx_posts_cursor_mssql ON posts (created_at DESC, id DESC)
INCLUDE (title, content, author_id);
```

### Índices Parciais {#partial-indexes}

```sql
-- PostgreSQL: Partial index for published posts only
CREATE INDEX idx_active_posts ON posts (created_at DESC, id DESC)
WHERE status = 'published';

-- MSSQL: Filtered index (similar to PostgreSQL partial index)
CREATE INDEX idx_active_posts_mssql ON posts (created_at DESC, id DESC)
WHERE status = 'published';
```

## Segurança do Cursor {#cursor-security}

Evite a adulteração de cursores com assinatura e criptografia.

### Por que a Segurança do Cursor Importa {#why-cursor-security-matters}

Cursores são valores codificados em base64 que podem ser decodificados e modificados pelos clientes. Sem proteção, usuários mal-intencionados podem:

- Adulterar valores de cursor para acessar dados não autorizados
- Pular para posições arbitrárias nos conjuntos de resultados
- Ignorar limites de paginação
- Acessar dados fora do seu escopo de permissão

### Assinatura HMAC (Recomendado) {#hmac-signing-recommended}

Assine cursores com HMAC para detectar adulteração:

```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!, // Minimum 32 characters
    algorithm: 'sha256' // Default: sha256, options: sha256 | sha384 | sha512
  }
})

// Cursor format: base64-cursor.signature
// Example: aWQ=:MTA=.a1b2c3d4e5f6...

// Next page with same security options
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor,
  security: {
    secret: process.env.CURSOR_SECRET!,
    algorithm: 'sha256'
  }
})
```

**Cursores adulterados lançam `BadRequestError`:**

<!-- doc-snippet: skip -->
```typescript
try {
  await paginateCursor(query, {
    orderBy: [...],
    cursor: tamperedCursor,
    security: { secret: process.env.CURSOR_SECRET! }
  })
} catch (error) {
  // BadRequestError: Invalid cursor signature: cursor has been tampered with
}
```

### Criptografia AES-256-GCM (Segurança Máxima) {#aes-256-gcm-encryption-maximum-security}

Criptografe cursores para ocultar seu conteúdo completamente:

```typescript
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'id', direction: 'asc' }],
  limit: 20,
  security: {
    secret: process.env.CURSOR_SECRET!,
    encrypt: true, // Enable AES-256-GCM encryption
    algorithm: 'sha384' // Optional: defaults to sha256
  }
})

// Cursor format: iv.encrypted.authTag.signature
// Values are completely hidden from client
```

**Benefícios da criptografia:**

- Os cursores não podem ser decodificados pelos clientes
- Oculta completamente o estado da paginação
- Evita vazamento de informações
- Ainda detecta adulteração via assinatura HMAC

**Considerações de desempenho:**

| Método          | Velocidade | Segurança | Tamanho do Cursor |
| --------------- | ---------- | --------- | ----------------- |
| Sem segurança   | Mais rápido| Nenhuma   | Menor             |
| Assinatura HMAC | Rápido     | Alta      | +64 bytes         |
| AES-256-GCM     | Bom        | Máxima    | +128 bytes        |

### Implementação de API com Segurança {#api-implementation-with-security}

```typescript
import { paginateCursor } from '@kysera/core'
import { BadRequestError } from '@kysera/core'

const CURSOR_SECRET = process.env.CURSOR_SECRET! // Set in environment

app.get('/api/posts', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100)
  const cursor = req.query.cursor || null

  try {
    const result = await paginateCursor(
      db.selectFrom('posts').selectAll(),
      {
        orderBy: [
          { column: 'created_at', direction: 'desc' },
          { column: 'id', direction: 'desc' }
        ],
        limit,
        cursor,
        security: {
          secret: CURSOR_SECRET,
          encrypt: true // Optional: use encryption for sensitive data
        }
      }
    )

    res.json({
      data: result.data,
      cursors: {
        next: result.pagination.nextCursor,
        prev: result.pagination.prevCursor
      }
    })
  } catch (error) {
    if (error instanceof BadRequestError) {
      // Tampered cursor detected
      return res.status(400).json({ error: 'Invalid cursor' })
    }
    throw error
  }
})
```

### Gerenciamento de Chaves Secretas {#secret-key-management}

**Boas práticas:**

<!-- doc-snippet: skip -->
```typescript
// ✅ Good: Environment variable
const secret = process.env.CURSOR_SECRET!

// ✅ Good: Key management service
const secret = await kms.getSecret('cursor-secret')

// ❌ Bad: Hard-coded secret
const secret = 'my-secret-key-12345' // Don't do this!

// ❌ Bad: Short secret
const secret = 'short' // Minimum 32 characters required
```

**Gerar segredos seguros:**

```bash
# Generate a secure 32-byte secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Or use OpenSSL
openssl rand -hex 32
```

**Adicionar ao ambiente:**

```bash
# .env
CURSOR_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6
```

### Seleção de Algoritmo {#algorithm-selection}

Escolha o algoritmo HMAC com base nos requisitos de segurança:

<!-- doc-snippet: skip -->
```typescript
// SHA-256 (default) - Fast, secure for most use cases
security: { secret, algorithm: 'sha256' }

// SHA-384 - Higher security, slightly slower
security: { secret, algorithm: 'sha384' }

// SHA-512 - Maximum security, larger signatures
security: { secret, algorithm: 'sha512' }
```

### Migração de Cursores Não Assinados {#migration-from-unsigned-cursors}

Expire os cursores legados na virada de chave. Peça aos clientes que reiniciem a paginação e mantenha o segredo no servidor. Rejeite assinaturas inválidas. Tentar novamente sem verificação descartaria silenciosamente a checagem de integridade.

```typescript standalone
import type { Kysely } from 'kysely'
import { paginateCursor } from '@kysera/core'

interface Database { posts: { id: number; tenant_id: number } }

function listPosts(db: Kysely<Database>, tenantId: number, secret: string, cursor?: string) {
  if (!secret) throw new Error('Missing cursor secret')
  // Old clients should restart at page one, without their legacy cursor.
  const query = db.selectFrom('posts').where('tenant_id', '=', tenantId).select('id')
  return paginateCursor(query, {
    orderBy: [{ column: 'id', direction: 'asc' }],
    cursor,
    limit: 20,
    security: { secret }
  })
}
```

## Boas Práticas {#best-practices}

### 1. Sempre Inclua um Critério de Desempate {#1-always-include-tie-breaker}

```typescript
// Good: Unique tie-breaker prevents duplicates
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique!
  ]
}

// Bad: May have inconsistent results
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Limite o Tamanho Máximo da Página {#2-limit-maximum-page-size}

```typescript
const limit = Math.min(parseInt(req.query.limit) || 20, 100)
```

### 3. Use Cursor para Grandes Conjuntos de Dados {#3-use-cursor-for-large-datasets}

<!-- doc-snippet: skip -->
```typescript
// Large dataset? Use cursor
if (totalCount > 1000) {
  return paginateCursor(query, options)
}
// Small dataset? Offset is fine
return paginate(query, options)
```

### 4. Faça Cache da Contagem Total {#4-cache-total-count}

Essa contagem é pública dentro de um tenant. Inclua todas as restrições de visibilidade na chave de cache, limite o cache para processos de longa duração e invalide em escritas quando a atualização exata for importante.

Para paginação por offset, a consulta de contagem total pode ser custosa:

```typescript standalone
import type { Kysely } from 'kysely'

interface Database { posts: { id: number; tenant_id: number; status: string } }

function createCounter(db: Kysely<Database>) {
  const counts = new Map<number, { count: bigint; until: number }>()
  return async (tenantId: number) => {
    const cached = counts.get(tenantId)
    if (cached && cached.until > Date.now()) return cached.count
    const result = await db.selectFrom('posts')
      .where('tenant_id', '=', tenantId)
      .where('status', '=', 'published')
      .select(eb => eb.fn.count('id').as('total'))
      .executeTakeFirstOrThrow()
    const count = BigInt(result.total)
    counts.set(tenantId, { count, until: Date.now() + 60000 })
    return count
  }
}
```

### 5. Considere a Paginação Diferida {#5-consider-deferred-pagination}

Para consultas complexas, busque os IDs primeiro:

```typescript
// Get just IDs (fast with index)
const ids = await db
  .selectFrom('posts')
  .select('id')
  .orderBy('created_at', 'desc')
  .limit(20)
  .offset(offset)
  .execute()

// Fetch full records
const posts = await db
  .selectFrom('posts')
  .selectAll()
  .where(
    'id',
    'in',
    ids.map(r => r.id)
  )
  .execute()
```
