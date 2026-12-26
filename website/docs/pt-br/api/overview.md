---
title: "Visão Geral da API"
description: "Visão geral da referência da API para todos os pacotes do Kysera"
slug: "/pt-br/docs/api/overview"
locale: "pt-br"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Referência da API {#api-reference}

Documentação completa da API para todos os pacotes do Kysera.

:::info{title="O que é o Kysera?"}
O Kysera é um **kit de ferramentas de acesso a dados com segurança de tipos** construído sobre o Kysely, e não um ORM tradicional. Ele fornece padrões componíveis (Repository, DAL) e plugins para recursos comuns de banco de dados, mantendo a filosofia leve do Kysely e o controle total sobre o SQL.
:::

:::tip{title="Camada de Execução Unificada"}
O Kysera agora conta com uma **Camada de Execução Unificada** alimentada pelo `@kysera/executor`. Esse pacote fundamental permite que os plugins funcionem de forma integrada com os padrões Repository e DAL por meio da interceptação de consultas. [Saiba mais sobre a arquitetura](#architecture-overview).
:::

## Visão Geral da Arquitetura {#architecture-overview}

O Kysera segue uma arquitetura em camadas com o `@kysera/executor` como base:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Conceitos-chave:**

- **@kysera/executor** encapsula instâncias do Kysely com recursos de interceptação de plugins
- **Interceptadores de consultas** (por exemplo, filtros de soft-delete, políticas de RLS) aplicam-se às chamadas de builder compatíveis por meio do executor tanto em código Repository quanto em DAL. Consulte os [limites de interceptação](/pt-br/docs/api/executor#limitations).
- **Extensões de Repository** fornecem métodos como `repo.softDelete()` e `repo.restore()` e encapsulam operações de escrita do repositório para timestamps e registro de auditoria.

## Índice de Pacotes {#package-index}

### Pacotes Principais {#core-packages}

| Pacote                                           | Descrição                                                 | Tamanho do Bundle |
| ------------------------------------------------ | --------------------------------------------------------- | ----------------- |
| [@kysera/core](/pt-br/docs/api/core)             | Utilitários principais - erros, paginação, logger, tipos  | ~8 KB             |
| [@kysera/executor](/pt-br/docs/api/executor)     | **Base**: Camada unificada de execução de plugins         | ~8 KB             |
| [@kysera/repository](/pt-br/docs/api/repository) | Padrão Repository com validação                           | ~22 KB            |
| [@kysera/dal](/pt-br/docs/api/dal)               | Camada Funcional de Acesso a Dados (DAL)                  | ~4 KB             |

### Pacotes de Infraestrutura {#infrastructure-packages}

| Pacote                                           | Descrição                                                             | Tamanho do Bundle |
| ------------------------------------------------ | --------------------------------------------------------------------- | ----------------- |
| [@kysera/infra](/pt-br/docs/api/infra)           | Verificações de integridade, retry, circuit breaker, shutdown         | ~12 KB            |
| [@kysera/dialects](/pt-br/docs/api/dialects)     | Utilitários específicos de dialeto - PostgreSQL, MySQL, SQLite, MSSQL | ~22 KB            |
| [@kysera/debug](/pt-br/docs/api/debug)           | Registro de consultas, profiling, formatação SQL                      | ~5 KB             |
| [@kysera/testing](/pt-br/docs/api/testing)       | Utilitários de teste e factories                                      | ~6 KB             |
| [@kysera/migrations](/pt-br/docs/api/migrations) | Sistema de migrações de banco de dados                                | ~12 KB            |

### Pacotes de Plugins {#plugin-packages}

| Pacote                                             | Descrição                             | Tamanho do Bundle |
| -------------------------------------------------- | ------------------------------------- | ----------------- |
| [@kysera/soft-delete](/pt-br/docs/api/soft-delete) | Funcionalidade de soft delete         | ~4 KB             |
| [@kysera/timestamps](/pt-br/docs/api/timestamps)   | Gerenciamento automático de timestamps | ~4 KB            |
| [@kysera/audit](/pt-br/docs/api/audit)             | Registro abrangente de auditoria      | ~12 KB            |
| [@kysera/rls](/pt-br/docs/api/rls)                 | Row-Level Security para multi-tenancy | ~53 KB            |

## @kysera/core {#kyseracore}

Utilitários principais, incluindo tratamento de erros, paginação e logging.

| Módulo                                        | Descrição                         |
| --------------------------------------------- | --------------------------------- |
| [Errors](/pt-br/docs/api/core/errors)         | Análise de erros multibanco       |
| [Pagination](/pt-br/docs/api/core/pagination) | Paginação por offset e por cursor |
| [Logger](/pt-br/docs/api/core/logger)         | Interface de logging configurável |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Dependências de Pacotes {#package-dependencies}

Entender a hierarquia de dependências ajuda você a escolher os pacotes certos. Setas contínuas indicam dependências de runtime; setas tracejadas indicam peer dependencies ou importações apenas de tipos:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Todos os quatro pacotes de plugins dependem de `@kysera/core` em tempo de execução e declaram `@kysera/executor` como peer dependency obrigatória para a interface `Plugin`; `@kysera/audit`, `@kysera/rls` e `@kysera/timestamps` também declaram `@kysera/repository` como peer dependency para suas extensões de repositório. Na camada de infraestrutura, cada pacote depende de `@kysera/core`, e `@kysera/testing` declara adicionalmente `@kysera/executor` e `better-sqlite3` como peer dependencies.

:::note
`@kysera/core` lista `@kysera/executor` em suas `dependencies` do npm, mas importa apenas tipos dele — nenhum código de runtime do executor é incluído nos bundles do core.
:::

**Recursos dos Plugins:**

| Recurso do Plugin                              | Funciona com Repository | Funciona com DAL      |
| ---------------------------------------------- | ----------------------- | --------------------- |
| Interceptadores de Consulta (`interceptQuery`) | ✅ Sim                  | ✅ Sim (via executor) |
| Extensões de Repository (`extendRepository`)   | ✅ Sim                  | ❌ Não                |

**Exemplos:**

- `@kysera/soft-delete`: A filtragem automática funciona em ambos; o método `repo.softDelete()` apenas no Repository
- `@kysera/rls`: As políticas de RLS funcionam em ambos; os métodos de validação apenas no Repository
- `@kysera/timestamps`: Apenas Repository (não requer interceptação de consultas)
- `@kysera/audit`: Apenas Repository (não requer interceptação de consultas)

## @kysera/executor {#kyseraexecutor}

**Pacote fundamental** - Camada unificada de execução de plugins que permite que os plugins funcionem tanto com o padrão Repository quanto com o padrão DAL. [Documentação Completa →](/pt-br/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Conceito Central:** Encapsula instâncias do Kysely com interceptação de plugins, permitindo modificação automática de consultas (filtragem, políticas) antes da execução, mantendo total segurança de tipos.

**Principais Recursos:**

- Sobrecarga zero quando nenhum plugin interceptador está registrado
- Validação automática de plugins (conflitos, dependências, dependências circulares)
- Propagação de transações - os plugins funcionam automaticamente em transações
- Prioridade de plugins e resolução de dependências
- `getRawDb()` para ignorar interceptadores quando necessário

**Exemplo Rápido:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Implementação do padrão Repository com segurança de tipos e suporte completo a plugins. [Documentação Completa →](/pt-br/docs/api/repository)

| Módulo                                              | Descrição                       |
| --------------------------------------------------- | ------------------------------- |
| [Factory](/pt-br/docs/api/repository/factory)       | Funções factory de repositórios |
| [Validation](/pt-br/docs/api/repository/validation) | Utilitários de validação        |
| [Types](/pt-br/docs/api/repository/types)           | Definições de tipos             |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Integração com Plugins:** Usa `@kysera/executor` internamente, oferecendo suporte tanto a interceptadores de consulta (`interceptQuery`) quanto a extensões de repositório (`extendRepository`).

## @kysera/dal {#kyseradal}

Camada Funcional de Acesso a Dados (DAL) para consultas componíveis com suporte a interceptadores de consulta via `KyseraExecutor`. [Documentação Completa →](/pt-br/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Integração com Plugins:** Funciona com `@kysera/executor` para oferecer suporte a plugins interceptadores de consulta (soft-delete, RLS etc.). Plugins de extensão de repositório não estão disponíveis na DAL.

## @kysera/dialects {#kyseradialects}

Utilitários específicos de dialeto para PostgreSQL, MySQL, SQLite e MSSQL. [Documentação Completa →](/pt-br/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Conceito Central:** Fornece uma interface de adaptador unificada para operações específicas de dialeto, permitindo código portátil que funciona entre PostgreSQL, MySQL, SQLite e MSSQL.

**Principais Recursos:**

- Interface de adaptador unificada para todos os dialetos suportados
- Análise e construção de URLs de conexão
- Introspecção de banco de dados (tableExists, getTableColumns, getTables)
- Detecção de erros (restrições unique, foreign key, not-null)
- Auxiliares SQL específicos de dialeto (escapeIdentifier, getCurrentTimestamp, formatDate)
- Utilitários de teste (truncateAllTables, getDatabaseSize)

**Exemplo Rápido:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Utilitários de infraestrutura para aplicações em produção.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Utilitários de depuração e profiling.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Utilitários de teste para aplicações Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Sistema de migrações de banco de dados.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Pacotes de Plugins {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Marca registros como excluídos sem removê-los.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Gerenciamento automático de timestamps.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Registro abrangente de auditoria.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Row-Level Security para aplicações multi-tenant.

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
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Referência Rápida {#quick-reference}

### Criando um Repositório {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Schemas Zod puros não satisfazem a interface `ValidationSchema` esperada por `schemas` — envolva-os com `zodAdapter()` (ou `valibotAdapter()` / `typeboxAdapter()` para outros validadores).

### Usando Plugins (Abordagem Unificada) {#using-plugins-unified-approach}

Com a Camada de Execução Unificada, crie um executor com plugins que funcionam tanto com Repository quanto com DAL:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Pontos-chave:**

- **Plugins interceptadores de consulta** (soft-delete, RLS) → Adicione ao executor
- **Plugins de extensão de repositório** (timestamps, audit) → Adicione ao `createORM` (contêiner de plugins)
- Ambos os padrões compartilham os mesmos interceptadores de consulta para comportamento consistente
- `createORM` é um contêiner de plugins/gerenciador de repositórios, não um ORM tradicional

### Tratamento de Erros {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Verificações de Integridade {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Paginação {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Transações com Plugins {#transactions-with-plugins}

Use o handle da transação para cada escrita e o contexto de callback para cada leitura da DAL.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Compatibilidade de Versões {#version-compatibility}

| Pacote | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Todas as 13 bibliotecas | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` dependência de runtime | `>=22.18.0` | `>=1.0` |

O workspace usa Kysely 0.29.10. Zod `^4.3.6` é obrigatório para `@kysera/migrations` e opcional para `@kysera/repository`. Consulte [Node.js, Bun e Deno](/pt-br/docs/guides/runtimes) para a matriz de testes de drivers e runtimes.
## Suporte a bancos de dados {#database-support}

A tabela resume os recursos dos bancos de dados. O suporte varia conforme cada helper. Em particular, os [helpers de upsert do repositório](/pt-br/docs/api/repository#upsert-helpers) exigem um alvo `ON CONFLICT` explícito, e o repositório não traduz `RETURNING` para `OUTPUT` do SQL Server.

| Recurso                     | PostgreSQL   | MySQL        | SQLite       | MSSQL        |
| --------------------------- | ------------ | ------------ | ------------ | ------------ |
| Cláusula RETURNING          | Nativo       | Emulado      | Nativo       | OUTPUT       |
| Colunas JSONB               | Nativo       | Tipo JSON    | TEXT         | NVARCHAR     |
| Índices parciais            | Suportado    | Limitado     | Suportado    | Filtrado     |
| Segurança em nível de linha | Nativo + App | Nível de app | Nível de app | Nível de app |
| Tipo booleano               | true/false   | 1/0          | 1/0          | BIT (1/0)    |
| Paginação                   | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET | OFFSET/FETCH |
