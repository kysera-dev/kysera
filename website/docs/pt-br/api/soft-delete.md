---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Referência da API do plugin de soft delete"
slug: "/pt-br/docs/api/soft-delete"
locale: "pt-br"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Plugin de soft delete (exclusão lógica) para Kysera — marque registros como excluídos sem removê-los permanentemente do banco de dados.

## Instalação {#installation}

```bash
npm install @kysera/soft-delete
```

## Visão geral {#overview}

| Métrica                 | Valor                                              |
| ----------------------- | -------------------------------------------------- |
| **Tamanho do bundle**   | ~4 KB (minificado)                                 |
| **Dependências**        | @kysera/core                                       |
| **Peer Dependencies**   | @kysera/executor, kysely >=0.29.0, zod (opcional)  |

## Exportações {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Exportação separada"}
`SoftDeleteOptionsSchema` e `SoftDeleteOptionsSchemaType` **não** são exportados a partir da raiz do pacote. Importe-os de `@kysera/soft-delete/schema` — isso mantém o Zod como uma dependência opcional.
:::

## Arquitetura {#architecture}

O plugin de soft delete utiliza a **Camada de Execução Unificada** (`@kysera/executor`) para funcionar tanto com o padrão **Repository** quanto com o padrão **DAL**:

- **Interface de Plugin**: Implementa a interface padrão `Plugin` de `@kysera/executor`
- **Interceptação de Consultas**: Usa o hook `interceptQuery()` para filtrar registros com soft delete de consultas SELECT e restringir o escopo de linhas de instruções UPDATE/DELETE
- **Extensões de Repositório**: Usa o hook `extendRepository()` para adicionar métodos de soft delete aos repositórios
- **Opt-Out com Escopo**: Usa o canal `withPluginMetadata()` do executor quando uma consulta precisa enxergar linhas com soft delete, mantendo todos os outros plugins ativos

### Como funciona {#how-it-works}

1. O executor envolve o Kysely com um Proxy que intercepta chamadas `.selectFrom()`, `.updateTable()` e `.deleteFrom()`
2. Quando uma consulta é construída, o `interceptQuery()` do plugin é chamado
3. O plugin adiciona `WHERE deleted_at IS NULL` ao construtor de consultas — filtrando resultados de SELECT e restringindo o escopo de linhas de UPDATE/DELETE
4. A consulta filtrada é executada
5. Isso funciona automaticamente em **ambos os padrões Repository e DAL**

## softDeletePlugin {#softdeleteplugin}

Cria uma instância do plugin de soft delete.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Exemplos de configuração {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Padrão Repository {#repository-pattern}

Quando usado com `@kysera/repository`, o plugin estende os repositórios com métodos adicionais.

### Configuração com Repository {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### Interface SoftDeleteMethods {#softdeletemethods-interface}

Os repositórios são estendidos com estes métodos:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

Executa o soft delete de um registro definindo o timestamp `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Parâmetros:**

- `id` - Chave primária do registro

**Retorna:** O registro marcado com soft delete com `deleted_at` definido

**Lança:** `NotFoundError` se o registro não existir

**Exemplo:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Restaura um registro com soft delete limpando o timestamp `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Parâmetros:**

- `id` - Chave primária do registro

**Retorna:** O registro restaurado com `deleted_at` definido como null

**Lança:**

- `NotFoundError` se o registro não existir
- `RecordNotDeletedError` se o registro existir, mas não estiver com soft delete
- `SoftDeleteError` se o registro desaparecer no meio da restauração (condição de corrida)

Todas as três classes de erro são exportadas por `@kysera/core`.

**Exemplo:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Exclui permanentemente um registro do banco de dados (ignora o soft delete).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Parâmetros:**

- `id` - Chave primária do registro

**Exemplo:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Busca um registro pelo ID incluindo registros com soft delete.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Parâmetros:**

- `id` - Chave primária do registro

**Retorna:** O registro ou `null` se não for encontrado

**Exemplo:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Busca todos os registros, incluindo aqueles com soft delete.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Retorna:** Array com todos os registros, incluindo os com soft delete

**Exemplo:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Busca apenas registros com soft delete.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Retorna:** Array apenas com registros com soft delete

**Exemplo:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Executa soft delete em vários registros em uma única consulta (operação em lote).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Parâmetros:**

- `ids` - Array de chaves primárias

**Retorna:** Array de registros marcados com soft delete

**Observação:** Se alguns IDs não forem encontrados, um aviso é registrado e resultados parciais são retornados. A operação não lança erro para registros ausentes — os chamadores podem verificar o comprimento do array retornado para detectar registros ausentes.

**Exemplo:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Restaura vários registros com soft delete em uma única consulta (operação em lote).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Parâmetros:**

- `ids` - Array de chaves primárias

**Retorna:** Array de registros restaurados

**Exemplo:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Exclui permanentemente vários registros em uma única consulta (operação em lote).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Parâmetros:**

- `ids` - Array de chaves primárias

**Exemplo:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Padrão DAL {#dal-pattern}

O plugin funciona perfeitamente com `@kysera/dal` por meio da camada de execução unificada.

### Configuração com DAL {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Suporte a transações (DAL) {#transaction-support-dal}

Os plugins são propagados automaticamente para transações:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Ignorando filtros (DAL) {#bypassing-filters-dal}

Para incluir linhas com soft delete em consultas DAL, derive um executor com escopo de metadados
com `withPluginMetadata()` — apenas o filtro de soft delete é desativado, e
todos os outros plugins (RLS, timestamps, ...) permanecem ativos:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Evite getRawDb() para isso"}
`getRawDb()` ignora **todos** os interceptadores de plugin, não apenas o soft delete. Com
um plugin RLS instalado, ele também remove a filtragem por tenant — causando um vazamento
de dados entre tenants. Use `withPluginMetadata()` para opt-outs com escopo.
:::

## Padrão CQRS-lite {#cqrs-lite-pattern}

Combine Repository (escritas) e DAL (leituras) com plugins compartilhados:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Filtragem automática de consultas {#automatic-query-filtering}

O plugin filtra automaticamente registros com soft delete das consultas SELECT:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Implementação da interceptação de consultas {#query-interception-implementation}

O plugin usa `interceptQuery()` da interface `Plugin` de `@kysera/executor`:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Como funciona:**

1. `createExecutor` envolve o Kysely com um Proxy
2. Quando `.selectFrom()`, `.updateTable()` ou `.deleteFrom()` é chamado, o hook `interceptQuery()` do plugin é invocado
3. O filtro `WHERE deleted_at IS NULL` é aplicado ao construtor de consultas — filtrando resultados de SELECT e restringindo o escopo de linhas de UPDATE/DELETE
4. A consulta modificada é executada
5. Funciona automaticamente em **ambos os padrões Repository e DAL**

## Padrão Method Override {#method-override-pattern}

**IMPORTANTE**: O próprio soft delete usa o padrão **Method Override** — um `DELETE` nunca é convertido silenciosamente:

- ✅ **Consultas SELECT** são filtradas automaticamente para excluir registros com soft delete
- ✅ **Instruções UPDATE/DELETE** são restringidas com `deleted_at IS NULL` (linhas com soft delete são intocáveis)
- ❌ **Operações DELETE** NÃO são convertidas automaticamente em soft deletes
- ✅ Use o método `softDelete()` explicitamente em vez de `delete()`
- ✅ Use o método `hardDelete()` para ignorar o soft delete e executar um DELETE real

Esse design é intencional para garantir simplicidade e explicitude.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Suporte a transações {#transaction-support}

Operações de soft delete respeitam as propriedades ACID e funcionam corretamente com transações.

### Transações no padrão Repository {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### Transações no padrão DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Padrão de soft delete em cascata {#cascade-soft-delete-pattern}

Para entidades relacionadas, implemente manualmente o soft delete em cascata:

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - Opt-out com escopo {#withpluginmetadata---scoped-opt-out}

Métodos de extensão que precisam alcançar linhas com soft delete (`restore()`,
`findAllWithDeleted()`, `findDeleted()`, ...) derivam um executor com escopo de metadados
usando `withPluginMetadata()` de `@kysera/executor`. Apenas o filtro de soft delete
reage aos metadados; todos os outros plugins permanecem ativos:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="Por que não usar getRawDb()?"}
A saída anterior com `getRawDb()` ignorava **todos** os plugins — combinada com RLS,
`findAllWithDeleted()` vazava linhas de outros tenants. `getRawDb()` continua
disponível para operações internas genuinamente livres de plugins, mas opt-outs com escopo devem usar
`withPluginMetadata()`.
:::

## Esquema do banco de dados {#database-schema}

Certifique-se de que suas tabelas tenham a coluna `deleted_at`:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Tipos TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

O segundo parâmetro é o tipo do seu repositório base — o resultado combina os métodos dele com `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Tipo do esquema do banco de dados {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Tipo do plugin {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Considerações de desempenho {#performance-considerations}

### Operações em lote {#batch-operations}

Operações em lote utilizam consultas únicas eficientes:

| Registros | Tempo em loop | Tempo em lote | Ganho de velocidade |
| --------- | ------------- | ------------- | ------------------- |
| 10        | 200ms         | 15ms          | 13x                 |
| 100       | 2000ms        | 20ms          | 100x                |
| 1000      | 20000ms       | 50ms          | 400x                |

### Índice parcial (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Desempenho das consultas {#query-performance}

O filtro de soft delete adiciona sobrecarga mínima:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Boas práticas {#best-practices}

### 1. Use deleted_at anulável {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Trate a exclusão em cascata {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Limpe registros antigos {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Combine com outros plugins {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Use métodos explícitos {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Tratamento de erros {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Exemplos completos {#complete-examples}

### Exemplo com padrão Repository {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### Exemplo com padrão DAL {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### Exemplo com CQRS-lite {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Veja também {#see-also}

- [Guia do Plugin Soft Delete](/pt-br/docs/plugins/soft-delete)
- [@kysera/executor](/pt-br/docs/api/executor) - Camada de Execução Unificada
- [@kysera/repository](/pt-br/docs/api/repository) - Padrão Repository
- [@kysera/dal](/pt-br/docs/api/dal) - Camada de Acesso a Dados (DAL)
- [@kysera/audit](/pt-br/docs/api/audit) - Registro de Auditoria
