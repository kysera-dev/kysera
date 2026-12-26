---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Referência da API do plugin de timestamps automáticos"
slug: "/pt-br/docs/api/timestamps"
locale: "pt-br"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Plugin de gerenciamento automático de timestamps para Kysera - Gerencie automaticamente os timestamps `created_at` e `updated_at` em suas entidades.

## Instalação {#installation}

```bash
npm install @kysera/timestamps
```

## Visão Geral {#overview}

| Métrica                    | Valor                                                                             |
| -------------------------- | --------------------------------------------------------------------------------- |
| **Tamanho do Bundle**      | ~4 KB (minificado)                                                                |
| **Dependências**           | @kysera/core                                                                      |
| **Dependências de Pares**  | @kysera/executor, kysely >=0.29.0, @kysera/repository (opcional), zod (opcional)  |

## Exportações {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Cria uma instância do plugin de timestamps.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Exemplos de Configuração {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Métodos de Repositório {#repository-methods}

Quando um repositório é estendido pelo plugin de timestamps, os seguintes métodos são adicionados:

### Interface TimestampMethods {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Consultas por Intervalo de Datas {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Encontra registros criados após uma data específica.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Parâmetros:**

- `date` - Objeto Date ou string ISO

**Exemplo:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Encontra registros criados antes de uma data específica.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Exemplo:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Encontra registros criados dentro de um intervalo de datas.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Exemplo:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Encontra registros atualizados após uma data específica.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Exemplo:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Registros Recentes {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Obtém os registros criados mais recentemente.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Parâmetros:**

- `limit` - Número máximo de registros (padrão: 10)

**Exemplo:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Obtém os registros atualizados mais recentemente.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Exemplo:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Operações em Lote {#batch-operations}

:::info{title="bulkCreate / bulkUpdate também são encapsulados"}
Quando o repositório base fornece `bulkCreate()` e `bulkUpdate()`, o plugin os sobrescreve também — escritas em lote recebem os mesmos timestamps das operações de linha única, sem necessidade de chamada adicional.
:::

#### createMany {#createmany}

Cria múltiplos registros com timestamps automáticos.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Exemplo:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Atualiza múltiplos registros com `updated_at` automático. Usa a opção `primaryKeyColumn` configurada para a cláusula WHERE.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Retorno:** Array de registros atualizados.

**Exemplo:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Atualiza apenas os timestamps para múltiplos registros. Usa a opção `primaryKeyColumn` configurada para a cláusula WHERE.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Exemplo:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Utilitários {#utilities}

#### touch {#touch}

Atualiza apenas o timestamp `updated_at` de um registro. Usa a opção `primaryKeyColumn` configurada para a cláusula WHERE.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Parâmetros:**

- `id` - Chave primária do registro (numérica)

**Retorno:** void (atualiza o registro no banco)

**Exemplo:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Cria um registro ignorando a definição automática de timestamps.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Exemplo:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Atualiza um registro sem alterar `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Exemplo:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Obtém os nomes das colunas configurados.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Exemplo:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Definição Automática de Timestamps {#automatic-timestamp-setting}

### Na Criação {#on-create}

O plugin define automaticamente `created_at` ao inserir registros:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Na Atualização {#on-update}

O plugin define automaticamente `updated_at` ao atualizar registros:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Como Funciona {#how-it-works}

O plugin **não possui interceptador de consultas** — ele funciona inteiramente por meio do hook `extendRepository()`. Quando um repositório é criado, o plugin sobrescreve seus métodos de escrita para que os timestamps sejam injetados nos dados de entrada antes da execução do método original:

- `create()`, `createMany()` e `bulkCreate()` definem `created_at` (e `updated_at` quando `setUpdatedAtOnInsert` for verdadeiro)
- `update()`, `updateMany()` e `bulkUpdate()` definem `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Como o plugin encapsula métodos de repositório em vez de interceptar consultas, escritas feitas diretamente por meio do executor ou DAL (`executor.insertInto(...)`, consultas Kysely brutas) **não** recebem timestamps — apenas os métodos de repositório recebem.

## Uso com Plugin Container {#usage-with-plugin-container}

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

## Schema do Banco de Dados {#database-schema}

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

## Tipos TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Tipo de Schema do Banco de Dados {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Desempenho {#performance}

O plugin de timestamps adiciona uma sobrecarga mínima:

| Operação            | Sobrecarga                                                                        |
| ------------------- | --------------------------------------------------------------------------------- |
| create              | +0.1ms                                                                            |
| update              | +0.1ms                                                                            |
| findRecentlyCreated | +0.2ms                                                                            |
| createMany          | Único INSERT em lote no PostgreSQL/SQLite; fallback linha por linha no MySQL/MSSQL |

`createMany()` executa um único `INSERT ... RETURNING` em lote no PostgreSQL e SQLite. MySQL e MSSQL não oferecem suporte a `RETURNING`, portanto ele recorre à inserção linha por linha e à busca de cada registro pela chave primária — duas consultas por registro, fazendo o custo crescer linearmente com a quantidade.

## Suporte à Coluna de Chave Primária {#primary-key-column-support}

A opção `primaryKeyColumn` é utilizada por todos os métodos baseados em ID:

| Método            | Respeita `primaryKeyColumn`? |
| ----------------- | ---------------------------- |
| `create()`        | N/A                          |
| `update()`        | N/A                          |
| `touch(id)`       | ✅ Sim                       |
| `updateMany(ids)` | ✅ Sim                       |
| `touchMany(ids)`  | ✅ Sim                       |
| `createMany()`    | ✅ Sim (para fallback MySQL) |

## Boas Práticas {#best-practices}

### 1. Indexar Colunas de Timestamp {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Usar para Rastreamento de Atividades {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Combinar com Outros Plugins {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Excluir Tabelas do Sistema {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Validação de Schema (Opcional) {#schema-validation-optional}

O plugin de timestamps fornece schemas Zod opcionais para validação de configuração. Isso é útil para ferramentas de CLI, análise de arquivos de configuração e validação em tempo de execução.

:::info{title="Exportação Separada"}
Os schemas são exportados a partir de `@kysera/timestamps/schema` para manter o Zod como uma dependência opcional. A exportação principal `@kysera/timestamps` funciona sem o Zod instalado.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Schema Zod para validar a configuração `TimestampsOptions`.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Campos do Schema {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Inferência de Tipos {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## Veja Também {#see-also}

- [Guia do Plugin de Timestamps](/pt-br/docs/plugins/timestamps)
- [@kysera/repository](/pt-br/docs/api/repository)
- [@kysera/soft-delete](/pt-br/docs/api/soft-delete)
