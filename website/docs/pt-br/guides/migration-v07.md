---
title: "Guia de Migração v0.6 → v0.7"
description: "Atualizando do Kysera v0.6 para a v0.7"
slug: "/pt-br/docs/guides/migration-v07"
locale: "pt-br"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Guia de Migração: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Este guia aborda a migração do Kysera v0.6 para a v0.7, que introduz a **Camada de Execução Unificada** — uma melhoria arquitetural significativa que permite que os plugins funcionem perfeitamente tanto com o padrão Repository quanto com o padrão DAL.

## Visão Geral {#overview}

A **versão 0.7** é um lançamento principal que introduz:

- **@kysera/executor** - Novo pacote base para execução de consultas com suporte a plugins
- **Sistema de Plugins Unificado** - Plugins agora funcionam tanto com o padrão Repository quanto com o padrão DAL
- **Suporte a MSSQL (SQL Server)** - Suporte completo para Microsoft SQL Server
- **Paginação Adaptada ao Dialeto** - Paginação otimizada para cada dialeto de banco de dados
- **Arquitetura de Plugins Aprimorada** - Melhor desempenho e flexibilidade

:::tip{title="Sem Mudanças Incompatíveis para a Maioria dos Usuários"}
Se você estiver usando Repository ou DAL sem plugins, **nenhuma alteração de código é necessária**. A API da v0.7 é retrocompatível. Este guia foca nos usuários que desejam aproveitar os novos recursos de plugins.
:::

## Novidades na v0.7 {#whats-new-in-v07}

### 1. Camada de Execução Unificada (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

A maior mudança na v0.7 é a introdução do `@kysera/executor`, um novo pacote base que fica entre o Kysely e sua camada de acesso a dados:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

Na v0.6, cada padrão se comunicava diretamente com o Kysely, portanto o comportamento dos plugins vivia (e ficava restrito) dentro do Repository. Na v0.7, ambos os padrões compartilham um único executor, que aplica a mesma interceptação de plugins a cada consulta, independentemente de qual padrão a emitiu.

**Principais Benefícios:**

- **Sistema de Plugins Único** - Escreva plugins uma vez e use tanto com Repository quanto com DAL
- **Zero Sobrecarga** - Sem penalidade de desempenho quando não há plugins ativos
- **Segurança de Tipos** - Suporte completo a TypeScript com os tipos do Kysely preservados
- **Propagação de Transações** - Plugins funcionam automaticamente em transações

### 2. Melhorias no Sistema de Plugins {#2-plugin-system-improvements}

**Arquitetura de Plugins da v0.6:**
- Interceptadores de consulta funcionavam apenas com o padrão Repository
- DAL não tinha suporte a plugins
- Cada padrão possuía seu próprio mecanismo de carregamento de plugins

**Arquitetura de Plugins da v0.7:**
- `createExecutor` fornece interceptação unificada de plugins
- Tanto Repository quanto DAL podem usar plugins interceptadores de consulta
- Repository suporta adicionalmente plugins de extensão (`restore()`, `softDelete()`, etc.)
- Comportamento consistente de plugins em todos os padrões

### 3. Suporte a MSSQL (SQL Server) {#3-mssql-sql-server-support}

Foi adicionado suporte completo ao Microsoft SQL Server:

- Paginação específica para MSSQL usando `OFFSET/FETCH NEXT`
- Paginação por cursor com otimização da cláusula `TOP`
- Detecção de dialeto e geração de SQL adequadas
- Todas as funções de paginação aceitam o parâmetro opcional `dialect: 'mssql'`

### 4. Paginação Adaptada ao Dialeto {#4-dialect-aware-pagination}

As funções de paginação agora são otimizadas para cada banco de dados:

| Banco de Dados | Paginação por Offset | Paginação por Cursor   |
| -------------- | -------------------- | ---------------------- |
| PostgreSQL     | `LIMIT/OFFSET`       | Cláusulas WHERE padrão |
| MySQL          | `LIMIT/OFFSET`       | Cláusulas WHERE padrão |
| SQLite         | `LIMIT/OFFSET`       | Cláusulas WHERE padrão |
| MSSQL          | `OFFSET/FETCH NEXT`  | Cláusula `TOP`         |

## Mudanças Incompatíveis (Breaking Changes) {#breaking-changes}

:::warning{title="Mudanças Incompatíveis"}
Embora a v0.7 seja em grande parte retrocompatível, há algumas mudanças incompatíveis que você precisa considerar.
:::

### 1. Dependências de Pacotes {#1-package-dependencies}

O `@kysera/executor` agora é a base do sistema de plugins:

- `@kysera/repository` e `@kysera/dal` o incluem como uma **dependência regular** — ele é instalado automaticamente junto com eles
- Pacotes de plugins (`@kysera/soft-delete`, `@kysera/rls`, etc.) o declaram como uma **dependência peer (peer dependency)**

**Ação Necessária:** Adicione `@kysera/executor` explicitamente apenas se você importar diretamente dele (por exemplo, `createExecutor`), ou se o seu gerenciador de pacotes não instalar dependências peer automaticamente:

```bash
pnpm add @kysera/executor
```

### 2. Mudanças na Arquitetura de Plugins {#2-plugin-architecture-changes}

**v0.6:** Os plugins eram passados diretamente para `createORM()` ou para as fábricas de repositório.

**v0.7:** Os plugins são carregados primeiro via `createExecutor()`, e então o executor é passado para `createORM()`.

**Antes (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Depois (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="API Simplificada"}
Na verdade, na v0.7, `createORM()` ainda aceita plugins por conveniência! Ambas as abordagens funcionam:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Use a **Abordagem 2** se você estiver usando os padrões Repository e DAL com plugins compartilhados.
:::

### 3. Suporte a Plugins no DAL {#3-dal-plugin-support}

**v0.6:** Consultas DAL **não tinham suporte a plugins**. Toda a filtragem era manual.

**v0.7:** Consultas DAL suportam plugins via `createExecutor()`.

**Antes (v0.6) - Filtragem Manual:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Depois (v0.7) - Filtragem Automática:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. Paginação no MSSQL Exige ORDER BY {#4-mssql-pagination-requires-order-by}

A sintaxe `OFFSET/FETCH NEXT` do MSSQL **exige** uma cláusula `ORDER BY`:

**Antes (v0.6) - Podia Funcionar Sem ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Depois (v0.7) - MSSQL Exige ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Especificando o Dialeto"}
O parâmetro `dialect` **não** é detectado automaticamente — `paginate` e `paginateCursor` emitem SQL `LIMIT/OFFSET` padrão a menos que você o informe. PostgreSQL, MySQL e SQLite funcionam sem ele; no MSSQL você deve passar `dialect: 'mssql'`. Para derivá-lo em tempo de execução, use `detectDialect(db)` de `@kysera/core`.
:::

## Etapas de Migração {#migration-steps}

### Etapa 1: Atualizar Dependências {#step-1-update-dependencies}

Atualize todos os pacotes do Kysera para a v0.7.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Novidade na v0.7:**
- `@kysera/executor` agora é necessário caso esteja usando plugins

### Etapa 2: Atualizar Importações {#step-2-update-imports}

Nenhuma alteração de importação é necessária para uso básico. Se estiver usando plugins, você pode querer importar `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Etapa 3: Atualizar o Padrão Repository (Se Estiver Usando Plugins) {#step-3-update-repository-pattern-if-using-plugins}

Se você estiver usando o padrão Repository com plugins:

**Antes (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Depois (v0.7) - Opção 1 (Retrocompatível):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Depois (v0.7) - Opção 2 (Recomendado para DAL + Repository):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**Por que a Opção 2?** Se você estiver usando os padrões Repository e DAL, a Opção 2 permite **compartilhar o mesmo executor e plugins** entre ambos os padrões.

### Etapa 4: Atualizar o Padrão DAL (NOVO Suporte a Plugins) {#step-4-update-dal-pattern-new-plugin-support}

O padrão DAL agora suporta plugins via `createExecutor`:

**Antes (v0.6) - Sem Plugins:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Depois (v0.7) - Com Plugins:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Transações Também Funcionam:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Etapa 5: Atualizar Paginação para MSSQL (Se Aplicável) {#step-5-update-pagination-for-mssql-if-applicable}

Se estiver usando MSSQL, garanta que todas as consultas de paginação por offset incluam uma cláusula `ORDER BY`:

**Antes (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Depois (v0.7) - MSSQL Exige ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Paginação por Cursor (Otimizada para MSSQL):**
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
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Etapa 6: Atualizar Testes {#step-6-update-tests}

Se você estiver testando com plugins, atualize a configuração dos seus testes:

**Antes (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Depois (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Limpeza de Recursos"}
Sempre chame `destroyExecutor(executor)` nos testes ou durante o encerramento da aplicação para limpar os recursos dos plugins (conexões, timers, etc.). `executor.destroy()` destrói apenas a instância subjacente do Kysely — ele **não** executa os hooks `onDestroy` dos plugins.
:::

## Novos Recursos na v0.7 {#new-features-in-v07}

### 1. Padrão CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Agora você pode usar os padrões Repository e DAL na mesma aplicação com **plugins compartilhados**:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Benefícios:**
- Repository para escritas (com métodos de extensão como `softDelete()`, `restore()`)
- DAL para leituras complexas (melhor inferência de tipos, menor sobrecarga)
- Plugins compartilhados entre ambos os padrões
- Transação única abrangendo ambos os padrões

### 2. Configuração do Executor {#2-executor-configuration}

Configure o comportamento dos plugins em tempo de execução:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Hooks de Ciclo de Vida de Plugins {#3-plugin-lifecycle-hooks}

Os plugins agora suportam os hooks de ciclo de vida `onInit` e `onDestroy`:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Validação de Plugins {#4-plugin-validation}

A validação automática de plugins detecta conflitos e dependências ausentes:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Verificações da Validação:**
- Nomes de plugins duplicados
- Dependências ausentes
- Plugins conflitantes
- Dependências circulares

### 5. Acesso Direto ao Banco de Dados {#5-raw-database-access}

Ignore interceptadores de plugins quando necessário:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute()

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const raw = getRawDb<Database>(executor)
  const all = await raw.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

**Casos de Uso:**
- Operações administrativas que exigem acesso completo ao banco de dados
- Consultas internas de plugins (evitar dupla filtragem)
- Consultas críticas em desempenho

### 6. Testes em Múltiplos Bancos de Dados {#6-multi-database-testing}

Ao verificar uma migração contra o checkout atual do Kysera, execute a suíte multi-banco em serviços descartáveis. O comando raiz delega para `xec test-docker`. O Docker Compose fornece PostgreSQL e MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Se o CI já provisionar serviços de teste dedicados, configure os hosts e as portas, aguarde até ficarem prontos e execute a suíte diretamente.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Avisos de Depreciação {#deprecation-notices}

### 1. Instância Direta do Kysely com Plugins (Depreciação Suave) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**O Que Está Depreciado:**
Passar instâncias brutas do Kysely para Repository ou DAL ao usar plugins.

**Comportamento Atual (v0.7):**
Ainda funciona, mas os plugins não interceptarão consultas no DAL.

**Abordagem Recomendada:**
Use `createExecutor()` para suporte a plugins:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Cronograma:**
- v0.7: Depreciação suave (aviso na documentação)
- v0.8: Aviso de depreciação no console
- v1.0: Pode exigir executor para plugins

### 2. Funções Auxiliares em @kysera/dialects (Depreciação Suave) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**O Que Está Depreciado:**
Funções auxiliares como `tableExists(db, table, dialect)`.

**Abordagem Recomendada:**
Use o padrão adapter:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Cronograma:**
- v0.7: Depreciação suave (recomendação na documentação)
- Versões futuras: Podem ser removidas em favor do padrão adapter

## Solução de Problemas {#troubleshooting}

### Problema: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Causa:** Dependência peer ausente.

**Solução:** Instale `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Problema: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Causa:** A sintaxe `OFFSET/FETCH NEXT` do MSSQL exige uma cláusula ORDER BY.

**Solução:** Adicione `.orderBy()` à sua consulta:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Problema: Plugins Não Estão Sendo Aplicados em Consultas DAL {#issue-plugins-not-applying-in-dal-queries}

**Causa:** Passar uma instância bruta do Kysely em vez de um executor.

**Solução:** Crie um executor e passe-o para as consultas DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Problema: Vazamento de Memória nos Testes {#issue-memory-leak-in-tests}

**Causa:** Não destruir o executor após os testes.

**Solução:** Chame `destroyExecutor(executor)` na etapa de limpeza:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Problema: Erros de Tipo Após a Atualização {#issue-type-errors-after-upgrade}

**Causa:** Definições de tipos desatualizadas.

**Solução:** Limpe os caches e reconstrua o projeto:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Considerações de Desempenho {#performance-considerations}

### Sobrecarga Zero Quando Não Há Plugins {#zero-overhead-when-no-plugins}

O executor tem **sobrecarga zero** quando nenhum plugin está registrado ou quando os plugins não usam interceptadores:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Sobrecarga de Interceptação de Plugins {#plugin-interception-overhead}

Resultados de benchmark (em relação ao Kysely puro):

| Cenário                | Sobrecarga |
| ---------------------- | ---------- |
| Kysely puro            | 1.0x       |
| Executor sem plugins   | ~1.0x      |
| Executor com 1 plugin  | ~1.1x      |
| Executor com 3 plugins | ~1.2x      |
| Executor com 5 plugins | ~1.3x      |

**Otimização:** Use plugins específicos apenas onde necessário, não globalmente.

### Desempenho de Transações {#transaction-performance}

As transações herdam plugins com sobrecarga mínima:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Atualizações nos Testes {#testing-updates}

### Testes em Múltiplos Bancos de Dados {#multi-database-testing}

Para incluir o SQL Server experimental junto ao PostgreSQL e ao MySQL no
checkout atual do Kysera, use a mesma [configuração do Docker](/pt-br/docs/guides/multi-database#docker-setup)
com `--mssql`. O Xec gerencia a inicialização, a execução dos testes e a limpeza.

```bash
pnpm test:docker --mssql
```

### Utilitários de Teste {#test-utilities}

Novos utilitários de teste na v0.7:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Próximos Passos {#next-steps}

Após migrar para a v0.7:

1. **Leia a Documentação do Executor:** [Referência da API](/pt-br/docs/api/executor)
2. **Explore os Recursos de Plugins:** [Visão Geral de Plugins](/pt-br/docs/plugins/overview)
3. **Revise as Boas Práticas:** [Guia de Boas Práticas](/pt-br/docs/guides/best-practices)
4. **Experimente o Padrão CQRS-lite:** [Guia de Repository vs DAL](/pt-br/docs/guides/dal-vs-repository)
5. **Confira o Suporte ao MSSQL:** [API de Dialetos](/pt-br/docs/api/dialects)

## Obtendo Ajuda {#getting-help}

Se você encontrar problemas durante a migração:

- **Documentação:** Confira a [Referência da API](/pt-br/docs/api/overview)
- **Issues no GitHub:** [Reporte um bug ou faça uma pergunta](https://github.com/kysera-dev/kysera/issues)

## Veja Também {#see-also}

- [API do Executor](/pt-br/docs/api/executor) - Referência completa do executor
- [API de Repository](/pt-br/docs/api/repository) - Referência do padrão Repository
- [API de DAL](/pt-br/docs/api/dal) - Referência da DAL funcional
- [Boas Práticas](/pt-br/docs/guides/best-practices) - Padrões para produção
- [Repository vs DAL](/pt-br/docs/guides/dal-vs-repository) - Comparação entre padrões
- [Guia de Paginação](/pt-br/docs/guides/pagination) - Suporte à paginação no MSSQL
- [API de Dialetos](/pt-br/docs/api/dialects) - Suporte a múltiplos bancos de dados
