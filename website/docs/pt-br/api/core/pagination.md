---
title: "Paginação"
description: "Referência da API de utilitários de paginação"
slug: "/pt-br/docs/api/core/pagination"
locale: "pt-br"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Paginação {#pagination}

Utilitários de paginação baseada em offset e baseada em cursor.

## paginate {#paginate}

Paginação baseada em offset para consultas.

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### Estratégias de contagem {#count-strategies}

Em tabelas grandes, o `COUNT(*)` por trás de `total` pode custar mais do que a própria
busca da página. A opção `count` escolhe a estratégia:

| Modo | Comportamento |
| --- | --- |
| `'exact'` (padrão) | Executa `COUNT(*)`. Comportamento legado inalterado. |
| `'none'` | Pula a contagem completamente. `total`/`totalPages` são omitidos; `hasNext` é derivado buscando `limit + 1` linhas. |
| `'estimated'` | Apenas PostgreSQL: lê as estatísticas do planejador (`pg_class.reltuples`) para a tabela base da consulta em vez de contar. Faz fallback para `'exact'` em outros dialetos, para FROMs que não são de tabela única, para tabelas nunca analisadas (`reltuples = -1`) ou se a consulta de estimativa falhar. `hasNext` ainda vem de uma sondagem `limit + 1`. |

Quando `count` é passado, a estratégia que efetivamente produziu o resultado é
informada como `pagination.countMode` (uma solicitação `'estimated'` que sofreu fallback
informa `'exact'`).

:::caution{title="Contagens estimadas são estatísticas de toda a tabela"}
`'estimated'` reflete a contagem de linhas da tabela base vista pela última vez por
ANALYZE/autovacuum — ela ignora suas cláusulas `WHERE`/`JOIN` e pode estar desatualizada.
Use-a para indicações visuais na interface ("~12.400 resultados"), nunca para lógica
sensível à exatidão. Observe que as estatísticas abrangem toda a tabela, portanto, sob
segurança em nível de linha (row-level security), a estimativa não é restrita às linhas visíveis ao chamador.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### Exemplo {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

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

## paginateCursor {#paginatecursor}

Paginação baseada em cursor para lidar com grandes conjuntos de dados de forma eficiente.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="Segurança de cursor"}
A opção `security` habilita assinatura HMAC e/ou criptografia AES-256-GCM para cursores a fim de evitar adulteração. Veja a [seção Segurança de Cursor em @kysera/core](/pt-br/docs/api/core#cursor-security) para detalhes.
:::

### Exemplo {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Resultado {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## Formato do Cursor {#cursor-format}

Os cursores são codificados em base64:

- **Coluna única:** `base64(column):base64(value)`
- **Múltiplas colunas:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Comparação de Desempenho {#performance-comparison}

| Método | Complexidade de Tempo | Caso de Uso |
| ------ | --------------------- | ----------- |
| Offset | O(n) em páginas altas | Conjuntos de dados pequenos, números de página necessários |
| Cursor | O(log n) com índice   | Conjuntos de dados grandes, rolagem infinita |

### Quando Usar Offset {#when-to-use-offset}

- Necessidade de números de página (ex.: "Página 3 de 10")
- Conjuntos de dados pequenos a médios (< 10.000 linhas)
- Acesso aleatório a páginas necessário

### Quando Usar Cursor {#when-to-use-cursor}

- Grandes conjuntos de dados (> 10.000 linhas)
- Interface de rolagem infinita
- Dados em tempo real (inserções/exclusões durante a paginação)
- Apenas acesso sequencial

## Otimizações de Banco de Dados {#database-optimizations}

### Condições de Cursor com Múltiplas Colunas {#multi-column-cursor-conditions}

Cursores de múltiplas colunas geram condições de comparação compostas — o mesmo formato em todos os dialetos:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Cada coluna em ORDER BY adiciona um ramo OR: comparação estrita na coluna atual e igualdade em todas as colunas anteriores. Um índice composto correspondente (abaixo) mantém essas buscas rápidas.

### Indexação {#indexing}

Crie índices compostos para paginação por cursor:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Paginação por cursor simplificada que usa a coluna `id` em ordem crescente. Um wrapper conveniente em torno de `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Chama internamente `paginateCursor` com `orderBy: [{ column: 'id', direction: 'asc' }]`. A tabela precisa ter uma coluna `id`.

## Boas Práticas {#best-practices}

### 1. Sempre Inclua um Critério de Desempate {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Crie Índices Apropriados {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Limite o Tamanho Máximo da Página {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Comportamento Específico por Banco de Dados {#database-specific-behavior}

### Bancos de Dados Suportados {#supported-databases}

A paginação do Kysera oferece suporte a PostgreSQL, MySQL, SQLite e MSSQL. O dialeto geralmente é detectado automaticamente, mas pode ser especificado explicitamente.

### Requisitos Específicos do MSSQL {#mssql-specific-requirements}

O MSSQL tem requisitos específicos para paginação por offset:

#### Paginação por Offset {#offset-pagination}

O MSSQL exige uma cláusula `ORDER BY` ao usar paginação por offset. O Kysera usa a sintaxe `OFFSET/FETCH NEXT`:

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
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
```

**Importante:** Se você tentar usar paginação por offset no MSSQL sem uma cláusula `ORDER BY`, a consulta falhará.

#### Paginação por Cursor {#cursor-pagination}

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

### PostgreSQL {#postgresql}

O PostgreSQL usa a sintaxe padrão `LIMIT`; cursores de múltiplas colunas produzem as mesmas condições compostas que nos outros dialetos:

```typescript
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

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(A linha extra — `LIMIT 21` para `limit: 20` — é buscada para calcular `hasNext` e depois descartada.)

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

### Detecção Automática vs Dialeto Explícito {#auto-detection-vs-explicit-dialect}

O parâmetro de dialeto é opcional. O Kysera normalmente detecta automaticamente o tipo de banco de dados a partir da instância do Kysely, mas você pode sobrescrevê-lo:

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
