---
title: "Exclusão Lógica (Soft Delete)"
description: "Plugin de exclusão lógica (soft delete) para o Kysera"
slug: "/pt-br/docs/plugins/soft-delete"
locale: "pt-br"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Plugin de Exclusão Lógica (Soft Delete) {#soft-delete-plugin}

Marque registros como excluídos sem removê-los permanentemente do banco de dados. A filtragem de exclusão lógica (soft delete) funciona automaticamente tanto com o padrão **Repository** quanto com o padrão **DAL** por meio da camada unificada `@kysera/executor`.

## Instalação {#installation}

```bash
npm install @kysera/soft-delete
```

## Início Rápido {#quick-start}

### Padrão Repository {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### Padrão DAL {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Configuração {#configuration}

Todas as opções são opcionais e possuem padrões adequados:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Exemplos de Configuração {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Extensões de Repository {#repository-extensions}

O plugin adiciona os seguintes métodos aos repositórios criados com `@kysera/repository`:

### Operações em Registro Único {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Método                | Descrição                                                                                                            | Retorno                       | Exceções                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------- |
| `softDelete(id)`      | Define deleted_at com a hora atual (timestamp gerado no cliente e formatado para o dialeto — não `CURRENT_TIMESTAMP` do SQL) | Registro excluído logicamente | `NotFoundError` se o registro não existir                                   |
| `restore(id)`         | Define deleted_at como NULL                                                                                          | Registro restaurado           | `NotFoundError` se não encontrado, `RecordNotDeletedError` se não estiver excluído |
| `hardDelete(id)`      | Exclui o registro permanentemente (DELETE real)                                                                      | void                          | N/A                                                                         |
| `findWithDeleted(id)` | Busca por ID incluindo registros com soft delete                                                                     | Registro ou null              | N/A                                                                         |

### Operações em Lote {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Método                | Descrição                                   | Retorno                                | Exceções                                                                   |
| --------------------- | ------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------- |
| `softDeleteMany(ids)` | Exclui logicamente múltiplos registros      | Array de registros excluídos logicamente | Emite aviso se algum registro não for encontrado (retorna resultados parciais) |
| `restoreMany(ids)`    | Restaura múltiplos registros                | Array de registros restaurados         | N/A                                                                        |
| `hardDeleteMany(ids)` | Exclui permanentemente múltiplos registros  | void                                   | N/A                                                                        |

### Métodos de Consulta {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Método                 | Descrição                                                          | Retorno                        |
| ---------------------- | ------------------------------------------------------------------ | ------------------------------ |
| `findAll()`            | Retorna apenas registros ativos (filtragem automática)             | Array de registros não excluídos |
| `findById(id)`         | Retorna apenas se não estiver excluído (filtragem automática)      | Registro ou null               |
| `findAllWithDeleted()` | Retorna todos os registros, incluindo os excluídos logicamente     | Array de todos os registros    |
| `findDeleted()`        | Retorna apenas registros excluídos logicamente                     | Array de registros excluídos   |

## Filtragem Automática de Consultas {#automatic-query-filtering}

Consultas SELECT excluem automaticamente registros com soft delete tanto no padrão Repository quanto no padrão DAL:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Como Funciona {#how-it-works}

O plugin utiliza a interceptação de consultas do `@kysera/executor`:

1. `createORM` ou `createExecutor` envolve o Kysely com um executor ciente de plugins
2. O executor intercepta chamadas `.selectFrom()`, `.updateTable()` e `.deleteFrom()` usando um Proxy
3. Quando uma consulta é construída, `interceptQuery()` é chamado para cada plugin
4. O plugin de soft delete adiciona `WHERE deleted_at IS NULL` ao construtor de consultas — filtrando resultados de SELECT e restringindo o escopo de linhas de UPDATE/DELETE
5. A consulta filtrada é executada

**Isso funciona automaticamente nos padrões Repository e DAL.**

Referências com alias são tratadas corretamente: para `selectFrom('users as u')`, o
plugin recebe o nome base `users` (de modo que as listas de permissão `tables`/`excludeTables`
continuam correspondendo) e qualifica o filtro com o alias
(`WHERE u.deleted_at IS NULL`). A forma de cross-join com array
(`selectFrom(['users as u', 'posts'])`) aplica o filtro uma vez para cada entrada de
tabela correspondente.

Common table expressions (CTEs) também são tratadas: o executor registra os
nomes em string passados para `with()` / `withRecursive()`, de modo que o nome de uma CTE nunca
é confundido com uma tabela de soft delete — `selectFrom('active_users')` em uma CTE não
recebe filtro. O *corpo* da CTE ainda é construído por meio do executor e é filtrado
normalmente.

### Comportamento da Filtragem {#filtering-behavior}

| Tipo de Consulta | Filtrada? | Observações                                                                              |
| ---------------- | --------- | ---------------------------------------------------------------------------------------- |
| SELECT           | ✅ Sim    | `WHERE deleted_at IS NULL` automático                                                    |
| INSERT           | ❌ Não    | Inserções não são afetadas                                                               |
| UPDATE           | ✅ Sim    | Restringido com `deleted_at IS NULL` — linhas com soft delete ficam intocáveis           |
| DELETE           | ✅ Sim    | Restringido com `deleted_at IS NULL`; não é convertido em soft delete — use `softDelete()` |

**Importante**: Instruções DELETE são restringidas às linhas ativas, mas NÃO são convertidas automaticamente em exclusões lógicas. Isso é intencional para manter a simplicidade e a explicitude. Use o método `softDelete()` para realizar exclusões lógicas.

## Exemplos de Uso {#usage-examples}

### Exemplos do Padrão Repository {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### Exemplos do Padrão DAL {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Padrão Combinado (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Esquema do Banco de Dados {#database-schema}

Certifique-se de que suas tabelas tenham a coluna deleted_at:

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

## Suporte a Transações {#transaction-support}

Vincule os repositórios à transação com `withTransaction(trx)` antes de fazer alterações. Chamar apenas `orm.createRepository` ainda vincula o repositório ao executor externo.

### Padrão Repository {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### Padrão DAL {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Soft Delete em Cascata {#cascade-soft-delete}

Para entidades relacionadas, implemente manualmente o soft delete em cascata:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**Os plugins são propagados automaticamente para as transações**, portanto a filtragem de soft delete funciona corretamente em ambos os padrões.

## Substituição por Consulta {#per-query-override}

Você pode excluir consultas específicas do filtro de soft delete sem desabilitar nenhum outro
plugin, derivando um executor com escopo de metadados.

### Usando withPluginMetadata (Recomendado) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

O canal de metadados tem escopo definido: apenas os plugins que leem explicitamente uma chave reagem
a ela. O plugin de soft delete ignora seu filtro quando
`metadata.includeDeleted === true`; plugins de segurança, como RLS, ignoram deliberadamente
esse canal, de modo que a desativação pontual não pode ampliar a visibilidade entre tenants.

### Por que não usar getRawDb? {#why-not-getrawdb}

`getRawDb()` retorna a instância bruta do Kysely e ignora **todos** os interceptadores
de plugins — não apenas o de soft delete. Com um plugin RLS instalado, isso transforma
uma consulta inofensiva para "incluir linhas excluídas" em um vazamento de dados entre tenants. Reserve
`getRawDb()` para operações internas genuinamente livres de plugins e use `withPluginMetadata`
para exceções com escopo definido.

## Boas Práticas {#best-practices}

### 1. Design de Esquema {#1-schema-design}

Sempre utilize colunas `deleted_at` anuláveis:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Índices de Banco de Dados {#2-database-indexes}

Crie índices parciais para registros ativos (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Para MySQL e SQLite, use índices regulares:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Limpeza Periódica {#3-periodic-cleanup}

Exclua permanentemente (hard delete) registros antigos com soft delete para evitar o inchaço das tabelas:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Operações em Cascata {#4-cascade-operations}

Implemente soft delete em cascata para entidades relacionadas:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Restrições de Unicidade {#5-unique-constraints}

Para garantir uma única linha ativa por e-mail, remova qualquer restrição de unicidade incondicional em `email` como parte de uma migração revisada. `UNIQUE (email, deleted_at)` permite múltiplas linhas ativas porque `deleted_at` é anulável. Antes de restaurar um registro excluído, trate um possível conflito com uma linha ativa mais recente.

PostgreSQL e SQLite oferecem suporte a um índice único parcial.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Para MySQL, indexe um valor gerado que seja `NULL` apenas para linhas excluídas. Mantenha o mesmo comprimento e collation da coluna de e-mail de origem. Este exemplo pressupõe que linhas ativas tenham um e-mail não nulo.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Validação de Esquema (Opcional) {#schema-validation-optional}

O plugin de soft delete oferece suporte opcional à validação de esquema com Zod para a configuração:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
O pacote principal `@kysera/soft-delete` funciona sem o Zod instalado. Importe de `/schema` apenas se precisar de validação em tempo de execução.
:::

## Arquitetura {#architecture}

O plugin de soft delete utiliza a camada unificada `@kysera/executor`:

### Interface do Plugin {#plugin-interface}

O plugin implementa a interface padrão `Plugin` de `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Como Funciona {#how-it-works-1}

1. **Interceptação de Consultas**: O hook `interceptQuery()` adiciona `WHERE deleted_at IS NULL` às consultas SELECT e restringe o escopo de linhas das instruções UPDATE/DELETE
2. **Extensões de Repository**: O hook `extendRepository()` adiciona métodos de soft delete (softDelete, restore, etc.)
3. **Exceção com Escopo Definido**: Métodos de extensão que precisam acessar linhas com soft delete (`restore()`, `findDeleted()`, ...) usam o canal `withPluginMetadata` internamente em vez de ignorar todos os plugins
4. **Suporte Entre Padrões**: Funciona tanto com o padrão Repository quanto com o padrão DAL

A verificação de existência de `restore()` também lê por meio do cache de linhas por operação do `@kysera/core` (v0.10+): quando o plugin de auditoria envolve a mesma chamada, sua busca de valores antigos tem visibilidade idêntica e a verificação reutiliza esse SELECT em vez de emitir um segundo. O comportamento permanece inalterado quando o plugin é executado sozinho.

No PostgreSQL e no SQLite, `softDelete()` incorpora a releitura pós-atualização em uma única instrução `UPDATE ... RETURNING` (v0.10+); MySQL e MSSQL mantêm o caminho em duas instruções UPDATE + SELECT. Os resultados e erros são idênticos em todos os dialetos.

### Padrão de Sobrescrita de Métodos {#method-override-pattern}

**IMPORTANTE**: A exclusão lógica em si utiliza o padrão **Method Override** (Sobrescrita de Métodos) — um `DELETE` nunca é convertido silenciosamente:

| Operação                 | Comportamento                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------- |
| ✅ Consultas SELECT      | Filtradas automaticamente (`WHERE deleted_at IS NULL`)                                |
| ✅ Instruções UPDATE     | Restringidas com `deleted_at IS NULL` — linhas com soft delete ficam intocáveis       |
| ✅ Instruções DELETE     | Restringidas com `deleted_at IS NULL`; NÃO convertidas em soft deletes                |
| ✅ Métodos de Repository | Estendidos com `softDelete()`, `restore()`, etc.                                      |
| ✅ Hard delete           | Use o método `hardDelete()` para DELETE real                                          |

**Esse design é intencional para manter a simplicidade e a explicitude.** Os usuários devem chamar explicitamente `softDelete()` em vez de `delete()` para realizar exclusões lógicas.

### Características de Desempenho {#performance-characteristics}

- **Sobrecarga de SELECT**: Mínima (adiciona uma cláusula WHERE)
- **Operações em lote**: Consulta única para múltiplos registros
- **Suporte a índices**: Índices parciais recomendados (PostgreSQL)
- **Suporte a transações**: Conformidade total com ACID
## Veja Também {#see-also}

- [Visão Geral de Plugins](/pt-br/docs/plugins/overview)
- [Guia de Criação de Plugins](/pt-br/docs/plugins/authoring-guide)
- [Referência da API de @kysera/soft-delete](/pt-br/docs/api/soft-delete)
- [Referência da API de @kysera/executor](/pt-br/docs/api/executor)
- [Referência da API de @kysera/dal](/pt-br/docs/api/dal)
