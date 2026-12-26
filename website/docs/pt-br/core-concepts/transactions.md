---
title: "Transações"
description: "Gerenciamento abrangente de transações no Kysera"
slug: "/pt-br/docs/core-concepts/transactions"
locale: "pt-br"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transações {#transactions}

O Kysera oferece **três padrões de transação** para diferentes casos de uso, construídos sobre a camada fundamental **@kysera/executor**. Isso garante que os plugins funcionem automaticamente em transações por meio da propagação consistente de plugins.

## Visão geral dos padrões de transação {#transaction-patterns-overview}

| Padrão | Pacote | Melhor para | Savepoints | Plugins |
|--------|--------|-------------|-----------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Consultas funcionais, transações aninhadas | ✅ Sim | ✅ Sim |
| **Repository ORM `transaction()`** | `@kysera/repository` | Múltiplos repositórios, fluxos complexos | ✅ Sim (via DAL) | ✅ Sim |
| **Base Repository `transaction()`** | `@kysera/repository` | Operações em um único repositório | ✅ Sim (via DAL) | ✅ Sim (via DAL) |

:::tip{title="Recomendação"}
Use o **Padrão 1** (`withTransaction` da DAL) ou o **Padrão 2** (`transaction()` do ORM) para a maioria dos casos de uso. Eles oferecem suporte a savepoints, propagação de plugins e melhor composabilidade.
:::

## Padrão 1: `withTransaction` da DAL (Recomendado) {#pattern-1-dal-withtransaction-recommended}

**API principal de transação com suporte a savepoints e propagação de plugins.**

### Quando usar {#use-when}

- Trabalhar com consultas funcionais da DAL
- Precisar de transações aninhadas (savepoints automáticos)
- Precisar de filtros de plugins em transações
- Precisar de máxima flexibilidade e controle

### Recursos {#features}

✅ Gerenciamento automático de savepoints para chamadas aninhadas
✅ Interceptação de plugins preservada
✅ Funciona com `KyseraExecutor`
✅ Controle de nível de isolamento
✅ Rollback de erros com propagação opcional

### Exemplo básico {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Transações aninhadas com savepoints {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### Com nível de isolamento {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Níveis de isolamento disponíveis:**
- `read uncommitted`
- `read committed` (padrão na maioria dos bancos de dados)
- `repeatable read`
- `serializable`

## Padrão 2: `transaction()` do ORM de Repository (Recomendado para o padrão Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**API de transação de alto nível para trabalhar com múltiplos repositórios.**

### Quando usar {#use-when-1}

- Usar o padrão Repository (`createORM`)
- Precisar coordenar múltiplos repositórios
- Querer uma API de repositório limpa (sem passar o executor)
- Precisar de plugins com repositórios

### Recursos {#features-1}

✅ Usa `withTransaction` internamente (savepoints + plugins)
✅ API limpa — sem necessidade de passar executor
✅ Funciona com repositórios estendidos por plugins
✅ Propagação de contexto com segurança de tipos

### Exemplo {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Repositórios não entram automaticamente em transações"}
Repositórios criados com `orm.createRepository()` permanecem vinculados ao executor base. Chamar `userRepo.create()` diretamente dentro de `orm.transaction()` executaria **fora** da transação — a escrita não sofreria rollback com ela. Sempre revincule com `repo.withTransaction(trx)` dentro do callback; o repositório revinculado mantém todos os plugins.
:::

### Padrão CQRS-lite {#cqrs-lite-pattern}

Combine Repository (escritas) com DAL (leituras complexas) na mesma transação:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Padrão 3: `transaction()` do Base Repository (Casos simples de repositório único) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**API de transação conveniente para operações em um único repositório. Delega internamente para o `withTransaction` da DAL.**

### Quando usar {#use-when-2}

- Operações em um único repositório
- Precisar de uma API simples e limpa
- Querer suporte automático a savepoints e plugins

### Recursos {#features-2}

✅ Suporte a savepoints (via delegação para a DAL)
✅ Propagação de plugins (via delegação para a DAL)
✅ Interface de callback simples

:::info{title="Detalhe de implementação"}
A partir da v0.7.3, `BaseRepository.transaction()` delega internamente para `withTransaction()` de `@kysera/dal`, oferecendo suporte completo a savepoints e plugins. O callback recebe um `Transaction<DB>` bruto para compatibilidade com versões anteriores.
:::

### Exemplo {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Quando usar o Padrão 1 ou 2 em vez deste {#when-to-use-pattern-12-instead}

Use o Padrão 1 (DAL) ou o Padrão 2 (ORM) quando precisar:

- Coordenar múltiplos repositórios em uma mesma transação
- Acessar o `DbContext` completo com metadados
- Ter controle explícito sobre os níveis de isolamento

## O padrão Executor {#the-executor-pattern}

A chave para o suporte a transações do Kysera é o tipo `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Isso permite que fábricas de repositórios funcionem tanto com instâncias normais de banco de dados quanto com transações:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Métodos de transação em repositórios {#repository-transaction-methods}

### Método 1: Pacotes de repositórios {#method-1-repository-bundles}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Método 2: Padrão ContextAwareRepository {#method-2-contextawarerepository-pattern}

A abordagem mais limpa usando a classe abstrata `ContextAwareRepository`:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Benefícios:**
- Sem parâmetro `executor` em cada método
- Segurança de tipos: `withExecutor()` retorna o mesmo tipo
- Propriedades personalizadas preservadas

## Transações aninhadas e savepoints {#nested-transactions-and-savepoints}

### Savepoints automáticos (Padrões 1 e 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### O Padrão 3 também oferece suporte a savepoints {#pattern-3-also-supports-savepoints}

`transaction` delega para o `withTransaction` da DAL. Vincule o repositório à transação externa antes de aninhar. Chamar `transaction` novamente no repositório original abre uma transação independente. Se uma chamada aninhada falhar, a exceção é propagada. Capture um erro recuperável dentro do callback externo somente após o rollback do savepoint ter sucesso.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Validação de savepoints {#savepoint-validation}

- Os nomes de savepoint são gerados como `kysera_sp_<N>`, onde `N` vem de um contador monotônico global do processo em `@kysera/dal` — único entre níveis de aninhamento por construção
- `@kysera/dal` valida se o contador é um inteiro positivo antes de construir o nome do savepoint e lança um erro descritivo caso contrário
- Erros de rollback são registrados com contexto completo para depuração

### Sintaxe de savepoint específica por dialeto {#dialect-specific-savepoint-syntax}

Apenas o MSSQL usa uma sintaxe diferente — PostgreSQL, MySQL e SQLite recebem instruções idênticas:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

O Kysera lida com essas diferenças automaticamente com base no dialeto.

## Comportamento de plugins em transações {#plugin-behavior-in-transactions}

### Com `withTransaction` ou `transaction()` do ORM {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Com `transaction()` do Base Repository {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Válvula de escape em transações {#transaction-escape-hatch}

Às vezes você precisa ignorar a interceptação de plugins em uma transação:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**Quando usar `getRawDb()`:**
- Operações administrativas que precisam ver todos os dados (incluindo registros com soft-delete)
- Depuração e scripts de migração de dados
- Consultas de auditoria que precisam de visibilidade completa dos dados

## Boas práticas para transações {#transaction-best-practices}

### 1. Mantenha as transações curtas {#1-keep-transactions-short}

Minimize a duração das transações para evitar contenção de bloqueios:

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. Não misture executors {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Trate rollbacks explicitamente {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. Use níveis de isolamento de forma adequada {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Trate erros aninhados explicitamente {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Evite misturar padrões {#6-avoid-mixing-patterns}

Escolha um padrão por escopo de transação:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Gerenciamento de contexto de transação {#transaction-context-management}

Ao usar os padrões DAL ou ORM, o contexto da transação (`DbContext`) transporta o executor do banco de dados e o estado da transação:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Isso permite:
- Passar o estado da transação por meio de consultas funcionais da DAL
- Manter a interceptação de plugins entre chamadas aninhadas

A estrutura é fixa e somente leitura (`readonly`) — `DbContext` não transporta metadados personalizados. Para opções de plugin por consulta, use `withPluginMetadata()` de `@kysera/executor`; para contexto de usuário/locatário (tenant), use o contexto RLS (`rlsContext` de `@kysera/rls`).

## Tratamento de erros e rollbacks {#error-handling-and-rollbacks}

### Rollback automático {#automatic-rollback}

Todos os padrões de transação executam rollback automaticamente em caso de erros:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Rollback parcial com savepoints {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Considerações específicas por dialeto {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Suporte completo a todos os níveis de isolamento
- Excelente suporte a savepoints
- O isolamento `SERIALIZABLE` usa SSI (Serializable Snapshot Isolation)
- Lida bem com alta concorrência

### MySQL {#mysql}

- Motor InnoDB obrigatório para transações
- `READ UNCOMMITTED` e `SERIALIZABLE` se comportam de forma diferente do PostgreSQL
- Savepoints suportados no InnoDB
- O motor MyISAM NÃO oferece suporte a transações

### SQLite {#sqlite}

- Suporte limitado a níveis de isolamento (apenas `SERIALIZABLE` e `READ UNCOMMITTED`)
- Savepoints totalmente suportados
- Modelo de escritor único (leituras concorrentes, escritas exclusivas)
- Considere o modo WAL para melhor concorrência

### MSSQL (SQL Server) {#mssql-sql-server}

- Suporte completo a transações com todos os níveis de isolamento
- Usa `SAVE TRANSACTION` em vez de `SAVEPOINT`
- Suporta isolamento por snapshot (semelhante ao MVCC do PostgreSQL)
- Excelente suporte para transações aninhadas complexas

## Testando com transações {#testing-with-transactions}

Use rollback de transações para testes rápidos e isolados:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Quando usar cada padrão {#when-to-use-each-pattern}

### Use `withTransaction` da DAL se: {#use-dal-withtransaction-if}

✅ Trabalha principalmente com consultas funcionais
✅ Precisa de controle de transações aninhadas
✅ Precisa de máxima flexibilidade
✅ Está construindo fluxos de transação personalizados

### Use `transaction()` do ORM se: {#use-orm-transaction-if}

✅ Usa extensivamente o padrão Repository
✅ Coordena múltiplos repositórios
✅ Quer uma API limpa e de alto nível
✅ Precisa de plugins com repositórios

### Use `transaction()` do Base Repository se: {#use-base-repository-transaction-if}

✅ Opera em um único repositório com operação simples
✅ Quer propagação automática de plugins (delega para a DAL internamente)
✅ Quer suporte a savepoints (via delegação para a DAL)
✅ Executa trabalho isolado e autocontido

## Guia de migração {#migration-guide}

### Do padrão Base Repository para o padrão DAL {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Essa alteração adiciona:
- ✅ Suporte a savepoints para chamadas aninhadas
- ✅ Propagação de plugins
- ✅ Consistência com os padrões DAL/ORM

### Considerações sobre alterações incompatíveis {#breaking-change-considerations}

A mudança de assinatura de `Transaction<DB>` para `DbContext<DB>` é mínima:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Adicione o prefixo `ctx.db.` às referências da transação — é só isso!

## Recursos adicionais {#additional-resources}

Para exemplos detalhados de implementação, consulte:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Aninhadas: `packages/testing/test/transaction.test.ts`

Para problemas ou discussões, visite o [repositório do Kysera no GitHub](https://github.com/kysera-dev/kysera).
