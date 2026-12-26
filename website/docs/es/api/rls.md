---
symbols:
  - ConsoleAuditAdapter
  - InMemoryAuditAdapter
  - InMemoryCacheProvider
  - PolicyDefinition
  - PolicyEvaluationContext
  - PolicyRegistry
  - PostgresRLSGenerator
  - RLSActivationOptions
  - RLSAuthContext
  - RLSContextValidationError
  - RLSError
  - RLSErrorCodes
  - RLSMigrationGenerator
  - RLSPluginOptionsSchema
  - RLSRequestContext
  - RLSSchema
  - RLSSchemaError
  - allowRelation
  - clearPostgresContext
  - composePolicies
  - createAdminPolicy
  - createAuditLogger
  - createFieldAccessProcessor
  - createFieldAccessRegistry
  - createOwnershipPolicy
  - createPolicyTester
  - createReBAcRegistry
  - createReBAcTransformer
  - createResolverManager
  - createSoftDeletePolicy
  - createStatusAccessPolicy
  - createTenantIsolationPolicy
  - createTestAuthContext
  - createTestRow
  - defineAllowPolicy
  - defineCombinedPolicy
  - defineDenyPolicy
  - defineFilterPolicy
  - definePolicy
  - defineValidatePolicy
  - denyRelation
  - extendPolicy
  - maskedField
  - neverAccessible
  - orgMembershipPath
  - overridePolicy
  - ownerOnly
  - ownerOrRoles
  - policyAssertions
  - publicReadRestrictedWrite
  - readOnly
  - rolesOnly
  - shopOrgMembershipPath
  - syncContextToPostgres
  - teamHierarchyPath
  - whenCondition
  - whenEnvironment
  - whenFeature
  - whenTimeRange
  - withRLSContextAsync
title: "@kysera/rls"
description: "Referencia de la API del plugin Row-Level Security"
slug: "/es/docs/api/rls"
locale: "es"
canonicalId: "api/rls"
canonicalSha256: "8e600308b41ae7a1"
---

# @kysera/rls {#kysera-rls}

Plugin de Row-Level Security (seguridad a nivel de fila) para Kysera: implementa políticas de autorización declarativas para aplicaciones multi-tenant con transformación automática de consultas.

## Instalación {#installation}

```bash
npm install @kysera/rls
```

## Resumen {#overview}

| Métrica | Valor |
| --- | --- |
| **Tamaño del bundle** | ~10 KB (minificado) |
| **Dependencias** | @kysera/core (workspace) |
| **Dependencias peer** | kysely >=0.29.0, @kysera/executor (**requerida**), @kysera/repository (opcional), zod ^4.3.6 (opcional) |

## Exportaciones {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { rlsPlugin } from './plugin'

// Schema definition
export { defineRLSSchema, mergeRLSSchemas } from './policy/schema'

// Policy builders
export { allow, deny, filter, validate } from './policy/builder'

// Context management
export { rlsContext, createRLSContext, withRLSContext, withRLSContextAsync } from './context'

// Activation context resolution (conditional policies)
export { resolveActivationContext } from './policy/activation'

// Errors
export { RLSError, RLSPolicyViolation, RLSPolicyEvaluationError, RLSContextError } from './errors'

// Types
export type {
  RLSPluginOptions,
  RLSActivationOptions,
  RLSSchema,
  RLSAuthContext,
  RLSContext,
  TableRLSConfig,
  PolicyDefinition,
  PolicyEvaluationContext,
  RLSRequestContext
}
```

| Exportación | Propósito |
| --- | --- |
| `createResolverManager` | Crea un gestor de resolvedores de contexto con valores predeterminados comunes |
| `InMemoryCacheProvider` | Implementación de proveedor de caché en memoria |
| `createReBAcRegistry` | Crea un registro ReBAC |
| `createReBAcTransformer` | Crea un transformador ReBAC |
| `createFieldAccessRegistry` | Crea un registro de acceso a campos |
| `createFieldAccessProcessor` | Crea un procesador de acceso a campos |
| `createAuditLogger` | Crea un registrador de auditoría |
| `createPolicyTester` | Crea un probador de políticas |
| `RLSErrorCodes` | Códigos de error específicos de RLS |

## rlsPlugin {#rlsplugin}

Crea una instancia del plugin de Row-Level Security.

<!-- doc-snippet: skip -->
```typescript
function rlsPlugin<DB = unknown>(options: RLSPluginOptions<DB>): Plugin
```

### RLSPluginOptions {#rlspluginoptions}

```typescript
interface RLSPluginOptions<DB = unknown> {
  /**
   * RLS policy schema defining access rules per table
   */
  schema: RLSSchema<DB>

  /**
   * Whitelist: apply RLS only to these tables
   * Takes precedence over excludeTables
   */
  tables?: string[]

  /**
   * Tables to exclude from RLS entirely (global bypass)
   */
  excludeTables?: string[]

  /**
   * Roles that bypass RLS for all tables (global bypass)
   */
  bypassRoles?: string[]

  /**
   * Logger for RLS operations
   */
  logger?: KyseraLogger

  /**
   * Require RLS context for all operations
   * Throws RLSContextError if context not set
   * @default true (changed in v0.8.0 for secure-by-default)
   */
  requireContext?: boolean

  /**
   * Allow queries without filtering when context is missing
   * Only applies when requireContext is false
   * @default false
   */
  allowUnfilteredQueries?: boolean

  /**
   * Log policy decisions for debugging
   * @default false
   */
  auditDecisions?: boolean

  /**
   * Custom handler for policy violations
   */
  onViolation?: (violation: RLSPolicyViolation) => void

  /**
   * Primary key column name for row lookups
   * Used when fetching existing rows for update/delete policy checks
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Per-row policy evaluation bound for bulk mutations
   * (bulkUpdate/bulkDelete). When a table has value-based policies for the
   * operation (allow/deny/validate or default-deny), bulk mutations fetch
   * the affected rows in one batched SELECT and evaluate policies per row,
   * exactly like N single-row calls. Batches larger than this bound throw
   * RLSPolicyEvaluationError (never a silent bypass); express the policy as
   * filter() to enforce it in SQL without row fetches. bulkCreate checks
   * are unbounded (no row fetch — they evaluate caller-supplied inputs).
   * @default 1000
   */
  maxBulkRowChecks?: number

  /**
   * Static inputs for conditional policy activation
   * (whenEnvironment / whenFeature / whenTimeRange / whenCondition
   * and PolicyOptions.condition)
   * environment defaults to NODE_ENV; auth/meta/timestamp resolve per call
   */
  activation?: RLSActivationOptions
}

interface RLSActivationOptions {
  environment?: string
  features?: Set<string> | string[] | Record<string, unknown>
  meta?: Record<string, unknown> // static; per-request ctx.meta overrides on conflict
}
```

### Ejemplos de configuración {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { rlsPlugin, defineRLSSchema, filter, allow } from '@kysera/rls'

// Basic multi-tenant setup
const plugin = rlsPlugin({
  schema: defineRLSSchema({
    users: {
      policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
    }
  })
})

// Full setup with bypass rules
const plugin = rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'system_config'],
  bypassRoles: ['superadmin'],
  requireContext: true,
  auditDecisions: true,
  onViolation: violation => {
    logger.warn('RLS violation', violation)
  }
})
```

## Definición del esquema {#schema-definition}

### defineRLSSchema {#definerlsschema}

Define políticas RLS para tus tablas.

<!-- doc-snippet: skip -->
```typescript
function defineRLSSchema<DB>(schema: RLSSchema<DB>): RLSSchema<DB>
```

Las claves de tabla están restringidas por tipo a las tablas de `DB`. El esquema se valida en el momento de la definición: cada tabla listada debe proporcionar `policies` como un **array**; de lo contrario, se lanza `RLSSchemaError`.

### TableRLSConfig {#tablerlsconfig}

```typescript
interface TableRLSConfig {
  /**
   * List of policies for this table
   */
  policies: PolicyDefinition[]

  /**
   * Deny access when no policy matches
   * @default true
   */
  defaultDeny?: boolean

  /**
   * Roles that bypass RLS for this table only
   */
  skipFor?: string[]
}
```

### Ejemplo de esquema {#schema-example}

```typescript standalone
import { defineRLSSchema, filter, allow } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number }
  posts: { id: number; tenant_id: number; author_id: number }
  audit_logs: { id: number; tenant_id: number }
  public_content: { id: number }
}

const rlsSchema = defineRLSSchema<Database>({
  users: {
    policies: [
      // Multi-tenant isolation
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // Users can update their own profile
      allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'id' in row && row.id === auth.userId)
    ],
    defaultDeny: true
  },

  posts: {
    policies: [
      // Tenant isolation
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),

      // Authors can modify their posts
      allow(
        ['update', 'delete'],
        ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId ||
          auth.roles.includes('admin')
      )
    ]
  },

  audit_logs: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))],
    skipFor: ['admin', 'superuser'], // Admins see all
    defaultDeny: true
  },

  // Full access while staying listed: no filters, no default deny.
  // (`public_content: {}` throws RLSSchemaError — policies must be an array;
  // `policies: []` alone still denies mutations because defaultDeny defaults
  // to true. Alternatively, omit the table or use excludeTables.)
  public_content: { policies: [], defaultDeny: false }
})
```

### mergeRLSSchemas {#mergerlsschemas}

Combina múltiples esquemas en uno solo.

<!-- doc-snippet: skip -->
```typescript
function mergeRLSSchemas<DB>(...schemas: RLSSchema<DB>[]): RLSSchema<DB>
```

**Ejemplo:**

```typescript
const tenantSchema = defineRLSSchema({
  /* tenant policies */
})
const roleSchema = defineRLSSchema({
  /* role-based policies */
})
const customSchema = defineRLSSchema({
  /* custom policies */
})

const fullSchema = mergeRLSSchemas(tenantSchema, roleSchema, customSchema)
```

## Constructores de políticas {#policy-builders}

Los cuatro constructores aceptan un argumento final opcional `options?: PolicyOptions` y devuelven un `ConditionalPolicyDefinition`:

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Concede permiso según una condición.

<!-- doc-snippet: skip -->
```typescript
function allow(
  operation: Operation | Operation[],
  condition: PolicyCondition, // (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Operaciones:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'`, o un array de operaciones

**Ejemplos:**

```typescript standalone
import { allow } from '@kysera/rls'

// Authors can update their own posts
allow('update', ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId)

// Admins can do anything
allow(['read', 'create', 'update', 'delete'], ctx => ctx.auth.roles.includes('admin'))

// Members can read
allow('read', ctx => ctx.auth.roles.includes('member'))
```

### deny {#deny}

Deniega el acceso explícitamente según una condición.

<!-- doc-snippet: skip -->
```typescript
function deny(
  operation: Operation | Operation[],
  condition?: PolicyCondition, // optional — omitting it means "always deny"
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

Las políticas `deny` tienen una prioridad predeterminada de `100`, por lo que se ejecutan antes que las políticas `allow`. `deny('all')` sin condición bloquea las operaciones de forma incondicional.

**Ejemplos:**

```typescript standalone
import { deny } from '@kysera/rls'

// Never allow deleting system users
deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_system' in row && row.is_system === true)

// Guests cannot modify
deny(['create', 'update', 'delete'], ctx => ctx.auth.roles.includes('guest'))
```

### filter {#filter}

Agrega condiciones WHERE a las consultas automáticamente. Los predicados de filtro se aplican a las consultas SELECT **y al alcance de filas de las sentencias UPDATE y DELETE**: el registro de políticas ignora la operación declarada al recopilar filtros, por lo que cualquier política de filtro también restringe qué filas puede afectar una mutación.

:::warning{title="Solo síncronas"}
**Las condiciones de filtro deben ser funciones síncronas.** Actualmente no se admiten políticas de filtro asíncronas y provocarán errores en tiempo de ejecución. Usa `allow()` o `validate()` para políticas que requieran operaciones asíncronas.
:::

<!-- doc-snippet: skip -->
```typescript
function filter(
  operation: 'read' | 'all', // 'all' normalizes to 'read'
  condition: FilterCondition, // (ctx: PolicyEvaluationContext) => Record<string, unknown>
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Valores de condición:** los valores simples se compilan a `=`, `null` a `IS NULL`, los arrays a `IN (...)` (un array vacío produce una condición imposible: ninguna fila). Una condición cuyo valor es `undefined` no coincide con ninguna fila. Omite una clave explícitamente cuando una política permita deliberadamente un alcance más amplio. Devolver `{}` no agrega ninguna restricción desde ese filtro.

**Ejemplos:**

```typescript
// Tenant isolation - all queries filtered by tenant_id
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))

// Status-based filtering
filter('read', ctx =>
  ctx.auth.roles?.includes('admin')
    ? {} // No filter for admins
    : { status: 'active', visibility: 'public' }
)

// Multi-org support — pass the array directly; there is no $in operator
filter('read', ctx => ({
  organization_id: ctx.auth.organizationIds ?? []
}))
```

### validate {#validate}

Valida los datos de entrada antes de las operaciones.

<!-- doc-snippet: skip -->
```typescript
function validate(
  operation: 'create' | 'update' | 'all', // 'all' expands to both create and update
  condition: PolicyCondition,
  options?: PolicyOptions
): ConditionalPolicyDefinition
```

**Ejemplos:**

```typescript standalone
import { validate } from '@kysera/rls'

// Users can only create posts for themselves
validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId)

// Users can only update within their tenant
validate(
  'update',
  ({ auth, data }) => auth.tenantId !== undefined &&
    typeof data === 'object' && data !== null &&
    (!('tenant_id' in data) || data.tenant_id === auth.tenantId)
)
```

## Gestión de contexto {#context-management}

### rlsContext {#rlscontext}

Gestor de contexto basado en AsyncLocalStorage para la autenticación RLS.

```typescript standalone
import { rlsContext, type RLSContext } from '@kysera/rls'

// Both run and runAsync restore the caller's context after the callback.
async function inspectContext(context: RLSContext) {
  const caller = rlsContext.getContextOrNull()
  const userId = rlsContext.run(context, () => rlsContext.getAuth().userId)
  const permissions = await rlsContext.runAsync(context, async () => ({
    tenant: rlsContext.getTenantId(),
    admin: rlsContext.hasRole('admin'),
    canEdit: rlsContext.hasPermission('posts:edit'),
    system: rlsContext.isSystem()
  }))
  return { userId, permissions, restored: caller === rlsContext.getContextOrNull() }
}
```

### RLSContext y RLSAuthContext {#rlscontext-and-rlsauthcontext}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  /**
   * Authentication context (required)
   */
  auth: RLSAuthContext<TUser>

  /**
   * Request context (optional)
   */
  request?: RLSRequestContext

  /**
   * Custom metadata (optional)
   */
  meta?: TMeta

  /**
   * Context creation timestamp
   * Auto-set to new Date() when omitted
   */
  timestamp?: Date
}

interface RLSAuthContext<TUser = unknown> {
  /**
   * User ID - required
   */
  userId: string | number

  /**
   * User roles - required
   */
  roles: string[]

  /**
   * Tenant ID for multi-tenant apps
   */
  tenantId?: string | number

  /**
   * Organization IDs for multi-org scenarios
   */
  organizationIds?: (string | number)[]

  /**
   * Permission strings
   */
  permissions?: string[]

  /**
   * Custom user attributes
   */
  attributes?: Record<string, unknown>

  /**
   * Full user object if needed
   */
  user?: TUser

  /**
   * Bypass all policies
   * @default false
   */
  isSystem?: boolean
}

interface RLSRequestContext {
  requestId?: string
  ipAddress?: string
  userAgent?: string
  timestamp: Date
  headers?: Record<string, string>
}
```

### Establecer el contexto {#setting-context}

```typescript
import { rlsContext } from '@kysera/rls'

// Express middleware
app.use(async (req, res, next) => {
  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId: user.tenantId,
        roles: user.roles,
        permissions: user.permissions
      },
      request: {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        requestId: req.id,
        timestamp: new Date()
      },
      timestamp: new Date()
    },
    async () => {
      next()
    }
  )
})
```

### withRLSContext y withRLSContextAsync {#withrlscontext-and-withrlscontextasync}

Funciones auxiliares para envolver operaciones.

<!-- doc-snippet: skip -->
```typescript
function withRLSContext<T>(context: RLSContext, fn: () => T): T
async function withRLSContextAsync<T>(context: RLSContext, fn: () => Promise<T>): Promise<T>
```

**Ejemplo:**

```typescript
const result = await withRLSContextAsync(
  {
    auth: { userId: 1, roles: ['user'], tenantId: 'acme' },
    timestamp: new Date()
  },
  async () => {
    return await postRepo.findAll()
  }
)
```

### createRLSContext {#createrlscontext}

Construye y valida un objeto de contexto sin entrar en un ámbito.

<!-- doc-snippet: skip -->
```typescript
function createRLSContext<TUser = unknown, TMeta = unknown>(
  options: CreateRLSContextOptions<TUser, TMeta>
): RLSContext<TUser, TMeta>

interface CreateRLSContextOptions<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser>
  request?: Partial<RLSRequestContext>
  meta?: TMeta
}
```

Valida el contexto de autenticación (lanza `RLSContextValidationError` si la entrada no es válida), establece `isSystem` en `false` por defecto y asigna `timestamp` automáticamente.

### Contexto del sistema (bypass) {#system-context-bypass}

```typescript
// System operations bypass all policies
await rlsContext.runAsync(
  {
    auth: {
      userId: 'system',
      roles: [],
      isSystem: true // Bypass all RLS
    },
    timestamp: new Date()
  },
  async () => {
    // Full access to all data
    const allPosts = await postRepo.findAll()
  }
)

// Or within existing context
await repo.withoutRLS(async () => {
  // Temporarily bypass RLS
  return await repo.findAll()
})
```

## Contexto de evaluación de políticas {#policy-evaluation-context}

Contexto disponible al evaluar políticas.

```typescript
interface PolicyEvaluationContext<TAuth = unknown, TRow = unknown, TData = unknown, TDB = unknown> {
  /**
   * Authentication context
   */
  auth: RLSAuthContext<TAuth>

  /**
   * Current row data (for update/delete)
   */
  row?: TRow

  /**
   * Input data (for create/update)
   */
  data?: TData

  /**
   * Request context
   */
  request?: RLSRequestContext

  /**
   * Database instance for complex policies
   */
  db?: Kysely<TDB>

  /**
   * Custom metadata
   */
  meta?: Record<string, unknown>

  /**
   * Current table name
   */
  table?: string

  /**
   * Current operation (e.g. 'create', 'update', 'delete')
   */
  operation?: string
}
```

## Precedencia de políticas {#policy-precedence}

En la inicialización, el esquema se compila en un `PolicyRegistry` (también exportado para uso avanzado), que agrupa las políticas de cada tabla en `allow`, `deny`, `filter` y `validate`. Las políticas se evalúan de forma diferente según el tipo de operación.

**Para consultas SELECT (mediante `interceptQuery`):**
- Las políticas **`filter`** agregan condiciones WHERE al constructor de consultas

**Para sentencias UPDATE/DELETE (mediante `interceptQuery`, v0.9+):**
- Los predicados **`filter`** se añaden a la cláusula WHERE de la sentencia, restringiendo qué filas puede afectar la mutación

**Para mutaciones (create/update/delete mediante `extendRepository`):**

1. Políticas **`deny`**: se evalúan primero; si CUALQUIER condición `deny` devuelve `true`, se deniega el acceso
2. Políticas **`validate`**: se evalúan a continuación (solo en create/update); TODAS deben devolver `true`
3. Políticas **`allow`**: se evalúan al final; al menos UNA debe devolver `true`
4. **`defaultDeny`**: si es `true` y no existen políticas `allow`, se deniega el acceso

**Las mutaciones masivas (`bulkCreate`/`bulkUpdate`/`bulkDelete`, v0.10+)** ejecutan la
misma evaluación por entrada o por fila afectada, de modo que una llamada masiva nunca eluda
las políticas. `bulkUpdate`/`bulkDelete` obtienen las filas afectadas en un único
SELECT por lotes (compartido con la obtención de valores anteriores del plugin de auditoría mediante la
caché de filas por operación en `@kysera/core`) y están limitadas por
`maxBulkRowChecks`: los lotes más grandes lanzan `RLSPolicyEvaluationError`.
Las tablas que solo usan filtros con `defaultDeny: false` omiten la obtención (la
restricción SQL WHERE ya las aplica).

La fila obtenida para las comprobaciones de una sola fila en `update()`/`delete()` también pasa
por esa caché de filas por operación: cuando se combina con `@kysera/audit`, una
mutación protegida emite un único SELECT de obtención previa compartido en lugar de uno por
plugin. La caché vive exactamente durante una llamada al repositorio y nunca se comparte
entre llamadas.

```typescript standalone
import { defineRLSSchema, allow, deny, validate, filter } from '@kysera/rls'

const rlsSchema = defineRLSSchema({
  posts: {
    policies: [
      // 1. Deny evaluated first (takes precedence)
      deny('delete', ({ row }) =>
        typeof row === 'object' && row !== null && 'is_pinned' in row && row.is_pinned === true),

      // 2. Validate evaluated next (for create/update)
      validate('create', ({ data, auth }) =>
        typeof data === 'object' && data !== null && 'author_id' in data && data.author_id === auth.userId),

      // 3. Allow evaluated last (at least one must match)
      allow('create', ctx => ctx.auth.roles.includes('author')),
      allow(['update', 'delete'], ({ auth, row }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId),

      // Filter adds WHERE to SELECT and narrows UPDATE/DELETE row scope
      // (not part of the value-level mutation evaluation above)
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
    ],
    defaultDeny: true // 4. Deny if no allow policies match
  }
})
```

## Opciones de bypass {#bypass-options}

### Bypass global {#global-bypass}

Se aplica en la inicialización del plugin y afecta a todas las tablas:

```typescript
rlsPlugin({
  schema: rlsSchema,
  excludeTables: ['migrations', 'system_config'], // Exclude these tables
  bypassRoles: ['superadmin'] // These roles bypass all
})
```

### Bypass a nivel de tabla {#table-level-bypass}

Se aplica por tabla en la definición del esquema:

<!-- doc-snippet: skip -->
```typescript
const rlsSchema = defineRLSSchema({
  users: {
    policies: [...],
    skipFor: ['hr_admin'],  // HR admins bypass RLS on users only
  },
  posts: {
    policies: [...],
    skipFor: ['content_admin'],  // Content admins bypass RLS on posts only
  },
})
```

## Manejo de errores {#error-handling}

### Tipos de error {#error-types}

<!-- doc-snippet: skip -->
```typescript
import {
  RLSError,
  RLSPolicyViolation,
  RLSPolicyEvaluationError,
  RLSContextError
} from '@kysera/rls'

// Base error class — extends DatabaseError from @kysera/core,
// so `instanceof DatabaseError` also catches all RLS errors
class RLSError extends DatabaseError {
  constructor(message: string, code: RLSErrorCode)
}

// Policy violation (legitimate access denial)
class RLSPolicyViolation extends RLSError {
  operation: string
  table: string
  reason: string
  policyName?: string
}

// Policy evaluation error (bug in policy code)
class RLSPolicyEvaluationError extends RLSError {
  operation: string
  table: string
  policyName?: string
  originalError?: Error
}

// Missing context — default message:
// "No RLS context found. Ensure code runs within withRLSContext()"
class RLSContextError extends RLSError {
  constructor(message?: string)
}
```

También se exportan: `RLSSchemaError` (definición de esquema inválida, incluye `details`) y `RLSContextValidationError` (contexto inválido, incluye `field`).

### RLSPolicyViolation {#rlspolicyviolation}

Se lanza cuando una política RLS deniega legítimamente el acceso.

**Propiedades:**

- `operation` - La operación que fue denegada (read, create, update, delete)
- `table` - La tabla donde ocurrió la infracción
- `reason` - Motivo legible por humanos de la denegación
- `policyName` - Nombre de la política que denegó el acceso (opcional)
- `code` - Código de error: `'RLS_POLICY_VIOLATION'`

**Cuándo usarla:**

- El usuario no tiene permiso para una operación
- La condición de la política se evaluó a `false` (acceso denegado)
- Debe resultar en una respuesta HTTP 403

**Ejemplo:**

```typescript
try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    console.error('Access denied:', {
      operation: error.operation, // 'delete'
      table: error.table, // 'posts'
      reason: error.reason, // 'User does not own this post'
      policyName: error.policyName // 'ownership_policy'
    })
    res.status(403).json({ error: 'Permission denied' })
  }
}
```

### RLSPolicyEvaluationError {#rlspolicyevaluationerror}

Se lanza cuando la condición de una política lanza un error durante la evaluación. Esto es distinto de `RLSPolicyViolation`: indica un **error en el propio código de la política**, no una denegación de acceso legítima.

**Propiedades:**

- `operation` - La operación que se estaba realizando cuando ocurrió el error
- `table` - La tabla donde ocurrió el error
- `policyName` - Nombre de la política que lanzó el error (opcional)
- `originalError` - El error original lanzado por la política (opcional)
- `code` - Código de error: `'RLS_POLICY_EVALUATION_ERROR'`
- `stack` - Traza de pila combinada que incluye la pila del error original

**Cuándo se lanza:**

- La condición de la política lanza un error inesperado
- Error en el código de la política (por ejemplo, acceder a una propiedad indefinida)
- Errores de tipos en la lógica de la política

**Por qué separarlo de RLSPolicyViolation:**

- Ayuda a distinguir entre "acceso denegado" (esperado) y "error en la política" (inesperado)
- Conserva la traza de pila original para depuración
- Indica la necesidad de corregir el código de la política, no los permisos del usuario

**Ejemplo:**

```typescript standalone
import { allow, RLSPolicyEvaluationError } from '@kysera/rls'

// To reproduce this error in a test, register this policy for the posts table.
const broken = allow('update', () => {
  throw new TypeError('Cannot evaluate owner')
}, { name: 'owner-check' })

async function updatePost<T>(update: () => Promise<T>) {
  try {
    return await update()
  } catch (error) {
    if (error instanceof RLSPolicyEvaluationError) {
      // Record the failing policy internally. Map this to a generic HTTP 500 response.
      console.error('Policy evaluation failed', {
        operation: error.operation,
        table: error.table,
        policy: error.policyName
      })
    }
    throw error
  }
}
```

**Mejores prácticas:**

- Registra estos errores con las trazas de pila completas para depuración
- Devuelve HTTP 500 (no 403), ya que es un error del servidor
- Corrige el código de la política para manejar casos límite adecuadamente
- Agrega comprobaciones de nulos y un manejo de errores adecuado en las políticas

**Ejemplo de cómo corregir una política:**

```typescript standalone
import { allow } from '@kysera/rls'

// Check the row supplied to a repository mutation before reading nested fields.
// If either field is absent, this policy grants nothing.
const allowEditor = allow('update', ({ row }) => {
  if (!row || typeof row !== 'object' || !('permissions' in row)) return false
  const permissions = row.permissions
  return typeof permissions === 'object' && permissions !== null &&
    'edit' in permissions && permissions.edit === true
})
```

### RLSContextError {#rlscontexterror}

Se lanza cuando falta el contexto RLS pero es obligatorio para una operación.

**Cuándo se lanza:**

- Operación ejecutada fuera de `rlsContext.runAsync()`
- `requireContext: true` está configurado en las opciones del plugin
- No hay contexto de autenticación disponible

**Ejemplo:**

```typescript
try {
  // Missing context
  await postRepo.findAll()
} catch (error) {
  if (error instanceof RLSContextError) {
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### Cómo manejar los errores {#handling-errors}

```typescript
try {
  await postRepo.delete(postId)
} catch (error) {
  if (error instanceof RLSPolicyViolation) {
    // User doesn't have permission (legitimate access denial)
    res.status(403).json({
      error: 'Permission denied',
      table: error.table,
      operation: error.operation,
      reason: error.reason
    })
  }

  if (error instanceof RLSPolicyEvaluationError) {
    // Bug in policy code - should be investigated
    logger.error('Policy evaluation error:', {
      operation: error.operation,
      table: error.table,
      policyName: error.policyName,
      originalError: error.originalError,
      stack: error.stack
    })
    res.status(500).json({ error: 'Internal server error' })
  }

  if (error instanceof RLSContextError) {
    // No RLS context set
    res.status(401).json({ error: 'Not authenticated' })
  }
}
```

### Manejador de infracciones personalizado {#custom-violation-handler}

```typescript
rlsPlugin({
  schema: rlsSchema,
  onViolation: violation => {
    // RLSPolicyViolation carries operation/table/reason/policyName only —
    // read the user from rlsContext if you need it
    logger.warn('RLS violation', {
      table: violation.table,
      operation: violation.operation,
      reason: violation.reason,
      policyName: violation.policyName,
      userId: rlsContext.getContextOrNull()?.auth.userId
    })

    // Send to monitoring
    monitoring.trackEvent('rls_violation', violation)
  }
})
```
## Cómo funciona RLS {#how-rls-works}

El plugin implementa seguridad a nivel de fila en la **capa de aplicación** utilizando **@kysera/executor** para las transformaciones de consultas:

```typescript
// Original query
const posts = await postRepo.findAll()

// With RLS filter policy
// SQL: SELECT * FROM posts WHERE tenant_id = $1

// Filter is automatically added based on context
```

### Arquitectura {#architecture}

1. **createORM** o **createExecutor** crea un ejecutor compatible con plugins
2. El ejecutor envuelve Kysely con un Proxy que intercepta los métodos de consulta
3. Se invoca el hook `interceptQuery` del plugin RLS en cada operación de consulta
4. Para consultas SELECT, las políticas de filtro agregan condiciones WHERE
5. Para sentencias UPDATE/DELETE, los predicados de filtro se añaden a la cláusula WHERE en `interceptQuery` (v0.9), de modo que las mutaciones solo puedan afectar a las filas que el contexto tiene permiso para ver
6. Las políticas de mutación a nivel de valor (`allow`/`deny`/`validate`) siguen siendo exclusivas de Repository y se aplican en `extendRepository`
7. **Funciona tanto con el patrón Repository como con el patrón DAL** mediante una interfaz unificada de Plugin

### Interceptación de consultas {#query-interception}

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

**Operaciones interceptadas:**

- `selectFrom` → Filtrado automático mediante `interceptQuery`
- `insertInto` → Contexto disponible; las comprobaciones de políticas a nivel de valor se ejecutan en `extendRepository` (solo en Repository)
- `updateTable` → Predicados de filtro añadidos a WHERE en `interceptQuery` (v0.9); las políticas allow/validate a nivel de valor siguen siendo exclusivas de Repository
- `deleteFrom` → Predicados de filtro añadidos a WHERE en `interceptQuery` (v0.9); las políticas allow/validate a nivel de valor siguen siendo exclusivas de Repository

### Mutaciones en DAL {#dal-mutations}

Dado que los predicados de filtro se aplican en `interceptQuery`, las sentencias UPDATE y DELETE
construidas a través del DAL (o consultas directas del ejecutor) se restringen
automáticamente a las filas que el contexto actual puede ver. Las políticas a nivel de valor
(`allow`, `deny`, `validate`) siguen ejecutándose únicamente a través de los repositorios.

:::warning{title="INSERT mediante DAL no se valida con políticas"}
Una sentencia INSERT no tiene cláusula WHERE que RLS pueda restringir, y la interceptación
a nivel de constructor no puede ver los valores pasados posteriormente a `.values()`. Canaliza las inserciones
a través de repositorios (donde se ejecutan las políticas `allow`/`validate`/`deny`) o agrega
RLS nativo de la base de datos como respaldo.
:::

### getRawDb() para consultas internas {#getrawdb-for-internal-queries}

Al implementar políticas RLS que necesitan obtener filas existentes (por ejemplo, para validar actualizaciones o eliminaciones), el plugin utiliza `getRawDb()` de `@kysera/executor` para omitir el filtrado RLS y evitar una recursión infinita:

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

Esto garantiza que las consultas internas utilizadas para evaluar políticas no activen el filtrado RLS por sí mismas.

## Patrones multiinquilino {#multi-tenant-patterns}

### Columna discriminadora {#discriminator-column}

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

### Extracción de subdominio {#subdomain-extraction}

```typescript
// Express middleware
app.use(async (req, res, next) => {
  const tenantId = extractTenantFromSubdomain(req.hostname)
  // 'acme.app.com' → 'acme'

  const user = await authenticate(req)

  await rlsContext.runAsync(
    {
      auth: {
        userId: user.id,
        tenantId,
        roles: user.roles
      },
      timestamp: new Date()
    },
    next
  )
})
```

### Multiorganización {#multi-organization}

```typescript
// Pass the array directly — it compiles to an IN (...) clause;
// an empty array yields an impossible condition (no rows match)
filter('read', ctx => ({
  organization_id: ctx.auth.organizationIds ?? []
}))
```

## Uso con el patrón Repository {#usage-with-repository-pattern}

<!-- doc-snippet: skip -->
```typescript
import { createORM, createRepositoryFactory } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ctx =>
        ctx.auth.userId === ctx.row?.author_id
      ),
    ],
    defaultDeny: true,
  },
})

const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema })
])

const postRepo = orm.createRepository((executor) => {
  const factory = createRepositoryFactory(executor)
  return factory.create({
    tableName: 'posts',
    mapRow: (row) => ({ ... }),
    schemas: { create: ... }
  })
})

// Use within RLS context
await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    // Automatically filtered by tenant_id
    const posts = await postRepo.findAll()

    // Will throw RLSPolicyViolation if not author
    await postRepo.delete(postId)
  }
)
```

### Extensiones de Repository {#repository-extensions}

El plugin RLS añade estos métodos a los repositorios:

```typescript
// Bypass RLS for specific operation (requires existing context)
await repo.withoutRLS(async () => {
  return await repo.findAll() // No RLS filtering
})

// Check if current user can perform operation
const post = await repo.findById(1)
const canUpdate = await repo.canAccess('update', post)
if (canUpdate) {
  await repo.update(1, { title: 'New title' })
}
```

## Uso con el patrón DAL {#usage-with-dal-pattern}

El filtrado RLS ahora funciona con el patrón DAL mediante la interceptación del ejecutor.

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

**Nota**: El patrón DAL admite **únicamente políticas de filtro**: filtran las consultas SELECT y también restringen el alcance de filas de las sentencias UPDATE/DELETE. Las políticas de validación (`allow`, `deny`, `validate`) solo funcionan con el patrón Repository, ya que requieren la interceptación de métodos del repositorio.

## Patrón CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

Combina ambos patrones para escrituras y lecturas complejas:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { rlsPlugin, rlsContext } from '@kysera/rls'

const orm = await createORM(db, [rlsPlugin({ schema: rlsSchema })])

// Complex read query (DAL)
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('posts')
    .select(eb => [eb.fn.count('id').as('total'), eb.fn.avg('views').as('avgViews')])
    .where('author_id', '=', userId)
    .executeTakeFirst()
)

await rlsContext.runAsync(
  {
    auth: { userId: 1, tenantId: 'acme', roles: ['user'] },
    timestamp: new Date()
  },
  async () => {
    await orm.transaction(async ctx => {
      // RLS and the database transaction both apply to this write.
      const userRepo = orm.createRepository(createUserRepository)
        .withTransaction(ctx.db as import('kysely').Transaction<Database>)
      const user = await userRepo.create({ name: 'Alice' })

      // DAL for complex reads (with RLS filtering)
      const stats = await getDashboardStats(ctx, user.id)
    })
  }
)
```

## Buenas prácticas {#best-practices}

### 1. Establece siempre el contexto {#1-always-set-context}

```typescript
app.use(async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  await rlsContext.runAsync(
    {
      auth: req.user,
      timestamp: new Date()
    },
    next
  )
})
```

### 2. Usa el contexto del sistema con moderación {#2-use-system-context-sparingly}

```typescript
// Only for background jobs, migrations, etc.
await rlsContext.runAsync(
  {
    auth: { userId: 'system', roles: [], isSystem: true },
    timestamp: new Date()
  },
  async () => {
    // Full access - use carefully!
  }
)
```

### 3. Prueba las políticas {#3-test-policies}

```typescript
describe('Post RLS Policies', () => {
  it('should filter by tenant', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'acme', roles: [] },
        timestamp: new Date()
      },
      async () => {
        const posts = await postRepo.findAll()
        expect(posts.every(p => p.tenant_id === 'acme')).toBe(true)
      }
    )
  })

  it('should deny cross-tenant access', async () => {
    await rlsContext.runAsync(
      {
        auth: { userId: 1, tenantId: 'other', roles: [] },
        timestamp: new Date()
      },
      async () => {
        const post = await postRepo.findById(acmePostId)
        expect(post).toBeNull()
      }
    )
  })
})
```

### 4. Combina con RLS de base de datos {#4-combine-with-database-rls}

Para máxima seguridad, combina el RLS a nivel de aplicación con el RLS nativo de PostgreSQL. No necesitas escribir manualmente SQL `CREATE POLICY`: la [subruta `@kysera/rls/native`](#native-postgresql-rls-kyserarlsnative) genera las sentencias a partir de tu esquema y sincroniza el contexto RLS con valores de `current_setting()`:

```typescript standalone
import type { Kysely } from 'kysely'
import { defineRLSSchema } from '@kysera/rls'
import { RLSMigrationGenerator, syncContextToPostgres } from '@kysera/rls/native'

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
const migration = new RLSMigrationGenerator().generateMigration(nativeSchema)

// After installing the policies, set context on the transaction that reads the rows.
function readPosts(db: Kysely<Database>, userId: number, tenantId: string) {
  return db.transaction().execute(async trx => {
    await syncContextToPostgres<Database>(trx, { userId, tenantId })
    return trx.selectFrom('posts').selectAll().execute()
  })
}
```

## Tipos de TypeScript {#typescript-types}

### Definiciones completas de tipos {#full-type-definitions}

```typescript
type Operation = 'read' | 'create' | 'update' | 'delete' | 'all'

type PolicyType = 'allow' | 'deny' | 'filter' | 'validate'

// ONE shared interface for all policy types — there are no per-type interfaces
interface PolicyDefinition<
  TOperation extends Operation = Operation,
  TCondition = PolicyCondition
> {
  type: PolicyType
  operation: TOperation | TOperation[]
  condition: TCondition // boolean-returning for allow/deny/validate; conditions object for filter
  name?: string
  priority?: number // Higher runs first (default 0; deny defaults to 100)
  using?: string // Native RLS only: SQL for the USING clause
  withCheck?: string // Native RLS only: SQL for the WITH CHECK clause
  role?: string // Native RLS only: target database role
  hints?: PolicyHints // Performance hints (e.g. indexColumns)
}

// What the policy builders actually return
interface ConditionalPolicyDefinition extends PolicyDefinition {
  activationCondition?: PolicyActivationCondition
}
```

## Resolvedores de contexto {#context-resolvers}

Obtén de antemano y almacena en caché datos asíncronos antes de evaluar las políticas.

### ResolverManager {#resolvermanager}

<!-- doc-snippet: skip -->
```typescript
class ResolverManager<TResolved extends ResolvedData = ResolvedData> {
  constructor(options?: ResolverManagerOptions)

  // Register/unregister resolvers
  register<T extends ResolvedData>(resolver: ContextResolver<T>): void
  unregister(name: string): boolean
  hasResolver(name: string): boolean
  getResolverNames(): string[]

  // Resolve context
  resolve(baseContext: BaseResolverContext): Promise<EnhancedRLSContext<unknown, TResolved>>
  resolveOne<T>(name: string, baseContext: BaseResolverContext): Promise<T | null>

  // Cache management
  invalidateCache(userId: string | number, resolverName?: string): Promise<void>
  clearCache(): Promise<void>
}
```

### createResolver {#createresolver}

<!-- doc-snippet: skip -->
```typescript
function createResolver<TResolved extends ResolvedData>(
  config: ContextResolver<TResolved>
): ContextResolver<TResolved>

interface ContextResolver<TResolved = ResolvedData> {
  name: string
  resolve: (ctx: BaseResolverContext) => Promise<TResolved>
  cacheKey?: (ctx: BaseResolverContext) => string | undefined // undefined disables caching
  cacheTtl?: number
  dependsOn?: string[]
  required?: boolean
  priority?: number
}
```

### ResolverManagerOptions {#resolvermanageroptions}

```typescript
interface ResolverManagerOptions {
  cacheProvider?: ResolverCacheProvider
  defaultCacheTtl?: number // Default: 300
  parallelResolution?: boolean // Default: true
  resolverTimeout?: number // Default: 5000ms
  logger?: KyseraLogger
}
```

## Control de acceso a nivel de campo {#field-level-access-control}

### FieldAccessRegistry {#fieldaccessregistry}

<!-- doc-snippet: skip -->
```typescript
class FieldAccessRegistry<DB = unknown> {
  constructor(schema?: FieldAccessSchema<DB>, options?: { logger?: KyseraLogger })

  loadSchema(schema: FieldAccessSchema<DB>): void
  registerTable(table: string, config: TableFieldAccessConfig): void

  // Both async; conditions take the standard PolicyEvaluationContext
  // (there is no separate FieldAccessContext type)
  canReadField(table: string, field: string, ctx: PolicyEvaluationContext): Promise<boolean>
  canWriteField(table: string, field: string, ctx: PolicyEvaluationContext): Promise<boolean>

  getFieldConfig(table: string, field: string): CompiledFieldAccess | undefined
  getTableConfig(table: string): CompiledTableFieldAccess | undefined
  getConfiguredFields(table: string): string[]

  hasTable(table: string): boolean
  getTables(): string[]
  clear(): void
}
```

### FieldAccessProcessor {#fieldaccessprocessor}

<!-- doc-snippet: skip -->
```typescript
class FieldAccessProcessor<DB = unknown> {
  constructor(registry: FieldAccessRegistry<DB>, defaultMaskValue?: unknown) // default: null

  // The RLS context comes from AsyncLocalStorage (rlsContext), never as a parameter —
  // call these inside rlsContext.runAsync(...)
  maskRow<T extends Record<string, unknown>>(
    table: string,
    row: T,
    options?: FieldAccessOptions
  ): Promise<MaskedRow<T>>

  maskRows<T extends Record<string, unknown>>(
    table: string,
    rows: T[],
    options?: FieldAccessOptions
  ): Promise<MaskedRow<T>[]>

  // Throws RLSPolicyViolation if any field in data is not writable
  validateWrite(
    table: string,
    data: Record<string, unknown>,
    existingRow?: Record<string, unknown>
  ): Promise<void>

  // Strips unwritable fields instead of throwing
  filterWritableFields(
    table: string,
    data: Record<string, unknown>,
    existingRow?: Record<string, unknown>
  ): Promise<{ data: Record<string, unknown>; removedFields: string[] }>

  getReadableFields(table: string, row: Record<string, unknown>): Promise<string[]>
  getWritableFields(table: string, row: Record<string, unknown>): Promise<string[]>
}

interface MaskedRow<T = Record<string, unknown>> {
  data: Partial<T> // Row with field access applied
  maskedFields: string[]
  omittedFields: string[]
}

interface FieldAccessOptions {
  throwOnDenied?: boolean // Default: false
  includeMetadata?: boolean // Default: false
  includeFields?: string[] // Whitelist
  excludeFields?: string[] // Blacklist
}
```

### Patrones de acceso predefinidos {#predefined-access-patterns}

<!-- doc-snippet: skip -->
```typescript
type FieldAccessCondition = (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>

// Only row owner can read/write (compares ctx.auth.userId to row[ownerField])
function ownerOnly(ownerField?: string): FieldAccessConfig // ownerField default: 'id'

// Only specified roles can access
function rolesOnly(roles: string[]): FieldAccessConfig

// Readable (optionally gated by a condition), never writable
function readOnly(readCondition?: FieldAccessCondition): FieldAccessConfig

// Never readable or writable; field omitted from results
function neverAccessible(): FieldAccessConfig

// Anyone reads, the condition gates writes
function publicReadRestrictedWrite(writeCondition: FieldAccessCondition): FieldAccessConfig

// Applies maskFn(value) unless the read condition passes
function maskedField(
  maskFn: (value: unknown) => unknown,
  readCondition: FieldAccessCondition
): FieldAccessConfig & { maskFn: (value: unknown) => unknown }

// Owner or specified roles
function ownerOrRoles(roles: string[], ownerField?: string): FieldAccessConfig
```

## ReBAC (Control de acceso basado en relaciones) {#rebac-relationship-based-access-control}

### ReBAcRegistry {#rebacregistry}

<!-- doc-snippet: skip -->
```typescript
class ReBAcRegistry<DB = unknown> {
  constructor(schema?: ReBAcSchema<DB>, options?: { logger?: KyseraLogger })

  loadSchema(schema: ReBAcSchema<DB>): void
  registerTable(table: string, config: TableReBAcConfig): void
  registerRelationship(path: RelationshipPath): void

  getPolicies(table: string, operation: Operation): CompiledReBAcPolicy[]
  getRelationship(name: string, table?: string): CompiledRelationshipPath | undefined

  hasTable(table: string): boolean
  getTables(): string[]
  clear(): void
}
```

### ReBAcTransformer {#rebactransformer}

<!-- doc-snippet: skip -->
```typescript
class ReBAcTransformer<DB = unknown> {
  constructor(registry: ReBAcRegistry<DB>, options?: ReBAcQueryOptions)

  // Applies every matching relationship policy as an EXISTS / NOT EXISTS
  // condition. Reads the RLS context from AsyncLocalStorage; returns the
  // query unchanged when there is no context or the caller is a system user.
  transform<TB extends keyof DB & string, O>(
    qb: SelectQueryBuilder<DB, TB, O>,
    table: string,
    operation?: Operation // default: 'read'
  ): SelectQueryBuilder<DB, TB, O>

  // Raw SQL for one policy's EXISTS condition (debugging / manual assembly)
  generateExistsSql(
    policy: CompiledReBAcPolicy,
    ctx: RLSContext,
    mainTable: string,
    mainTableAlias?: string
  ): { sql: string; params: unknown[] }
}

interface ReBAcQueryOptions {
  qualifyColumns?: boolean // Default: true
  dialect?: 'postgres' | 'mysql' | 'sqlite' // Default: 'postgres'
  mainTableAlias?: string
}
```

### Rutas de relación predefinidas {#predefined-relationship-paths}

<!-- doc-snippet: skip -->
```typescript
// table -> organizations -> org_members
function orgMembershipPath(
  resourceTable: string,
  orgIdColumn?: string
): RelationshipPath

// table -> shops -> organizations -> org_members
function shopOrgMembershipPath(
  resourceTable: string,
  shopIdColumn?: string
): RelationshipPath

// table -> teams (recursive) -> team_members
function teamHierarchyPath(
  resourceTable: string,
  teamIdColumn?: string
): RelationshipPath
```

### Constructores de políticas {#policy-builders-1}

<!-- doc-snippet: skip -->
```typescript
// The end condition is a plain object or a context function —
// there is no dedicated end-condition type
function allowRelation(
  operation: Operation | Operation[],
  relationshipPath: string,
  endCondition: ((ctx: PolicyEvaluationContext) => Record<string, unknown>) | Record<string, unknown>,
  options?: { name?: string; priority?: number }
): ReBAcPolicyDefinition

// Same signature; generates NOT EXISTS and defaults to priority 100
function denyRelation(
  operation: Operation | Operation[],
  relationshipPath: string,
  endCondition: ((ctx: PolicyEvaluationContext) => Record<string, unknown>) | Record<string, unknown>,
  options?: { name?: string; priority?: number }
): ReBAcPolicyDefinition
```

## Composición de políticas {#policy-composition}

### Plantillas de políticas predefinidas {#predefined-policy-templates}

<!-- doc-snippet: skip -->
```typescript
function createTenantIsolationPolicy(config?: TenantIsolationConfig): ReusablePolicy
function createOwnershipPolicy(config?: OwnershipConfig): ReusablePolicy
function createSoftDeletePolicy(config?: SoftDeleteConfig): ReusablePolicy
function createStatusAccessPolicy(config: StatusAccessConfig): ReusablePolicy
function createAdminPolicy(roles: string[]): ReusablePolicy
```

### Tipos de configuración {#configuration-types}

```typescript
interface TenantIsolationConfig {
  tenantColumn?: string // Default: 'tenant_id'
  operations?: Operation[] // Default: ['read', 'create', 'update', 'delete']
  validateOnMutation?: boolean // Default: true — validates create sets the caller's
                               // tenant and update doesn't change it
}

interface OwnershipConfig {
  ownerColumn?: string // Default: 'owner_id'
  ownerOperations?: Operation[] // Default: ['read', 'update', 'delete']
  canDelete?: boolean // Default: true — false adds an explicit delete deny
}

interface SoftDeleteConfig {
  deletedColumn?: string // Default: 'deleted_at'
  filterOnRead?: boolean // Default: true — filters rows where deletedColumn is not null
  preventHardDelete?: boolean // Default: true — denies delete operations
}

interface StatusAccessConfig {
  statusColumn?: string // Default: 'status'
  publicStatuses?: string[] // Statuses that are publicly readable
  editableStatuses?: string[] // Statuses that can be updated
  deletableStatuses?: string[] // Statuses that can be deleted
}
```

### Funciones de composición {#composition-functions}

<!-- doc-snippet: skip -->
```typescript
// Concatenates the policies of several templates under a new name
function composePolicies(name: string, policies: ReusablePolicy[]): ReusablePolicy

// Appends policy definitions to a template (name becomes `${base.name}_extended`)
function extendPolicy(base: ReusablePolicy, additional: PolicyDefinition[]): ReusablePolicy

// Replaces a template's policies by their `name` (name becomes `${base.name}_overridden`)
function overridePolicy(
  base: ReusablePolicy,
  overrides: Record<string, PolicyDefinition>
): ReusablePolicy
```

### Constructores de definición de políticas {#policy-definition-builders}

<!-- doc-snippet: skip -->
```typescript
// Wrap raw policy definitions into a named ReusablePolicy
function definePolicy(
  config: { name: string; description?: string; tags?: string[] },
  policies: PolicyDefinition[]
): ReusablePolicy

function defineFilterPolicy(
  name: string,
  filterFn: (ctx: PolicyEvaluationContext) => Record<string, unknown>,
  options?: { priority?: number }
): ReusablePolicy

function defineAllowPolicy(
  name: string,
  operation: Operation | Operation[],
  condition: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>,
  options?: { priority?: number }
): ReusablePolicy

function defineDenyPolicy(
  name: string,
  operation: Operation | Operation[],
  condition?: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>, // omit = always deny
  options?: { priority?: number }
): ReusablePolicy

function defineValidatePolicy(
  name: string,
  operation: 'create' | 'update' | 'all',
  condition: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>,
  options?: { priority?: number }
): ReusablePolicy

// Several policy types in one call — allow/deny take operation-keyed
// condition maps; validate takes { create?, update? }
function defineCombinedPolicy(
  name: string,
  config: {
    filter?: (ctx: PolicyEvaluationContext) => Record<string, unknown>
    allow?: Record<string, (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>>
    deny?: Record<string, (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>>
    validate?: {
      create?: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
      update?: (ctx: PolicyEvaluationContext) => boolean | Promise<boolean>
    }
  }
): ReusablePolicy
```

## Registro de auditoría {#audit-trail}

### AuditLogger {#auditlogger}

<!-- doc-snippet: skip -->
```typescript
class AuditLogger {
  constructor(config: AuditConfig)

  // Log decisions — per-call options are inline object types
  // (there is no AuditLogOptions type)
  logDecision(
    operation: Operation,
    table: string,
    decision: AuditDecision,
    policyName?: string,
    options?: {
      reason?: string
      rowIds?: (string | number)[]
      queryHash?: string
      durationMs?: number
      context?: Record<string, unknown>
    }
  ): Promise<void>

  logAllow(
    operation: Operation,
    table: string,
    policyName?: string,
    options?: { reason?: string; rowIds?: (string | number)[]; context?: Record<string, unknown> }
  ): Promise<void>
  logDeny(
    operation: Operation,
    table: string,
    policyName?: string,
    options?: { reason?: string; rowIds?: (string | number)[]; context?: Record<string, unknown> }
  ): Promise<void>
  logFilter(table: string, policyName?: string, options?: { context?: Record<string, unknown> }): Promise<void>

  // Buffer management
  flush(): Promise<void>
  close(): Promise<void>

  // Properties
  get bufferSize(): number
  get enabled(): boolean
  setEnabled(enabled: boolean): void
}
```

### AuditConfig {#auditconfig}

```typescript
interface AuditConfig {
  adapter: RLSAuditAdapter
  enabled?: boolean // Default: true
  bufferSize?: number // Default: 100
  flushInterval?: number // Default: 5000ms
  async?: boolean // Default: true
  sampleRate?: number // Default: 1.0

  defaults?: {
    logAllowed?: boolean // Default: false
    logDenied?: boolean // Default: true
    logFilters?: boolean // Default: false
    includeContext?: string[]
    excludeContext?: string[]
  }

  tables?: Record<string, TableAuditConfig>
  onError?: (error: Error, events: RLSAuditEvent[]) => void
}
```

### Adaptadores integrados {#built-in-adapters}

<!-- doc-snippet: skip -->
```typescript
class ConsoleAuditAdapter implements RLSAuditAdapter {
  constructor(options?: {
    format?: 'text' | 'json'
    colors?: boolean
    includeTimestamp?: boolean
  })
}

class InMemoryAuditAdapter implements RLSAuditAdapter {
  constructor(maxSize?: number)

  getEvents(): RLSAuditEvent[]
  query(params: AuditQueryParams): RLSAuditEvent[]
  getStats(params?: { startTime?: Date; endTime?: Date }): AuditStats
  clear(): void
  get size(): number
}
```

### RLSAuditEvent {#rlsauditevent}

```typescript
interface RLSAuditEvent {
  timestamp: Date
  userId: string | number
  tenantId?: string | number
  operation: Operation
  table: string
  policyName?: string
  decision: 'allow' | 'deny' | 'filter'
  reason?: string
  context?: Record<string, unknown>
  rowIds?: (string | number)[]
  queryHash?: string
  requestId?: string
  ipAddress?: string
  userAgent?: string
  durationMs?: number
}
```

## Pruebas de políticas {#policy-testing}

### PolicyTester {#policytester}

<!-- doc-snippet: skip -->
```typescript
class PolicyTester<DB = unknown> {
  constructor(schema: RLSSchema<DB>)

  // Evaluate full policy chain
  evaluate(
    table: string,
    operation: Operation,
    context: TestContext
  ): Promise<PolicyEvaluationResult>

  // Get filter conditions
  getFilters(
    table: string,
    operation: 'read',
    context: Pick<TestContext, 'auth' | 'meta'>
  ): FilterEvaluationResult

  // Test specific policy
  testPolicy(
    table: string,
    policyName: string,
    context: TestContext
  ): Promise<{ found: boolean; result?: boolean }>

  // Introspection
  listPolicies(table: string): {
    allows: string[]
    denies: string[]
    filters: string[]
    validates: string[]
  }

  getTables(): string[]
}
```

### Tipos de resultado {#result-types}

```typescript
interface PolicyEvaluationResult {
  allowed: boolean
  policyName?: string
  decisionType: 'allow' | 'deny' | 'default'
  reason?: string
  evaluatedPolicies: {
    name: string
    type: 'allow' | 'deny' | 'validate'
    result: boolean
  }[]
}

interface FilterEvaluationResult {
  conditions: Record<string, unknown>
  appliedFilters: string[]
}
```

### Auxiliares de prueba {#test-helpers}

<!-- doc-snippet: skip -->
```typescript
function createTestAuthContext(
  overrides: Partial<RLSAuthContext> & { userId: string | number }
): RLSAuthContext

function createTestRow<T extends Record<string, unknown>>(data: T): T

const policyAssertions: {
  assertAllowed(result: PolicyEvaluationResult, message?: string): void
  assertDenied(result: PolicyEvaluationResult, message?: string): void
  assertPolicyUsed(result: PolicyEvaluationResult, policyName: string, message?: string): void
  assertFiltersInclude(result: FilterEvaluationResult, expected: Record<string, unknown>, message?: string): void
}
```

## Activación condicional de políticas {#conditional-policy-activation}

### Envoltorios de activación {#activation-wrappers}

<!-- doc-snippet: skip -->
```typescript
// Takes an ARRAY of environment names
function whenEnvironment(
  environments: string[],
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition

function whenFeature(
  feature: string,
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition

// Start hour inclusive, end hour exclusive; supports overnight ranges (e.g. 22 → 6)
function whenTimeRange(
  startHour: number,
  endHour: number,
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition

function whenCondition(
  condition: PolicyActivationCondition, // (ctx: PolicyActivationContext) => boolean
  policyFn: () => ConditionalPolicyDefinition
): ConditionalPolicyDefinition
```

Cada envoltorio establece la propiedad `activationCondition` de la política, el mismo campo que aceptan los constructores de políticas mediante `options.condition`. `rlsPlugin()` evalúa las condiciones de activación en el momento de la aplicación en cada llamada en la que se resuelven políticas; una política cuya condición devuelve `false` se trata como ausente para esa llamada (un `allow` ausente bajo `defaultDeny` sigue denegando el acceso).

Semántica:

- **Solo síncrono**: las condiciones se ejecutan dentro de la transformación de consultas. Las condiciones asíncronas lanzan `RLSSchemaError` al inicializar el plugin; una función que no es `async` pero devuelve una Promise lanza `RLSSchemaError` en el primer uso.
- **Activo ante fallos (fail-active)**: si una condición lanza un error, se registra mediante el logger del plugin y la política permanece **activa** (la interpretación más restrictiva: una compuerta rota nunca amplía el acceso).
- **Acceso al registro**: `PolicyRegistry.getAllows/getDenies/getValidates/getFilters` aceptan un parámetro final opcional `activation?: PolicyActivationContext`; sin él, no se aplica ningún filtrado por activación.

### PolicyActivationContext {#policyactivationcontext}

```typescript
// Standalone type — does NOT extend PolicyEvaluationContext
interface PolicyActivationContext {
  environment?: string
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

### resolveActivationContext {#resolveactivationcontext}

Construye el contexto de activación por llamada que el plugin utiliza internamente; se exporta para uso avanzado o manual:

<!-- doc-snippet: skip -->
```typescript
function resolveActivationContext(
  options: RLSActivationOptions | undefined,
  ctx: RLSContext | null
): PolicyActivationContext
```

Resolución: `environment` proviene de `options.environment`, recurriendo a `NODE_ENV` si no está definido; `features` proviene de `options.features`; `timestamp` es la hora actual; `auth` y `meta` provienen del contexto RLS (`meta` se fusiona sobre `options.meta`, prevaleciendo el contexto en caso de conflicto).

## RLS nativo de PostgreSQL (`@kysera/rls/native`) {#native-postgresql-rls-kyserarlsnative}

Genera RLS nativo de la base de datos a partir del mismo esquema, para defensa en profundidad o conexiones que omiten el ejecutor.

<!-- doc-snippet: skip -->
```typescript
import {
  PostgresRLSGenerator,
  RLSMigrationGenerator,
  syncContextToPostgres,
  clearPostgresContext,
  type PostgresRLSOptions,
  type MigrationOptions
} from '@kysera/rls/native'

interface PostgresRLSOptions {
  force?: boolean // FORCE ROW LEVEL SECURITY (default: true)
  schemaName?: string // Default: 'public'
  policyPrefix?: string // Prefix for generated policy names (default: 'rls')
}

class PostgresRLSGenerator {
  // ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY + CREATE POLICY statements.
  // Only allow/deny policies that carry `using` / `withCheck` SQL are translated
  // (deny → AS RESTRICTIVE, `role` → TO clause); filter/validate stay application-side.
  generateStatements<DB>(schema: RLSSchema<DB>, options?: PostgresRLSOptions): string[]
  generateDropStatements<DB>(schema: RLSSchema<DB>, options?: PostgresRLSOptions): string[]
}

interface MigrationOptions extends PostgresRLSOptions {
  name?: string // Default: 'rls_policies'
  includeContextFunctions?: boolean // Default: true
}

class RLSMigrationGenerator {
  // Complete up/down migration script
  generateMigration<DB>(schema: RLSSchema<DB>, options?: MigrationOptions): string
}

// Sets app.user_id / app.tenant_id / app.roles / app.permissions / app.is_system
// via set_config(..., true) — transaction-scoped, readable with current_setting()
function syncContextToPostgres<DB>(
  db: Kysely<DB>,
  context: {
    userId: string | number
    tenantId?: string | number
    roles?: string[]
    permissions?: string[]
    isSystem?: boolean
  }
): Promise<void>

// Resets those settings
function clearPostgresContext<DB>(db: Kysely<DB>): Promise<void>
```

## Validación de opciones del plugin (`@kysera/rls/schema`) {#plugin-options-validation-kyserarlsschema}

Validación opcional en tiempo de ejecución de `RLSPluginOptions` (requiere `zod`):

```typescript
import {
  RLSPluginOptionsSchema,
  type RLSPluginOptionsInput,
  type RLSPluginOptionsOutput
} from '@kysera/rls/schema'
```

## Exportaciones completas {#complete-exports}

```typescript
// Core
export { defineRLSSchema, mergeRLSSchemas } from '@kysera/rls'
export { allow, deny, filter, validate } from '@kysera/rls'
export { whenEnvironment, whenFeature, whenTimeRange, whenCondition } from '@kysera/rls'
export { rlsPlugin } from '@kysera/rls'
export { rlsContext, createRLSContext, withRLSContext, withRLSContextAsync } from '@kysera/rls'

// Context Resolvers
export { ResolverManager, createResolverManager, createResolver, InMemoryCacheProvider } from '@kysera/rls'

// ReBAC
export { ReBAcRegistry, ReBAcTransformer, createReBAcRegistry, createReBAcTransformer } from '@kysera/rls'
export { orgMembershipPath, shopOrgMembershipPath, teamHierarchyPath, allowRelation, denyRelation } from '@kysera/rls'

// Field Access
export { FieldAccessRegistry, FieldAccessProcessor, createFieldAccessRegistry, createFieldAccessProcessor } from '@kysera/rls'
export { ownerOnly, rolesOnly, readOnly, neverAccessible, publicReadRestrictedWrite, maskedField, ownerOrRoles } from '@kysera/rls'

// Policy registry (advanced — compiled schema, exported for tooling)
export { PolicyRegistry } from '@kysera/rls'

// Policy Composition
export { createTenantIsolationPolicy, createOwnershipPolicy, createSoftDeletePolicy, createStatusAccessPolicy, createAdminPolicy } from '@kysera/rls'
export { composePolicies, extendPolicy, overridePolicy } from '@kysera/rls'
export { definePolicy, defineFilterPolicy, defineAllowPolicy, defineDenyPolicy, defineValidatePolicy, defineCombinedPolicy } from '@kysera/rls'

// Audit Trail
export { AuditLogger, createAuditLogger, ConsoleAuditAdapter, InMemoryAuditAdapter } from '@kysera/rls'

// Testing
export { PolicyTester, createPolicyTester, createTestAuthContext, createTestRow, policyAssertions } from '@kysera/rls'

// Errors
export { RLSError, RLSContextError, RLSPolicyViolation, RLSPolicyEvaluationError, RLSSchemaError, RLSContextValidationError, RLSErrorCodes } from '@kysera/rls'

// Subpaths
export { PostgresRLSGenerator, RLSMigrationGenerator, syncContextToPostgres, clearPostgresContext } from '@kysera/rls/native'
export { RLSPluginOptionsSchema } from '@kysera/rls/schema'
```

Los tipos auxiliares (`PolicyOptions`, `CreateRLSContextOptions`, `PolicyActivationContext`, tipos de resolvedores/auditoría/acceso a campos/ReBAC, ...) se reexportan desde la raíz del paquete; consulta el archivo `index.ts` del paquete para ver la superficie completa de tipos.

## Véase también {#see-also}

- [Guía del plugin RLS](/es/docs/plugins/rls)
- [Referencia de la API de Executor](/es/docs/api/executor)
- [Referencia de la API de DAL](/es/docs/api/dal)
- [Referencia de la API de Repository](/es/docs/api/repository)
- [Referencia de la API del plugin Audit](/es/docs/api/audit)
