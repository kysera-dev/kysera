---
title: "SaaS Multi-Tenant"
description: "Pattern architetturali multi-tenant"
slug: "/it/docs/examples/multi-tenant-saas"
locale: "it"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# SaaS Multi-Tenant {#multi-tenant-saas}

Architettura multi-tenant di livello enterprise che dimostra l'isolamento automatico dei tenant tramite il plugin RLS.

> **Nota**: Questo è un esempio dimostrativo CLI che mostra l'isolamento automatico dei tenant utilizzando il plugin `@kysera/rls`. Implementa:
>
> - ✅ Plugin RLS per il filtro automatico dei tenant (nessuna clausola WHERE manuale necessaria)
> - ✅ Gestione del contesto RLS con `rlsContext.runAsync()`
> - ✅ Operazioni CRUD complete con isolamento automatico dei tenant
> - ✅ Supporto per il contesto di sistema per operazioni cross-tenant
> - ❌ NON implementa l'audit logging (solo schema)
> - ❌ È implementato solo il repository degli utenti (progetti/attività sono solo a livello di schema)
>
> **Nota**: Sebbene nel codebase esista una classe `TenantContext`, questa NON viene utilizzata dall'implementazione effettiva. L'esempio usa invece `rlsContext` da `@kysera/rls`.

## Cosa dimostra questo esempio {#what-this-example-demonstrates}

Questo esempio mostra il **pattern pronto per la produzione** per l'isolamento dei tenant tramite il plugin RLS:

- **Pattern della colonna discriminante** - Utilizzo della colonna `tenant_id` per l'isolamento a livello di riga
- **Filtro automatico del tenant** - `filter` restringe le righe che una query può leggere o modificare
- **Gestione del contesto RLS** - Utilizzo di `rlsContext.runAsync()` per impostare l'ambito del tenant
- **Protezione cross-tenant** - Isolamento completo tra tenant, verificato tramite test
- **Supporto per il contesto di sistema** - Possibilità di aggirare RLS per operazioni di amministrazione o di sistema
- **Repository type-safe** - Supporto TypeScript completo con Kysely

Questo è l'approccio consigliato per le applicazioni in produzione, poiché elimina il rischio di dimenticare di aggiungere manualmente i filtri per il tenant.

## Schema del database {#database-schema}

L'implementazione effettiva utilizza questo schema TypeScript (vedi `src/db/schema.ts`):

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

**Stato dell'implementazione**:

- ✅ Repository users - Completamente implementato con isolamento dei tenant
- 📋 Projects, tasks, audit_logs - Schema definito, ma repository non ancora implementati

## Gestione del contesto RLS {#rls-context-management}

### Configurazione del contesto con rlsContext {#context-setup-with-rlscontext}

L'implementazione effettiva utilizza il contesto RLS da `@kysera/rls` (vedi `src/index.ts`).
Qui è mostrata solo la tabella `users` — lo schema completo dell'esempio applica lo stesso filtro per il tenant anche a `projects`, `tasks` e `audit_logs`:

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

### Middleware delle richieste (consigliato per le app Web) {#request-middleware-recommended-for-web-apps}

> **Nota**: L'esempio effettivo è un'applicazione CLI. Il seguente middleware Express è un pattern consigliato per le applicazioni web in produzione che utilizzano il plugin RLS.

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

## Repository con ambito tenant tramite il plugin RLS {#tenant-scoped-repository-with-rls-plugin}

L'implementazione effettiva (vedi `src/repositories/user.repository.ts`) utilizza il plugin RLS per il filtro automatico dei tenant:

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

**Punti chiave**:

- **Nessun filtro manuale del tenant necessario** - Il plugin RLS aggiunge automaticamente `WHERE tenant_id = ctx.auth.tenantId`
- **Accetta solo `Executor`** - Non è necessario passare `TenantContext` o l'ID del tenant
- **Sicurezza automatica** - Tutte le query SELECT, UPDATE e DELETE sono filtrate per tenant
- **INSERT esplicito** - `tenant_id` deve essere impostato esplicitamente da `rlsContext` per le operazioni INSERT
- **La validazione è facoltativa** - Basata su variabile d'ambiente
- **Elimina i bug di sicurezza** - Nessun rischio di dimenticare l'aggiunta dei filtri del tenant

## Pattern alternativo: filtro manuale del tenant (non usato nell'esempio) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Importante**: L'implementazione effettiva dell'esempio in `examples/multi-tenant-saas` UTILIZZA il plugin `@kysera/rls` come mostrato sopra. Tuttavia, puoi anche implementare l'isolamento dei tenant usando il filtro manuale se preferisci un controllo più esplicito. Questa sezione mostra l'approccio manuale a scopo didattico, sebbene sia più soggetto a errori poiché è possibile dimenticare accidentalmente di aggiungere i filtri del tenant.

### Filtro manuale con TenantContext {#manual-filtering-with-tenantcontext}

Sebbene esista una classe `TenantContext` nel codebase in `src/middleware/tenant-context.ts`, questa NON è utilizzata dall'implementazione effettiva. Ecco come la useresti per il filtro manuale:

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

**Svantaggi del filtro manuale**:

- **Soggetto a errori** - Facile dimenticare `.where('tenant_id', '=', getTenantId())`
- **Verboso** - È necessario aggiungere il filtro a ogni query
- **Rischio per la sicurezza** - Un singolo filtro dimenticato può esporre dati tra tenant diversi
- **Difficile da sottoporre ad audit** - Bisogna verificare manualmente ogni query

**Vantaggi del plugin RLS (usato nell'esempio)**:

- **Automatico** - I filtri delimitano letture, aggiornamenti ed eliminazioni sulle tabelle configurate
- **Più sicuro** - Usa un'unica policy per tenant tra le letture di repository e DAL
- **Codice più pulito** - Nessuna clausola WHERE ripetitiva
- **Contesto di sistema** - Facile da aggirare per operazioni amministrative quando necessario

### Con il pattern ORM (alternativa all'implementazione attuale) {#with-orm-pattern-alternative-to-current-implementation}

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

### Con il pattern DAL {#with-dal-pattern}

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

**Vantaggi dell'utilizzo di @kysera/rls:**

- Il filtro SQL restringe SELECT, UPDATE e DELETE. Su INSERT, fornisci il tenant esplicitamente.
- Definizioni centralizzate delle policy
- Supporto del contesto di sistema tramite `rlsContext.asSystemAsync()`
- Validazione dell'accesso a livello di riga
- Rischio ridotto di bug di sicurezza dovuti a filtri dimenticati

## Pattern alternativo: utilizzo del plugin @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Importante**: L'esempio effettivo in `examples/multi-tenant-saas` NON implementa la funzionalità di audit logging. Sebbene lo schema includa una struttura per la tabella `audit_logs` (con colonne `string` per old_values/new_values, non JSONB), non è presente alcuna implementazione di repository né alcun plugin configurato per essa. Questa sezione mostra come potresti aggiungere l'audit logging utilizzando il pacchetto `@kysera/audit` nella tua applicazione.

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

**Nota**: Se implementi l'audit logging nella tua applicazione, ricorda che lo schema `audit_logs` dell'esempio utilizza colonne `string` per old_values/new_values. Dovrai serializzare i dati con `JSON.stringify` prima di salvarli, oppure modificare lo schema per usare JSONB se il tuo database lo supporta.

## Pattern principali {#key-patterns}

1. **Colonna discriminante** - `tenant_id` su ogni tabella con ambito tenant
2. **Filtro RLS automatico** - `filter` restringe le righe che una query può leggere o modificare
3. **Gestione del contesto RLS** - Utilizzo di `rlsContext.runAsync()` per impostare l'ambito del tenant per ogni richiesta/operazione
4. **`tenant_id` esplicito negli INSERT** - Per le operazioni INSERT, `tenant_id` viene prelevato esplicitamente da `rlsContext.getTenantId()`
5. **Supporto del contesto di sistema** - Usa `isSystem: true` nel contesto RLS per aggirare i filtri dei tenant per le operazioni amministrative
6. **Isolamento dei tenant** - Testa il contesto mancante, i tenant errati e sia i percorsi di lettura che quelli di scrittura. Le chiamate Kysely raw aggirano le policy applicative.
7. **Type safety** - Supporto TypeScript completo con Kysely

## Considerazioni sulla sicurezza {#security-considerations}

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

## Esecuzione dell'esempio {#running-the-example}

L'applicazione completa ed eseguibile si trova nel repository all'indirizzo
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

Consulta il [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) dell'app per la guida completa passo dopo passo.
