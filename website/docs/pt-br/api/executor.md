---
title: "@kysera/executor"
description: "Referência da API da Camada de Execução Unificada"
slug: "/pt-br/docs/api/executor"
locale: "pt-br"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Camada de Execução Unificada para o Kysera - Wrapper do Kysely com suporte a plugins que permite que plugins funcionem perfeitamente tanto com o padrão Repository quanto com o padrão DAL.

## Instalação {#installation}

```bash
npm install @kysera/executor kysely
```

## Visão Geral {#overview}

**Dependências:** Nenhuma (peer: kysely >=0.29.0)

O `@kysera/executor` fornece um sistema unificado de plugins que funciona perfeitamente tanto com o padrão Repository quanto com o padrão DAL. Ele envolve instâncias do Kysely com recursos de interceptação de plugins, mantendo segurança de tipos completa e sobrecarga zero quando os plugins não estão ativos.

## Principais Recursos {#key-features}

- **Sistema Unificado de Plugins** - Arquitetura única de plugins tanto para Repository quanto para DAL
- **Sobrecarga Zero** - Sem penalidade de desempenho quando nenhum plugin interceptor está registrado
- **Segurança de Tipos** - Suporte completo a TypeScript com os tipos do Kysely preservados
- **Suporte a Transações** - Os plugins se propagam automaticamente através das transações
- **Validação de Plugins** - Detecta conflitos, dependências ausentes e dependências circulares
- **Multi-Runtime** - Funciona com Node.js, Bun e Deno

## Início Rápido {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Métodos Interceptados:**

O executor intercepta estes métodos do Kysely para aplicar plugins:

- `selectFrom(table)` - Consultas SELECT
- `insertInto(table)` - Consultas INSERT
- `updateTable(table)` - Consultas UPDATE
- `deleteFrom(table)` - Consultas DELETE
- `replaceInto(table)` - Consultas REPLACE do MySQL
- `mergeInto(table)` - Consultas SQL MERGE (Kysely 0.28+)

**Formas de referência de tabela:**

Toda forma em string que o Kysely aceita é compreendida — os plugins sempre recebem o nome da tabela *base* para que as allowlists continuem correspondendo, além do alias para a qualificação correta de colunas:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → adiciona `context.schema = 'auth'`
- `['users as u', 'posts']` (cross join) → os plugins são executados uma vez por entrada
- Argumentos de subconsulta / dynamic-builder passam sem interceptação

Plugins que adicionam condições de coluna devem qualificar com `context.alias ?? context.table` (uma vez que uma tabela recebe um alias, o SQL expõe apenas o alias como nome de correlação). A expressão bruta está disponível em `context.tableExpression`, e `parseTableReference(expression)` é exportada para ferramentas personalizadas.

**Instâncias derivadas (cobertura do kysely 0.29):**

APIs do Kysely que retornam instâncias derivadas são re-envolvidas, portanto a interceptação de plugins nunca é perdida silenciosamente:

- `withSchema()` — re-proxied com contexto de schema (com cache LRU)
- `with()` / `withRecursive()` — callbacks de CTE recebem um criador com suporte a plugins; a forma de expressão direta do kysely 0.29 (`with(name, query)`) passa diretamente
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — re-proxied
- `withPlugin()` / `withoutPlugins()` mantêm os interceptadores do Kysera. `withoutPlugins()` remove os plugins do Kysely, incluindo o schema definido por `withSchema()`. Reaplique esse escopo antes de fazer uma consulta específica de schema.
- `transaction()` — superfície completa do builder incluindo `setIsolationLevel()` e `setAccessMode()`; o callback recebe uma transação com suporte a plugins
- `startTransaction()` — transações controladas têm suporte a plugins, incluindo transações retornadas pelos comandos `savepoint()` / `rollbackToSavepoint()` / `releaseSavepoint()`
- `connection()` — o callback recebe uma instância de conexão única com suporte a plugins

Todos os outros métodos do Kysely passam inalterados (getters nativos `#private` como `db.schema`, `db.fn`, `db.dynamic` funcionam corretamente através do proxy).

## Funções Principais {#core-functions}

### createExecutor {#createexecutor}

Cria um executor com suporte a plugins e inicialização assíncrona de plugins.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Parâmetros:**

- `db` - Instância do banco de dados Kysely
- `plugins` - Array de plugins a serem aplicados (padrão: `[]`)
- `config.enabled` - Habilita/desabilita a interceptação de plugins em tempo de execução (padrão: `true`)

**Retorno:** `KyseraExecutor<DB>` - Wrapper do Kysely com suporte a plugins

**Exemplo:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Inicialização de Plugins:**

Os plugins são:

1. Validados quanto a conflitos e dependências
2. Ordenados por prioridade e dependências (ordenação topológica)
3. Inicializados através do hook de ciclo de vida `onInit` (assíncrono)
4. Armazenados em cache para interceptação eficiente

**Desempenho:**

- **Sem plugins / sem interceptadores:** Retorna um Proxy leve que adiciona as propriedades marcadoras `__kysera*` e ignora totalmente a interceptação de consultas (sobrecarga próxima de zero). APIs de instâncias derivadas (`transaction()`, `connection()`, `withSchema()`, `with()`) ainda retornam instâncias re-envolvidas para que os marcadores e plugins sejam preservados
- **Com interceptadores:** Usa Proxy otimizado com cache de métodos

### destroyExecutor {#destroyexecutor}

Destrói um executor e chama os hooks de limpeza de todos os plugins.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Parâmetros:**

- `executor` - Instância `KyseraExecutor` a ser destruída

**Retorno:** `Promise<void>` - Resolve quando todos os hooks `onDestroy` dos plugins forem concluídos

**Exemplo:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Casos de Uso:**

- Encerramento da aplicação - limpar recursos de plugins (conexões, timers, etc.)
- Testes - garantir estado limpo entre os testes
- Hot reloading - destruir o executor antigo antes de criar um novo
- Gerenciamento de recursos - liberar explicitamente recursos de plugins

**Comportamento:**

- Chama o hook `onDestroy()` para cada plugin em ordem reversa (dependências por último)
- Ignora plugins sem o hook `onDestroy`
- Erros nos hooks `onDestroy` são coletados — todos os hooks ainda são executados e, ao final, um único erro agregado é lançado
- Chamar múltiplas vezes invocará os hooks `onDestroy` novamente -- certifique-se de chamá-lo apenas uma vez

### createExecutorSync {#createexecutorsync}

Versão síncrona de `createExecutor` que ignora a inicialização assíncrona de plugins.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Parâmetros:**

- `db` - Instância do banco de dados Kysely
- `plugins` - Array de plugins a serem aplicados (padrão: `[]`)
- `config.enabled` - Habilita/desabilita a interceptação de plugins (padrão: `true`)

**Retorno:** `KyseraExecutor<DB>` - Wrapper do Kysely com suporte a plugins

**Exemplo:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Casos de Uso:**

- Plugins sem hooks `onInit`
- Caminhos de inicialização críticos em desempenho
- Cenários de teste onde a inicialização não é necessária

**Limitações:**

- Não chama os hooks `plugin.onInit()`
- Plugins que exigem inicialização assíncrona não funcionarão corretamente

### isKyseraExecutor {#iskyseraexecutor}

Type guard para verificar se um valor é um `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Parâmetros:**

- `value` - Instância `Kysely` ou `KyseraExecutor` a ser verificada

**Retorno:** `true` se o valor for um `KyseraExecutor`, `false` caso contrário

**Exemplo:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Obtém a lista de plugins de um `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Parâmetros:**

- `executor` - Instância `KyseraExecutor`

**Retorno:** Array de plugins na ordem de execução

**Exemplo:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Obtém a instância bruta do Kysely de um executor, ignorando os interceptadores de plugins.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Parâmetros:**

- `executor` - Instância `Kysely` ou `KyseraExecutor`

**Retorno:** Instância bruta do Kysely sem interceptação de plugins

**Exemplo:**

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

- Consultas internas de plugins que não devem disparar interceptadores
- Evitar filtragem dupla (ex.: plugin de soft-delete verificando seus próprios registros)
- Operações administrativas que precisam de acesso total ao banco de dados
- Consultas críticas em desempenho onde a sobrecarga de plugins deve ser evitada

**Segurança:**

Use com cautela - ignorar plugins pode expor registros excluídos, violar políticas de RLS, etc.
**Prefira `withPluginMetadata` quando precisar desativar o comportamento de apenas UM plugin** — `getRawDb` desabilita todos os plugins de uma vez.

### withPluginMetadata {#withpluginmetadata}

Deriva um executor cujos contextos de plugin começam com os metadados fornecidos — a alternativa segura e com escopo definido ao `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Parâmetros:**

- `executor` - Instância `Kysely` ou `KyseraExecutor` (retornada inalterada quando não for um `KyseraExecutor`)
- `metadata` - Metadados base mesclados em cada `QueryBuilderContext.metadata`

**Exemplo:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Casos de Uso:**

- Consultas internas de plugins que devem ignorar apenas o predicado do próprio plugin (o `findAllWithDeleted`/`restore`/`hardDelete` do soft-delete usa exatamente isso)
- Passagem de flags *comportamentais* por chamada que um plugin lê de `context.metadata`

:::danger{title="Contrato de segurança para autores de plugins"}
Este canal é acessível por qualquer chamador que detenha o executor, **sem qualquer contexto de autenticação**. Os plugins podem honrar desativações comportamentais aqui (visibilidade de linhas com soft-delete, verbosidade), mas **nunca** devem honrar contornos de segurança. O `@kysera/rls` ignora deliberadamente este canal por completo — seus únicos contornos são vinculados ao contexto e auditáveis (`ctx.auth.isSystem`, `bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Envolve uma transação com plugins de um executor.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Parâmetros:**

- `trx` - Instância de transação do Kysely
- `plugins` - Array de plugins a serem aplicados

**Retorno:** `KyseraTransaction<DB>` - Transação com suporte a plugins

**Exemplo:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Observação:** Geralmente não é necessário - `executor.transaction()` envolve transações automaticamente.

### applyPlugins {#applyplugins}

Aplica plugins manualmente a um query builder.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Parâmetros:**

- `qb` - Instância do query builder
- `plugins` - Array de plugins a serem aplicados
- `context` - Contexto da consulta (operation, table, metadata)

**Retorno:** Query builder modificado

**Exemplo:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Casos de Uso:**

- Construção dinâmica de consultas onde a interceptação automática não funciona
- Padrões personalizados de query builder
- Testar o comportamento de plugins isoladamente

### validatePlugins {#validateplugins}

Valida plugins quanto a conflitos, dependências e dependências circulares.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Parâmetros:**

- `plugins` - Array de plugins a serem validados

**Lança:** `PluginValidationError` se a validação falhar

**Exemplo:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Verificações de Validação:**

1. **Nomes Duplicados** - Cada plugin deve ter um nome único
2. **Dependências Ausentes** - Todas as dependências devem estar registradas
3. **Conflitos** - Plugins conflitantes não podem ser carregados juntos
4. **Dependências Circulares** - O grafo de dependências deve ser acíclico

**Tipos de Erro:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Resolve a ordem de execução dos plugins usando ordenação topológica com prioridade.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Parâmetros:**

- `plugins` - Array de plugins a serem ordenados

**Retorno:** Array ordenado de plugins na ordem de execução

**Exemplo:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Algoritmo de Ordenação:**

1. **Ordenação Topológica** - Plugins com dependências são executados após suas dependências
2. **Prioridade** - Dentro do mesmo nível, maior prioridade é executada primeiro (padrão: 0)
3. **Desempate** - Ordem alfabética por nome para estabilidade

**Diretrizes de Prioridade:**

- **1100**: Plugins de schema/contexto - estabelecem o contexto antes que qualquer outra coisa seja executada
- **1000**: Plugins de segurança (RLS) - devem filtrar antes que outros plugins vejam os dados
- **500**: Plugins de filtro (soft-delete) - visibilidade de linhas
- **100**: Plugins de transformação (timestamps) - modificam valores
- **50**: Plugins de auditoria - capturam o estado final
- **0**: Plugins padrão (padrão)

### parseTableReference {#parsetablereference}

Faz o parse de uma string de expressão de tabela exatamente da maneira que o Kysely faz. Útil para plugins personalizados e ferramentas que precisam resolver nomes base de tabelas a partir de expressões.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Exemplos:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Espelhando a própria gramática do Kysely (`parseAliasedTable`), o separador de alias é a string literal em **minúsculas** `' as '` — `'users AS u'` não é dividido — e o separador de schema é `.`.
## Tipos {#types}

### Plugin {#plugin}

Interface de plugin para estender a funcionalidade do Kysera.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**Empacotamento de erros em interceptQuery:**

Se o método `interceptQuery` de um plugin lançar um erro, o executor o empacota em um `Error` genérico com informações de contexto; o erro original é preservado em `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Isso se aplica tanto à interceptação automática (via proxy) quanto às chamadas manuais de `applyPlugins()`. Devido ao empacotamento, verificações `instanceof` contra a classe de erro do próprio plugin devem ser feitas em `error.cause`, e não no erro capturado diretamente. (Erros lançados a partir de `onInit` são empacotados de forma diferente — em um `PluginValidationError` do tipo `INITIALIZATION_FAILED`.)

**Hooks de Plugin:**

| Hook               | Quando é chamado                              | Caso de uso                             |
| ------------------ | --------------------------------------------- | --------------------------------------- |
| `onInit`           | Uma vez durante `createExecutor`              | Configuração, validação, checagem de schema |
| `onDestroy`        | Durante a limpeza (manual ou encerramento)    | Fechar conexões, liberar recursos       |
| `interceptQuery`   | Antes da execução da consulta                 | Adicionar cláusulas WHERE, modificar consultas |
| `extendRepository` | Criação do repositório (apenas padrão Repository) | Adicionar métodos personalizados      |

**Exemplo:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

Contexto passado para os hooks `interceptQuery`.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Contexto de Schema:**

Quando `executor.withSchema()` é usado, a propriedade `schema` contém o nome do schema atual. Isso permite que os plugins ajustem seu comportamento com base no contexto do schema:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Exemplo:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Uso de Metadados:**

O objeto `metadata` serve a dois propósitos: plugins podem gravar valores que outros plugins na cadeia leem, e o código da aplicação pode preenchê-lo via `withPluginMetadata(executor, {...})` para desativar seletivamente o comportamento de um plugin específico (por exemplo, `{ includeDeleted: true }` para soft-delete).

:::note{title="Contrato de segurança"}
O canal de metadados pode ser acessado por qualquer chamador que detenha o executor, sem
nenhum contexto de autenticação. Plugins podem respeitar desativações *comportamentais* vindas dele
(visibilidade de linhas, verbosidade, ...), mas NÃO devem respeitar desvios de segurança —
`@kysera/rls` ignora deliberadamente esse canal por completo.
:::

Plugins podem usar `context.metadata` para se comunicar:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Tipo wrapper do Kysely com suporte a plugins.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Propriedades:**

- `__kysera` - Marcador de tipo (sempre `true`)
- `__plugins` - Plugins registrados em ordem de execução
- `__rawDb` - Instância bruta do Kysely ignorando interceptadores
- `__schema` - Contexto de schema atual (quando `withSchema()` é usado)

**Exemplo:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Tipo wrapper de Transaction com suporte a plugins.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Transações criadas a partir de `KyseraExecutor` herdam plugins automaticamente:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Configuração para criação do executor.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Exemplo:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Erro lançado quando a validação de plugin falha.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Exemplo:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Interface base para objetos semelhantes a repositórios que podem ser estendidos por plugins.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Esta interface representa o contrato mínimo que um objeto semelhante a repositório deve cumprir para ser estendido por plugins. Ela foi projetada para funcionar tanto com o padrão `@kysera/repository` quanto com implementações personalizadas de repositório.

### isRepositoryLike {#isrepositorylike}

Type guard para verificar se um objeto é semelhante a um repositório.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Parâmetros:**

- `obj` - O objeto a ser verificado

**Retorno:** `true` se o objeto for semelhante a um repositório, `false` caso contrário

**Exemplo:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Métodos Interceptados {#intercepted-methods}

O executor intercepta estes métodos do Kysely para aplicar plugins:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

O mapeamento de método para operação é tratado internamente:

| Método           | Operação    |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Interceptação de Métodos:**

| Método do Kysely         | Tipo de Operação | Plugins Aplicados |
| ------------------------ | ---------------- | ----------------- |
| `selectFrom(table)`      | `'select'`       | ✅ Sim            |
| `insertInto(table)`      | `'insert'`       | ✅ Sim            |
| `updateTable(table)`     | `'update'`       | ✅ Sim            |
| `deleteFrom(table)`      | `'delete'`       | ✅ Sim            |
| `replaceInto(table)`     | `'replace'`      | ✅ Sim            |
| `mergeInto(table)`       | `'merge'`        | ✅ Sim            |
| Métodos não listados acima | N/A            | ❌ Passa direto (vinculado ao alvo) |

**O que isso significa:**

- Apenas métodos que iniciam a partir de uma tabela disparam a interceptação de plugins
- Métodos do builder (`.where()`, `.select()`, `.join()`, etc.) passam sem alterações
- Métodos de execução (`.execute()`, `.executeTakeFirst()`) passam sem alterações
- Métodos de schema (`.schema`, `.introspection`) passam sem alterações
- Métodos de instância derivada (`withSchema()`, `transaction()`, `with()`, ...) são reempacotados para que a interceptação nunca seja perdida silenciosamente — consulte a lista de instâncias derivadas em [Início Rápido](#quick-start)

**Exemplo:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Limitações {#limitations}

Embora o executor forneça recursos poderosos de plugins, há algumas limitações a serem observadas:

### 1. Template Strings SQL {#1-sql-template-strings-sql}

Template strings de SQL bruto ignoram completamente a interceptação de plugins:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Alternativa:** Use os métodos do query builder do Kysely em vez de SQL bruto quando plugins forem necessários.

### 2. CTEs (Common Table Expressions) {#2-ctes-common-table-expressions}

CTEs que usam `.with()` e `.withRecursive()` **são** interceptadas. O executor envolve o callback para que consultas dentro da definição da CTE passem pelo proxy de plugins, e o resultado de `.with()` também é envolvido:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Construção Dinâmica de Consultas {#3-dynamic-query-building}

Consultas construídas fora do contexto do executor não recebem interceptação de plugins:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Alternativa:** Sempre inicie consultas a partir do executor, e não da instância bruta do banco de dados.

### 4. Subconsultas {#4-subqueries}

Subconsultas criadas com `.selectFrom()` dentro de expressões não disparam interceptação:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Alternativa:** Use joins em vez de subconsultas, ou aplique manualmente os filtros dos plugins.

### 5. Introspecção de Schema {#5-schema-introspection}

Os métodos de introspecção de schema do Kysely ignoram plugins:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Observação:** Este é o comportamento esperado — a introspecção trata apenas de metadados e não deve ser filtrada.

## Padrões de Uso {#usage-patterns}

### Com o Padrão Repository {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### Com o Padrão DAL {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Propagação de Transações {#transaction-propagation}

Plugins são propagados automaticamente através de transações:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Ignorando Plugins {#bypassing-plugins}

Use `getRawDb` para ignorar interceptadores de plugins:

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

### Exemplo de Plugin Personalizado {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Arquitetura {#architecture}

### Como Funciona {#how-it-works}

O executor usa estratégias diferentes com base na configuração de plugins:

**1. Caminho Apenas com Marcadores** (sem plugins, ou nenhum plugin possui `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

A instância nunca é mutada com `Object.assign` — o Kysely depende de campos
`#private`, e mutar a instância do chamador vazaria os marcadores para ela.
`__plugins` sempre reflete os plugins que você passou (eles ainda podem fornecer
`extendRepository` ou hooks de ciclo de vida mesmo sem interceptadores).

Mesmo nesse caminho, nem tudo é encaminhado de forma bruta: APIs de instância derivada
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) ainda retornam
instâncias reempacotadas para que os marcadores e plugins sobrevivam à derivação. Métodos simples
de consulta são vinculados à instância subjacente do Kysely e repassados diretamente.

**2. Caminho com Proxy** (com interceptadores):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Métodos Interceptados {#intercepted-methods-1}

Estes métodos disparam a interceptação de plugins:

| Método               | Operação    | Contexto                  |
| -------------------- | ----------- | ------------------------- |
| `selectFrom(table)`  | `'select'`  | Query builder para SELECT |
| `insertInto(table)`  | `'insert'`  | Query builder para INSERT |
| `updateTable(table)` | `'update'`  | Query builder para UPDATE |
| `deleteFrom(table)`  | `'delete'`  | Query builder para DELETE |
| `replaceInto(table)` | `'replace'` | Query builder para REPLACE|
| `mergeInto(table)`   | `'merge'`   | Query builder para MERGE  |

Métodos não listados acima passam sem interceptação (vinculados ao alvo); métodos de instância derivada (`withSchema()`, `transaction()`, `with()`, ...) retornam instâncias reempacotadas para que os plugins nunca sejam perdidos silenciosamente.

:::note{title="Interceptação dentro de common table expressions"}
Em `with()` e `withRecursive()`, o callback recebe um criador de consultas com suporte a plugins. Uma leitura de tabela física como `qb.selectFrom('users')` dentro desse callback executa os interceptadores de consulta. Uma leitura subsequente não qualificada do nome da CTE os ignora, de modo que o executor nunca adiciona um filtro extra ao resultado da CTE.

Uma tabela física qualificada por schema ou um alvo de escrita ainda recebe interceptação mesmo que uma CTE tenha o mesmo nome. Uma expressão pré-construída passada diretamente para `with()` mantém as regras do builder que a criou. Construa-a por meio do executor para aplicar os filtros do Kysera.
:::

### Ciclo de Vida dos Plugins {#plugin-lifecycle}

1. **Validação** - `validatePlugins()` verifica conflitos, dependências e dependências circulares
2. **Ordenação** - `resolvePluginOrder()` realiza ordenação topológica com prioridade
3. **Inicialização** - O `onInit()` de cada plugin é chamado em ordem (assíncrono)
4. **Filtragem** - Apenas plugins com `interceptQuery` são armazenados em cache como interceptadores
5. **Execução** - Interceptadores aplicados a cada chamada de método interceptado

### Tratamento de Transações {#transaction-handling}

Transações herdam plugins automaticamente:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

O empacotamento manual também é suportado via `wrapTransaction(trx, plugins)`.

Observe que os builders de transação e conexão empacotados são estruturalmente
compatíveis com os builders do Kysely, mas **não** são `instanceof` deles; quando uma
biblioteca exige as classes nativas, `__rawDb` é a válvula de escape. Seus
tipos são exportados como `WrappedTransactionBuilder<DB>` (de
`executor.transaction()`, com `setAccessMode` / `setIsolationLevel` /
`execute`) e `WrappedControlledTransactionBuilder<DB>` (de
`executor.startTransaction()`) para uso em suas próprias assinaturas.

## Desempenho {#performance}

### Caminhos Rápidos sem Overhead {#zero-overhead-fast-paths}

O executor usa múltiplas estratégias de otimização:

1. **Sem plugins / sem interceptadores:** Retorna um Proxy apenas com marcadores (overhead próximo de zero)
2. **Com interceptadores:** Usa um Proxy otimizado com:
   - Cache de métodos (evita chamadas repetidas de `.bind()`)
   - Consultas baseadas em `Set` (O(1) em vez de O(n))
   - Métodos interceptados em cache
   - Wrapper de transação em cache

### Benchmarks {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Plugin de Schema {#schema-plugin}

O pacote executor inclui um Plugin de Schema integrado para gerenciamento unificado de schemas em todas as consultas.

### schemaPlugin {#schemaplugin}

Cria um plugin de gerenciamento de schemas com recursos de validação e resolução.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Exemplos de Uso {#usage-examples}

**Uso básico com schema padrão:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Apenas validação e metadados — sem reescrita de consultas"}
O `schemaPlugin` **não** reescreve consultas para outro schema. Seu `interceptQuery` apenas valida o schema (em relação a `allowedSchemas`) e registra o schema resolvido em `context.metadata.__resolvedSchema` para plugins subsequentes. Para realmente rotear consultas para um schema, use `executor.withSchema('...')` — como no exemplo multi-tenant abaixo.
:::

**Com lista de permissões (whitelist) de schemas permitidos:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Multi-tenant com whitelist de schemas:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Resolução dinâmica de schema (metadados por consulta):**

Use `resolveSchema` para calcular o *schema resolvido* por consulta — para validação e para consumo por plugins subsequentes. Isso não altera em qual schema o SQL é executado:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

O valor resolvido é validado contra `allowedSchemas` (lançando um erro ou aplicando fallback conforme `strictValidation`) e armazenado em `context.metadata.__resolvedSchema`, onde plugins de segurança ou filtragem podem lê-lo por meio de `getResolvedSchema()`. Para o roteamento real de schema, combine com `executor.withSchema()`.

**Com validação de schema:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Função utilitária para obter o schema resolvido a partir dos metadados do contexto da consulta.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Usada por outros plugins para acessar o schema resolvido:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Erro lançado quando a validação do schema falha.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Exemplo:**

Quando lançado a partir de `interceptQuery`, o executor encapsula o erro em um `Error` genérico com o erro original disponível em `error.cause` (consulte [Encapsulamento de Erros em interceptQuery](#plugin)) — portanto, verifique `error.cause`:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

Durante `createExecutor()` (ou seja, lançado a partir de `onInit`, por exemplo, um `defaultSchema` inválido), o erro aparece como um `PluginValidationError` do tipo `INITIALIZATION_FAILED`.

### Detalhes do Plugin {#plugin-details}

- **Nome:** `@kysera/schema`
- **Versão:** `1.0.0`
- **Prioridade:** `1100` (camada CONTEXT — deliberadamente acima de SECURITY/RLS em 1000)

A prioridade na camada CONTEXT garante que o contexto de schema seja resolvido antes que plugins de segurança como RLS (prioridade 1000) e plugins de filtragem como soft-delete (prioridade 500) processem a consulta, para que possam ler `metadata.__resolvedSchema`.

## Veja Também {#see-also}

- [API de Repository](/pt-br/docs/api/repository) - Referência do padrão Repository
- [API de DAL](/pt-br/docs/api/dal) - Referência da Camada Funcional de Acesso a Dados (DAL)
- [Visão Geral de Plugins](/pt-br/docs/plugins/overview) - Visão geral do sistema de plugins
- [Guia de Criação de Plugins](/pt-br/docs/plugins/authoring-guide) - Criando plugins personalizados
- [Plugin de Soft Delete](/pt-br/docs/api/soft-delete) - Funcionalidade de soft delete
- [Plugin de RLS](/pt-br/docs/api/rls) - Row-Level Security
