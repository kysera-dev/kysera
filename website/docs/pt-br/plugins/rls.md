---
title: "Segurança em Nível de Linha"
description: "Plugin de segurança em nível de linha para aplicações multi-tenant"
slug: "/pt-br/docs/plugins/rls"
locale: "pt-br"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Plugin de Segurança em Nível de Linha (RLS) {#row-level-security-rls-plugin}

Implemente políticas declarativas de autorização para aplicações multi-tenant com transformação automática de consultas usando `AsyncLocalStorage` para propagação de contexto.

O plugin de RLS utiliza a interface unificada de Plugin do `@kysera/executor` e funciona com ambos os padrões **Repository** e **DAL** por meio da interceptação de consultas.

:::caution{title="Mudança Incompatível na v0.8.0"}
**SEGURANÇA: `requireContext` agora tem `true` como padrão (seguro por padrão)**

A partir da v0.8.0, o plugin de RLS exige um contexto RLS por padrão. Se você estiver atualizando de uma versão anterior e sua aplicação permitir consultas sem contexto RLS (por exemplo, jobs em segundo plano, operações do sistema), será necessário configurar o plugin explicitamente:

```typescript
// Option 1: Use system context for privileged operations (recommended)
await rlsContext.asSystemAsync(async () => {
  await postRepo.findAll() // Runs with full access
})

// Option 2: Disable requireContext and allow unfiltered queries (use with caution)
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,      // Don't throw on missing context
  allowUnfilteredQueries: true // Allow unfiltered access (SECURITY RISK)
})
```

**Essa alteração evita vazamentos acidentais de dados garantindo que todas as consultas tenham um contexto RLS adequado.**

Consulte [Migração da v0.7](#migration-from-v07) para mais detalhes.
:::


## Instalação {#installation}

```bash
npm install @kysera/rls
```

`kysely` e `@kysera/executor` são peer dependencies **obrigatórias**. `@kysera/repository` é uma peer dependency opcional — instale-a quando utilizar o padrão Repository (`createORM`), o que habilita as verificações de política em nível de valor e as extensões de repositório descritas abaixo. `zod` é opcional e necessário apenas para o subpath de validação `@kysera/rls/schema`.

## Uso Básico {#basic-usage}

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
      filter('read', ctx => ctx.auth.roles.includes('admin') ? {} : { status: 'published' }),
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

## Configuração {#configuration}

### Opções do Plugin {#plugin-options}

```typescript
interface RLSPluginOptions<DB = unknown> {
  schema: RLSSchema<DB> // RLS policy schema (required)

  // Table selection
  tables?: string[]        // Whitelist: only these tables get RLS (takes precedence over excludeTables)
  excludeTables?: string[] // Tables to exclude from RLS

  // Security settings
  requireContext?: boolean          // Require RLS context (default: true)
  allowUnfilteredQueries?: boolean  // Allow queries without context (default: false)

  // Bypass options
  bypassRoles?: string[]  // Roles that bypass RLS for all tables

  // Logging & debugging
  logger?: KyseraLogger                          // Logger instance
  auditDecisions?: boolean                       // Log policy decisions
  onViolation?: (violation: RLSPolicyViolation) => void // Custom violation handler

  // Configuration
  primaryKeyColumn?: string  // Primary key column name (default: 'id')
  maxBulkRowChecks?: number  // Per-row policy evaluation bound for bulk mutations (default: 1000)

  // Conditional policy activation (see "Conditional Policy Activation")
  activation?: {
    environment?: string // Environment for whenEnvironment gates (default: NODE_ENV)
    features?: Set<string> | string[] | Record<string, unknown> // Feature flags for whenFeature gates
    meta?: Record<string, unknown> // Static activation metadata; per-request ctx.meta overrides on conflict
  }
}
```

Para validar essas opções em tempo de execução, o subpath opcional `@kysera/rls/schema` (requer `zod`) exporta `RLSPluginOptionsSchema` juntamente com seus tipos `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Configuração de Segurança (v0.8.0+) {#security-configuration-v080}

O plugin de RLS oferece múltiplos modos de segurança para equilibrar proteção e flexibilidade:

#### Modo Seguro (Padrão - Recomendado) {#secure-mode-default---recommended}

**Configuração:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Comportamento:**
- **Contexto ausente lança `RLSContextError`** - impede o acesso sem filtro ao banco de dados
- Garante que todas as consultas tenham o contexto de usuário adequado
- **Recomendado para aplicações em produção**

**Quando usar:** SaaS multi-tenant, aplicações voltadas ao usuário final e qualquer sistema em que o isolamento de dados seja crítico.

#### Modo de Operações do Sistema {#system-operations-mode}

**Configuração:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Comportamento:**
- Contexto ausente permite acesso sem filtro
- Nenhum erro é lançado
- **Use com cautela** - pode expor dados entre limites de tenants

**Quando usar:** Jobs em segundo plano, tarefas de manutenção do sistema, migrações de dados e cron jobs que não possuem contexto de usuário.

**Alternativa melhor:** Use o contexto de sistema em vez disso:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Modo Defensivo {#defensive-mode}

**Configuração:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Comportamento:**
- Contexto ausente registra um aviso e **retorna resultados vazios** — leituras retornam vazias e UPDATE/DELETE são restringidos para não corresponder a nenhuma linha
- Seguro, porém não lança erros
- Útil durante a migração para RLS

**Quando usar:** Transição de aplicações legadas para RLS e caminhos de código mistos com adoção gradual.

#### Matriz de Segurança {#security-matrix}

| requireContext | allowUnfilteredQueries | Comportamento com Contexto Ausente                               | Caso de Uso                  |
|----------------|------------------------|------------------------------------------------------------------|------------------------------|
| `true` (padrão) | N/A                   | **Lança `RLSContextError`** (seguro)                             | Apps em produção (padrão)    |
| `false`        | `false` (padrão)       | **Retorna resultados vazios; UPDATE/DELETE não afetam linhas** (seguro) | Migração de RLS, defensivo   |
| `false`        | `true`                 | **Permite acesso sem filtro** (⚠️ inseguro)                      | Jobs em segundo plano, migrações |

:::danger{title="Aviso de Segurança"}
Só utilize `allowUnfilteredQueries: true` se você:
1. Compreender as implicações de segurança
2. Tiver outros controles de segurança implementados (por exemplo, isolamento de rede)
3. Estiver executando jobs em segundo plano ou operações do sistema sem contexto de usuário
4. Não puder usar `rlsContext.asSystemAsync()` para bypass explícito

**Essa configuração pode expor dados sensíveis entre limites de tenants. Sempre que possível, use o contexto de sistema.**
:::

#### Exemplos {#examples}

**Aplicação SaaS em Produção:**
```typescript
// Secure by default
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])

// All requests must have context
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles
      },
      timestamp: new Date()
    },
    next
  )
})
```

**Job em Segundo Plano (Opção 1 - Recomendada):**
```typescript
// Use system context explicitly
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }) // Keep secure defaults
])
const postRepo = orm.createRepository(createPostRepository)

// In your cron job
async function cleanupExpiredPosts() {
  await rlsContext.runAsync(
    {
      auth: {
        userId: 'system',
        roles: [],
        isSystem: true // Explicit bypass
      },
      timestamp: new Date()
    },
    async () => {
      // Full access with clear intent
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**Job em Segundo Plano (Opção 2 - Menos Segura):**
```typescript
// Allow unfiltered queries (use with caution)
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,
    allowUnfilteredQueries: true
  })
])
const postRepo = orm.createRepository(createPostRepository)

// No context needed but less explicit
async function cleanupExpiredPosts() {
  // Runs without RLS filtering
  const expired = await postRepo.findAll()
  // ... cleanup logic
}
```

### Opções de Schema de Tabela {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Cada elemento de `policies` é uma `PolicyDefinition` — uma única interface compartilhada por todos os tipos de política (não há interfaces específicas por tipo):

```typescript
interface PolicyDefinition {
  type: PolicyType // 'allow' | 'deny' | 'filter' | 'validate'
  operation: Operation | Operation[] // 'read' | 'create' | 'update' | 'delete' | 'all'
  condition: PolicyCondition // returns boolean for allow/deny/validate, a conditions object for filter
  name?: string // Used in error messages, audit logs, and overridePolicy()
  priority?: number // Higher runs first (default 0; deny defaults to 100)
  using?: string // Native RLS only: SQL for the USING clause
  withCheck?: string // Native RLS only: SQL for the WITH CHECK clause
  role?: string // Native RLS only: target database role
  hints?: PolicyHints // Performance optimization hints
}
```

Você raramente escreverá essas definições manualmente — os [construtores de políticas](#policy-builders) abaixo as retornam.

### Comparação das Opções de Bypass {#bypass-options-comparison}

**Bypass em nível de plugin** (`excludeTables`, `bypassRoles`):

- Aplica-se globalmente a **todas as tabelas**
- Definido no momento da inicialização do plugin
- Útil para excluir tabelas do sistema ou papéis de superadministrador

**Bypass em nível de tabela** (`skipFor`):

- Aplica-se apenas a uma **tabela específica**
- Definido na definição de schema da tabela
- Útil para acesso administrativo específico de uma tabela

<!-- doc-snippet: skip -->
```typescript
// Example: Using both levels
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    excludeTables: ['migrations', 'system_config'],  // Global: Skip these tables entirely
    bypassRoles: ['superadmin'],                      // Global: Superadmins bypass all RLS
  })
])

const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [...],
    skipFor: ['hr_admin'],  // Table-specific: HR admins bypass RLS on users table only
  },
  posts: {
    policies: [...],
    skipFor: ['content_admin'],  // Content admins bypass RLS on posts table only
  },
})
```

## Construtores de Políticas {#policy-builders}

Todos os quatro construtores aceitam um argumento final opcional `options?: PolicyOptions` e retornam uma `ConditionalPolicyDefinition` (uma `PolicyDefinition` que pode carregar adicionalmente uma condição de ativação):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Concede permissão com base em uma condição. Retorna `true` para permitir o acesso e `false` para negar.

```typescript standalone
import { allow } from '@kysera/rls'

// Authors can update their own posts
allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId)

// Admins can do anything
allow(['read', 'create', 'update', 'delete'], ctx => ctx.auth.roles.includes('admin'))

// Multiple operations with options
allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
  name: 'ownership-policy',
  priority: 10
})
```

**Operações:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` ou um array de operações.

### deny {#deny}

Nega explicitamente o acesso. Tem precedência sobre políticas `allow`. Retorna `true` para negar o acesso.

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Prevent banned users from any access
deny('all', ctx => ctx.auth.attributes?.banned === true, {
  name: 'block-banned-users',
  priority: 200 // High priority for deny policies
})

// Deny all access (no condition defaults to always deny)
deny('all')
```

**Prioridade:** Políticas `deny` têm prioridade padrão `100` (maior que a das políticas `allow`).

### filter {#filter}

Adiciona condições `WHERE` às consultas. Retorna um objeto com pares coluna-valor. Os predicados de filtro são aplicados às consultas `SELECT` **e ao escopo de linhas das instruções `UPDATE` e `DELETE`** — o registro de políticas ignora a operação declarada ao coletar filtros, portanto um `filter('read', ...)` também restringe quais linhas um `UPDATE` ou `DELETE` pode atingir.

:::warning{title="Apenas Síncrono"}
**As condições de filtro devem ser funções síncronas.** Políticas de filtro assíncronas não são suportadas porque os filtros são aplicados diretamente aos query builders no momento da construção da consulta. Use políticas `allow()` ou `validate()` se precisar de operações assíncronas.
:::

```typescript
// Tenant isolation
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))

// Status-based filtering
filter('read', ctx =>
  ctx.auth.roles?.includes('admin')
    ? {} // Admins see everything
    : { status: 'active', visibility: 'public' }
)

// Multiple conditions
filter('read', ctx => ({
  tenant_id: ctx.auth.tenantId ?? [],
  deleted_at: null,
  status: 'published'
}))

// Arrays become IN (...) clauses — there is no $in operator
filter('read', ctx => ({ organization_id: ctx.auth.organizationIds ?? [] }))
```

**Operações:** Apenas `'read'` ou `'all'` (que se torna `'read'`).

**Valores de condição:** valores simples são compilados para comparações `=` e `null` para `IS NULL`. Passe um array diretamente para obter uma cláusula SQL `IN` — um array vazio produz uma condição impossível, de modo que a consulta não retorna nenhuma linha. Uma condição cujo valor seja `undefined` não corresponde a nenhuma linha. Omita uma chave explicitamente quando uma política permitir deliberadamente um escopo mais amplo. Retornar `{}` não adiciona nenhuma restrição a partir daquele filtro.

### validate {#validate}

Valida os dados de entrada antes das operações de criação/atualização. Retorna `true` se os dados forem válidos e `false` caso contrário.

```typescript standalone
import { validate } from '@kysera/rls'

// Users can only create posts for themselves
validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId)

// Validate tenant_id matches user's tenant
validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)

// Validate status transitions
validate('update', ctx => {
  if (typeof ctx.data !== 'object' || ctx.data === null) return false
  if (!('status' in ctx.data)) return true
  const validStatuses = ['draft', 'published', 'archived']
  return typeof ctx.data.status === 'string' && validStatuses.includes(ctx.data.status)
})
```

**Operações:** `'create'`, `'update'` ou `'all'` (expande para criação e atualização).

## Definição de Schema {#schema-definition}

```typescript standalone
import { defineRLSSchema, filter, allow, mergeRLSSchemas } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number; author_id: number }
  audit_logs: { id: number; tenant_id: number }
  public_content: { id: number }
}

const rlsSchema = defineRLSSchema<Database>({
  // Table-specific policies
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true // Deny operations not explicitly allowed
  },

  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(
        ['update', 'delete'],
        ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId ||
          auth.roles.includes('admin')
      )
    ]
  },

  // Admin table with role-based bypass
  audit_logs: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))],
    skipFor: ['admin', 'superuser'], // Admins can see all audit logs
    defaultDeny: true
  },

  // To leave a table without RLS, omit it from the schema entirely
  // (or list it in excludeTables). To keep it listed with full access:
  public_content: { policies: [], defaultDeny: false }
})

// Merge multiple schemas
const readAccess = defineRLSSchema<Database>({
  posts: { policies: [allow('read', ctx => ctx.auth.roles.includes('member'))] }
})
const fullSchema = mergeRLSSchemas<Database>(rlsSchema, readAccess)
```

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` valida o schema e o retorna; as chaves de tabela têm seu tipo restrito às tabelas de `DB`. Cada tabela listada deve fornecer `policies` como um **array** — qualquer outra coisa (por exemplo, `public_content: {}`) lança `RLSSchemaError`. Um array vazio `policies: []` por si só também não concede acesso total: com o padrão `defaultDeny: true`, mutações nessa tabela são negadas porque nenhuma política `allow` jamais corresponderá. O acesso total e sem filtros é expresso omitindo a tabela do schema (ou via `excludeTables`), ou — para manter a tabela listada explicitamente — `{ policies: [], defaultDeny: false }`, o que não aplica filtros e permite todas as mutações.

## Gerenciamento de Contexto {#context-management}

O RLS usa o `AsyncLocalStorage` do Node.js para propagar o contexto automaticamente através de operações assíncronas sem passagem manual de parâmetros.

### Definindo o Contexto {#setting-context}

```typescript
import { rlsContext, createRLSContext } from '@kysera/rls'

// Express middleware
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles,
        isSystem: false,
        permissions: user.permissions
      },
      timestamp: new Date()
    },
    async () => {
      next()
    }
  )
})

// Or use the convenience function
import { withRLSContextAsync } from '@kysera/rls'

await withRLSContextAsync(
  { auth: { userId: 1, roles: ['user'], tenantId: 'acme' }, timestamp: new Date() },
  async () => {
    // Your code here
  }
)
```

### Estrutura do Contexto RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Estrutura do Contexto de Autenticação {#auth-context-structure}

```typescript
interface RLSAuthContext<TUser = unknown> {
  userId: string | number // Required: Unique user identifier
  roles: string[] // Required: User roles array
  tenantId?: string | number // Optional: Tenant ID for multi-tenancy
  organizationIds?: (string | number)[] // Optional: For multi-org scenarios
  permissions?: string[] // Optional: Granular permissions
  attributes?: Record<string, unknown> // Optional: Custom attributes
  user?: TUser // Optional: Full user object
  isSystem?: boolean // Optional: Bypass all policies (default: false)
}
```

### Métodos Auxiliares de Contexto {#context-helper-methods}

<!-- doc-snippet: skip -->
```typescript
// Get current context (throws if not set)
const ctx = rlsContext.getContext()

// Get current context or null (safe)
const ctx = rlsContext.getContextOrNull()

// Check if context exists
if (rlsContext.hasContext()) {
  // Context is available
}

// Get auth context
const auth = rlsContext.getAuth() // Throws if no context

// Get specific auth properties
const userId = rlsContext.getUserId() // Throws if no context
const tenantId = rlsContext.getTenantId() // Returns undefined if no tenant

// Check roles and permissions
if (rlsContext.hasRole('admin')) {
  // User has admin role
}

if (rlsContext.hasPermission('posts:delete')) {
  // User has specific permission
}

// Check if system context
if (rlsContext.isSystem()) {
  // Running in system/bypass mode
}
```

### Contexto de Sistema (Bypass de RLS) {#system-context-bypass-rls}

```typescript
// Create system context from existing context
await rlsContext.asSystemAsync(async () => {
  // All policies bypassed - full data access
  const allPosts = await postRepo.findAll()
})

// Synchronous version
const result = rlsContext.asSystem(() => {
  // System operations
  return someValue
})

// Or set isSystem: true directly
await rlsContext.runAsync(
  { auth: { userId: 'system', roles: [], isSystem: true }, timestamp: new Date() },
  async () => {
    // Full access to all data
    const allPosts = await postRepo.findAll()
  }
)
```

**Observação:** `asSystem()` e `asSystemAsync()` exigem um contexto RLS existente e lançam `RLSContextError` se nenhum existir.

## Avaliação de Políticas {#policy-evaluation}

### Contexto Disponível nas Políticas {#context-available-in-policies}

```typescript
interface PolicyEvaluationContext {
  auth: RLSAuthContext // Authentication context
  row?: Record<string, unknown> // Current row (for update/delete)
  data?: Record<string, unknown> // Input data (for create/update)
  request?: RLSRequestContext // Request context (optional)
  db?: Kysely<DB> // Database instance for complex policies
  meta?: Record<string, unknown> // Custom metadata
  table?: string // Table name
  operation?: string // Operation being performed
}
```

### Fluxo de Avaliação de Políticas {#policy-evaluation-flow}

Na inicialização, o plugin compila o schema em um `PolicyRegistry` (também exportado para uso avançado), que agrupa as políticas de cada tabela em `allows`, `denies`, `filters` e `validates`. Em seguida, as políticas são avaliadas de forma diferente dependendo do tipo de operação:

**Para instruções SELECT, UPDATE e DELETE (`interceptQuery`):**

```mermaid
flowchart TD
    Q["Query enters interceptQuery"] --> EX{"Table excluded?"}
    EX -->|Yes| PASS["Query unchanged"]
    EX -->|No| CTX{"RLS context present?"}
    CTX -->|No| MISS["Blocked: RLSContextError or zero-row predicate"]
    CTX -->|Yes| BYP{"System user or bypass role?"}
    BYP -->|Yes| PASS
    BYP -->|No| OP{"Operation"}
    OP -->|INSERT| INS["Unchanged (value checks run in repository guard)"]
    OP -->|SELECT / UPDATE / DELETE| ACT["Resolve activation gates"]
    ACT --> FIL{"Active filter policies?"}
    FIL -->|None| PASS
    FIL -->|Some| COND["Evaluate each filter's getConditions"]
    COND --> WHERE["AND conditions into WHERE clause"]
    WHERE --> OUT["Transformed query"]
```

O caminho da consulta aplica apenas políticas **filter**. Os filtros vêm de `registry.getFilters(table)` com os gates de ativação já resolvidos — um filtro condicional que esteja inativo para o contexto atual é tratado como ausente. O resultado de `getConditions(ctx)` de cada filtro ativo (por exemplo, `{ tenant_id: 1, status: 'active' }`) é combinado com `AND` na cláusula `WHERE` da instrução: para `SELECT` isso delimita o escopo das leituras, e para `UPDATE`/`DELETE` (v0.9+) os mesmos predicados tornam as linhas fora do escopo do chamador inatingíveis por qualquer caminho, incluindo DAL. `INSERT` não possui cláusula `WHERE` para restringir — suas verificações em nível de valor são executadas na guarda do repositório abaixo. Em caso de contexto ausente, o plugin lança `RLSContextError` (`requireContext: true` padrão) ou, com `requireContext: false` e sem `allowUnfilteredQueries`, acrescenta um predicado impossível para que a instrução não corresponda a nenhuma linha. Papéis em `skipFor` por tabela ignoram o transformador da mesma forma que `bypassRoles` em nível de plugin.

**Para mutações (create/update/delete via `extendRepository`):**

```mermaid
flowchart TD
    M["Repository create / update / delete"] --> CTX{"RLS context present?"}
    CTX -->|No| DENIED["RLSPolicyViolation"]
    CTX -->|Yes| BYP{"System user or bypass / skipFor role?"}
    BYP -->|Yes| OK["Mutation allowed"]
    BYP -->|No| ACT["Resolve activation gates"]
    ACT --> DENY{"Any deny policy true?"}
    DENY -->|Yes| DENIED
    DENY -->|No| VAL{"All validate policies pass? (create / update)"}
    VAL -->|No| DENIED
    VAL -->|Yes| HAS{"Any allow policies active?"}
    HAS -->|No| DD{"defaultDeny?"}
    DD -->|Yes| DENIED
    DD -->|No| OK
    HAS -->|Yes| ANY{"At least one allow true?"}
    ANY -->|No| DENIED
    ANY -->|Yes| OK
```

Políticas `deny` são avaliadas primeiro e se sobrepõem a todo o restante — um único `true` lança `RLSPolicyViolation`. Políticas `validate` (apenas create e update) precisam todas passar. Políticas `allow` então precisam de pelo menos uma correspondência, e `defaultDeny: true` rejeita qualquer mutação em uma tabela sem nenhuma política `allow` ativa. Os gates de ativação são resolvidos uma vez por verificação, e uma política `allow` inativa conta como ausente — o que, sob `defaultDeny`, ainda resulta em negação.

### Resumo dos Tipos de Políticas {#policy-type-summary}

| Tipo         | Operações              | Avaliação                | Comportamento              |
| ------------ | ---------------------- | ------------------------ | -------------------------- |
| **filter**   | SELECT + escopo de linhas UPDATE/DELETE | `interceptQuery`         | Adiciona condições WHERE   |
| **deny**     | Todas as mutações      | Primeiro na guarda de mutação | Se true → lança erro       |
| **validate** | create, update         | Após deny                | Todas devem retornar true  |
| **allow**    | Todas as mutações      | Por último               | ≥1 deve retornar true      |
## Extensões de Repository {#repository-extensions}

Ao usar RLS com o padrão Repository, o plugin estende automaticamente os repositórios com métodos cientes de RLS.

### withoutRLS {#withoutrls}

Execute operações ignorando o RLS (requer um contexto existente):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Equivalente a:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Verifica se o usuário atual pode executar uma operação em uma linha:

```typescript
const post = await postRepo.findById(1)

// Check permissions before attempting operation
const canUpdate = await postRepo.canAccess('update', post)
if (canUpdate) {
  await postRepo.update(1, { title: 'New title' })
} else {
  throw new Error('Permission denied')
}

// Check multiple operations
const canDelete = await postRepo.canAccess('delete', post)
const canRead = await postRepo.canAccess('read', post)
```

**Operações:** `'read'`, `'create'`, `'update'`, `'delete'`

**Retorna:** `true` se o acesso for permitido, `false` caso contrário. Nunca lança exceção.

### Mutações em Lote {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` aplicam as mesmas políticas baseadas em valores
que N chamadas de linha única — uma mutação em lote nunca é um contorno de política:

- **bulkCreate** avalia `validate('create')` / `allow('create')` por entrada
  (nenhuma busca de linha está envolvida, portanto não tem limite fixo).
- **bulkUpdate / bulkDelete** buscam as linhas afetadas em UM único SELECT em lote
  (por meio do cache compartilhado de linhas por operação, de modo que linhas já buscadas
  pelo plugin de auditoria para captura de valores antigos são reutilizadas) e avaliam
  `allow`/`deny`/`validate` por linha. IDs que não correspondem a nenhuma linha são deixados para o
  tratamento de não encontrado do método base, exatamente como nas chamadas de linha única.
- Tabelas cujas políticas para a operação são **apenas de filtro** (e não
  de negação padrão) pulam a busca completamente — políticas `filter()` já são
  aplicadas em SQL para instruções `SELECT`, `UPDATE` e `DELETE`.

A avaliação por linha é limitada por `maxBulkRowChecks` (padrão `1000`). Um
lote maior lança `RLSPolicyEvaluationError` em vez de degradar silenciosamente:

```typescript standalone
import type { Repository } from '@kysera/repository'

interface User { id: number; active: boolean }
interface Database { users: User }

function deactivate(repo: Repository<User, Database>, ids: number[]) {
  // Use the configured row-check budget and keep the whole operation atomic.
  const batchSize = 1000
  return repo.transaction(async trx => {
    const current = repo.withTransaction(trx)
    for (let offset = 0; offset < ids.length; offset += batchSize) {
      const batch = ids.slice(offset, offset + batchSize)
      await current.bulkUpdate(batch.map(id => ({ id, data: { active: false } })))
    }
  })
}
```

:::caution{title="Métodos em lote do soft-delete"}
Os próprios métodos do plugin de soft-delete (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) têm escopo definido
por políticas `filter()` no nível SQL, mas políticas `allow`/`deny` baseadas em valores
NÃO são executadas para eles (o plugin de soft-delete estende os repositórios
após o RLS, portanto o RLS não consegue encapsular métodos que ainda não existem). Expresse
regras de acesso de soft-delete como políticas `filter()`, ou proteja essas chamadas com
`canAccess()`.
:::

Assim como os wrappers de linha única, as verificações em lote são do tipo check-then-act: execute-as dentro de
uma transação quando escritores concorrentes puderem alterar a posse da linha entre a
verificação e a mutação (TOCTOU).

## Padrões Multi-Tenant {#multi-tenant-patterns}

### Coluna Discriminadora {#discriminator-column}

```typescript standalone
import { defineRLSSchema, filter, allow, validate } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number }
}

const tenantSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow('create', ctx => ctx.auth.roles.includes('admin')),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId)
    ]
  },
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

### Extração de Subdomínio {#subdomain-extraction}

```typescript
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Tratamento de Erros {#error-handling}

```typescript
import {
  RLSError,
  RLSPolicyViolation,
  RLSPolicyEvaluationError,
  RLSContextError
} from '@kysera/rls'

try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    // User doesn't have permission (legitimate access denial)
    res.status(403).json({ error: 'Permission denied' })
  }
  if (error instanceof RLSPolicyEvaluationError) {
    // Bug in policy code - should be investigated
    logger.error('Policy evaluation error:', {
      operation: error.operation,
      table: error.table,
      policyName: error.policyName,
      originalError: error.originalError
    })
    res.status(500).json({ error: 'Internal server error' })
  }
  if (error instanceof RLSContextError) {
    // No RLS context set
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### Tipos de Erro {#error-types}

Todos os erros de RLS estendem `RLSError`, que por sua vez estende `DatabaseError` de `@kysera/core` — portanto, o tratamento existente com `instanceof DatabaseError` os captura junto com outros erros de banco de dados do Kysera.

**`RLSPolicyViolation`**

- Lançado quando o acesso é legitimamente negado por uma política
- O usuário não tem permissão para a operação
- Carrega `operation`, `table`, `reason` e, opcionalmente, `policyName` (sem informações do usuário)
- Deve resultar em uma resposta 403

**`RLSPolicyEvaluationError`**

- Lançado quando uma condição de política lança um erro durante a avaliação
- Indica um bug no próprio código da política
- Preserva o stack trace original para depuração
- Deve resultar em uma resposta 500 e investigação

**Exemplo:**

```typescript standalone
import { allow } from '@kysera/rls'

// A broken policy. Do not register it in production.
const broken = allow('update', () => {
  throw new TypeError('Cannot evaluate owner')
}, { name: 'owner-check' })

// During a repository update, the plugin wraps the thrown error in
// RLSPolicyEvaluationError with operation, table, policyName and originalError.
```

**`RLSContextError`**

- Lançado quando o contexto de RLS está ausente
- A operação requer autenticação, mas nenhum contexto foi definido
- Mensagem padrão: `"No RLS context found. Ensure code runs within withRLSContext()"` (uma mensagem personalizada pode ser passada)
- Deve resultar em uma resposta 401

## Suporte ao Padrão DAL {#dal-pattern-support}

A filtragem de RLS funciona automaticamente com o padrão DAL por meio da interceptação de queries do `@kysera/executor`.

### Uso com DAL {#usage-with-dal}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

// Define schema
const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getAllPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

const getPostById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('id', '=', id).executeTakeFirst()
)

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    // RLS filter automatically applied
    const posts = await getAllPosts(createContext(executor))

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const post = await getPostById(txCtx, 1)
      // RLS filtering still active in transaction
    })
  }
)
```

### O que Funciona com DAL {#what-works-with-dal}

| Recurso                               | Funciona no DAL? | Observações                               |
| ------------------------------------- | ---------------- | ----------------------------------------- |
| `rlsContext.runAsync()`               | ✅ Sim           | Gerenciamento de contexto                 |
| `rlsContext.getContextOrNull()`       | ✅ Sim           | Acesso ao contexto                        |
| `rlsContext.asSystemAsync()`          | ✅ Sim           | Bypass de sistema                         |
| **Filtragem automática de SELECT**    | ✅ **Sim**       | Via `interceptQuery`                      |
| **Filtragem de escopo UPDATE/DELETE** | ✅ **Sim**       | Predicados de filtro anexados ao WHERE    |
| Validação de mutação em nível de valor| ❌ Não           | Apenas Repository (`extendRepository`)    |
| Verificações de política em INSERT    | ❌ Não           | Sem WHERE para restringir — use Repository|
| `repo.withoutRLS()`                   | ❌ Não           | Apenas método de Repository               |
| `repo.canAccess()`                    | ❌ Não           | Apenas método de Repository               |

:::warning{title="INSERT via DAL não é verificado por políticas"}
Uma instrução INSERT não possui cláusula WHERE para o RLS restringir, e a interceptação em nível de
builder não consegue ver os valores passados posteriormente para `.values()`. Direcione inserções
através de repositórios (onde políticas `allow`/`validate`/`deny` são executadas), ou adicione
RLS nativo do banco de dados como camada de proteção adicional.
:::

### Políticas de Filtro vs Validação {#filter-vs-validation-policies}

- **Políticas de filtro** (`filter()`) funcionam tanto em **Repository quanto em DAL** — aplicadas via `interceptQuery()`
  para SELECT **e, desde a v0.9, para o escopo de linhas em UPDATE/DELETE**
- **Políticas de validação** (`allow()`, `deny()`, `validate()`) funcionam **apenas em Repository** — aplicadas via `extendRepository()`

Para uma comparação completa, consulte o [Guia de Repository vs DAL](/pt-br/docs/guides/dal-vs-repository).

## Como o RLS Funciona {#how-rls-works}

O plugin de RLS implementa segurança em nível de linha na **camada de aplicação** usando `@kysera/executor` para transformações de queries:

### Arquitetura {#architecture}

1. **createORM** ou **createExecutor** cria um executor ciente de plugins
2. O executor envolve o Kysely com um Proxy que intercepta métodos de query
3. O hook `interceptQuery` do plugin de RLS é chamado para cada operação de query
4. Para queries SELECT, políticas de filtro adicionam condições WHERE
5. Para instruções UPDATE/DELETE, predicados de filtro são anexados à cláusula WHERE em `interceptQuery` (v0.9), de modo que mutações só possam atingir linhas que o contexto tem permissão para ver
6. Políticas de mutação em nível de valor (`allow`/`deny`/`validate`) permanecem exclusivas de Repository, aplicadas em `extendRepository`
7. **Funciona com os padrões Repository e DAL** por meio de uma interface unificada de Plugin

### Interceptação de Queries {#query-interception}

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
interceptQuery(qb, context) {
  const rlsCtx = rlsContext.getContextOrNull()

  if (!rlsCtx && requireContext) {
    throw new RLSContextError()
  }

  // Check bypass rules
  if (rlsCtx?.auth.isSystem) {
    return qb  // No filtering
  }

  // Apply filter policies
  for (const policy of filterPolicies) {
    if (policy.operations.includes(context.operation)) {
      const filter = policy.getFilter({ auth: rlsCtx.auth, ...context })
      qb = qb.where(filter)
    }
  }

  return qb
}
```

**Operações interceptadas:**

- `selectFrom` → Filtragem automática via `interceptQuery` (funciona tanto em Repository quanto em DAL)
- `insertInto` → Contexto disponível; verificações de política em nível de valor executam em `extendRepository` (apenas Repository)
- `updateTable` → Predicados de filtro anexados ao WHERE em `interceptQuery` (v0.9); políticas `allow`/`validate` em nível de valor permanecem apenas em Repository
- `deleteFrom` → Predicados de filtro anexados ao WHERE em `interceptQuery` (v0.9); políticas `allow`/`validate` em nível de valor permanecem apenas em Repository

### getRawDb() para Queries Internas {#getrawdb-for-internal-queries}

Ao implementar políticas de RLS que precisam buscar linhas existentes (por exemplo, para validação de update/delete), o plugin usa `getRawDb()` de `@kysera/executor` para ignorar a filtragem de RLS e evitar recursão infinita:

```typescript standalone
import { getRawDb, type KyseraExecutor } from '@kysera/executor'

interface Database {
  posts: { id: number; author_id: number; tenant_id: number }
}

// Private to the plugin. Never return an unfiltered row to a caller.
async function isAuthor(
  executor: KyseraExecutor<Database>,
  id: number,
  userId: number,
  tenantId: number
) {
  const row = await getRawDb<Database>(executor)
    .selectFrom('posts')
    .select('author_id')
    .where('id', '=', id)
    .where('tenant_id', '=', tenantId)
    .executeTakeFirst()
  return row?.author_id === userId
}
```

Isso garante que queries internas usadas para avaliação de políticas não acionem a própria filtragem de RLS.

:::tip{title="RLS Nativo do PostgreSQL"}
Para imposição no nível do banco de dados — defesa em profundidade ou cobertura de caminhos de código que ignoram totalmente o executor — combine este plugin com o RLS nativo do PostgreSQL. Você não precisa escrever SQL `CREATE POLICY` manualmente: o [subpath `@kysera/rls/native`](#database-native-rls-kyserarlsnative) gera as instruções a partir do mesmo esquema e sincroniza o contexto de RLS com os valores de `current_setting()`.
:::

## Boas Práticas {#best-practices}

### 1. Sempre Defina o Contexto com Timestamp {#1-always-set-context-with-timestamp}

```typescript
// Every request should have RLS context
app.use(async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user.id,
        roles: req.user.roles,
        tenantId: req.user.tenantId,
        isSystem: false
      },
      timestamp: new Date() // Always include timestamp
    },
    next
  )
})
```

### 2. Use o Contexto de Sistema com Moderação {#2-use-system-context-sparingly}

```typescript
// Only for background jobs, migrations, etc.
await rlsContext.runAsync(
  {
    auth: { userId: 'system', roles: [], isSystem: true },
    timestamp: new Date()
  },
  async () => {
    // Full access - use carefully!
    await runMigration()
  }
)
```

### 3. Valide os Requisitos de Contexto {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` aceita `{ auth, request?, meta? }`, valida o contexto de autenticação e define `timestamp` para você:

```typescript
// Use createRLSContext for validation
import { createRLSContext } from '@kysera/rls'

try {
  const ctx = createRLSContext({
    auth: {
      userId: user.id,
      roles: user.roles, // Required array
      tenantId: user.tenantId
    }
  })
  // Context is valid, timestamp added automatically
} catch (error) {
  // Will throw RLSContextValidationError if invalid
  console.error('Invalid RLS context:', error)
}
```

### 4. Teste as Políticas Minuciosamente {#4-test-policies-thoroughly}

```typescript
describe('Post RLS Policies', () => {
  it('should filter by tenant', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await postRepo.findAll()
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })

  it('should enforce ownership policies', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 2, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const post = await postRepo.findById(1) // Owned by user 1
        const canUpdate = await postRepo.canAccess('update', post)
        expect(canUpdate).toBe(false)
      }
    )
  })

  it('should work with DAL queries', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
        timestamp: new Date()
      },
      async () => {
        const posts = await getAllPosts(createContext(executor))
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })
})
```

### 5. Use Políticas Nomeadas para Depuração {#5-use-named-policies-for-debugging}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

const rlsSchema = defineRLSSchema({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
        name: 'tenant-isolation',
        priority: 1000
      }),
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId, {
        name: 'author-ownership'
      }),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published', {
        name: 'prevent-delete-published',
        priority: 200
      })
    ]
  }
})
```

Políticas nomeadas fornecem melhores mensagens de erro e logs de auditoria.

## Exemplos Completos de Uso {#complete-usage-examples}

### Aplicação SaaS Multi-Tenant {#multi-tenant-saas-application}

Construa o serviço uma única vez. Autentique o chamador no servidor antes de construir um principal para cada requisição. Passe apenas o ID e o título validados do post para `rename`, mantendo o autor e o tenant fora do payload da requisição. Traduza `RLSPolicyViolation` para uma resposta forbidden na camada HTTP.

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import {
  createTenantIsolationPolicy, defineRLSSchema, allow, deny, rlsPlugin, rlsContext, createRLSContext
} from '@kysera/rls'

interface Database {
  users: { id: number; email: string; tenant_id: number; role: string }
  resources: { id: number; name: string; owner_id: number; tenant_id: number; is_archived: boolean }
  posts: { id: number; title: string; user_id: number; tenant_id: number; status: string }
}

const tenant = createTenantIsolationPolicy()
const schema = defineRLSSchema<Database>({
  users: {
    policies: [
      ...tenant.policies,
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny('delete', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true
  },
  resources: {
    policies: [
      ...tenant.policies,
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),
      allow(['update', 'delete'], ({ auth }) => auth.roles.includes('admin')),
      deny(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'is_archived' in row &&
        row.is_archived === true && !auth.roles.includes('admin'))
    ],
    defaultDeny: true
  },
  posts: {
    policies: [
      ...tenant.policies,
      allow('create', ({ auth, data }) =>
        typeof data === 'object' && data !== null && 'user_id' in data && data.user_id === auth.userId),
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'user_id' in row && row.user_id === auth.userId),
      allow('update', ({ auth }) => auth.roles.includes('editor')),
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})

interface Principal { userId: number; tenantId: number; roles: string[] }

async function postService(db: Kysely<Database>) {
  const orm = await createORM(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  return (principal: Principal) => {
    const { userId, tenantId, roles } = principal
    const context = createRLSContext({ auth: { userId, tenantId, roles, isSystem: false } })
    return {
      list: () => rlsContext.runAsync(context, () => posts.findAll()),
      rename: (id: number, title: string) => rlsContext.runAsync(context, () =>
        posts.update(id, { title })
      )
    }
  }
}
```

### Controle de Acesso Baseado em Papéis (RBAC) {#role-based-access-control-rbac}

```typescript standalone
import { defineRLSSchema, allow, deny, filter } from '@kysera/rls'

interface Database {
  documents: { id: number; author_id: number; status: string }
}

const rbacSchema = defineRLSSchema<Database>({
  documents: {
    policies: [
      // Admins see everything
      allow('all', ctx => ctx.auth.roles.includes('admin')),

      // Editors can read and update
      allow(['read', 'update'], ctx => ctx.auth.roles.includes('editor')),

      // Viewers can only read
      allow('read', ctx => ctx.auth.roles.includes('viewer')),

      // Authors may update or delete their documents
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId),

      // Hide draft documents from viewers
      filter('read', ctx => (ctx.auth.roles.includes('viewer') && !ctx.auth.roles.includes('admin') ? { status: 'published' } : {})),

      // Prevent deletion of published documents
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
    ],
    defaultDeny: true
  }
})
```

### Uso com o Padrão DAL {#using-with-dal-pattern}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { rlsPlugin, rlsContext } from '@kysera/rls'

// Create executor with RLS
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// Define DAL queries
const getUserPosts = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', userId).selectAll().execute()
)

const getDashboardStats = createQuery(async (ctx: DbContext<Database>, userId: number) => {
  // All queries automatically get RLS filtering
  const posts = await ctx.db.selectFrom('posts').selectAll().execute()
  const resources = await ctx.db.selectFrom('resources').selectAll().execute()

  return {
    totalPosts: posts.length,
    totalResources: resources.length,
    userPosts: posts.filter(p => p.user_id === userId).length
  }
})

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const ctx = createContext(executor)

    // RLS filtering applied automatically
    const posts = await getUserPosts(ctx, 1)
    const stats = await getDashboardStats(ctx, 1)

    // Works in transactions too
    await withTransaction(executor, async txCtx => {
      const newPost = await txCtx.db
        .insertInto('posts')
        .values({ title: 'New Post', user_id: 1, tenant_id: 'acme' })
        .returningAll()
        .executeTakeFirst()

      // RLS filtering still active
      const allPosts = await getUserPosts(txCtx, 1)
    })
  }
)
```

### Padrão CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, createContext } from '@kysera/dal'
import { rlsPlugin, rlsContext } from '@kysera/rls'

const orm = await createORM(db, [rlsPlugin({ schema: rlsSchema })])

// DAL for complex reads
const getPostAnalytics = createQuery(async (ctx: DbContext<Database>, postId: number) => {
  const post = await ctx.db
    .selectFrom('posts')
    .where('id', '=', postId)
    .selectAll()
    .executeTakeFirst()

  const comments = await ctx.db
    .selectFrom('comments')
    .where('post_id', '=', postId)
    .selectAll()
    .execute()

  return {
    post,
    commentCount: comments.length,
    authors: [...new Set(comments.map(c => c.author_id))]
  }
})

// Use both patterns in same transaction
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    await orm.transaction(async ctx => {
      // Keep the write in the same transaction as the DAL read.
      const postRepo = orm.createRepository(createPostRepository)
        .withTransaction(ctx.db as import('kysely').Transaction<Database>)
      const post = await postRepo.create({
        title: 'New Post',
        user_id: 1,
        tenant_id: 'acme',
        status: 'draft'
      })

      // DAL for complex reads (same transaction, same RLS context)
      const analytics = await getPostAnalytics(ctx, post.id)

      console.log(`Created post with ${analytics.commentCount} comments`)
    })
  }
)
```
## Migração da v0.7 {#migration-from-v07}

### Alteração Incompatível: Padrão de `requireContext` {#breaking-change-requirecontext-default}

**O que mudou:**
- v0.7.x: `requireContext` tem como padrão `false` (permissivo)
- v0.8.0+: `requireContext` tem como padrão `true` (seguro por padrão)

**Por que mudou:**
O padrão anterior permitia consultas sem contexto de RLS, o que podia levar a vazamentos acidentais de dados em aplicações multi-tenant. O novo padrão garante que todas as consultas tenham o contexto adequado.

**Estratégias de migração:**

#### Estratégia 1: Adicionar Contexto de RLS em Todo Lugar (Recomendado) {#strategy-1-add-rls-context-everywhere-recommended}

Atualize sua aplicação para sempre fornecer o contexto de RLS:

```typescript
// Before v0.8.0 (worked without context)
const posts = await postRepo.findAll()

// After v0.8.0 (requires context)
await rlsContext.runAsync(
  {
    auth: {
      userId: user.id,
      tenantId: user.tenantId,
      roles: user.roles
    },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
  }
)
```

**Prós:** Mais seguro, contexto explícito, detecta contexto ausente em tempo de execução
**Contras:** Requer alterações de código em toda a aplicação

#### Estratégia 2: Usar Contexto de Sistema para Jobs em Segundo Plano {#strategy-2-use-system-context-for-background-jobs}

Mantenha os padrões seguros, mas use o contexto de sistema para operações privilegiadas:

```typescript
// Plugin config (secure defaults)
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])
const postRepo = orm.createRepository(createPostRepository)

// User requests (require context)
app.get('/api/posts', async (req, res) => {
  await rlsContext.runAsync(userContext, async () => {
    const posts = await postRepo.findAll()
    res.json(posts)
  })
})

// Background jobs (explicit system context)
async function cleanupJob() {
  await rlsContext.runAsync(
    {
      auth: { userId: 'system', roles: [], isSystem: true },
      timestamp: new Date()
    },
    async () => {
      const expired = await postRepo.findAll()
      // ... cleanup logic
    }
  )
}
```

**Prós:** Seguro por padrão, intenção explícita para acesso privilegiado
**Contras:** Requer envolver jobs em segundo plano no contexto de sistema

#### Estratégia 3: Desativar os Padrões Seguros (Não Recomendado) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Restaure o comportamento antigo definindo explicitamente `requireContext: false`:

```typescript
// ⚠️ Not recommended - only for temporary migration
const orm = await createORM(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: false,      // Restore old behavior
    allowUnfilteredQueries: true // Allow queries without context
  })
])
```

**Prós:** Nenhuma alteração de código necessária
**Contras:** Não é seguro, pode vazar dados, anula o propósito do RLS

**Use isso apenas como medida temporária durante a migração e, em seguida, mude para a Estratégia 1 ou 2.**

### Alteração Incompatível: Remoção de `skipTables` {#breaking-change-skiptables-removed}

**O que mudou na v0.8.0:**
- A opção obsoleta `skipTables` foi removida
- Use `excludeTables` em seu lugar para exclusão de tabelas

**Migração:**

<!-- doc-snippet: skip -->
```typescript
// ❌ No longer supported (removed in v0.8.0)
rlsPlugin({
  schema: rlsSchema,
  skipTables: ['migrations', 'audit_logs', 'system_config']
})

// ✅ Use excludeTables instead
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

**Checklist de migração:**

1. Procure por `skipTables` na sua base de código
2. Substitua todas as ocorrências por `excludeTables`
3. Teste se as tabelas excluídas ainda ignoram o RLS

### Testando Sua Migração {#testing-your-migration}

Após atualizar para a v0.8.0, teste estes cenários:

**1. Consultas de Usuário Exigem Contexto**
```typescript
// Should throw RLSContextError (if requireContext: true)
try {
  await postRepo.findAll() // ❌ No context
} catch (error) {
  if (error instanceof RLSContextError) {
    console.log('✅ Correctly requires context')
  }
}
```

**2. O Contexto de Sistema Ignora o RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Tabelas Excluídas Ignoram o RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. O Contexto de Usuário Filtra Corretamente**
```typescript
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    const posts = await postRepo.findAll()
    // Should only return posts for tenant 'acme'
    console.log('✅ RLS filtering works', posts.every(p => p.tenant_id === 'acme'))
  }
)
```
## Recursos Avançados {#advanced-features}

O plugin de RLS inclui recursos de nível corporativo para cenários complexos de autorização. As seções abaixo cobrem a interface principal; consulte a exportação de índice do pacote para obter o conjunto completo de tipos auxiliares e utilitários.

### Resolvedores de Contexto {#context-resolvers}

Pré-busque e armazene em cache dados assíncronos (como associações a organizações) antes da avaliação de políticas. Isso mantém as políticas síncronas e rápidas.

```typescript
import {
  createResolverManager,
  createResolver,
  type EnhancedRLSContext
} from '@kysera/rls'

const orgResolver = createResolver({
  name: 'org-memberships',
  resolve: async (ctx) => {
    const memberships = await db
      .selectFrom('organization_members')
      .where('user_id', '=', ctx.auth.userId)
      .select(['organization_id', 'role'])
      .execute()
    return {
      resolvedAt: new Date(),
      organizationIds: memberships.map(m => m.organization_id)
    }
  },
  cacheKey: (ctx) => `rls:org:${ctx.auth.userId}`,
  cacheTtl: 300
})

const manager = createResolverManager({ parallelResolution: true })
manager.register(orgResolver)

// Resolve context before using RLS
const enhancedCtx = await manager.resolve(baseCtx)

await rlsContext.runAsync(enhancedCtx, async () => {
  // Policies can access ctx.auth.resolved.organizationIds synchronously
  const posts = await postRepo.findAll()
})
```

`cacheKey` pode retornar `undefined` para desabilitar o cache para um determinado contexto; `cacheTtl` é medido em segundos (padrão 300).

### Controle de Acesso em Nível de Campo {#field-level-access-control}

Controle o acesso a colunas individuais com suporte a mascaramento.

:::caution{title="API Independente"}
O controle de acesso em nível de campo **não é conectado ao `rlsPlugin()`** — as consultas não
mascaram colunas automaticamente. Crie o registro e o processador você mesmo e chame
`maskRows()` manualmente nos resultados das consultas.
:::

```typescript standalone
import {
  createFieldAccessRegistry,
  createFieldAccessProcessor,
  ownerOnly,
  rolesOnly,
  maskedField,
  rlsContext
} from '@kysera/rls'

const fieldSchema = {
  users: {
    fields: {
      email: ownerOnly('id'),
      salary: rolesOnly(['hr', 'admin']),
      // maskedField takes a masking FUNCTION and a read condition
      ssn: maskedField(
        () => '***-**-****',
        ({ row, auth }) => typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId
      )
    }
  }
}

const registry = createFieldAccessRegistry(fieldSchema)
// Optional second argument: defaultMaskValue used for inaccessible fields (default: null)
const processor = createFieldAccessProcessor(registry)

// Reads the active RLS context — call inside rlsContext.runAsync(...)
const rows = [{ id: 42, email: 'person@example.org', salary: 50000, ssn: 'private' }]
const masked = await rlsContext.runAsync(
  { auth: { userId: 42, roles: ['user'] } },
  () => processor.maskRows('users', rows, { includeMetadata: true })
)
// Each entry is a MaskedRow wrapper:
// { data: { ...row with masking applied }, maskedFields: ['ssn'], omittedFields: [] }
const safeRows = masked.map(m => m.data)
```

A configuração por campo é `{ read?, write?, maskedValue?, omitWhenHidden? }` (as condições podem ser assíncronas); a configuração por tabela oferece suporte a `default: 'allow' | 'deny'` para campos não configurados e papéis de contorno em `skipFor`.

**Métodos do processador** (o contexto sempre vem do AsyncLocalStorage, nunca como um parâmetro):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (ou um array deles)
- `validateWrite(table, data, existingRow?)` — lança `RLSPolicyViolation` se qualquer campo em `data` não puder ser gravado
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — remove campos não graváveis em vez de lançar uma exceção
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

O registro expõe `canReadField(table, field, ctx)` e `canWriteField(table, field, ctx)` — ambos assíncronos, recebendo um `PolicyEvaluationContext` e retornando `Promise<boolean>` — além de `getFieldConfig`, `getTableConfig`, `getConfiguredFields` e `clear()`.

**Padrões Predefinidos:**

- `ownerOnly(ownerField = 'id')` - Apenas o proprietário da linha pode ler/gravar
- `ownerOrRoles(roles, ownerField = 'id')` - O proprietário ou os papéis listados
- `rolesOnly(roles)` - Apenas os papéis especificados
- `readOnly(readCondition?)` - Legível (opcionalmente controlado por condição), nunca gravável
- `neverAccessible()` - Nunca legível nem gravável (campo omitido dos resultados)
- `maskedField(maskFn, readCondition)` - Aplica `maskFn(value)` a menos que a condição de leitura seja satisfeita
- `publicReadRestrictedWrite(writeCondition)` - Qualquer pessoa lê, a condição controla as gravações

### Controle de Acesso Baseado em Relacionamentos (ReBAC) {#relationship-based-access-control-rebac}

Defina o acesso com base em relacionamentos usando subconsultas EXISTS.

:::caution{title="API Independente"}
O ReBAC **não é conectado ao `rlsPlugin()`** — as políticas de relacionamento não são
aplicadas às consultas interceptadas. Crie o registro e o transformador você mesmo
e passe as consultas manualmente pelo `transform()`.
:::

```typescript
import {
  createReBAcRegistry,
  createReBAcTransformer,
  shopOrgMembershipPath,
  allowRelation
} from '@kysera/rls'

const rebacSchema = {
  products: {
    relationships: [
      shopOrgMembershipPath('products', 'shop_id')
    ],
    policies: [
      allowRelation('read', 'products_shop_org_membership', ctx => ({
        user_id: ctx.auth.userId,
        status: 'active'
      }))
    ]
  }
}

const registry = createReBAcRegistry(rebacSchema)
const transformer = createReBAcTransformer(registry) // options?: { dialect?, qualifyColumns?, mainTableAlias? }

// Adds an EXISTS subquery for the relationship check
// (reads the RLS context from AsyncLocalStorage)
const products = await transformer
  .transform(db.selectFrom('products').selectAll(), 'products', 'read')
  .execute()
```

`transform(qb, table, operation = 'read')` aplica todas as políticas de relacionamento correspondentes ao construtor de consultas. Para depuração ou montagem manual de SQL, `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` retorna o `{ sql, params }` bruto para a condição EXISTS de uma política.

`allowRelation(operation, relationshipPath, endCondition, options?)` e `denyRelation(...)` recebem a condição final como um objeto simples ou uma função `(ctx) => Record<string, unknown>` — não há um tipo dedicado para a condição final — além de `{ name?, priority? }` opcional. Políticas de negação têm prioridade padrão 100 e geram `NOT EXISTS`.

### Composição de Políticas {#policy-composition}

Crie modelos de políticas reutilizáveis.

```typescript
import {
  createTenantIsolationPolicy,
  createOwnershipPolicy,
  createSoftDeletePolicy,
  composePolicies
} from '@kysera/rls'

const tenantPolicy = createTenantIsolationPolicy({ tenantColumn: 'tenant_id' })
const ownerPolicy = createOwnershipPolicy({ ownerColumn: 'user_id' })
const softDeletePolicy = createSoftDeletePolicy({ deletedColumn: 'deleted_at' })

const combinedPolicy = composePolicies('post-access', [tenantPolicy, ownerPolicy, softDeletePolicy])

const schema = defineRLSSchema({
  posts: {
    policies: combinedPolicy.policies,
    defaultDeny: true
  }
})
```

**Modelos pré-construídos** (cada um retorna um `ReusablePolicy` cujo array `policies` se encaixa no esquema):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — filtra leituras por `tenantColumn` (padrão `'tenant_id'`); com `validateOnMutation: true` (padrão), também valida que criações definam o tenant do chamador e atualizações não o alterem
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — permite `ownerOperations` (padrão `['read', 'update', 'delete']`) quando `ownerColumn` da linha (padrão `'owner_id'`) corresponde ao chamador; `canDelete: false` (padrão `true`) adiciona uma negação explícita de exclusão
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — com `filterOnRead: true` (padrão), filtra leituras para linhas onde `deletedColumn` (padrão `'deleted_at'`) é nulo; `preventHardDelete: true` (padrão) nega exclusões
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — permite leituras públicas para `publicStatuses` e nega atualizações/exclusões fora de `editableStatuses`/`deletableStatuses` em `statusColumn` (padrão `'status'`)
- `createAdminPolicy(roles: string[])` — permite todas as operações para os papéis fornecidos

**Construindo seus próprios modelos:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — encapsula definições de políticas brutas em um `ReusablePolicy` nomeado
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — vários tipos de política em uma única chamada; `allow`/`deny` aceitam mapas de condição indexados por operação e `validate` aceita `{ create?, update? }`

**Compondo e adaptando:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — concatena as políticas de vários modelos sob um novo nome
- `extendPolicy(base, additional: PolicyDefinition[])` — anexa políticas a um modelo
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — substitui as políticas de um modelo por seus `name`

### Trilha de Auditoria {#audit-trail}

Registre todas as decisões de política com buffering e amostragem.

```typescript standalone
import {
  createAuditLogger,
  ConsoleAuditAdapter
} from '@kysera/rls'

const auditLogger = createAuditLogger({
  adapter: new ConsoleAuditAdapter({ format: 'json' }),
  bufferSize: 100,
  flushInterval: 5000,
  defaults: {
    logAllowed: false,
    logDenied: true
  },
  tables: {
    sensitive_data: { logAllowed: true }
  }
})

await auditLogger.logAllow('read', 'posts', 'ownership-allow')
await auditLogger.logDeny('delete', 'posts', 'status-check', {
  reason: 'Cannot delete published posts'
})
```

### Testes de Políticas {#policy-testing}

Faça testes unitários de políticas sem um banco de dados.

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  createTestRow,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

it('should allow owner to update', async () => {
  const result = await tester.evaluate('posts', 'update', {
    auth: createTestAuthContext({ userId: 'user-1', roles: ['user'] }),
    row: createTestRow({ author_id: 'user-1' })
  })

  policyAssertions.assertAllowed(result)
})

it('should apply tenant filter', () => {
  const filters = tester.getFilters('posts', 'read', {
    auth: createTestAuthContext({ userId: 'user-1', tenantId: 'tenant-1' })
  })

  policyAssertions.assertFiltersInclude(filters, { tenant_id: 'tenant-1' })
})
```

### Ativação Condicional de Políticas {#conditional-policy-activation}

Anexe condições de ativação às políticas para comportamento controlado por ambiente, feature flags ou tempo.

```typescript standalone
import {
  allow, deny, filter, defineRLSSchema,
  whenEnvironment,
  whenFeature,
  whenTimeRange,
  whenCondition
} from '@kysera/rls'

const schema = defineRLSSchema({
  posts: {
    policies: [
      // Only in these environments (takes an ARRAY of environment names)
      whenEnvironment(['production'], () =>
        filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
      ),

      // Feature flag controlled (features can be a Set, array, or object map)
      whenFeature('strict-rls', () =>
        deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'published')
      ),

      // Time window: start hour inclusive, end hour exclusive;
      // supports overnight ranges (e.g. 22 → 6)
      whenTimeRange(9, 18, () =>
        allow('create', ctx => ctx.auth.roles.includes('user'))
      ),

      // Arbitrary activation condition
      whenCondition(ctx => ctx.meta?.['betaUser'] === true, () =>
        allow('read', () => true)
      )
    ]
  }
})
```

Cada auxiliar encapsula a política retornada por `policyFn` e define seu `activationCondition` — o mesmo campo que os construtores aceitam diretamente via `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

As condições de ativação recebem um `PolicyActivationContext`, um tipo independente (ele **não** estende `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` avalia as condições de ativação no momento da aplicação, em cada chamada onde as políticas são resolvidas. Uma política cuja condição retorna `false` é tratada como **ausente** para aquela chamada: um `allow` ausente sob `defaultDeny` ainda nega, enquanto um `deny`/`filter`/`validate` ausente simplesmente não restringe.

O contexto de ativação é montado por chamada a partir destas fontes:

- `environment` — a opção `activation.environment` do plugin, recorrendo à variável de ambiente `NODE_ENV`
- `features` — a opção `activation.features` do plugin (feature flags não têm fallback de ambiente)
- `timestamp` — a hora atual no momento da consulta/mutação (portanto, os controles de `whenTimeRange` seguem o relógio, não o momento de criação do contexto)
- `auth` / `meta` — o contexto de RLS ativo; `meta` mescla o `activation.meta` estático do plugin com o `meta` por requisição do contexto (o contexto vence em conflitos)

```typescript
const orm = await createORM(db, [
  rlsPlugin({
    schema,
    activation: {
      environment: config.env,          // default: NODE_ENV
      features: { 'strict-rls': true }, // Set, array, or object map
      meta: { region: 'eu' }
    }
  })
])
```

:::info{title="Apenas síncrono, falha ativa em caso de erro"}
As condições de ativação devem ser **síncronas** — elas são executadas durante a transformação da consulta. Condições assíncronas são rejeitadas com `RLSSchemaError` na inicialização do plugin (ou no primeiro uso, se uma função não-`async` retornar uma Promise). Uma condição que **lança uma exceção** falha de forma segura (fail-closed): a política é tratada como **ativa** — a interpretação mais restritiva, para que uma condição quebrada nunca amplie o acesso silenciosamente — e o erro é registrado pelo logger do plugin. Resolva entradas assíncronas (serviços de flags, repositórios de configuração) antes de definir a política e capture o resultado na closure.
:::

### RLS Nativo do Banco de Dados (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

O subcaminho `@kysera/rls/native` gera RLS nativo do PostgreSQL a partir do mesmo esquema, para que o banco de dados imponha o isolamento mesmo em conexões que contornam o executor:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` emite `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` além de instruções `CREATE POLICY`; `generateDropStatements(schema, options?)` produz a remoção. Apenas políticas `allow`/`deny` que carregam SQL `using` / `withCheck` são traduzidas (`deny` torna-se `AS RESTRICTIVE`, `role` torna-se a cláusula `TO`) — políticas `filter`/`validate` permanecem no lado da aplicação. Opções: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` encapsula o gerador em um script completo de migração up/down.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — define `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` e `app.is_system` via `set_config(..., true)` (com escopo de transação), para que as políticas nativas possam lê-los com `current_setting()`.
- `clearPostgresContext(db)` — redefine essas configurações.

```typescript standalone
import type { Kysely } from 'kysely'
import { defineRLSSchema } from '@kysera/rls'
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  posts: { id: number; tenant_id: string; title: string }
}

// The built-in tenant helper expects a UUID. Set role to your application role.
const nativeSchema = defineRLSSchema<Database>({
  posts: {
    policies: [{
      type: 'allow',
      operation: 'read',
      condition: '',
      role: 'app_reader',
      using: 'tenant_id = rls_current_tenant_id()'
    }]
  }
})
const generator = new PostgresRLSGenerator()
const statements = [
  generator.generateContextFunctions(),
  ...generator.generateStatements(nativeSchema, { schemaName: 'public' })
]

// After installing the policies, set context on the transaction that reads the rows.
function readPosts(db: Kysely<Database>, userId: number, tenantId: string) {
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, { userId, tenantId })
    return trx.selectFrom('posts').selectAll().execute()
  })
}
```

## Veja Também {#see-also}

- [Visão Geral de Plugins](/pt-br/docs/plugins/overview)
- [Guia de Criação de Plugins](/pt-br/docs/plugins/authoring-guide)
- [Referência da API do @kysera/rls](/pt-br/docs/api/rls)
- [Referência da API do @kysera/executor](/pt-br/docs/api/executor)
- [Referência da API do @kysera/dal](/pt-br/docs/api/dal)
- [Guia de Repository vs DAL](/pt-br/docs/guides/dal-vs-repository)
