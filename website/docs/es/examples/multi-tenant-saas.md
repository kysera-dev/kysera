---
title: "SaaS multi-tenant"
description: "Patrones de arquitectura multi-tenant"
slug: "/es/docs/examples/multi-tenant-saas"
locale: "es"
canonicalId: "examples/multi-tenant-saas"
canonicalSha256: "5e9bc21b957762c4"
---

# SaaS multi-tenant {#multi-tenant-saas}

Arquitectura empresarial multi-tenant que demuestra el aislamiento automático de tenants mediante el plugin RLS.

> **Nota**: Este es un ejemplo de demostración en CLI que muestra el aislamiento automático de tenants mediante el plugin `@kysera/rls`. Implementa:
>
> - ✅ Plugin RLS para filtrado automático por tenant (sin necesidad de cláusulas WHERE manuales)
> - ✅ Gestión del contexto RLS con `rlsContext.runAsync()`
> - ✅ Operaciones CRUD completas con aislamiento automático de tenants
> - ✅ Soporte para contexto del sistema en operaciones entre tenants
> - ❌ NO implementa registro de auditoría (solo el esquema)
> - ❌ Solo está implementado el repositorio de usuarios (`projects` y `tasks` son solo esquema)
>
> **Nota**: Aunque existe una clase `TenantContext` en el código base, la implementación real NO la utiliza. En su lugar, el ejemplo usa `rlsContext` de `@kysera/rls`.

## Qué demuestra este ejemplo {#what-this-example-demonstrates}

Este ejemplo muestra el **patrón listo para producción** para el aislamiento de tenants usando el plugin RLS:

- **Patrón de columna discriminadora**: uso de la columna `tenant_id` para el aislamiento a nivel de fila
- **Filtrado automático por tenant**: `filter` restringe las filas que una consulta puede leer o modificar
- **Gestión del contexto RLS**: uso de `rlsContext.runAsync()` para establecer el alcance del tenant
- **Protección entre tenants**: aislamiento completo entre tenants, verificado con pruebas
- **Soporte para contexto del sistema**: capacidad de omitir RLS para operaciones de administración o del sistema
- **Repositorios con seguridad de tipos**: soporte completo de TypeScript con Kysely

Este es el enfoque recomendado para aplicaciones en producción, ya que elimina el riesgo de olvidar añadir filtros de tenant manualmente.

## Esquema de base de datos {#database-schema}

La implementación real utiliza este esquema de TypeScript (consulta `src/db/schema.ts`):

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

**Estado de implementación**:

- ✅ Repositorio de usuarios: implementado por completo con aislamiento de tenants
- 📋 `projects`, `tasks`, `audit_logs`: esquema definido, pero sus repositorios aún no están implementados

## Gestión del contexto RLS {#rls-context-management}

### Configuración del contexto con rlsContext {#context-setup-with-rlscontext}

La implementación real utiliza el contexto RLS de `@kysera/rls` (consulta `src/index.ts`).
Aquí se muestra únicamente la tabla `users`; el esquema completo del ejemplo aplica el
mismo filtro de tenant también a `projects`, `tasks` y `audit_logs`:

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

### Middleware de solicitudes (recomendado para aplicaciones web) {#request-middleware-recommended-for-web-apps}

> **Nota**: El ejemplo real es una aplicación CLI. El siguiente middleware de Express es un patrón recomendado para aplicaciones web en producción que usan el plugin RLS.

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

## Repositorio con alcance de tenant y el plugin RLS {#tenant-scoped-repository-with-rls-plugin}

La implementación real (consulta `src/repositories/user.repository.ts`) utiliza el plugin RLS para el filtrado automático por tenant:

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

**Puntos clave**:

- **No requiere filtrado manual de tenant**: el plugin RLS añade automáticamente `WHERE tenant_id = ctx.auth.tenantId`
- **Solo recibe `Executor`**: no es necesario pasar `TenantContext` ni el ID del tenant
- **Seguridad automática**: todas las consultas SELECT, UPDATE y DELETE se filtran por tenant
- **INSERT explícito**: `tenant_id` debe establecerse explícitamente desde `rlsContext` en las operaciones INSERT
- **La validación es opcional**: se basa en una variable de entorno
- **Elimina errores de seguridad**: sin riesgo de olvidar añadir filtros de tenant

## Patrón alternativo: filtrado manual de tenant (no usado en el ejemplo) {#alternative-pattern-manual-tenant-filtering-not-used-in-example}

> **Importante**: La implementación real del ejemplo en `examples/multi-tenant-saas` SÍ utiliza el plugin `@kysera/rls` como se mostró arriba. Sin embargo, también puedes implementar el aislamiento de tenants con filtrado manual si prefieres un control más explícito. Esta sección muestra el enfoque manual con fines educativos, aunque es más propenso a errores porque podrías olvidar añadir los filtros de tenant accidentalmente.

### Filtrado manual con TenantContext {#manual-filtering-with-tenantcontext}

Aunque existe una clase `TenantContext` en el código base en `src/middleware/tenant-context.ts`, la implementación real NO la utiliza. Así es como la usarías para el filtrado manual:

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

**Desventajas del filtrado manual**:

- **Propenso a errores**: es fácil olvidar `.where('tenant_id', '=', getTenantId())`
- **Verboso**: se debe añadir el filtro en cada consulta
- **Riesgo de seguridad**: un solo filtro olvidado puede filtrar datos entre tenants
- **Difícil de auditar**: requiere verificar manualmente cada consulta

**Ventajas del plugin RLS (usado en el ejemplo)**:

- **Automático**: los filtros restringen lecturas, actualizaciones y eliminaciones en las tablas configuradas
- **Más seguro**: utiliza una única política de tenant en lecturas de repositorio y DAL
- **Código más limpio**: sin cláusulas WHERE repetitivas
- **Contexto del sistema**: fácil de omitir para operaciones administrativas cuando sea necesario

### Con patrón ORM (alternativa a la implementación actual) {#with-orm-pattern-alternative-to-current-implementation}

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

### Con patrón DAL {#with-dal-pattern}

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

**Ventajas de usar @kysera/rls:**

- El filtro SQL restringe SELECT, UPDATE y DELETE. En INSERT, proporciona el tenant explícitamente.
- Definiciones de políticas centralizadas
- Soporte para contexto del sistema mediante `rlsContext.asSystemAsync()`
- Validación de acceso a nivel de fila
- Menor riesgo de fallos de seguridad por filtros olvidados

## Patrón alternativo: uso del plugin @kysera/audit {#alternative-pattern-using-kyseraaudit-plugin}

> **Importante**: El ejemplo real en `examples/multi-tenant-saas` NO implementa funcionalidad de registro de auditoría. Aunque el esquema incluye una estructura de tabla `audit_logs` (con columnas `string` para `old_values`/`new_values`, no JSONB), no hay ninguna implementación de repositorio ni plugin configurado para ella. Esta sección demuestra cómo podrías añadir registro de auditoría usando el paquete `@kysera/audit` en tu propia aplicación.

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

**Nota**: Si implementas el registro de auditoría en tu aplicación, recuerda que el esquema de `audit_logs` del ejemplo utiliza columnas `string` para `old_values`/`new_values`. Tendrías que serializar tus datos con `JSON.stringify` antes de guardarlos, o modificar el esquema para usar JSONB si tu base de datos lo admite.

## Patrones clave {#key-patterns}

1. **Columna discriminadora**: `tenant_id` en cada tabla con alcance por tenant
2. **Filtrado RLS automático**: `filter` restringe las filas que una consulta puede leer o modificar
3. **Gestión del contexto RLS**: uso de `rlsContext.runAsync()` para establecer el alcance del tenant en cada solicitud u operación
4. **INSERT explícito de `tenant_id`**: en las operaciones INSERT, `tenant_id` se obtiene explícitamente de `rlsContext.getTenantId()`
5. **Soporte para contexto del sistema**: usa `isSystem: true` en el contexto RLS para omitir los filtros de tenant en operaciones de administración
6. **Aislamiento de tenants**: prueba el contexto ausente, tenants incorrectos y tanto las rutas de lectura como de escritura. Las llamadas directas a Kysely omiten las políticas de la aplicación.
7. **Seguridad de tipos**: soporte completo de TypeScript con Kysely

## Consideraciones de seguridad {#security-considerations}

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

## Ejecución del ejemplo {#running-the-example}

La aplicación ejecutable completa se encuentra en el repositorio en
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

Consulta el [README](https://github.com/kysera-dev/kysera/tree/main/examples/multi-tenant-saas#readme) de la aplicación para ver la guía completa.
