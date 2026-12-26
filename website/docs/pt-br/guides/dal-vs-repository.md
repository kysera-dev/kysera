---
title: "Repository vs DAL"
description: "Escolhendo entre o padrão Repository e a DAL Funcional"
slug: "/pt-br/docs/guides/dal-vs-repository"
locale: "pt-br"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository vs DAL Funcional {#repository-vs-functional-dal}

O Kysera oferece duas abordagens para acesso a dados: o **padrão Repository** (`@kysera/repository`) e a **DAL Funcional** (`@kysera/dal`). Este guia ajuda você a escolher a abordagem certa para o seu projeto.

## Guia Rápido de Decisão {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## Comparação de Arquitetura {#architecture-comparison}

### Padrão Repository {#repository-pattern}

O padrão Repository fornece uma abstração de acesso a dados **orientada a objetos** sobre tabelas do banco de dados:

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

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### DAL Funcional {#functional-dal}

A DAL Funcional fornece **funções de consulta componíveis** com inferência automática de tipos:

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## Comparação de Recursos {#feature-comparison}

| Recurso                                 | Repository                     | DAL Funcional                    |
| --------------------------------------- | ------------------------------ | -------------------------------- |
| **Paradigma**                           | Orientado a Objetos            | Funcional                        |
| **Nível de Abstração**                  | Alto (métodos de Repository)   | Baixo (funções de consulta)      |
| **Inferência de Tipos**                 | Genéricos explícitos           | Automática a partir das consultas |
| **Plugins de Interceptação de Consulta**| ✅ Nativo                      | ✅ Nativo (via createExecutor)   |
| **Plugins de Extensão de Repository**   | ✅ Nativo                      | ❌ Não suportado                 |
| **Validação**                           | Integrada (Zod, Valibot, etc.) | Manual                           |
| **API de Transação**                    | `repo.transaction()`           | `withTransaction()`              |
| **Tamanho do Bundle**                   | ~12 KB                         | ~7 KB                            |
| **Curva de Aprendizado**                | Moderada                       | Íngreme                          |
| **Boilerplate**                         | Maior                          | Menor                            |
| **Tree-Shaking**                        | Médio                          | Excelente                        |
| **Testes**                              | Mock de repositories           | Mock de funções/contexto         |
| **Suporte a Plugins**                   | Completo                       | Via createExecutor               |

## Arquitetura em Detalhes {#architecture-deep-dive}

Entender como os plugins funcionam com ambos os padrões exige examinar a arquitetura interna.

### A Arquitetura do Sistema de Plugins {#the-plugin-system-architecture}

O sistema de plugins do Kysera possui dois mecanismos distintos:

1. **Interceptadores de Consulta** (`interceptQuery`) - Modificam os query builders antes da execução
2. **Extensões de Repository** (`extendRepository`) - Adicionam novos métodos aos repositories

Ambos os padrões oferecem suporte a **interceptadores de consulta** por meio do `@kysera/executor`. Apenas o Repository oferece suporte a **extensões de repository**.

### Modelo de Interceptação de Plugins {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### Como o KyseraExecutor Habilita Plugins na DAL {#how-kyseraexecutor-enables-dal-plugins}

A função `createQuery` aceita tanto o Kysely puro quanto o `KyseraExecutor`:

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` reconhece um `DbContext` existente pelo seu marcador `DB_CONTEXT_SYMBOL` e o repassa sem alterações; qualquer outro valor (Kysely puro ou `KyseraExecutor`) é encapsulado com `createContext`.

Quando você passa um `KyseraExecutor` para uma consulta DAL:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

O `KyseraExecutor` é um **Proxy** que intercepta chamadas a `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) e `mergeInto`, aplicando todos os hooks `interceptQuery` dos plugins antes de retornar o query builder.

### A Diferença Técnica {#the-technical-difference}

| Aspecto                        | Repository                                  | DAL com createExecutor             | DAL sem createExecutor             |
| ------------------------------ | ------------------------------------------- | ---------------------------------- | ---------------------------------- |
| **Construção de Consultas**    | Via métodos de repository                   | Chamadas diretas a `ctx.db.xxx()`  | Chamadas diretas a `ctx.db.xxx()`  |
| **Ponto de Interceptação**     | Proxy do KyseraExecutor                     | Proxy do KyseraExecutor            | Nenhum                             |
| **Interceptadores de Consulta**| ✅ Suportado                                | ✅ Suportado                       | ❌ Indisponível                    |
| **Extensões de Repository**    | ✅ Suportado                                | ❌ Indisponível                    | ❌ Indisponível                    |
| **Extensão de Métodos**        | `extendRepository` encapsula métodos CRUD   | N/A - nenhum método para encapsular| N/A - nenhum método para encapsular|

## Sistema de Plugins {#plugin-system}

### Arquitetura de Plugins {#plugin-architecture}

Os plugins do Kysera possuem dois mecanismos de integração:

1. **Interceptadores de Consulta** (`interceptQuery`) - Funcionam tanto com Repository quanto com DAL (via `KyseraExecutor`)
2. **Extensões de Repository** (`extendRepository`) - Funcionam apenas com o padrão Repository

### Como os Plugins Funcionam {#how-plugins-work}

Os plugins são definidos com a seguinte interface:

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Comportamento dos Plugins por Padrão {#plugin-behavior-by-pattern}

| Plugin                  | Repository                                                      | DAL com KyseraExecutor                  | DAL sem KyseraExecutor              |
| ----------------------- | --------------------------------------------------------------- | --------------------------------------- | ----------------------------------- |
| **@kysera/soft-delete** | Filtra automaticamente `deleted_at IS NULL` + métodos de extensão | Filtra automaticamente `deleted_at IS NULL` | Deve filtrar manualmente          |
| **@kysera/timestamps**  | Define automaticamente `created_at`/`updated_at`                | N/A (usa `extendRepository`)            | Deve definir manualmente            |
| **@kysera/audit**       | Registra automaticamente todas as alterações + métodos de extensão | N/A (usa `extendRepository`)         | Deve registrar manualmente          |
| **@kysera/rls**         | Filtra automaticamente por tenant, valida acesso                | Filtra automaticamente por tenant        | Contexto disponível, filtros manuais |

**Ponto-chave:** Plugins que usam apenas `interceptQuery` (como filtragem de soft-delete e filtragem de RLS) funcionam com a DAL ao usar o `KyseraExecutor`. Plugins que dependem de `extendRepository` (como o método `restoreFromAudit()` do audit ou a definição automática do timestamps) funcionam apenas com Repository.

### Exemplo: Soft Delete {#example-soft-delete}

**Repository (filtragem automática + métodos de extensão):**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**DAL com createExecutor (apenas filtragem automática):**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**DAL sem createExecutor (filtragem manual):**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## Compatibilidade com RLS (Row-Level Security) {#rls-row-level-security-compatibility}

### Repository com RLS {#repository-with-rls}

O RLS funciona perfeitamente com o Repository (filtragem automática + validação):

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL com RLS (via createExecutor) {#dal-with-rls-via-createexecutor}

A filtragem de RLS funciona automaticamente com `createExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### DAL sem createExecutor (filtragem manual) {#dal-without-createexecutor-manual-filtering}

Sem o `createExecutor`, o contexto de RLS fica disponível, mas a filtragem é manual:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### Suporte a Recursos de RLS {#rls-feature-support}

| Recurso de RLS                    | Repository | DAL com createExecutor     | DAL sem createExecutor |
| --------------------------------- | ---------- | -------------------------- | ---------------------- |
| `rlsContext.runAsync()`           | ✅ Sim     | ✅ Sim                     | ✅ Sim                 |
| `rlsContext.getContextOrNull()`   | ✅ Sim     | ✅ Sim                     | ✅ Sim                 |
| `rlsContext.asSystemAsync()`      | ✅ Sim     | ✅ Sim                     | ✅ Sim                 |
| Filtragem automática de SELECT    | ✅ Sim     | ✅ Sim                     | ❌ Não                 |
| Validação automática de mutações  | ✅ Sim     | ❌ Não (método de extensão)| ❌ Não                 |
| `repo.withoutRLS()`               | ✅ Sim     | ❌ Não (método de extensão)| ❌ Não                 |
| `repo.canAccess()`                | ✅ Sim     | ❌ Não (método de extensão)| ❌ Não                 |

## Tratamento de Transações {#transaction-handling}

Ambos os padrões oferecem suporte a transações, mas com APIs diferentes:

### Transações no Repository {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### Transações na DAL {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Combinando Ambos os Padrões (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Você pode usar ambos os padrões na mesma aplicação com o padrão **CQRS-lite** via `orm.transaction()`:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Padrão CQRS-lite"}
O método `orm.transaction()` cria um `DbContext` que funciona tanto com o padrão Repository quanto com o padrão DAL. Ambos compartilham os mesmos interceptadores de plugins, garantindo comportamento consistente. O Repository recebe adicionalmente métodos de extensão dos plugins.
:::

:::warning{title="Repositories não entram automaticamente em transações"}
Repositories criados com `orm.createRepository()` permanecem vinculados ao executor base. Chamar `userRepo.create()` diretamente dentro de `orm.transaction()` executaria **fora** da transação — a escrita não seria revertida com ela. Sempre revincule com `repo.withTransaction(trx)` dentro do callback; o repository revinculado mantém todos os plugins.
:::

## Quando Usar Cada Padrão {#when-to-use-each-pattern}

### Use Repository Quando: {#use-repository-when}

- Você precisa de **métodos de extensão de repository** (`restoreFromAudit()`, timestamps automáticos de repository)
- Você precisa de **validação automática** (Zod, Valibot, etc.) em todas as operações
- Sua equipe prefere **padrões OOP**
- Você quer uma **API consistente** em todas as tabelas
- Você está construindo uma **arquitetura em camadas tradicional**
- Você precisa tanto de interceptadores de consulta quanto de métodos de extensão dos plugins

### Use DAL com createExecutor Quando: {#use-dal-with-createexecutor-when}

- Você precisa de **plugins interceptadores de consulta** (filtragem de soft-delete, filtragem de RLS)
- Você precisa de **consultas complexas e personalizadas** além de CRUD
- Você prefere padrões de **programação funcional**
- Você quer **máxima inferência de tipos** a partir das consultas
- O **tamanho do bundle** é crítico (7 KB vs 12 KB do repository)
- Você está usando **Vertical Slice Architecture**
- Você quer consultas **colocadas** junto ao código da funcionalidade
- Você não precisa de métodos de extensão de repository

### Use DAL sem createExecutor Quando: {#use-dal-without-createexecutor-when}

- Você não precisa de nenhum plugin
- Você quer **overhead mínimo** e acesso direto ao Kysely
- Você está construindo operações CRUD simples
- A funcionalidade dos plugins pode ser implementada manualmente quando necessário

### Use Ambos Quando: {#use-both-when}

- Repository para **operações de escrita** com suporte completo a plugins (criação, atualização, exclusão)
- DAL para **operações de leitura complexas** (relatórios, análises, agregações)
- Você quer compartilhar plugins via `createExecutor` entre ambos os padrões
- Equipes diferentes têm preferências diferentes
- Está migrando de um padrão para o outro de forma incremental

## Guia de Migração {#migration-guide}

### De Repository para DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### De DAL para Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## Boas práticas {#best-practices}

### Para Repository {#for-repository}

1. **Mantenha os repositories enxutos** - apenas acesso a dados, sem lógica de negócios
2. **Use o padrão factory** para injeção de dependências
3. **Defina schemas claros** para operações de criação/atualização
4. **Não ordene plugins manualmente** - a ordem de execução vem do `priority` do plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50), e não da ordem no array

### Para DAL {#for-dal}

1. **Crie funções de consulta reutilizáveis** para operações comuns
2. **Use utilitários de composição** (`compose`, `parallel`, `chain`)
3. **Crie helpers de middleware** para preocupações transversais
4. **Use `createTransactionalQuery`** para operações que exigem transações

### Para ambos {#for-both}

1. **Escolha um padrão como principal** para evitar confusão
2. **Documente sua escolha** no README do projeto
3. **Seja consistente** dentro de cada módulo/funcionalidade
4. **Teste minuciosamente** - ambos os padrões têm abordagens de teste diferentes

## Veja também {#see-also}

- [API de Repository](/pt-br/docs/api/repository) - Referência do padrão Repository
- [API de DAL](/pt-br/docs/api/dal) - Referência da DAL funcional
- [Visão geral de plugins](/pt-br/docs/plugins/overview) - Arquitetura do sistema de plugins
- [Plugin RLS](/pt-br/docs/plugins/rls) - Row-Level Security
- [Boas práticas](/pt-br/docs/guides/best-practices) - Padrões para produção
