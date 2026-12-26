---
title: "Visão geral"
description: "Conceitos fundamentais e arquitetura do Kysera"
slug: "/pt-br/docs/core-concepts/overview"
locale: "pt-br"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Visão geral dos conceitos fundamentais {#core-concepts-overview}


O Kysera é um **toolkit de acesso a dados type-safe** construído sobre uma arquitetura em camadas que permite usar apenas o que você precisa, mantendo total segurança de tipos e prontidão para produção.

:::info{title="O que o Kysera NÃO é"}
O Kysera **não é um ORM tradicional**. Ele não possui:

- Mapeamento de entidades ou padrão Active Record
- Unit of Work ou Identity Map
- Lazy loading ou carregamento automático de relacionamentos
- Gerenciamento de estado oculto ou rastreamento de alterações (change tracking)

Em vez disso, o Kysera oferece padrões leves (Repository, DAL) e plugins sobre o query builder do Kysely.
:::

## Arquitetura em camadas {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

As camadas são níveis de adoção, não dependências de pacotes — cada uma é opcional, e os pacotes de infraestrutura ficam ao lado da pilha em vez de dentro dela (nada mais depende deles). Consulte [Arquitetura](/pt-br/docs/core-concepts/architecture) para ver o grafo real de dependências.

### Camada 0: Base Kysely {#layer-0-kysely-foundation}

Você pode usar o Kysely diretamente, sem nenhum wrapper do Kysera:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Camada 1: Utilitários principais {#layer-1-core-utilities}

O pacote principal mínimo (~8KB) fornece utilitários essenciais:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Camada 2: Camada base - Execução unificada {#layer-2-foundation-layer---unified-execution}

O pacote `@kysera/executor` é a **base** do sistema de plugins do Kysera, fornecendo um wrapper com suporte a plugins em torno do Kysely:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Principais recursos:**

- **Interceptação de queries** - Plugins podem modificar queries antes da execução
- **Zero sobrecarga** - Nenhuma penalidade de desempenho quando não há plugins interceptadores registrados
- **Type-safe** - Suporte completo a TypeScript com os tipos do Kysely preservados
- **Propagação de transações** - Plugins funcionam automaticamente em transações
- **Validação de plugins** - Detecta conflitos, dependências ausentes e dependências circulares

**Por que o `@kysera/executor` é a base:**

- **Habilita um sistema unificado de plugins** - Plugins funcionam tanto com o padrão Repository quanto com o padrão DAL
- **Interceptação de queries** - Filtragem automática (soft-delete, RLS) sem alterações no código
- **Dependências mínimas** - Pacote focado do qual tanto `@kysera/dal` quanto `@kysera/repository` dependem
- **Propagação de transações** - Plugins funcionam automaticamente em transações aninhadas

### Camada 1.5: Infraestrutura (opcional) {#layer-15-infrastructure-opt-in}

Adicione utilitários de produção a partir de pacotes separados:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Camada 3: Acesso a dados {#layer-3-data-access}

Escolha o seu estilo de acesso a dados:

**Padrão Repository** - CRUD estruturado com validação e **suporte completo a plugins**:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**DAL funcional** - Queries com inferência de tipos e **suporte a interceptadores de queries** via `KyseraExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Escolhendo entre Repository e DAL"}
Ambos os padrões agora oferecem suporte a plugins interceptadores de queries por meio do `@kysera/executor`:

- **Repository**: Interceptadores de queries + métodos de extensão (por exemplo, `repo.softDelete()`)
- **DAL com KyseraExecutor**: Apenas interceptadores de queries (filtragem automática)
- **DAL sem KyseraExecutor**: Sem suporte a plugins (tudo manual)

Use **Repository** quando precisar de métodos de extensão e validação.
Use **DAL com KyseraExecutor** quando precisar de filtragem por plugins sem a sobrecarga de um repositório.
Consulte o [Guia Repository vs DAL](/pt-br/docs/guides/dal-vs-repository) para uma comparação detalhada.
:::

### Camada 4: Plugins {#layer-4-plugins}

Estenda a funcionalidade do repositório com plugins:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Conceitos fundamentais {#key-concepts}

### Camada de execução unificada {#unified-execution-layer}

O pacote `@kysera/executor` fornece o `KyseraExecutor`, um wrapper com suporte a plugins em torno do Kysely:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Isso permite:

1. **Interceptação por plugins** - Modificar queries antes da execução
2. **Propagação de transações** - Plugins funcionam automaticamente em transações
3. **Sistema unificado de plugins** - Os mesmos plugins funcionam com os padrões Repository e DAL

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Tipos de plugin:**

- **Interceptadores de queries** (`interceptQuery`) - Funcionam tanto com Repository quanto com DAL
- **Extensões de Repository** (`extendRepository`) - Funcionam apenas com Repository

### Padrão Executor (legado) {#executor-pattern-legacy}

O tipo `Executor` permite que factories funcionem tanto com Kysely quanto com Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Esse padrão agora é aprimorado pelo `KyseraExecutor`, que o estende com suporte a plugins:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Validação inteligente {#smart-validation}

O Kysera utiliza uma estratégia de validação inteligente para obter desempenho ideal:

- **Validação de entrada**: Sempre habilitada (valida os dados do usuário)
- **Validação de saída**: Configurável (desenvolvimento vs produção)

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })
const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Mapeamento de tipos {#type-mapping}

O Kysera mantém total segurança de tipos por meio de um sistema de tipos em três camadas:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Próximos passos {#whats-next}

- [Arquitetura](/pt-br/docs/core-concepts/architecture) - Análise aprofundada da arquitetura
- [Padrão Repository](/pt-br/docs/core-concepts/repository-pattern) - Saiba mais sobre repositórios
- [Repository vs DAL](/pt-br/docs/guides/dal-vs-repository) - Escolha o padrão de acesso a dados ideal
- [Transações](/pt-br/docs/core-concepts/transactions) - Tratamento de transações
- [Validação](/pt-br/docs/core-concepts/validation) - Estratégias de validação
- [Tratamento de erros](/pt-br/docs/core-concepts/error-handling) - Tipos e análise de erros
