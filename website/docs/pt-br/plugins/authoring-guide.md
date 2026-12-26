---
title: "Guia de Criação de Plugins"
description: "Como criar plugins personalizados para o Kysera"
slug: "/pt-br/docs/plugins/authoring-guide"
locale: "pt-br"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Guia de Criação de Plugins {#plugin-authoring-guide}

Aprenda a criar plugins personalizados para estender as funcionalidades do Kysera usando a Camada de Execução Unificada do **@kysera/executor**.

## Arquitetura de Plugins {#plugin-architecture}

Os plugins do Kysera são alimentados pelo **@kysera/executor**, que fornece uma camada de execução unificada tanto para o padrão Repository quanto para o padrão DAL. A arquitetura combina:

- **Interceptação de Consultas**: Modifica consultas antes da execução (funciona em ambos os padrões)
- **Sobrescrita de Métodos**: Adiciona/envolve métodos de repositório (somente Repository)
- **Hooks de Ciclo de Vida**: Inicializa plugins com `onInit`
- **Segurança de Tipos**: Suporte completo ao TypeScript em toda a estrutura
- **Gerenciamento de Dependências**: Validação automática, ordenação e detecção de conflitos

Plugins podem usar interceptação e sobrescrita de métodos em conjunto, oferecendo flexibilidade enquanto mantêm a previsibilidade.

## Interface de Plugin {#plugin-interface}

Apenas `name` e `version` são obrigatórios. Declare `dependencies` para plugins que devem ser carregados primeiro e `conflictsWith` para plugins incompatíveis. `onInit` recebe o banco de dados bruto. `extendRepository` pode envolver métodos de repositório. Este plugin conta a **criação de builders** tanto no Repository quanto na DAL, portanto até mesmo uma consulta que você nunca executa incrementa o contador.

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**Propriedades do Contexto:**

- **`schema`**: Definido quando o usuário chama `executor.withSchema('schema_name')`. Use isso para acessar o esquema especificado pelo usuário em aplicações multi-tenant.
- **`alias` / `tableExpression`**: Qualifique condições de coluna com `context.alias ?? context.table` — uma vez que uma tabela recebe um alias, o SQL expõe apenas o alias como nome de correlação.
- **`metadata`**: Comunicação entre plugins, também podendo ser preenchida pelo código da aplicação via `withPluginMetadata(executor, {...})`. Os plugins podem respeitar opt-outs *comportamentais* a partir dela (visibilidade de linhas, verbosidade), mas NÃO devem aceitar bypasses de segurança — o canal é acessível por qualquer chamador que detenha o executor.

### Métodos Interceptados {#intercepted-methods}

O executor intercepta estes métodos do Kysely para processamento de plugins:

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## Criando um Plugin {#creating-a-plugin}

### Passo 1: Definir Opções {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Passo 2: Criar a Factory do Plugin {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### Passo 3: Exportar o Plugin {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Padrões de Plugin {#plugin-patterns}

### 1. Interceptação de Consultas (Recomendado para filtragem) {#1-query-interception-recommended-for-filtering}

Modifique consultas antes da execução. Funciona **tanto no padrão Repository quanto no padrão DAL**:

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**Métodos interceptados:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Extensão de Repositório (Recomendado para novos métodos) {#2-repository-extension-recommended-for-new-methods}

Adicione ou substitua métodos de repositório (somente padrão Repository):

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. Opt-Outs com Escopo usando withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

Métodos de extensão às vezes precisam enxergar linhas que seu próprio plugin normalmente oculta — `findWithDeleted()` deve ignorar o filtro de soft-delete, por exemplo. **Não** contorne o executor para isso. Derive um executor com escopo de metadados usando `withPluginMetadata` e faça seu interceptador respeitar a flag:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

O canal de metadados possui escopo: apenas plugins que leem explicitamente uma chave reagem a ela, e todos os outros interceptadores continuam sendo executados. É assim que os plugins oficiais de soft-delete e auditoria implementam `findWithDeleted()`, `restore()` e a captura de valores antigos. Os plugins podem respeitar opt-outs *comportamentais* dessa forma (visibilidade de linhas, verbosidade), mas nunca devem aceitar bypasses de segurança — o canal é acessível por qualquer chamador que detenha o executor.

:::danger{title="getRawDb ignora todos os plugins"}
`getRawDb(executor)` retorna a instância bruta do Kysely com **toda** a interceptação desativada — incluindo plugins de segurança. Implementar `findWithDeleted()` com `getRawDb` é exatamente o antipadrão removido no Kysera 0.9: combinado com RLS, ele vazava linhas de outros tenants. Reserve `getRawDb` para mecanismos internos genuinamente livres de plugins (por exemplo, detecção de dialeto), nunca para opt-outs de visibilidade de linhas.
:::

## Kit de Ferramentas de Plugin (@kysera/core) {#plugin-toolkit-kyseracore}

O `@kysera/core` exporta um pequeno kit de ferramentas base de plugins sobre o qual os plugins oficiais são construídos. Use-o para obter opções consistentes, valores padrão e filtragem de tabelas:

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| Exportação | Finalidade |
| ---------- | ---------- |
| `BasePluginOptions` | Opções padrão que todo plugin deve aceitar: `logger` além dos campos de `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Adiciona `primaryKeyColumn` (padrão `'id'`) |
| `createPluginConfig(name, options)` | Resolve as opções em uma configuração com valores padrão aplicados |
| `createPluginMetadata(name, version, options?)` | Constrói o bloco `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Níveis de prioridade: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Correspondência por whitelist/blacklist — uma whitelist `tables` tem precedência sobre `excludeTables` |

## Segurança de Tipos {#type-safety}

### Definir Tipo de Repositório Estendido {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Exportar Esquema de Opções {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## Testando Plugins {#testing-plugins}

### Testes Unitários {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### Testes de Integração {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## Boas Práticas {#best-practices}

### 1. Use Versionamento Semântico {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Documente Limitações {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Trate Erros Adequadamente {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. Suporte Configuração {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. Use Logging {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. Declare Dependências e Prioridade {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**Resolução da ordem de plugins:**

1. Ordenação topológica por dependências
2. Ordenação por prioridade (maior primeiro)
3. Ordem alfabética por nome (para estabilidade)

**Validação:**

- Nomes duplicados → `PluginValidationError`
- Dependências ausentes → `PluginValidationError`
- Dependências circulares → `PluginValidationError`
- Conflitos → `PluginValidationError`

## Exemplo Completo: Plugin de Cache com Ciclo de Vida {#complete-example-cache-plugin-with-lifecycle}

Este plugin armazena em cache valores públicos do tipo string por chave explícita. Registre o objeto retornado com `createExecutor` e então use seus métodos `get`, `set` e `invalidate` em torno de leituras e escritas. Mantenha resultados privados de consultas fora deste cache compartilhado. `destroyExecutor` interrompe o temporizador de limpeza e limpa as entradas.

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### Boas Práticas de Ciclo de Vida {#lifecycle-best-practices}

1. **onInit**: Configure recursos (conexões, intervalos, caches)
2. **interceptQuery/extendRepository**: Implemente a funcionalidade do plugin
3. **onDestroy**: Limpe os recursos para evitar vazamentos de memória

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
