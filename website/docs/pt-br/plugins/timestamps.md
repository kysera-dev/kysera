---
title: "Timestamps"
description: "Plugin de gerenciamento automático de timestamps para Kysera"
slug: "/pt-br/docs/plugins/timestamps"
locale: "pt-br"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Plugin de Timestamps {#timestamps-plugin}

Gerencie automaticamente os timestamps `created_at` e `updated_at` em suas entidades. Este é um **plugin em nível de repositório**: ele funciona envolvendo os métodos de escrita do repositório via `extendRepository()` e não possui interceptor de consultas — escritas feitas diretamente no executor ou através de consultas DAL **não** recebem timestamps automaticamente.

## Instalação {#installation}

```bash
npm install @kysera/timestamps
```

## Uso Básico {#basic-usage}

### Com o Padrão Repository {#with-repository-pattern}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

### Escritas no Executor e na DAL NÃO Recebem Timestamps {#executor-and-dal-writes-are-not-timestamped}

O plugin não possui o hook `interceptQuery` — ele apenas estende repositórios. Um insert executado diretamente no executor (ou a partir de uma consulta DAL) passa sem alterações:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Direcione as escritas através de um repositório para obter timestamps automáticos:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Para escritas no executor/DAL, defina as colunas manualmente ou conte com os valores padrão do banco de dados (`DEFAULT CURRENT_TIMESTAMP`).

## Configuração {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Suporte à Coluna de Chave Primária {#primary-key-column-support}

Todos os métodos que usam filtragem baseada em ID respeitam a opção de configuração `primaryKeyColumn`:

| Método            | Usa `primaryKeyColumn`? | Observações                       |
| ----------------- | ----------------------- | --------------------------------- |
| `create()`        | N/A                     | Sem filtragem baseada em ID       |
| `update()`        | N/A                     | Sem filtragem baseada em ID       |
| `touch(id)`       | ✅ Sim                  | Usa a chave primária configurada  |
| `updateMany(ids)` | ✅ Sim                  | Usa a chave primária configurada  |
| `touchMany(ids)`  | ✅ Sim                  | Usa a chave primária configurada  |
| `createMany()`    | ✅ No MySQL/MSSQL       | O fallback busca as linhas inseridas pela chave primária |

:::tip{title="Chaves Primárias UUID"}
Para tabelas com chaves primárias UUID ou personalizadas, configure `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Exemplos de Configuração {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Métodos Adicionados {#added-methods}

Além dos métodos abaixo, o plugin envolve de forma transparente os métodos `create()`, `update()`, `bulkCreate()` e `bulkUpdate()` do repositório base (quando presentes), de modo que escritas individuais e em lote recebam todas a mesma injeção de timestamps — nenhuma chamada separada é necessária.

### Consultas por Intervalo de Datas {#date-range-queries}

| Método                           | Descrição                               |
| -------------------------------- | --------------------------------------- |
| `findCreatedAfter(date)`         | Registros criados após a data           |
| `findCreatedBefore(date)`        | Registros criados antes da data         |
| `findCreatedBetween(start, end)` | Registros criados no intervalo          |
| `findUpdatedAfter(date)`         | Registros atualizados após a data       |

### Registros Recentes {#recent-records}

| Método                        | Descrição                                      |
| ----------------------------- | ---------------------------------------------- |
| `findRecentlyCreated(limit?)` | Criados mais recentemente (padrão: 10)         |
| `findRecentlyUpdated(limit?)` | Atualizados mais recentemente (padrão: 10)     |

### Operações em Lote {#batch-operations}

| Método                   | Descrição                           | Retorno |
| ------------------------ | ----------------------------------- | ------- |
| `createMany(inputs)`     | Cria com timestamps automáticos     | `T[]`   |
| `updateMany(ids, input)` | Atualiza com timestamps automáticos | `T[]`   |
| `touchMany(ids)`         | Atualiza apenas os timestamps       | `void`  |

### Utilitários {#utilities}

| Método                              | Descrição                      | Retorno                                    |
| ----------------------------------- | ------------------------------ | ------------------------------------------ |
| `touch(id)`                         | Atualiza apenas `updated_at`   | `void`                                     |
| `createWithoutTimestamps(input)`    | Cria ignorando o plugin        | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Atualiza ignorando o plugin    | `T`                                        |
| `getTimestampColumns()`             | Obtém os nomes das colunas     | `{ createdAt: string; updatedAt: string }` |

## Exemplos de Uso {#usage-examples}

### Registros Recentes {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Consultas por Intervalo de Datas {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (Rastreamento de Última Atividade) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Operações em Lote {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Ignorando Timestamps {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Compatibilidade com Bancos de Dados {#database-compatibility}

O plugin de timestamps lida com diferenças específicas de cada banco de dados na forma como os registros são retornados após operações de INSERT:

### Suporte à Cláusula RETURNING {#returning-clause-support}

| Banco de Dados | Suporte a RETURNING | Comportamento                                                             |
| -------------- | ------------------- | ------------------------------------------------------------------------- |
| PostgreSQL     | ✅ Suporte completo | Único `INSERT ... RETURNING *`                                            |
| SQLite         | ✅ 3.35+            | Único `INSERT ... RETURNING *`                                            |
| MySQL          | ❌ Não suportado    | Fallback de inserção e busca linha a linha                                |
| MSSQL          | ❌ Não utilizado    | Fallback de inserção e busca linha a linha (o plugin não usa a cláusula OUTPUT) |

### Como Funciona o Fallback {#how-the-fallback-works}

Em dialetos sem suporte a `RETURNING` (MySQL, MSSQL), `createMany()` recorre à inserção de linhas **uma de cada vez** e busca cada linha inserida de volta pela chave primária:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Implicações de desempenho:**
- MySQL/MSSQL: `createMany()` executa 2 consultas por linha (inserção + busca) — 2N viagens de ida e volta (round trips) para N linhas
- PostgreSQL/SQLite: `createMany()` é um único INSERT em lote com `RETURNING`
- Considere usar valores padrão do banco de dados para timestamps em cenários de alta taxa de transferência no MySQL/MSSQL

## Esquema do Banco de Dados {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Desempenho {#performance}

O plugin de timestamps adiciona uma sobrecarga mínima:

| Operação                       | Sobrecarga                                             |
| ------------------------------ | ------------------------------------------------------ |
| create                         | +0.1ms                                                 |
| update                         | +0.1ms                                                 |
| findRecentlyCreated            | +0.2ms                                                 |
| createMany (PostgreSQL/SQLite) | Único INSERT em lote com RETURNING                     |
| createMany (MySQL/MSSQL)       | 2 consultas por linha (inserção + busca por chave primária) |

## Validação de Esquema (Opcional) {#schema-validation-optional}

A configuração do plugin pode ser validada com Zod através do subcaminho `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
O pacote principal `@kysera/timestamps` funciona sem o Zod instalado. Importe de `/schema` apenas se precisar de validação em tempo de execução.
:::

## Boas Práticas {#best-practices}

### 1. Indexe as Colunas de Timestamp {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Use para Rastreamento de Atividade {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Combine com Outros Plugins {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## Veja Também {#see-also}

- [Referência da API de @kysera/timestamps](/pt-br/docs/api/timestamps)
- [Guia do Plugin de Auditoria](/pt-br/docs/plugins/audit)
