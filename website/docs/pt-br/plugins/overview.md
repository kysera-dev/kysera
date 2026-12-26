---
title: "Visão geral de plugins"
description: "Visão geral do sistema de plugins do Kysera"
slug: "/pt-br/docs/plugins/overview"
locale: "pt-br"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Sistema de plugins {#plugin-system}

O sistema de plugins do Kysera permite estender a funcionalidade de repositórios sem modificar o código principal. Todos os plugins funcionam por meio da Camada de Execução Unificada de **@kysera/executor**, oferecendo comportamento consistente nos padrões Repository e DAL.

## Plugins disponíveis {#available-plugins}

| Plugin                                   | Pacote                | Descrição                                          |
| ---------------------------------------- | --------------------- | -------------------------------------------------- |
| [Soft Delete](/pt-br/docs/plugins/soft-delete) | `@kysera/soft-delete` | Marca registros como excluídos sem removê-los |
| [Audit](/pt-br/docs/plugins/audit)             | `@kysera/audit`       | Rastreia todas as alterações no banco com histórico |
| [Timestamps](/pt-br/docs/plugins/timestamps)   | `@kysera/timestamps`  | `created_at`/`updated_at` automáticos              |
| [RLS](/pt-br/docs/plugins/rls)                 | `@kysera/rls`         | Segurança em nível de linha para apps multi-tenant |

## Usando plugins {#using-plugins}

### Configuração básica com o padrão Repository {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### Configuração básica com o padrão DAL {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Arquitetura de plugins {#plugin-architecture}

O sistema de plugins do Kysera é construído sobre **@kysera/executor**, que fornece uma camada de execução unificada para os padrões Repository e DAL. Os plugins são validados, ordenados por dependências e prioridade, e podem estender funcionalidades de várias maneiras:

### 1. Interceptação de queries {#1-query-interception}

Modifique query builders antes da execução. Funciona **em ambos os padrões Repository e DAL**:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Operações interceptadas:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Extensão de repositório (apenas Repository) {#2-repository-extension-repository-only}

Adicione novos métodos aos repositórios:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Ciclo de vida dos plugins {#plugin-lifecycle}

Os plugins passam por um ciclo de vida completo gerenciado pelo executor:

1. **Validação**: Os plugins são validados quanto a dependências, conflitos e referências circulares
2. **Ordenação**: A ordem dos plugins é resolvida via ordenação topológica com prioridade
3. **Inicialização**: `onInit()` é chamado para cada plugin em ordem
4. **Execução**: A interceptação de queries e as extensões de repositório são aplicadas
5. **Limpeza**: `onDestroy()` é chamado quando o executor é destruído (se implementado)

### Como funciona {#how-it-works}

1. **createORM** ou **createExecutor** valida e inicializa os plugins
2. O **Executor** encapsula o Kysely com um Proxy que intercepta métodos de construção de queries
3. A **interceptação de queries** se aplica a: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Extensões de repositório** adicionam métodos via `extendRepository()`
5. O **encapsulamento de transações** preserva o comportamento dos plugins dentro de transações
6. A **limpeza** ocorre via `onDestroy()` quando o executor é destruído

**Métodos interceptados:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Interface de plugin {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Tabelas com alias"}
Ao adicionar condições de coluna em `interceptQuery`, qualifique-as com `context.alias ?? context.table` — depois que uma tabela recebe um alias, o SQL expõe apenas o alias como nome de correlação.
:::

## Ordem dos plugins {#plugin-order}

A ordem dos plugins é determinada pelo algoritmo `resolvePluginOrder`:

1. **Ordenação topológica**: Plugins com dependências DEVEM executar após suas dependências
2. **Prioridade**: Dentro do mesmo nível, maior `priority` executa primeiro (padrão: 0)
3. **Desempate**: Ordem alfabética por nome para estabilidade

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Diretrizes de prioridade"}

- **1100**: Plugins de contexto (roteamento de schema, escopo de requisição) - executam antes dos de segurança para que os plugins de segurança possam ler o contexto resolvido; o `schemaPlugin` integrado de `@kysera/executor` executa aqui
- **1000**: Plugins de segurança (RLS) - devem aplicar políticas de acesso antes de qualquer outra coisa
- **500**: Plugins de filtro (soft-delete) - filtram registros após a segurança
- **100**: Plugins de transformação (timestamps) - modificam dados
- **50**: Plugins de auditoria - capturam o estado final após todas as transformações
- **0**: Prioridade padrão
- **-100**: Plugins de depuração - logging, profiling (executam por último)

Essas camadas são exportadas como `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) a partir de `@kysera/core`.
:::

## Validação de plugins {#plugin-validation}

O pacote **@kysera/executor** valida os plugins durante a inicialização para garantir a corretude:

**Verificações de validação:**

- ✅ Sem nomes de plugins duplicados
- ✅ Todas as dependências estão presentes
- ✅ Sem dependências circulares (detectadas via DFS)
- ✅ Sem plugins conflitantes

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**A validação acontece automaticamente:**

- Ao chamar `createORM(db, plugins)` (via `createExecutor`)
- Ao chamar `createExecutor(db, plugins)` diretamente

Se o `onInit()` de um plugin lançar uma exceção durante a criação do executor, a falha aparece como um `PluginValidationError` com o tipo `'INITIALIZATION_FAILED'`.

## Criando plugins personalizados {#creating-custom-plugins}

Consulte o [Guia de criação de plugins](/pt-br/docs/plugins/authoring-guide) para obter instruções detalhadas sobre como criar seus próprios plugins.

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
