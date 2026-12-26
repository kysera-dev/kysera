---
title: "SaaS Multi-Tenant"
description: "Padrões de arquitetura multi-tenant"
slug: "/pt-br/docs/examples/multi-tenant-saas"
locale: "pt-br"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# SaaS Multi-Tenant {#multi-tenant-saas}

Arquitetura multi-tenant corporativa que demonstra o isolamento automático de tenants usando o plugin RLS.

> **Observação**: Este é um exemplo de demonstração em CLI que mostra o isolamento automático de tenants usando o plugin `@kysera/rls`. Ele implementa:
>
> - ✅ Plugin RLS para filtragem automática de tenant (sem necessidade de cláusulas WHERE manuais)
> - ✅ Gerenciamento de contexto RLS com `rlsContext.runAsync()`
> - ✅ Operações CRUD completas com isolamento automático de tenant
> - ✅ Suporte a contexto de sistema para operações entre tenants
> - ❌ NÃO implementa registro de auditoria (apenas esquema)
> - ❌ Apenas o repositório de usuários implementado (projetos/tarefas são apenas esquema)
>
> **Observação**: Embora exista uma classe `TenantContext` na base de código, ela NÃO é usada pela implementação real. Em vez disso, o exemplo usa `rlsContext` de `@kysera/rls`.

## O que este exemplo demonstra {#what-this-example-demonstrates}

Este exemplo mostra o **padrão pronto para produção** para isolamento de tenants usando o plugin RLS:

- **Padrão de coluna discriminadora** - Uso da coluna `tenant_id` para isolamento em nível de linha
- **Filtragem automática de tenant** - `filter` restringe as linhas que uma consulta pode ler ou alterar
- **Gerenciamento de contexto RLS** - Uso de `rlsContext.runAsync()` para definir o escopo do tenant
- **Proteção entre tenants** - Isolamento completo entre tenants, verificado com testes
- **Suporte a contexto de sistema** - Capacidade de ignorar o RLS para operações administrativas ou de sistema
- **Repositórios com segurança de tipos** - Suporte completo ao TypeScript com Kysely

Essa é a abordagem recomendada para aplicações em produção, pois elimina o risco de esquecer de adicionar filtros de tenant manualmente.

## Esquema do banco de dados {#database-schema}

A implementação real utiliza este esquema TypeScript (veja `src/db/schema.ts`):

```typescript
interface Database {
  tenants: {
    id: Generated<number>
    name: string
    slug: string // unique identifier (e.g., 'acme-corp')
    plan: 'free' | 'pro' | 'enterprise'
    max_users: number
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  users: {
    id: Generated<number>
    tenant_id: number
    email: string
    name: string
    role: 'owner' | 'admin' | 'member'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  projects: {
    id: Generated<number>
    tenant_id: number
    name: string
    description: string | null
    status: 'active' | 'archived'
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  tasks: {
    id: Generated<number>
    tenant_id: number
    project_id: number
    title: string
    description: string | null
    status: 'todo' | 'in_progress' | 'done'
    assigned_to: number | null
    created_at: Generated<Date>
    updated_at: Generated<Date>
  }

  audit_logs: {
    id: Generated<number>
    tenant_id: number
    table_name: string
    entity_id: string
    operation: 'INSERT' | 'UPDATE' | 'DELETE'
    old_values: string | null // Note: string, not JSONB
    new_values: string | null // Note: string, not JSONB
    user_id: number | null
    created_at: Generated<Date>
  }
}
```

**Status da implementação**:

- ✅ Repositório de usuários - Totalmente implementado com isolamento de tenant
- 📋 Projetos, tarefas e logs de auditoria (`audit_logs`) - Esquema definido, mas repositórios ainda não implementados

## Gerenciamento de contexto RLS {#rls-context-management}

### Configuração de contexto com rlsContext {#context-setup-with-rlscontext}

A implementação real usa o contexto RLS de `@kysera/rls` (veja `src/index.ts`).
Aqui é exibida apenas a tabela `users` — o esquema completo do exemplo aplica o
mesmo filtro de tenant também a `projects`, `tasks` e `audit_logs`:

```typescript
import { rlsContext, rlsPlugin, defineRLSSchema, filter } from '@kysera/rls'
import { createExecutor } from '@kysera/executor'

// Define RLS schema with automatic tenant filtering (excerpt: users table;
// the example also covers projects, tasks, and audit_logs)
const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId }))
    ],
    defaultDeny: false
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [
  rlsPlugin({
    schema: rlsSchema,
    requireContext: true,
    allowUnfilteredQueries: false
  })
])

// Usage in CLI example - wrap operations in rlsContext.runAsync():
await rlsContext.runAsync(
  {
    auth: {
      userId: 1,
      roles: ['admin'],
      tenantId: 1, // Acme Corporation
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    const userRepo = createUserRepository(executor)

    // All queries automatically filtered by tenant_id = 1
    const users = await userRepo.findAll()
    // SELECT * FROM users WHERE tenant_id = 1 (automatic!)
  }
)
```

### Middleware de requisição (recomendado para aplicações web) {#request-middleware-recommended-for-web-apps}

> **Observação**: O exemplo real é uma aplicação CLI. O middleware Express a seguir é um padrão recomendado para aplicações web em produção que utilizam o plugin RLS.

```typescript example
// Recommended pattern for Express applications
import { Request, Response, NextFunction } from 'express'
import { rlsContext } from '@kysera/rls'

export async function tenantMiddleware(req: Request, res: Response, next: NextFunction) {
  // Extract tenant from subdomain
  const subdomain = extractSubdomain(req.hostname)

  if (!subdomain) {
    return res.status(400).json({ error: 'Tenant not specified' })
  }

  // Look up tenant
  const tenant = await db
    .selectFrom('tenants')
    .where('slug', '=', subdomain)
    .selectAll()
    .executeTakeFirst()

  if (!tenant) {
    return res.status(404).json({ error: 'Tenant not found' })
  }

  // Set RLS context for this request
  await rlsContext.runAsync(
    {
      auth: {
        userId: req.user?.id || 0,
        tenantId: tenant.id,
        roles: req.user?.roles || [],
        isSystem: false
      },
      timestamp: new Date()
    },
    next
  )
}

function extractSubdomain(hostname: string): string | null {
  // acme.app.com → acme
  const parts = hostname.split('.')
  if (parts.length >= 3) {
    return parts[0] ?? null
  }
  return null
}
```

## Repositório com escopo de tenant usando o plugin RLS {#tenant-scoped-repository-with-rls-plugin}

A implementação real (veja `src/repositories/user.repository.ts`) utiliza o plugin RLS para filtragem automática de tenant:

```typescript example
import { rlsContext } from '@kysera/rls'
import type { Executor } from '@kysera/core'

export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      // Get tenant_id from RLS context
      const ctx = rlsContext.getContextOrNull()
      if (typeof ctx?.auth?.tenantId !== 'number') {
        throw new Error('RLS context with tenantId is required for create operations')
      }

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: ctx.auth.tenantId, // Use the verified numeric ID
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      const row = await executor
        .updateTable('users')
        .set({
          ...validated,
          updated_at: new Date()
        })
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async delete(id: number): Promise<void> {
      // RLS plugin automatically adds: WHERE tenant_id = ctx.auth.tenantId
      await executor
        .deleteFrom('users')
        .where('id', '=', id)
        .execute()
    }
  }
}
```

**Pontos principais**:

- **Sem necessidade de filtragem manual de tenant** - O plugin RLS adiciona automaticamente `WHERE tenant_id = ctx.auth.tenantId`
- **Recebe apenas `Executor`** - Não é necessário passar `TenantContext` nem o ID do tenant
- **Segurança automática** - Todas as consultas SELECT, UPDATE e DELETE são filtradas por tenant
- **INSERT explícito** - `tenant_id` deve ser definido explicitamente a partir de `rlsContext` para operações INSERT
- **A validação é opcional** - Baseada em variável de ambiente
- **Elimina falhas de segurança** - Sem risco de esquecer de adicionar filtros de tenant

## Padrão alternativo: filtragem manual de tenant (não usado no exemplo) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Importante**: A implementação real do exemplo em `examples/multi-tenant-saas` USA o plugin `@kysera/rls` conforme mostrado acima. No entanto, você também pode implementar o isolamento de tenants usando filtragem manual se preferir um controle mais explícito. Esta seção apresenta a abordagem manual para fins educacionais, embora ela seja mais propensa a erros, pois você pode esquecer acidentalmente de adicionar os filtros de tenant.

### Filtragem manual com TenantContext {#manual-filtering-with-tenantcontext}

Embora exista uma classe `TenantContext` na base de código em `src/middleware/tenant-context.ts`, ela NÃO é usada pela implementação real. Veja como você a usaria para filtragem manual:

```typescript example
import { TenantContext } from './middleware/tenant-context.js'

export function createUserRepository(executor: Executor<Database>, tenantContext: TenantContext) {
  const getTenantId = () => tenantContext.getTenantId()

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Manual filter - easy to forget!
        .executeTakeFirst()

      return row ? mapUserRow(row) : null
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          tenant_id: getTenantId(), // Manual injection
          role: validated.role || 'member'
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set({ ...validated, updated_at: new Date() })
        .where('id', '=', id)
        .where('tenant_id', '=', getTenantId()) // Critical for security!
        .returningAll()
        .executeTakeFirstOrThrow()

      return mapUserRow(row)
    }
  }
}
```

**Desvantagens da filtragem manual**:

- **Propensa a erros** - Fácil esquecer `.where('tenant_id', '=', getTenantId())`
- **Verbosa** - Exige adicionar o filtro em cada consulta
- **Risco de segurança** - Um único filtro esquecido pode vazar dados entre tenants
- **Difícil de auditar** - Exige verificar cada consulta manualmente

**Benefícios do plugin RLS (usado no exemplo)**:

- **Automático** - Os filtros delimitam leituras, atualizações e exclusões nas tabelas configuradas
- **Mais seguro** - Usa uma única política de tenant em leituras de repositório e DAL
- **Código mais limpo** - Sem cláusulas WHERE repetitivas
- **Contexto de sistema** - Fácil de ignorar para operações administrativas quando necessário

### Com o padrão ORM (alternativa à implementação atual) {#with-orm-pattern-alternative-to-current-implementation}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

async function createUserReader(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const users = orm.createRepository(executor =>
    createSimpleRepository(executor, 'users', row => row)
  )

  // Call from the request handler after authentication and tenant resolution.
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => users.findAll())
}
```

### Com o padrão DAL {#with-dal-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import type { Generated, Kysely } from 'kysely'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: Generated<number>; tenant_id: number; email: string }
  projects: { id: Generated<number>; tenant_id: number; name: string }
}

const byTenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [byTenant], defaultDeny: true },
  projects: { policies: [byTenant], defaultDeny: true }
})

const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').select(['id', 'email']).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, email: string) => {
  const tenantId = rlsContext.getTenantId()
  if (typeof tenantId !== 'number') throw new Error('Missing numeric tenant')
  // A SQL filter cannot supply INSERT values. Do not accept tenant_id from the body.
  return ctx.db.insertInto('users')
    .values({ email, tenant_id: tenantId })
    .returning(['id', 'email'])
    .executeTakeFirstOrThrow()
})

async function createUserAccess(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema })])
  return {
    list(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        getUsers(executor)
      )
    },
    // Invoke only after checking the caller may add users to this tenant.
    add(userId: number, tenantId: number, email: string) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        createUser(executor, email)
      )
    }
  }
}
```

**Benefícios de usar @kysera/rls:**

- O filtro SQL restringe SELECT, UPDATE e DELETE. No INSERT, forneça o tenant explicitamente.
- Definições de políticas centralizadas
- Suporte a contexto de sistema via `rlsContext.asSystemAsync()`
- Validação de acesso em nível de linha
- Menor risco de falhas de segurança causadas por filtros esquecidos

## Padrão alternativo: usando o plugin @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Importante**: O exemplo real em `examples/multi-tenant-saas` NÃO implementa a funcionalidade de registro de auditoria. Embora o esquema inclua a estrutura da tabela `audit_logs` (com colunas `string` para old_values/new_values, e não JSONB), não há implementação de repositório nem plugin configurado para ela. Esta seção demonstra como você poderia adicionar registro de auditoria usando o pacote `@kysera/audit` na sua própria aplicação.

```typescript
import { auditPlugin } from '@kysera/audit'

const audit = auditPlugin({
  getUserId: () => getCurrentUserId(),
  metadata: () => ({
    tenant_id: tenantContext.getTenantId(),
    ip: getCurrentRequest().ip
  })
})

const orm = await createORM(db, [audit])

// All changes logged with tenant context
```

**Observação**: Se você implementar o registro de auditoria na sua aplicação, lembre-se de que o esquema `audit_logs` do exemplo usa colunas `string` para old_values/new_values. Você precisaria serializar seus dados com `JSON.stringify` antes de armazená-los ou modificar o esquema para usar JSONB caso o seu banco de dados ofereça suporte.

## Padrões principais {#key-patterns}

1. **Coluna discriminadora** - `tenant_id` em toda tabela com escopo de tenant
2. **Filtragem RLS automática** - `filter` restringe as linhas que uma consulta pode ler ou alterar
3. **Gerenciamento de contexto RLS** - Uso de `rlsContext.runAsync()` para definir o escopo do tenant para cada requisição/operação
4. **tenant_id explícito no INSERT** - Para operações INSERT, `tenant_id` é obtido explicitamente de `rlsContext.getTenantId()`
5. **Suporte a contexto de sistema** - Use `isSystem: true` no contexto RLS para ignorar filtros de tenant em operações administrativas
6. **Isolamento de tenants** - Teste contexto ausente, tenants incorretos e ambos os caminhos de leitura e escrita. Chamadas diretas do Kysely ignoram as políticas da aplicação.
7. **Segurança de tipos** - Suporte completo ao TypeScript com Kysely

## Considerações de segurança {#security-considerations}

```typescript
// With RLS plugin, tenant filtering is automatic and enforced
await rlsContext.runAsync(
  {
    auth: {
      userId: req.user.id,
      tenantId: req.tenant.id, // From server-side tenant resolution, NEVER from client
      roles: req.user.roles,
      isSystem: false
    },
    timestamp: new Date()
  },
  async () => {
    // All queries automatically filtered - no way to forget!
    await executor
      .updateTable('users')
      .set(data)
      .where('id', '=', id)
      .execute()
    // WHERE tenant_id = req.tenant.id is added automatically by RLS plugin
  }
)

// CRITICAL: Never trust client-provided tenant ID
// Always resolve tenant server-side from:
// - Subdomain (acme.app.com → tenant lookup)
// - Verified JWT token
// - Session data
// - Database lookup

// For admin/system operations that need cross-tenant access
await rlsContext.runAsync(
  {
    auth: {
      userId: adminUserId,
      tenantId: 0,
      roles: ['system'],
      isSystem: true // Bypasses RLS filters
    },
    timestamp: new Date()
  },
  async () => {
    // Can access all tenants' data
    const allUsers = await executor.selectFrom('users').selectAll().execute()
  }
)
```

## Executando o exemplo {#running-the-example}

A aplicação completa e executável está no repositório em
[examples/multi-tenant-saas](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas).

```bash
# Clone the repository
git clone https://github.com/kysera-dev/kysera.git
cd kysera/examples/multi-tenant-saas

# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb multitenant_example
export DATABASE_URL="postgresql://localhost/multitenant_example"

# Run migrations and seed test data (2 tenants with users, projects, tasks)
pnpm migrate
pnpm seed

# Run the example
pnpm dev
```

Consulte o [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) da aplicação para ver o passo a passo completo.
