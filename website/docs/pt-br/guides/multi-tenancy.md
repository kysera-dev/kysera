---
title: "Multi-Tenancy com RLS"
description: "Isolamento de tenants com o plugin RLS, escopo de schema por tenant e RLS nativo do PostgreSQL"
slug: "/pt-br/docs/guides/multi-tenancy"
locale: "pt-br"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Multi-Tenancy com RLS {#multi-tenancy-with-rls}

Este guia apresenta como construir uma aplicação multi-tenant com o Kysera: escolhendo uma arquitetura de isolamento, aplicando isolamento baseado em linha com `@kysera/rls`, definindo escopo por schema com `@kysera/executor` e, opcionalmente, gerando políticas nativas de RLS do PostgreSQL.

## Escolhendo uma arquitetura {#choosing-an-architecture}

**Isolamento baseado em linha** — todos os tenants compartilham as mesmas tabelas; cada linha pertencente a um tenant possui uma coluna `tenant_id`, e o [plugin RLS](/pt-br/docs/plugins/rls) injeta `WHERE tenant_id = ...` nas queries automaticamente. Um único schema, um único fluxo de migração e um único pool de conexões. Esse é o padrão recomendado para SaaS com muitos tenants pequenos.

**Schema por tenant** — cada tenant recebe seu próprio schema PostgreSQL com tabelas idênticas; as queries têm o escopo definido com `executor.withSchema('tenant_x')`. Separação física mais forte e facilidade para exportar ou remover dados por tenant, ao custo de executar migrações uma vez por tenant. Escolha essa abordagem para menos tenants e de maior porte, ou quando requisitos de isolamento exigirem namespaces separados.

As duas abordagens podem ser combinadas: você pode executar isolamento baseado em linha dentro de alguns schemas compartilhados.

## Isolamento baseado em linha, de ponta a ponta {#row-based-isolation-end-to-end}

Os exemplos abaixo usam este schema:

```typescript
interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}
```

### 1. Definir políticas {#1-define-policies}

`defineRLSSchema` valida e retorna um mapa de políticas por tabela. As políticas são criadas com as funções construtoras:

- `filter(operation, condition, options?)` — adiciona condições WHERE; `operation` é `'read'` ou `'all'`. A condição **deve ser síncrona** e retornar um objeto de pares coluna/valor.
- `allow(operation | operations[], condition, options?)` — concede acesso quando a condição é verdadeira (avaliada contra a linha afetada em update/delete).
- `deny(operation, condition?, options?)` — bloqueia o acesso quando a condição é verdadeira; executa antes de `allow` (prioridade padrão 100). Sem condição, sempre nega.
- `validate('create' | 'update' | 'all', condition, options?)` — verifica os dados da mutação antes da execução.

```typescript standalone
import { defineRLSSchema, filter, allow, deny, validate } from '@kysera/rls'

interface Database {
  tenants: { id: string; name: string }
  users: { id: string; tenant_id: string; email: string }
  orders: {
    id: string
    tenant_id: string
    owner_id: string
    status: string
  }
}

const rlsSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      // Every read is scoped to the caller's tenant
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // New orders must belong to the caller's tenant
      allow('create', ({ auth, data }) => auth.roles.includes('buyer') &&
        typeof data === 'object' && data !== null && 'owner_id' in data && data.owner_id === auth.userId),
      validate('create', ({ data, auth }) =>
        auth.tenantId !== undefined && typeof data === 'object' && data !== null &&
        'tenant_id' in data && data.tenant_id === auth.tenantId),

      // Only the owner may update or delete
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'owner_id' in row && row.owner_id === auth.userId),

      // Keep tenant and owner immutable during updates.
      validate('update', ({ data }) => typeof data === 'object' && data !== null &&
        !('tenant_id' in data) && !('owner_id' in data)),

      // Nobody deletes archived orders
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'status' in row && row.status === 'archived')
    ],
    // Roles listed here bypass RLS for this table only
    skipFor: ['support']
  },
  users: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})
```

As mutações de repositório usam `defaultDeny: true` por padrão. Um validador pode rejeitar uma escrita, mas ainda é necessário um `allow` correspondente. Um `tenantId` ausente nunca deve remover a condição de tenant. O array vazio acima não corresponde a nenhuma linha.

### 2. Criar o executor {#2-create-the-executor}

```typescript
import { createExecutor } from '@kysera/executor'
import { rlsPlugin } from '@kysera/rls'

const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true // the default — queries without a context throw
  })
])
```

Opções úteis de `rlsPlugin` (todas opcionais, exceto `schema`): `tables` / `excludeTables` para definir quais tabelas o plugin intercepta, `bypassRoles` para papéis (roles) que ignoram o RLS em **todas** as tabelas, `auditDecisions: true` para registrar cada decisão de política, callback `onViolation` e `primaryKeyColumn` (padrão `'id'`) para as buscas de linha que os guardas de mutação executam.

### 3. Estabelecer contexto no escopo da requisição {#3-establish-request-scoped-context}

O plugin lê a identidade do tenant a partir de um contexto baseado em `AsyncLocalStorage`. Envolva cada requisição em `rlsContext.run` / `rlsContext.runAsync` para que toda query dentro do handler — via Repository, DAL ou diretamente pelo executor — seja filtrada sem precisar repassar IDs de tenant manualmente:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

interface AuthedRequest {
  auth: { userId: string; tenantId: string; roles: string[] }
}

// Generic HTTP middleware (works with any framework exposing next())
function tenantMiddleware(req: AuthedRequest, _res: unknown, next: () => void) {
  const context = createRLSContext({
    auth: {
      userId: req.auth.userId,     // required
      roles: req.auth.roles,       // required (string[])
      tenantId: req.auth.tenantId  // optional, used by your filter policies
    }
  })
  rlsContext.run(context, next)
}

// Inside a handler: nothing tenant-specific in the query itself
const orders = await executor
  .selectFrom('orders')
  .selectAll()
  .execute() // WHERE tenant_id = <ctx.auth.tenantId> applied automatically
```

`createRLSContext` valida que `userId` está presente e que `roles` é um array. O objeto `auth` também aceita `organizationIds`, `permissions`, `attributes` e `isSystem`.

### 4. O que é aplicado onde (0.9) {#4-what-is-enforced-where-09}

Desde a v0.9, políticas de filtro são aplicadas no **nível de SQL tanto para UPDATE e DELETE quanto para SELECT** — uma mutação emitida por qualquer caminho (Repository, DAL, executor bruto) não pode tocar linhas fora do escopo do filtro do chamador, porque os mesmos predicados são adicionados à cláusula WHERE da instrução.

INSERT não possui cláusula WHERE para restringir linhas, portanto verificações no nível de valor (políticas `validate` e `allow`) são executadas nos wrappers de método do repositório (`create` / `update` / `delete` em repositórios criados via `createORM`). Se você inserir diretamente pela DAL ou pelo executor, direcione as criações por meio de um repositório — ou proteja-as com [RLS nativo do PostgreSQL](#native-postgresql-rls) — para manter a aplicação no nível de valor.

Repositórios estendidos pelo plugin também ganham dois utilitários:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Jobs de sistema {#5-system-jobs}

Dois casos distintos:

```typescript
import { createRLSContext, rlsContext } from '@kysera/rls'

// (a) Inside a request that already has a context: elevate temporarily.
// asSystemAsync THROWS if no context is active.
const allTenantsReport = await rlsContext.asSystemAsync(async () => {
  return executor.selectFrom('orders').selectAll().execute()
})

// (b) Standalone worker with no ambient context: run with an explicit
// system context instead.
const systemContext = createRLSContext({
  auth: { userId: 'system', roles: [], isSystem: true }
})

await rlsContext.runAsync(systemContext, async () => {
  await executor.deleteFrom('orders').where('status', '=', 'expired').execute()
})
```

`isSystem: true` ignora todas as políticas; ele é vinculado ao contexto e visível nos logs de auditoria, ao contrário de uma válvula de escape via conexão bruta.

### 6. Testar políticas sem um banco de dados {#6-test-policies-without-a-database}

Os utilitários de teste são exportados a partir do ponto de entrada principal de `@kysera/rls`:

```typescript
import {
  createPolicyTester,
  createTestAuthContext,
  policyAssertions
} from '@kysera/rls'

const tester = createPolicyTester(rlsSchema)

// evaluate() is async; returns { allowed, policyName?, decisionType, reason?, evaluatedPolicies }
const result = await tester.evaluate('orders', 'delete', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1', roles: ['member'] }),
  row: { id: 'o1', tenant_id: 't1', owner_id: 'u1', status: 'archived' }
})
policyAssertions.assertDenied(result) // deny('delete') on archived rows wins

// getFilters() is synchronous; returns { conditions, appliedFilters }
const filters = tester.getFilters('orders', 'read', {
  auth: createTestAuthContext({ userId: 'u1', tenantId: 't1' })
})
policyAssertions.assertFiltersInclude(filters, { tenant_id: 't1' })
```

`PolicyTester` também oferece `testPolicy(table, policyName, context)`, `listPolicies(table)` e `getTables()`.

## Schema por tenant {#schema-per-tenant}

Para isolamento baseado em schema, defina o escopo das queries com `withSchema` — a instância retornada mantém a interceptação completa de plugins — e use o `schemaPlugin` integrado de `@kysera/executor` para validar e definir schemas padrão de forma centralizada:

```typescript
import { createExecutor, schemaPlugin } from '@kysera/executor'

const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b'],
    strictValidation: true // default: throw SchemaValidationError on unknown schemas
  })
])

// Per request:
const tenantDb = executor.withSchema(`tenant_${tenantId}`)
const orders = await tenantDb.selectFrom('orders').selectAll().execute()
```

Observações:

- `schemaPlugin` é executado na camada CONTEXT (prioridade 1100, antes dos plugins de segurança), e também aceita uma função `resolveSchema(context)` para roteamento dinâmico, além de um hook assíncrono `validateSchema` verificado na inicialização. Outros plugins podem ler o resultado via `getResolvedSchema(context)`.
- Proxies de `withSchema` são armazenados em cache por executor em um cache LRU limitado a **100 schemas**; além desse limite, o proxy menos recentemente usado é reconstruído sob demanda. Chamar `withSchema` por requisição tem custo baixo.
- As migrações devem ser executadas uma vez por schema de tenant — planeje isso no seu pipeline de deploy.

## RLS nativo do PostgreSQL {#native-postgresql-rls}

Para defesa em profundidade no PostgreSQL, você pode aplicar políticas no próprio banco de dados, de modo que até mesmo conexões que contornem a aplicação (psql, ferramentas de BI) fiquem restritas. O subcaminho `@kysera/rls/native` gera o DDL a partir do mesmo objeto de schema.

A geração nativa cobre apenas políticas `allow` / `deny` que trazem SQL bruto em `using` / `withCheck` — esses campos existem em objetos literais simples de política (as funções construtoras não os definem). Políticas `filter` e `validate` são exclusivas do ORM e são ignoradas:

```typescript
import { PostgresRLSGenerator, syncContextToPostgres } from '@kysera/rls/native'
import { defineRLSSchema } from '@kysera/rls'

const nativeSchema = defineRLSSchema<Database>({
  orders: {
    policies: [
      {
        type: 'allow',
        operation: 'all',
        condition: '', // unused for native policies
        name: 'tenant_isolation',
        using: 'tenant_id = rls_current_tenant_id()',
        withCheck: 'tenant_id = rls_current_tenant_id()'
      }
    ]
  }
})

const generator = new PostgresRLSGenerator()

generator.generateContextFunctions()
// SQL creating rls_current_user_id(), rls_current_tenant_id(), rls_has_role(), ...
// (STABLE functions reading app.* session settings)

generator.generateStatements(nativeSchema, {
  schemaName: 'public', // default
  force: true,          // default: FORCE ROW LEVEL SECURITY (applies to table owner too)
  policyPrefix: 'rls'   // default: prefix for generated policy names
})
// ['ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY ...', ...]

generator.generateDropStatements(nativeSchema) // teardown
```

Em tempo de execução, espelhe o contexto da aplicação nas configurações de sessão do PostgreSQL. `syncContextToPostgres` usa `set_config(..., true)`, que tem **escopo de transação** — chame-o dentro da transação que executa as queries protegidas. O PostgreSQL limpa essas configurações locais ao fazer commit ou rollback.

```typescript standalone
import type { Kysely } from 'kysely'
import { syncContextToPostgres } from '@kysera/rls/native'

interface Database {
  orders: { id: number; tenant_id: string }
}

function readOrders(
  db: Kysely<Database>,
  auth: { userId: string; tenantId: string; roles: string[] }
) {
  if (!auth.tenantId) throw new Error('Missing tenant')
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, auth)
    return trx.selectFrom('orders').selectAll().execute()
  })
}
```

## Armadilhas {#pitfalls}

:::warning

- **Nunca use `getRawDb` em código exposto a tenants.** Ele retorna a instância Kysely sem encapsulamento e ignora *todos* os plugins, incluindo o RLS. Ele existe para uso interno de plugins. Se você precisar desativar o comportamento de um plugin específico (por exemplo, incluir linhas com soft delete), use `withPluginMetadata(executor, {...})` — isso mantém todos os outros plugins ativos.
- **`withPluginMetadata` não pode desativar o RLS.** O canal de metadados é acessível por qualquer chamador sem autenticação, portanto `@kysera/rls` o ignora deliberadamente. Bypasses autorizados são vinculados ao contexto e auditáveis: `ctx.auth.isSystem`, `bypassRoles` no nível do plugin, `skipFor` no nível da tabela ou `repo.withoutRLS()`.
- **`requireContext` tem como padrão `true`.** Uma query sem contexto lança `RLSContextError` — esse é o padrão seguro; não o desative para silenciar erros em jobs, dê ao job um contexto de sistema. Se você definir `requireContext: false` mantendo `allowUnfilteredQueries: false`, instruções SELECT/UPDATE/DELETE sem contexto recebem um predicado impossível e não correspondem a nenhuma linha.
- **Condições de filtro são síncronas.** Busque qualquer dado assíncrono (por exemplo, uma consulta de tenant) *antes* de construir o contexto, e leia-o a partir de `ctx.auth` dentro do filtro.

:::

## Relacionados {#related}

- [Plugin RLS](/pt-br/docs/plugins/rls) — documentação completa do plugin
- [Referência da API de @kysera/rls](/pt-br/docs/api/rls)
- [Exemplo de SaaS Multi-Tenant](/pt-br/docs/examples/multi-tenant-saas)
- [Configuração Multi-Database](/pt-br/docs/guides/multi-database)
