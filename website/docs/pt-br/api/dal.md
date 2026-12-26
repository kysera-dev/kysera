---
title: "@kysera/dal"
description: "Referência da API da camada funcional de acesso a dados"
slug: "/pt-br/docs/api/dal"
locale: "pt-br"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Camada Funcional de Acesso a Dados para Kysera - Funções de consulta, passagem de contexto, suporte a plugins e utilitários de composição.

## Instalação {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Visão Geral {#overview}

**Dependências:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal` oferece uma abordagem funcional para acesso a banco de dados como alternativa aos padrões tradicionais de repositório. Em vez de classes e métodos, você escreve **funções de consulta** que são componíveis, com tipagem segura e fáceis de testar.

:::info
Passe um executor do Kysera para compartilhar interceptadores de consulta, como filtros de soft-delete e políticas de RLS. A injeção de timestamps e o registro de auditoria são extensões de repositório. Escritas diretas via DAL exigem tratamento próprio para esses recursos.
:::

## Principais Recursos {#key-features}

- **Funções de Consulta** - Funções puras em vez de métodos de repositório
- **Inferência de Tipos** - Tipos de retorno inferidos automaticamente a partir das consultas
- **Passagem de Contexto** - Contexto explícito de banco de dados (sem contêineres de injeção de dependência)
- **Suporte a Plugins** - Interceptação automática por plugins via integração com `@kysera/executor`
- **Suporte a Transações** - Tratamento de transações de primeira classe com propagação automática de plugins
- **Utilitários de Composição** - Combine consultas com `compose`, `chain`, `parallel`, `conditional`, `mapResult`
- **Dependências Enxutas** - Dependências em tempo de execução apenas de `@kysera/core` e `@kysera/executor` (peer: Kysely)
- **Totalmente Tipado** - Suporte completo a TypeScript com modo estrito habilitado

## Início Rápido {#quick-start}

### Uso Básico (sem plugins) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### Com Plugins (via KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Conceitos Fundamentais {#core-concepts}

### Funções de Consulta {#query-functions}

As funções de consulta são os blocos de construção da DAL Funcional. Elas recebem um contexto de banco de dados e argumentos, retornando uma Promise com o resultado:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Inferência de tipo de retorno:** O TypeScript infere automaticamente o tipo de retorno a partir da sua consulta:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Contexto de Banco de Dados {#database-context}

O `DbContext` envolve uma instância do Kysely, uma Transaction ou um KyseraExecutor, fornecendo metadados sobre o contexto de execução:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Transações {#transactions}

`withTransaction()` mantém a cadeia de executores ativa, os metadados de plugins e o schema. Um interceptador desabilitado permanece desabilitado. Passe o contexto do callback para cada consulta que pertence à transação. Ao combinar com um repositório, use [revinculação de transações](/pt-br/docs/core-concepts/transactions).

Execute múltiplas consultas atomicamente dentro de uma transação:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Propagação de plugins em transações:** Ao usar `KyseraExecutor`, os plugins são propagados automaticamente para os contextos de transação:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Utilitários de Composição {#composition-utilities}

### compose {#compose}

Compõe duas consultas sequencialmente:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Encadeia múltiplas transformações:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Executa múltiplas consultas em paralelo:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Executa condicionalmente:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Transforma resultados em array:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Referência da API {#api-reference}

### Gerenciamento de Contexto {#context-management}

#### createContext {#createcontext}

Cria um contexto de banco de dados a partir de qualquer instância de banco de dados.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Parâmetros:**

- `db` - Instância de banco de dados (Kysely, Transaction, KyseraExecutor ou KyseraTransaction)
- `options` - Objeto de configuração opcional ou booleano (booleano para compatibilidade retroativa com `isTransaction`)

**Retorno:** `DbContext<DB>` com as seguintes propriedades:

- `db` - A instância de banco de dados (envolvida com o schema, se especificado)
- `isTransaction` - Booleano indicando se o contexto está dentro de uma transação
- `schema` - O schema do PostgreSQL (se especificado)

**Observações:**

- Suporta instâncias puras do Kysely e KyseraExecutor com suporte a plugins
- Ao usar KyseraExecutor, os plugins são preservados automaticamente no contexto
- O estado da transação é detectado pela propriedade `isTransaction` na instância do banco de dados
- O contexto é imutável - quaisquer modificações retornam um novo contexto
- Quando `schema` é especificado, a instância db é envolvida com `.withSchema(schema)`

**Integração com @kysera/executor:**

Quando você passa um `KyseraExecutor` para `createContext()`, os interceptadores de plugin do executor ficam automaticamente disponíveis para todas as consultas que utilizam o contexto. Isso permite que consultas da DAL se beneficiem da filtragem automática (soft-delete, RLS) sem nenhuma configuração adicional.

**Exemplo:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Função de conveniência para criar um contexto com escopo de schema.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Parâmetros:**

- `db` - Instância de banco de dados ou executor (não transações - use `createContext` para essas)
- `schema` - Nome do schema PostgreSQL para delimitar o escopo de todas as consultas

**Retorno:** `DbContext<DB>` com o schema aplicado

**Observações:**

- API mais simples que `createContext` quando apenas o schema é necessário
- Não aceita `Transaction<DB>` ou `KyseraTransaction<DB>` (apenas no nível superior)
- Chama internamente `createContext(db, { schema })`

**Casos de Uso:**

1. **Aplicações multi-tenant (padrão schema-per-tenant):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Separação de domínios:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Executa uma função com um contexto de banco de dados.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Cria um contexto sem transação. Suporta instâncias do Kysely e do KyseraExecutor.

**Exemplo:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Verifica se o contexto está dentro de uma transação.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Exemplo:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Normaliza qualquer entrada aceita para um `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Retorna a entrada como está caso ela já seja um `DbContext` (detectado via `isDbContext()`); caso contrário, envolve-a com `createContext()`. Esse é o mesmo normalizador que os utilitários de composição integrados (`compose`, `chain`, `parallel`, ...) usam internamente — recorra a ele ao escrever seus próprios combinadores para que eles aceitem um contexto ou uma instância pura de banco de dados de forma intercambiável:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Criação de Consultas {#query-creation}

#### createQuery {#createquery}

Cria uma função de consulta tipada.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

As funções de consulta são os blocos de construção fundamentais da DAL Funcional. Elas recebem um contexto de banco de dados e argumentos e retornam uma Promise. O tipo do resultado é inferido automaticamente a partir da consulta. Suporta instâncias puras do Kysely e KyseraExecutor com suporte a plugins.

**Exemplo:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Cria uma função de consulta que exige uma transação.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Lança um erro se chamada fora de um contexto de transação.

**Exemplo:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Executa uma função dentro de uma transação.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Parâmetros:**

- `db` - Instância de banco de dados (Kysely ou KyseraExecutor) ou um `DbContext` existente (passe o contexto para preservar seu schema e habilitar o aninhamento de savepoints)
- `fn` - Função a ser executada dentro do contexto da transação
- `options` - Opções de transação opcionais (nível de isolamento, logger, tratamento de erro de rollback - veja abaixo)

**Retorno:** `Promise<T>` - Resultado da função

**Observações:**

- Se o banco de dados for um `KyseraExecutor`, os plugins são propagados automaticamente para o contexto da transação usando `wrapTransaction()`
- Para instâncias simples do Kysely, cria uma transação padrão do Kysely sem plugins
- A função recebe um `DbContext<DB>` com `isTransaction: true`
- Segue a semântica de transação do Kysely (auto-commit em caso de sucesso, auto-rollback em caso de erro)
- Passar um `DbContext` existente (por exemplo, de `createSchemaContext`) preserva seu schema no contexto da transação

**Transações Aninhadas (Savepoints):**

`withTransaction()` oferece suporte a aninhamento. Quando chamada dentro de uma transação existente, ela não abre uma nova transação de nível superior — em vez disso, cria automaticamente um savepoint (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` no MSSQL). Em caso de sucesso, o savepoint é liberado; se a função aninhada lançar uma exceção, apenas o savepoint sofre rollback e a transação externa permanece intacta:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

**Não** chame `ctx.db.transaction().execute()` dentro de uma transação para obter um savepoint — isso tenta abrir uma transação aninhada de nível superior, o que o Kysely 0.29 rejeita. Em vez disso, use chamadas `withTransaction()` aninhadas.

**Opções de Transação:**

O parâmetro `options` permite especificar o nível de isolamento:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Observação:** A opção `isolationLevel` é passada ao Kysely, mas pode não ser suportada por todos os drivers de banco de dados. Consulte a documentação do seu banco de dados e driver para verificar o suporte a níveis de isolamento.

**Exemplo:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Com KyseraExecutor (plugins propagados):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Utilitários de Composição {#composition-utilities-1}

#### compose {#compose-1}

Compõe duas funções de consulta sequencialmente. O resultado da primeira consulta é passado para a segunda.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Exemplo:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Encadeia múltiplas operações sobre o resultado de uma consulta.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

Precisa de mais de 7 transformações? Encadeie a consulta encadeada: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Exemplo:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Executa múltiplas consultas em paralelo. Todas as consultas recebem os mesmos argumentos e são executadas simultaneamente.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Exemplo:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Executa uma consulta condicionalmente.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Exemplo:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Mapeia sobre os resultados de uma consulta.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Exemplo:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Tipos TypeScript {#typescript-types}

### DbContext {#dbcontext}

Contexto de banco de dados para funções de consulta. Suporta tanto instâncias puras do Kysely quanto KyseraExecutor com suporte a plugins.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Sempre crie contextos via API"}
`DbContext` inclui a propriedade marcadora `[DB_CONTEXT_SYMBOL]: true`. Objetos literais criados manualmente como `{ db, isTransaction: false }` não possuem esse marcador e falham em `isDbContext()` — as funções da DAL os tratarão como instâncias puras de banco de dados (perdendo a preservação de schema, entre outras coisas). Sempre crie contextos usando `createContext()`, `createSchemaContext()` ou `toContext()`.
:::

**Propriedade Schema:**

Quando `schema` está definido, todas as consultas executadas através de `ctx.db` usam o schema PostgreSQL especificado em vez do padrão (normalmente 'public'). O schema é aplicado através do método `.withSchema()` do Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Assinatura de função de consulta. Uma função de consulta aceita o contexto de banco de dados ou qualquer instância de banco de dados e argumentos, retornando uma Promise com o resultado.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Opções para execução de transações.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Observação:** A opção `isolationLevel` aplica-se apenas a transações de nível superior — ela é definida via `transactionBuilder.setIsolationLevel()` do Kysely antes de a transação iniciar. Ela é ignorada em chamadas aninhadas (savepoint), e o suporte varia conforme o driver; consulte a documentação do seu banco de dados e driver para verificar o suporte a níveis de isolamento.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Opções estendidas de transação com suporte a logger e tratamento de erros de rollback.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Exemplos:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Erro lançado quando uma consulta transacional é executada fora de um contexto de transação.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Estende `DatabaseError` de `@kysera/core` para manter uma hierarquia de erros consistente — carrega `code: 'DB_TRANSACTION_FAILED'` e suporta `.toJSON()`.

**Mensagem padrão:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Quando é lançado:** Por consultas criadas com `createTransactionalQuery()` quando chamadas fora de uma transação.

**Exemplo:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Utilitários de Inferência de Tipos {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Tipo de resultado para execução paralela de consultas.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Observação:** O tipo possui 3 parâmetros de tipo: `DB` (schema do banco de dados), `TArgs` (argumentos da consulta) e `T` (objeto de consultas).

### Símbolos e Utilitários Avançados {#advanced-symbols-and-utilities}

Para casos de uso avançados (testes, detecção personalizada de contexto, depuração), a DAL exporta símbolos internos:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Símbolos Exportados:**

- **`DB_CONTEXT_SYMBOL`** - Símbolo usado para identificar objetos `DbContext`. Verifique se um objeto é um contexto: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Marcador simbólico definido em instâncias de banco de dados durante `withTransaction()`. Usado para detecção de transações aninhadas.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Símbolo que espelha o último ID de savepoint emitido para uma instância de banco de dados. O contador em si é global ao processo e monotônico — os nomes de savepoint (`kysera_sp_N`) são únicos em todo o processo, não numerados de `1..n` por transação. Isso garante nomes sem colisões mesmo quando instâncias derivadas (`withSchema()`, reencapsulamentos do executor) estão envolvidas.

**Type Guard:**

- **`isDbContext<DB>(obj)`** - Type guard que retorna `true` se `obj` for um objeto `DbContext` válido

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Símbolos Internos"}
Estes símbolos são exportados para casos de uso avançados, mas são considerados API interna. Use-os apenas quando necessário (por exemplo, testes, depuração, gerenciamento personalizado de contexto). Os valores dos símbolos podem mudar entre versões.
:::

### Tipos Reexportados do Executor {#re-exported-executor-types}

Por conveniência, `@kysera/dal` reexporta tipos de `@kysera/executor`:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Tipos Reexportados:**

- **`Plugin`** - Interface de plugin para criar plugins personalizados
- **`KyseraExecutor<DB>`** - Tipo wrapper do Kysely com suporte a plugins
- **`KyseraTransaction<DB>`** - Tipo wrapper de Transaction com suporte a plugins
- **`AnyKyseraExecutor<DB>`** - União de KyseraExecutor ou KyseraTransaction
- **`QueryBuilderContext`** - Contexto passado para hooks `interceptQuery`
- **`ExecutorConfig`** - Configuração para criação de executor
- **`KyseraExecutorMarker<DB>`** - Interface marcadora para identificar executores
- **`PluginValidationDetails`** - Detalhes para erros de validação de plugins
- **`PluginValidationErrorType`** - Tipo de erro de validação de plugin

**Classes Reexportadas:**

- **`PluginValidationError`** - Erro lançado quando a validação de plugin falha

:::note{title="Funções do Executor Não Reexportadas"}
Funções como `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` e `wrapTransaction()` **não** são reexportadas por `@kysera/dal`. Importe-as diretamente de `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Funções Relacionadas a Schema (nativas da DAL):**

- **`createSchemaContext()`** - Cria um contexto com escopo de schema (veja acima)
- **`CreateContextOptions`** - Interface de opções com a propriedade `schema`

Consulte a [documentação do @kysera/executor](/pt-br/docs/api/executor) para detalhes completos sobre os tipos e funções do executor.

### Preservação de Schema em Transações {#schema-preservation-in-transactions}

Ao usar `withTransaction()` com um contexto com schema habilitado, passe o **próprio contexto** (não `ctx.db`) e o schema será preservado automaticamente:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Como funciona:**

1. `withTransaction()` verifica seu primeiro argumento com `isDbContext()` — apenas um `DbContext` real (portando o marcador `DB_CONTEXT_SYMBOL`) expõe o `schema` do contexto pai
2. A transação é encapsulada com `.withSchema()` usando o schema do contexto pai
3. O contexto resultante tem tanto `isTransaction: true` quanto `schema` definidos
4. Savepoints aninhados também preservam o schema

:::caution{title="Passe o contexto, não ctx.db"}
Se você passar `ctx.db` (ou um executor puro) em vez do contexto, `isDbContext()` retorna `false` e `txCtx.schema` será `undefined` — a garantia `txCtx.schema === 'tenant_123'` só é válida quando o próprio `DbContext` é passado para `withTransaction()`.
:::

## Integração de Plugins {#plugin-integration}

:::tip{title="Integração com KyseraExecutor"}
**A DAL integra-se perfeitamente ao `@kysera/executor` para suporte a plugins!** Quando você passa um `KyseraExecutor` para consultas da DAL, plugins interceptadores de consulta como `@kysera/soft-delete` e `@kysera/rls` são aplicados automaticamente.
:::

### Como Funciona o Suporte a Plugins {#how-plugin-support-works}

A DAL integra-se ao `@kysera/executor` para habilitar o suporte a plugins. A integração funciona por meio dos dois mecanismos do sistema de plugins:

1. **`interceptQuery`** - Modifica construtores de consulta (adiciona cláusulas WHERE, filtros, políticas) - **✅ Totalmente suportado na DAL via KyseraExecutor**
2. **`extendRepository`** - Adiciona métodos aos repositórios (softDelete, restore, etc.) - **⚠️ Apenas em Repository (não aplicável à DAL)**

### Usando Plugins com a DAL {#using-plugins-with-dal}

Para usar plugins com a DAL, crie um `KyseraExecutor` com seus plugins e passe-o para suas funções de consulta:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**O que você obtém com DAL + KyseraExecutor:**

- ✅ **Interceptadores de Consulta** (`interceptQuery`) - Filtragem automática e políticas de RLS (o registro de auditoria é baseado em `extendRepository` e não é aplicado no caminho da DAL — veja a matriz abaixo)
- ✅ **Propagação de Plugins em Transações** - Os plugins funcionam automaticamente em `withTransaction()`
- ✅ **Segurança de Tipos** - Suporte completo ao TypeScript com o schema do banco de dados preservado
- ⚠️ **Sem Extensões de Repositório** (`extendRepository`) - Métodos de conveniência como `repo.softDelete()` não estão disponíveis

A DAL obtém filtragem e políticas automáticas, mas não os métodos de conveniência. Isso é ideal para operações com muita leitura e consultas complexas nas quais você deseja o comportamento dos plugins sem o boilerplate de repositórios.

### Matriz de Compatibilidade de Plugins {#plugin-compatibility-matrix}

| Plugin                | Repository                       | DAL com KyseraExecutor        | DAL sem KyseraExecutor                |
| --------------------- | -------------------------------- | ----------------------------- | ------------------------------------- |
| `@kysera/soft-delete` | Filtragem automática + métodos   | Filtragem automática ✅       | Filtragem manual necessária           |
| `@kysera/timestamps`  | Timestamps automáticos           | N/A (usa extendRepository)    | Timestamps manuais necessários        |
| `@kysera/audit`       | Registro automático + métodos    | N/A (usa extendRepository)    | Registro manual necessário            |
| `@kysera/rls`         | Filtragem automática + validação | Filtragem automática ✅       | Contexto disponível, filtragem manual |

### Exemplos de Plugins {#plugin-examples}

#### Uso Básico de Plugins {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Transações com Propagação de Plugins {#transactions-with-plugin-propagation}

Ao usar `withTransaction()` com um `KyseraExecutor`, os plugins são propagados automaticamente para o contexto da transação:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Como o contexto da transação é preservado**

O construtor da transação de nível superior é criado a partir do banco de dados ou contexto fornecido. Um executor Kysera passa seus interceptadores ativos e metadados para a transação. A DAL marca-o como transacional, retém o schema do contexto pai e o passa para o callback. Reconstruir a cadeia a partir da lista completa de plugins configurados reabilitaria interceptadores desativados. Uma instância pura do Kysely não possui uma cadeia Kysera para herdar.

### Padrões de Integração Manual (Sem KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Se você não usa `KyseraExecutor`, ainda pode implementar manualmente um comportamento semelhante ao dos plugins:

#### Soft Delete na DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Timestamps na DAL {#timestamps-in-dal}

Use `formatTimestampForDb` de `@kysera/core` para strings de timestamp compatíveis com cada dialeto (MySQL/MSSQL rejeitam o separador `T` e o sufixo `Z` do formato ISO 8601):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### Contexto RLS na DAL {#rls-context-in-dal}

O contexto RLS (`rlsContext`) pode ser acessado na DAL, mas você deve aplicar os filtros manualmente:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Criando Middleware Reutilizável {#creating-reusable-middleware}

Para um comportamento consistente semelhante ao de plugins em todas as consultas da DAL:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Quando Usar DAL vs Repository {#when-to-use-dal-vs-repository}

| Cenário                                                      | Repository   | DAL com KyseraExecutor | DAL sem KyseraExecutor |
| ------------------------------------------------------------ | ------------ | ---------------------- | ---------------------- |
| Operações CRUD com validação                                 | ✅ Melhor    | ⚠️ Validação manual    | ⚠️ Validação manual    |
| Consultas customizadas complexas                             | ⚠️ Limitado  | ✅ Excelente           | ✅ Excelente           |
| Transações entre múltiplas tabelas                           | ⚠️ Verboso   | ✅ Melhor              | ✅ Melhor              |
| Vertical Slice Architecture                                  | ⚠️ Não ideal | ✅ Ideal               | ✅ Ideal               |
| Inferência máxima de tipos                                   | ⚠️ Média     | ✅ Excelente           | ✅ Excelente           |
| Tree-shaking                                                 | ⚠️ Médio     | ✅ Excelente           | ✅ Excelente           |
| Plugins interceptores de query (soft-delete, RLS)            | ✅ Nativo    | ✅ Nativo              | ❌ Manual              |
| Plugins de extensão de repositório (auditoria, timestamps)   | ✅ Nativo    | ❌ Não suportado       | ❌ Não suportado       |
| Multi-tenant com RLS                                         | ✅ Nativo    | ✅ Nativo              | ⚠️ Filtragem manual    |
| Tamanho do bundle                                            | ~12 KB       | ~7 KB                  | ~7 KB                  |

## Combinando DAL e Repository (Padrão CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

Você pode usar ambos os padrões na mesma aplicação para propósitos diferentes. Isso é chamado de **padrão CQRS-lite**: Repository para escritas (Commands) e DAL para leituras (Queries).

### Abordagem 1: KyseraExecutor Compartilhado (Recomendada) {#approach-1-shared-kyseraexecutor-recommended}

Use um único `KyseraExecutor` tanto para consultas DAL quanto para os padrões de Repository. Isso garante um comportamento consistente dos plugins:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Abordagem 2: Contexto de Transação do createORM (Mais Simples) {#approach-2-createorm-transaction-context-simpler}

Use o contexto de transação do gerenciador de repositórios diretamente tanto para consultas Repository quanto DAL. O contexto de transação é um `DbContext`, que as consultas DAL aceitam:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Contexto de Plugins Compartilhado"}
Ambas as abordagens garantem comportamento consistente dos plugins entre Repository e DAL:

- **Interceptores de query** (`interceptQuery`) são compartilhados - ambos os padrões recebem filtragem e políticas automáticas
- **Extensões de repositório** (`extendRepository`) são exclusivas do Repository - métodos como `softDelete()` e `restore()`
- **Contexto de transação** - Os plugins se propagam automaticamente para consultas transacionais em ambos os padrões
  :::

**Benefícios do padrão CQRS-lite:**

- ✅ **Repository para escritas** - Validação, métodos de extensão (softDelete, restore, auditoria)
- ✅ **DAL para leituras complexas** - Joins entre múltiplas tabelas, agregações, consultas customizadas
- ✅ **Filtragem de soft-delete compartilhada** - Comportamento consistente entre ambos os padrões
- ✅ **Políticas de RLS compartilhadas** - Mesmas regras de segurança para leituras e escritas
- ✅ **Transações consistentes** - Ambos os padrões funcionam perfeitamente na mesma transação
- ✅ **Composição type-safe** - Suporte completo ao TypeScript em todos os padrões

## Exemplo Completo {#complete-example}

Passe uma instância existente do Kysely para `createDashboard` uma única vez na inicialização. Para cada requisição, forneça os IDs numéricos do usuário e do tenant provenientes da sua camada de autenticação. Ambas as consultas usam a mesma transação e excluem registros removidos. Se o usuário não existir ou estiver fora do tenant, a segunda consulta nunca será executada. Chame `close` antes de destruir o pool do banco de dados.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## Veja Também {#see-also}

- [API do Executor](/pt-br/docs/api/executor) - Referência do sistema de plugins e do KyseraExecutor
- [Guia Repository vs DAL](/pt-br/docs/guides/dal-vs-repository) - Comparação detalhada e guia de decisão
- [API do Repository](/pt-br/docs/api/repository) - Referência do padrão Repository
- [Plugin Soft Delete](/pt-br/docs/plugins/soft-delete) - Documentação do plugin de soft delete
- [Plugin RLS](/pt-br/docs/plugins/rls) - Documentação do plugin de Row-Level Security
