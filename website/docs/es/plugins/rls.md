---
title: "Seguridad a nivel de fila"
description: "Plugin de seguridad a nivel de fila para aplicaciones multi-tenant"
slug: "/es/docs/plugins/rls"
locale: "es"
canonicalId: "plugins/rls"
canonicalSha256: "c33ad51005a0cf7c"
---

# Plugin de seguridad a nivel de fila (RLS) {#row-level-security-rls-plugin}

Implementa políticas de autorización declarativas para aplicaciones multi-tenant con transformación automática de consultas usando AsyncLocalStorage para la propagación del contexto.

El plugin RLS utiliza la interfaz unificada Plugin de `@kysera/executor` y funciona tanto con el patrón **Repository** como con **DAL** mediante la interceptación de consultas.

:::caution{title="Cambio incompatible en v0.8.0"}
**SEGURIDAD: `requireContext` ahora tiene `true` como valor predeterminado (seguro por defecto)**

A partir de v0.8.0, el plugin RLS requiere un contexto RLS de forma predeterminada. Si estás actualizando desde una versión anterior y tu aplicación permite consultas sin contexto RLS (por ejemplo, trabajos en segundo plano u operaciones del sistema), debes configurar explícitamente el plugin:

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

**Este cambio previene fugas accidentales de datos al garantizar que todas las consultas tengan un contexto RLS adecuado.**

Consulta [Migración desde v0.7](#migration-from-v07) para obtener más detalles.
:::


## Instalación {#installation}

```bash
npm install @kysera/rls
```

`kysely` y `@kysera/executor` son dependencias peer **obligatorias**. `@kysera/repository` es una dependencia peer opcional: instálala cuando utilices el patrón Repository (`createORM`), lo que habilita las comprobaciones de políticas a nivel de valor y las extensiones de repositorio descritas a continuación. `zod` es opcional y solo se necesita para el subpaquete de validación `@kysera/rls/schema`.

## Uso básico {#basic-usage}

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

## Configuración {#configuration}

### Opciones del plugin {#plugin-options}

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

Para validar estas opciones en tiempo de ejecución, el subpaquete opcional `@kysera/rls/schema` (requiere `zod`) exporta `RLSPluginOptionsSchema` junto con sus tipos `RLSPluginOptionsInput` / `RLSPluginOptionsOutput`.

### Configuración de seguridad (v0.8.0+) {#security-configuration-v080}

El plugin RLS ofrece múltiples modos de seguridad para equilibrar protección y flexibilidad:

#### Modo seguro (predeterminado - recomendado) {#secure-mode-default---recommended}

**Configuración:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema
  // requireContext: true (implicit default)
  // allowUnfilteredQueries: false (implicit default)
})
```

**Comportamiento:**
- **La ausencia de contexto lanza `RLSContextError`**: evita el acceso a la base de datos sin filtros
- Garantiza que todas las consultas tengan un contexto de usuario adecuado
- **Recomendado para aplicaciones en producción**

**Cuándo usarlo:** SaaS multi-tenant, aplicaciones orientadas al usuario o cualquier sistema donde el aislamiento de datos sea crítico.

#### Modo de operaciones del sistema {#system-operations-mode}

**Configuración:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,       // Don't throw on missing context
  allowUnfilteredQueries: true // Allow queries without filtering
})
```

**Comportamiento:**
- La ausencia de contexto permite el acceso sin filtros
- No lanza errores
- **Úsalo con precaución**: puede exponer datos entre distintos tenants

**Cuándo usarlo:** Trabajos en segundo plano, tareas de mantenimiento del sistema, migraciones de datos o tareas cron que no tienen contexto de usuario.

**Mejor alternativa:** Usa el contexto del sistema en su lugar:
```typescript
await rlsContext.asSystemAsync(async () => {
  // Full access with explicit intent
  await postRepo.findAll()
})
```

#### Modo defensivo {#defensive-mode}

**Configuración:**
```typescript
const plugin = rlsPlugin({
  schema: rlsSchema,
  requireContext: false,        // Don't throw
  allowUnfilteredQueries: false // Return empty results
})
```

**Comportamiento:**
- La ausencia de contexto registra una advertencia y **devuelve resultados vacíos**: las lecturas regresan vacías y las sentencias UPDATE/DELETE se restringen para que no coincidan con ninguna fila
- Es seguro, pero no lanza errores
- Útil durante la migración a RLS

**Cuándo usarlo:** Transición de aplicaciones heredadas a RLS o rutas de código mixtas con despliegue gradual.

#### Matriz de seguridad {#security-matrix}

| requireContext | allowUnfilteredQueries | Comportamiento sin contexto | Caso de uso |
|----------------|------------------------|-----------------------------|-------------|
| `true` (predeterminado) | N/A | **Lanza `RLSContextError`** (seguro) | Aplicaciones en producción (predeterminado) |
| `false` | `false` (predeterminado) | **Devuelve resultados vacíos; UPDATE/DELETE no coinciden con ninguna fila** (seguro) | Migración a RLS, modo defensivo |
| `false` | `true` | **Permite acceso sin filtros** (⚠️ inseguro) | Trabajos en segundo plano, migraciones |

:::danger{title="Advertencia de seguridad"}
Usa `allowUnfilteredQueries: true` únicamente si:
1. Comprendes las implicaciones de seguridad
2. Tienes otros controles de seguridad implementados (por ejemplo, aislamiento de red)
3. Estás ejecutando trabajos en segundo plano u operaciones del sistema sin contexto de usuario
4. No puedes usar `rlsContext.asSystemAsync()` para una omisión explícita

**Esta configuración puede exponer datos sensibles entre límites de tenants. Usa el contexto del sistema en su lugar siempre que sea posible.**
:::

#### Ejemplos {#examples}

**Aplicación SaaS en producción:**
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

**Trabajo en segundo plano (Opción 1 - Recomendada):**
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

**Trabajo en segundo plano (Opción 2 - Menos segura):**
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

### Opciones del esquema de tabla {#table-schema-options}

```typescript
interface TableRLSConfig {
  policies: PolicyDefinition[] // List of policies for this table
  defaultDeny?: boolean // Deny access when no policy matches (default: true)
  skipFor?: string[] // Roles that bypass RLS for this table only
}
```

Cada elemento de `policies` es un `PolicyDefinition`, una única interfaz compartida por todos los tipos de políticas (no hay interfaces específicas por tipo):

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

Rara vez los escribirás a mano; los [constructores de políticas](#policy-builders) a continuación los devuelven.

### Comparación de opciones de omisión {#bypass-options-comparison}

**Omisión a nivel de plugin** (`excludeTables`, `bypassRoles`):

- Se aplica a **todas las tablas** de forma global
- Se configura al inicializar el plugin
- Útil para excluir tablas del sistema o roles de superadministrador

**Omisión a nivel de tabla** (`skipFor`):

- Se aplica únicamente a una **tabla específica**
- Se configura en la definición del esquema de la tabla
- Útil para acceso administrativo específico de una tabla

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

## Constructores de políticas {#policy-builders}

Los cuatro constructores aceptan un último argumento opcional `options?: PolicyOptions` y devuelven un `ConditionalPolicyDefinition` (un `PolicyDefinition` que además puede incluir una condición de activación):

```typescript
interface PolicyOptions {
  name?: string // Policy name for debugging and audit logs
  priority?: number // Higher runs first (deny defaults to 100, others to 0)
  hints?: PolicyHints // Performance optimization hints
  condition?: PolicyActivationCondition // Activation gate — see Conditional Policy Activation
}
```

### allow {#allow}

Concede permiso según una condición. Devuelve `true` para permitir el acceso y `false` para denegarlo.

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

**Operaciones:** `'read'`, `'create'`, `'update'`, `'delete'`, `'all'` o un arreglo de operaciones.

### deny {#deny}

Deniega explícitamente el acceso. Tiene prioridad sobre las políticas allow. Devuelve `true` para denegar el acceso.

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

**Prioridad:** Las políticas deny tienen una prioridad predeterminada de `100` (mayor que las políticas allow).

### filter {#filter}

Añade condiciones WHERE a las consultas. Devuelve un objeto con pares columna-valor. Los predicados de filtro se aplican a las consultas SELECT **y al alcance de filas de las sentencias UPDATE y DELETE**; el registro de políticas ignora la operación declarada al recopilar filtros, por lo que un `filter('read', ...)` también restringe qué filas puede tocar un UPDATE o DELETE.

:::warning{title="Solo síncrono"}
**Las condiciones de filtro deben ser funciones síncronas.** No se admiten políticas de filtro asíncronas porque los filtros se aplican directamente a los constructores de consultas en el momento de construir la consulta. Usa políticas `allow()` o `validate()` si necesitas operaciones asíncronas.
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

**Operaciones:** Solo `'read'` o `'all'` (que se convierte en `'read'`).

**Valores de condición:** los valores simples se compilan a comparaciones `=` y `null` a `IS NULL`. Pasa un arreglo directamente para obtener una cláusula SQL `IN`; un arreglo vacío produce una condición imposible, por lo que la consulta no coincide con ninguna fila. Una condición cuyo valor sea `undefined` no coincide con ninguna fila. Omite una clave explícitamente cuando una política permita deliberadamente un alcance más amplio. Devolver `{}` no añade ninguna restricción desde ese filtro.

### validate {#validate}

Valida los datos de entrada antes de las operaciones de creación o actualización. Devuelve `true` si los datos son válidos y `false` en caso contrario.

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

**Operaciones:** `'create'`, `'update'` o `'all'` (se expande tanto a creación como a actualización).

## Definición del esquema {#schema-definition}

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

`defineRLSSchema<DB>(schema: RLSSchema<DB>)` valida el esquema y lo devuelve; las claves de tabla están restringidas por tipos a las tablas de `DB`. Cada tabla listada debe proporcionar `policies` como un **arreglo**; cualquier otra cosa (por ejemplo, `public_content: {}`) lanza `RLSSchemaError`. Un arreglo vacío `policies: []` por sí solo tampoco otorga acceso completo: con el valor predeterminado `defaultDeny: true`, las mutaciones en esa tabla se deniegan porque ninguna política allow puede coincidir nunca. El acceso completo y sin filtros se expresa omitiendo la tabla del esquema (o mediante `excludeTables`), o —para mantener la tabla listada explícitamente— con `{ policies: [], defaultDeny: false }`, lo que no aplica filtros y permite todas las mutaciones.

## Gestión del contexto {#context-management}

RLS utiliza `AsyncLocalStorage` de Node.js para propagar automáticamente el contexto a través de operaciones asíncronas sin pasar parámetros manualmente.

### Establecer el contexto {#setting-context}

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

### Estructura del contexto RLS {#rls-context-structure}

```typescript
interface RLSContext<TUser = unknown, TMeta = unknown> {
  auth: RLSAuthContext<TUser> // Required authentication context
  request?: RLSRequestContext // Optional request info (for audit)
  meta?: TMeta // Optional custom metadata
  timestamp?: Date // Context creation timestamp (auto-set to new Date() when omitted)
}
```

### Estructura del contexto de autenticación {#auth-context-structure}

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

### Métodos auxiliares de contexto {#context-helper-methods}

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

### Contexto del sistema (omitir RLS) {#system-context-bypass-rls}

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

**Nota:** `asSystem()` y `asSystemAsync()` requieren un contexto RLS existente y lanzan `RLSContextError` si no existe ninguno.

## Evaluación de políticas {#policy-evaluation}

### Contexto disponible en las políticas {#context-available-in-policies}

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

### Flujo de evaluación de políticas {#policy-evaluation-flow}

Al inicializar, el plugin compila el esquema en un `PolicyRegistry` (también exportado para uso avanzado), que agrupa las políticas de cada tabla en allows, denies, filters y validates. Luego, las políticas se evalúan de manera diferente según el tipo de operación:

**Para sentencias SELECT, UPDATE y DELETE (`interceptQuery`):**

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

La ruta de consulta aplica únicamente políticas **filter**. Los filtros provienen de `registry.getFilters(table)` con las puertas de activación ya resueltas: un filtro condicional que esté inactivo para el contexto actual se trata como ausente. El resultado `getConditions(ctx)` de cada filtro activo (por ejemplo, `{ tenant_id: 1, status: 'active' }`) se combina con AND en la cláusula `WHERE` de la sentencia: para SELECT esto delimita las lecturas, y para UPDATE/DELETE (v0.9+) los mismos predicados hacen que las filas fuera del alcance del llamador sean intocables desde cualquier ruta, incluido DAL. INSERT no tiene cláusula `WHERE` que restringir; sus comprobaciones a nivel de valor se ejecutan en el guardia del repositorio a continuación. Ante la falta de contexto, el plugin lanza `RLSContextError` (predeterminado `requireContext: true`) o, con `requireContext: false` y sin `allowUnfilteredQueries`, añade un predicado imposible para que la sentencia no coincida con ninguna fila. Los roles `skipFor` por tabla omiten el transformador de la misma manera que lo hace `bypassRoles` a nivel de plugin.

**Para mutaciones (create/update/delete mediante `extendRepository`):**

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

Las políticas deny se evalúan primero y prevalecen sobre todo lo demás: un solo `true` lanza `RLSPolicyViolation`. Las políticas validate (solo creación y actualización) deben pasar todas. Luego, las políticas allow necesitan al menos una coincidencia, y `defaultDeny: true` rechaza cualquier mutación en una tabla que no tenga ninguna política allow activa. Las puertas de activación se resuelven una vez por comprobación, y una política allow inactiva cuenta como ausente, lo que bajo `defaultDeny` sigue denegando el acceso.

### Resumen de tipos de políticas {#policy-type-summary}

| Tipo         | Operaciones                               | Evaluación                      | Comportamiento             |
| ------------ | ----------------------------------------- | ------------------------------- | -------------------------- |
| **filter**   | SELECT + alcance de filas de UPDATE/DELETE | `interceptQuery`                | Añade condiciones WHERE    |
| **deny**     | Todas las mutaciones                      | Primero en el guardia de mutaciones | Si es true → lanza error   |
| **validate** | create, update                            | Después de deny                 | Todas deben ser true       |
| **allow**    | Todas las mutaciones                      | Al final                        | ≥1 debe ser true           |
## Extensiones de repositorio {#repository-extensions}

Al usar RLS con el patrón Repository, el plugin extiende automáticamente los repositorios con métodos compatibles con RLS.

### withoutRLS {#withoutrls}

Ejecuta operaciones omitiendo RLS (requiere un contexto existente):

```typescript
// Temporarily bypass RLS for specific operation
const result = await repo.withoutRLS(async () => {
  // No RLS filtering applied
  return repo.findAll()
})
```

**Equivalente a:** `rlsContext.asSystemAsync()`

### canAccess {#canaccess}

Comprueba si el usuario actual puede realizar una operación sobre una fila:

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

**Operaciones:** `'read'`, `'create'`, `'update'`, `'delete'`

**Devuelve:** `true` si el acceso está permitido; `false` en caso contrario. Nunca lanza excepciones.

### Mutaciones masivas {#bulk-mutations}

`bulkCreate` / `bulkUpdate` / `bulkDelete` aplican las mismas políticas basadas en
valores que N llamadas de una sola fila; una mutación masiva nunca omite las políticas:

- **bulkCreate** evalúa `validate('create')` / `allow('create')` por cada entrada
  (no implica lectura de filas, por lo que no tiene límite).
- **bulkUpdate / bulkDelete** obtienen las filas afectadas en UNA sola consulta SELECT por lotes
  (a través de la caché compartida de filas por operación, de modo que se reutilizan las filas que el plugin de auditoría
  ya obtuvo para capturar los valores anteriores) y evalúan
  `allow`/`deny`/`validate` por cada fila. Los ID que no coinciden con ninguna fila se dejan al
  manejo de elementos no encontrados del método base, exactamente igual que en las llamadas de una sola fila.
- Las tablas cuyas políticas para la operación son **solo de filtro** (y no de
  denegación por defecto) omiten la lectura por completo: las políticas `filter()` ya se
  aplican en SQL para sentencias `SELECT`, `UPDATE` y `DELETE`.

La evaluación por fila está limitada por `maxBulkRowChecks` (por defecto `1000`). Un
lote mayor lanza `RLSPolicyEvaluationError` en lugar de degradar silenciosamente:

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

:::caution{title="Métodos masivos de eliminación lógica"}
Los métodos propios del plugin de eliminación lógica (`softDelete`, `restore`,
`softDeleteMany`, `restoreMany`, `hardDelete`, `hardDeleteMany`) están acotados
por las políticas `filter()` a nivel de SQL, pero las políticas basadas en valores `allow`/`deny`
NO se ejecutan para ellos (el plugin de eliminación lógica extiende los repositorios
después de RLS, por lo que RLS no puede envolver métodos que aún no existen). Expresa las
reglas de acceso de eliminación lógica como políticas `filter()`, o protege esas llamadas con
`canAccess()`.
:::

Al igual que los envoltorios de una sola fila, las comprobaciones masivas siguen el patrón comprobar-y-actuar: ejecútalas dentro de
una transacción cuando escritores concurrentes puedan cambiar la propiedad de una fila entre la
comprobación y la mutación (TOCTOU).

## Patrones multi-tenant {#multi-tenant-patterns}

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
// Extract tenant from subdomain
const tenantId = extractTenantFromSubdomain(req.hostname)
// 'acme.app.com' → 'acme'

await rlsContext.runAsync({ auth: { userId: user.id, tenantId, roles: user.roles } }, async () => {
  // All queries scoped to tenant
})
```

## Manejo de errores {#error-handling}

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

### Tipos de error {#error-types}

Todos los errores de RLS extienden `RLSError`, que a su vez extiende `DatabaseError` de `@kysera/core`, por lo que el manejo existente con `instanceof DatabaseError` los captura junto con otros errores de base de datos de Kysera.

**`RLSPolicyViolation`**

- Se lanza cuando una política deniega el acceso de forma legítima
- El usuario no tiene permiso para la operación
- Incluye `operation`, `table`, `reason` y, opcionalmente, `policyName` (sin información del usuario)
- Debe traducirse en una respuesta 403

**`RLSPolicyEvaluationError`**

- Se lanza cuando la condición de una política lanza un error durante la evaluación
- Indica un error en el código de la propia política
- Conserva el stack trace original para depuración
- Debe traducirse en una respuesta 500 e investigarse

**Ejemplo:**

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

- Se lanza cuando falta el contexto RLS
- La operación requiere autenticación, pero no se estableció ningún contexto
- Mensaje por defecto: `"No RLS context found. Ensure code runs within withRLSContext()"` (se puede pasar un mensaje personalizado)
- Debe traducirse en una respuesta 401

## Soporte del patrón DAL {#dal-pattern-support}

El filtrado RLS funciona automáticamente con el patrón DAL mediante la interceptación de consultas de `@kysera/executor`.

### Uso con DAL {#usage-with-dal}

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

### Qué funciona con DAL {#what-works-with-dal}

| Característica                           | ¿Funciona en DAL? | Notas                                    |
| ---------------------------------------- | ----------------- | ---------------------------------------- |
| `rlsContext.runAsync()`                  | ✅ Sí             | Gestión del contexto                     |
| `rlsContext.getContextOrNull()`          | ✅ Sí             | Acceso al contexto                       |
| `rlsContext.asSystemAsync()`             | ✅ Sí             | Omisión como sistema                     |
| **Filtrado automático de SELECT**        | ✅ **Sí**         | Mediante `interceptQuery`                |
| **Filtrado de alcance en UPDATE/DELETE** | ✅ **Sí**         | Predicados de filtro añadidos a WHERE    |
| Validación de mutaciones por valor       | ❌ No             | Solo Repository (`extendRepository`)     |
| Comprobaciones de políticas INSERT       | ❌ No             | Sin WHERE que restringir; usa Repository |
| `repo.withoutRLS()`                      | ❌ No             | Solo método de Repository                |
| `repo.canAccess()`                       | ❌ No             | Solo método de Repository                |

:::warning{title="INSERT mediante DAL no se valida con políticas"}
Una sentencia INSERT no tiene cláusula WHERE que RLS pueda restringir, y la interceptación
a nivel de constructor de consultas no puede ver los valores que se pasan después a `.values()`. Enruta las inserciones
a través de repositorios (donde se ejecutan las políticas `allow`/`validate`/`deny`), o añade
RLS nativo de la base de datos como respaldo.
:::

### Políticas de filtro frente a políticas de validación {#filter-vs-validation-policies}

- **Las políticas de filtro** (`filter()`) funcionan **tanto en Repository como en DAL** — se aplican mediante `interceptQuery()`
  a SELECT **y, desde v0.9, al alcance de filas en UPDATE/DELETE**
- **Las políticas de validación** (`allow()`, `deny()`, `validate()`) funcionan **solo en Repository** — se aplican mediante `extendRepository()`

Para una comparación detallada, consulta la [Guía de Repository frente a DAL](/es/docs/guides/dal-vs-repository).

## Cómo funciona RLS {#how-rls-works}

El plugin RLS implementa seguridad a nivel de fila en la **capa de aplicación** usando `@kysera/executor` para las transformaciones de consultas:

### Arquitectura {#architecture}

1. **createORM** o **createExecutor** crea un ejecutor compatible con plugins
2. El ejecutor envuelve Kysely con un Proxy que intercepta los métodos de consulta
3. El hook `interceptQuery` del plugin RLS se invoca para cada operación de consulta
4. Para consultas SELECT, las políticas de filtro añaden condiciones WHERE
5. Para sentencias UPDATE/DELETE, los predicados de filtro se añaden a la cláusula WHERE en `interceptQuery` (v0.9), de modo que las mutaciones solo puedan afectar a filas que el contexto tenga permiso de ver
6. Las políticas de mutación basadas en valores (`allow`/`deny`/`validate`) siguen siendo exclusivas de Repository y se aplican en `extendRepository`
7. **Funciona tanto con el patrón Repository como con DAL** mediante la interfaz unificada de Plugin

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

- `selectFrom` → Filtrado automático mediante `interceptQuery` (funciona tanto en Repository como en DAL)
- `insertInto` → Contexto disponible; las comprobaciones de políticas por valor se ejecutan en `extendRepository` (solo Repository)
- `updateTable` → Predicados de filtro añadidos a WHERE en `interceptQuery` (v0.9); las políticas allow/validate por valor siguen siendo exclusivas de Repository
- `deleteFrom` → Predicados de filtro añadidos a WHERE en `interceptQuery` (v0.9); las políticas allow/validate por valor siguen siendo exclusivas de Repository

### getRawDb() para consultas internas {#getrawdb-for-internal-queries}

Al implementar políticas RLS que necesitan obtener filas existentes (p. ej., para validar actualizaciones o eliminaciones), el plugin usa `getRawDb()` de `@kysera/executor` para omitir el filtrado RLS y evitar una recursión infinita:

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

Esto garantiza que las consultas internas usadas para evaluar políticas no activen el filtrado RLS sobre sí mismas.

:::tip{title="RLS nativo de PostgreSQL"}
Para una aplicación a nivel de base de datos —defensa en profundidad o cobertura de rutas de código que omiten el ejecutor por completo—, combina este plugin con el RLS nativo de PostgreSQL. No necesitas escribir SQL `CREATE POLICY` a mano: el [subpath `@kysera/rls/native`](#database-native-rls-kyserarlsnative) genera las sentencias a partir del mismo esquema y sincroniza el contexto RLS con los valores de `current_setting()`.
:::

## Buenas prácticas {#best-practices}

### 1. Establece siempre el contexto con marca de tiempo {#1-always-set-context-with-timestamp}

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

### 2. Usa el contexto de sistema con moderación {#2-use-system-context-sparingly}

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

### 3. Valida los requisitos del contexto {#3-validate-context-requirements}

`createRLSContext(options: CreateRLSContextOptions)` acepta `{ auth, request?, meta? }`, valida el contexto de autenticación y establece `timestamp` automáticamente:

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

### 4. Prueba las políticas exhaustivamente {#4-test-policies-thoroughly}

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

### 5. Usa políticas con nombre para depurar {#5-use-named-policies-for-debugging}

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

Las políticas con nombre proporcionan mejores mensajes de error y registros de auditoría.

## Ejemplos completos de uso {#complete-usage-examples}

### Aplicación SaaS multi-tenant {#multi-tenant-saas-application}

Construye el servicio una sola vez. Autentica al cliente en el servidor antes de construir un principal para cada petición. Pasa únicamente el ID y el título validados de la publicación a `rename`, manteniendo al autor y al tenant fuera de la carga útil de la petición. Traduce `RLSPolicyViolation` a una respuesta de acceso denegado en la capa HTTP.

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

### Control de acceso basado en roles (RBAC) {#role-based-access-control-rbac}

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

### Uso con el patrón DAL {#using-with-dal-pattern}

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

### Patrón CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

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
## Migración desde v0.7 {#migration-from-v07}

### Cambio incompatible: valor predeterminado de `requireContext` {#breaking-change-requirecontext-default}

**Qué cambió:**
- v0.7.x: `requireContext` tiene `false` como valor predeterminado (permisivo)
- v0.8.0+: `requireContext` tiene `true` como valor predeterminado (seguro por defecto)

**Por qué cambió:**
El valor predeterminado anterior permitía consultas sin contexto RLS, lo que podía provocar fugas accidentales de datos en aplicaciones multiinquilino. El nuevo valor predeterminado garantiza que todas las consultas tengan un contexto adecuado.

**Estrategias de migración:**

#### Estrategia 1: Añadir contexto RLS en todas partes (Recomendado) {#strategy-1-add-rls-context-everywhere-recommended}

Actualiza tu aplicación para proporcionar siempre contexto RLS:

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

**Ventajas:** Máxima seguridad, contexto explícito, detecta la falta de contexto en tiempo de ejecución
**Desventajas:** Requiere cambios de código en toda tu aplicación

#### Estrategia 2: Usar contexto del sistema para tareas en segundo plano {#strategy-2-use-system-context-for-background-jobs}

Mantén los valores predeterminados seguros, pero usa el contexto del sistema para operaciones con privilegios:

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

**Ventajas:** Seguro por defecto, intención explícita para acceso con privilegios
**Desventajas:** Requiere envolver las tareas en segundo plano en un contexto del sistema

#### Estrategia 3: Desactivar los valores predeterminados seguros (No recomendado) {#strategy-3-opt-out-of-secure-defaults-not-recommended}

Restaura el comportamiento anterior estableciendo explícitamente `requireContext: false`:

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

**Ventajas:** No requiere cambios de código
**Desventajas:** No es seguro, puede filtrar datos, anula el propósito de RLS

**Usa esto solo como una medida temporal durante la migración y luego cambia a la Estrategia 1 o 2.**

### Cambio incompatible: eliminación de `skipTables` {#breaking-change-skiptables-removed}

**Qué cambió en v0.8.0:**
- Se ha eliminado la opción obsoleta `skipTables`
- Usa `excludeTables` en su lugar para excluir tablas

**Migración:**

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

**Lista de verificación para la migración:**

1. Busca `skipTables` en tu base de código
2. Reemplaza todas las apariciones por `excludeTables`
3. Comprueba que las tablas excluidas sigan omitiendo RLS

### Probar tu migración {#testing-your-migration}

Después de actualizar a v0.8.0, prueba estos escenarios:

**1. Las consultas de usuario requieren contexto**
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

**2. El contexto del sistema omite RLS**
```typescript
// Should allow full access
await rlsContext.asSystemAsync(async () => {
  const allPosts = await postRepo.findAll() // ✅ System access
  console.log('✅ System context works')
})
```

**3. Las tablas excluidas omiten RLS**
```typescript
// Should work without context (if in excludeTables)
const migrationRepo = orm.createRepository(createMigrationRepository)
const migrations = await migrationRepo.findAll() // ✅ Excluded table
console.log('✅ Excluded tables work')
```

**4. El contexto de usuario filtra correctamente**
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
## Funcionalidades avanzadas {#advanced-features}

El plugin RLS incluye funcionalidades de nivel empresarial para escenarios complejos de autorización. Las siguientes secciones cubren la superficie principal; consulta la exportación `index` del paquete para ver el conjunto completo de tipos auxiliares y utilidades.

### Resolvedores de contexto {#context-resolvers}

Precarga y almacena en caché datos asíncronos (como membresías de organizaciones) antes de evaluar las políticas. Esto mantiene las políticas síncronas y rápidas.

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

`cacheKey` puede devolver `undefined` para deshabilitar el almacenamiento en caché para un contexto dado; `cacheTtl` se expresa en segundos (300 por defecto).

### Control de acceso a nivel de campo {#field-level-access-control}

Controla el acceso a columnas individuales con soporte de enmascaramiento.

:::caution{title="API independiente"}
El control de acceso a nivel de campo **no está conectado a `rlsPlugin()`**: las consultas no
enmascaran columnas automáticamente. Crea el registro y el procesador por tu cuenta y llama
manualmente a `maskRows()` sobre los resultados de la consulta.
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

La configuración por campo es `{ read?, write?, maskedValue?, omitWhenHidden? }` (las condiciones pueden ser asíncronas); la configuración por tabla admite `default: 'allow' | 'deny'` para campos no configurados y `skipFor` para roles de omisión.

**Métodos del procesador** (el contexto siempre proviene de `AsyncLocalStorage`, nunca como parámetro):

- `maskRow(table, row, options?)` / `maskRows(table, rows, options?)` → `Promise<MaskedRow<T>>` (o un array de ellos)
- `validateWrite(table, data, existingRow?)` — lanza `RLSPolicyViolation` si algún campo en `data` no es escribible
- `filterWritableFields(table, data, existingRow?)` → `{ data, removedFields }` — elimina los campos no escribibles en lugar de lanzar una excepción
- `getReadableFields(table, row)` / `getWritableFields(table, row)` → `Promise<string[]>`

El registro expone `canReadField(table, field, ctx)` y `canWriteField(table, field, ctx)` — ambos asíncronos, reciben un `PolicyEvaluationContext` y devuelven `Promise<boolean>` — además de `getFieldConfig`, `getTableConfig`, `getConfiguredFields` y `clear()`.

**Patrones predefinidos:**

- `ownerOnly(ownerField = 'id')` - Solo el propietario de la fila puede leer/escribir
- `ownerOrRoles(roles, ownerField = 'id')` - El propietario o los roles listados
- `rolesOnly(roles)` - Solo los roles especificados
- `readOnly(readCondition?)` - Legible (opcionalmente restringido por condición), nunca escribible
- `neverAccessible()` - Nunca legible ni escribible (el campo se omite de los resultados)
- `maskedField(maskFn, readCondition)` - Aplica `maskFn(value)` salvo que se cumpla la condición de lectura
- `publicReadRestrictedWrite(writeCondition)` - Cualquiera puede leer; la condición restringe las escrituras

### Control de acceso basado en relaciones (ReBAC) {#relationship-based-access-control-rebac}

Define el acceso basado en relaciones usando subconsultas EXISTS.

:::caution{title="API independiente"}
ReBAC **no está conectado a `rlsPlugin()`**: las políticas de relación no se
aplican a las consultas interceptadas. Crea el registro y el transformador por tu cuenta
y pasa las consultas manualmente por `transform()`.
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

`transform(qb, table, operation = 'read')` aplica cada política de relación coincidente al constructor de consultas. Para depuración o ensamblado manual de SQL, `generateExistsSql(policy, ctx, mainTable, mainTableAlias?)` devuelve el objeto sin procesar `{ sql, params }` para la condición EXISTS de una política.

`allowRelation(operation, relationshipPath, endCondition, options?)` y `denyRelation(...)` aceptan la condición final como un objeto plano o como una función `(ctx) => Record<string, unknown>` — no existe un tipo dedicado para la condición final — además de opciones `{ name?, priority? }`. Las políticas `deny` tienen una prioridad predeterminada de 100 y generan `NOT EXISTS`.

### Composición de políticas {#policy-composition}

Crea plantillas de políticas reutilizables.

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

**Plantillas preconstruidas** (cada una devuelve un `ReusablePolicy` cuyo array `policies` se integra en el esquema):

- `createTenantIsolationPolicy({ tenantColumn?, operations?, validateOnMutation? })` — filtra las lecturas por `tenantColumn` (`'tenant_id'` por defecto); con `validateOnMutation: true` (por defecto) también valida que las creaciones establezcan el tenant del llamante y que las actualizaciones no lo cambien
- `createOwnershipPolicy({ ownerColumn?, ownerOperations?, canDelete? })` — permite `ownerOperations` (`['read', 'update', 'delete']` por defecto) cuando la columna `ownerColumn` de la fila (`'owner_id'` por defecto) coincide con el llamante; `canDelete: false` (`true` por defecto) añade una denegación explícita de eliminación
- `createSoftDeletePolicy({ deletedColumn?, filterOnRead?, preventHardDelete? })` — con `filterOnRead: true` (por defecto) filtra las lecturas a filas donde `deletedColumn` (`'deleted_at'` por defecto) es nulo; `preventHardDelete: true` (por defecto) deniega las eliminaciones
- `createStatusAccessPolicy({ statusColumn?, publicStatuses?, editableStatuses?, deletableStatuses? })` — permite lecturas públicas para `publicStatuses` y deniega actualizaciones/eliminaciones fuera de `editableStatuses`/`deletableStatuses` en `statusColumn` (`'status'` por defecto)
- `createAdminPolicy(roles: string[])` — permite todas las operaciones para los roles indicados

**Creación de tus propias plantillas:**

- `definePolicy({ name, description?, tags? }, policies: PolicyDefinition[])` — envuelve definiciones de políticas sin procesar en un `ReusablePolicy` con nombre
- `defineFilterPolicy(name, filterFn, options?)`, `defineAllowPolicy(name, operation, condition, options?)`, `defineDenyPolicy(name, operation, condition?, options?)`, `defineValidatePolicy(name, operation, condition, options?)`
- `defineCombinedPolicy(name, { filter?, allow?, deny?, validate? })` — varios tipos de políticas en una sola llamada; `allow`/`deny` aceptan mapas de condiciones indexados por operación y `validate` acepta `{ create?, update? }`

**Composición y adaptación:**

- `composePolicies(name: string, policies: ReusablePolicy[])` — concatena las políticas de varias plantillas bajo un nuevo nombre
- `extendPolicy(base, additional: PolicyDefinition[])` — añade políticas al final de una plantilla
- `overridePolicy(base, overrides: Record<string, PolicyDefinition>)` — reemplaza las políticas de una plantilla según su `name`

### Registro de auditoría {#audit-trail}

Registra todas las decisiones de políticas con almacenamiento en búfer y muestreo.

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

### Pruebas de políticas {#policy-testing}

Realiza pruebas unitarias de políticas sin base de datos.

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

### Activación condicional de políticas {#conditional-policy-activation}

Adjunta condiciones de activación a las políticas para habilitar comportamientos controlados por entorno, feature flags o franjas horarias.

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

Cada auxiliar envuelve la política devuelta por `policyFn` y establece su `activationCondition` — el mismo campo que los constructores aceptan directamente mediante `options.condition`:

```typescript
// Equivalent: set the activation condition directly on any builder
filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }), {
  condition: actx => actx.environment === 'production'
})
```

Las condiciones de activación reciben un `PolicyActivationContext`, un tipo independiente (**no** extiende `PolicyEvaluationContext`):

```typescript
interface PolicyActivationContext {
  environment?: string // e.g. 'production'
  features?: Set<string> | string[] | Record<string, unknown>
  timestamp?: Date
  meta?: Record<string, unknown>
  auth?: { userId?: string | number; roles?: string[]; isSystem?: boolean; [key: string]: unknown }
}
```

`rlsPlugin()` evalúa las condiciones de activación en el momento de la aplicación, en cada llamada donde se resuelven políticas. Una política cuya condición devuelve `false` se trata como **ausente** para esa llamada: un `allow` ausente bajo `defaultDeny` sigue denegando, mientras que un `deny`/`filter`/`validate` ausente simplemente no impone restricciones.

El contexto de activación se ensambla por llamada a partir de estas fuentes:

- `environment` — la opción `activation.environment` del plugin, con respaldo en la variable de entorno `NODE_ENV`
- `features` — la opción `activation.features` del plugin (los feature flags no tienen respaldo en variables de entorno)
- `timestamp` — la hora actual en el momento de la consulta/mutación (por lo que las restricciones `whenTimeRange` siguen el reloj actual, no el momento de creación del contexto)
- `auth` / `meta` — el contexto RLS activo; `meta` combina el `activation.meta` estático del plugin con el `meta` por petición del contexto (el contexto prevalece en caso de conflicto)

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

:::info{title="Solo síncrono, activo por defecto ante errores"}
Las condiciones de activación deben ser **síncronas**: se ejecutan dentro de la transformación de consultas. Las condiciones asíncronas se rechazan con `RLSSchemaError` al inicializar el plugin (o en el primer uso, si una función no `async` devuelve una `Promise`). Una condición que **lanza una excepción** falla en modo cerrado: la política se trata como **activa** — la interpretación más restrictiva, para que una condición rota nunca amplíe el acceso silenciosamente — y el error se registra mediante el logger del plugin. Resuelve las entradas asíncronas (servicios de flags, almacenes de configuración) antes de definir la política y captura el resultado en el cierre.
:::

### RLS nativo de base de datos (`@kysera/rls/native`) {#database-native-rls-kyserarlsnative}

El subpaquete `@kysera/rls/native` genera RLS nativo de PostgreSQL a partir del mismo esquema, de modo que la base de datos aplica el aislamiento incluso para conexiones que omiten el ejecutor:

- `PostgresRLSGenerator` — `generateStatements(schema, options?)` emite `ALTER TABLE ... ENABLE/FORCE ROW LEVEL SECURITY` junto con sentencias `CREATE POLICY`; `generateDropStatements(schema, options?)` produce la limpieza. Solo se traducen las políticas `allow`/`deny` que incluyen SQL `using` / `withCheck` (`deny` pasa a ser `AS RESTRICTIVE`, `role` pasa a ser la cláusula `TO`) — las políticas `filter`/`validate` permanecen en el lado de la aplicación. Opciones: `{ force?, schemaName?, policyPrefix? }`.
- `RLSMigrationGenerator` — `generateMigration(schema, { name?, includeContextFunctions?, ...PostgresRLSOptions })` envuelve el generador en un script completo de migración up/down.
- `syncContextToPostgres(db, { userId, tenantId?, roles?, permissions?, isSystem? })` — establece `app.user_id`, `app.tenant_id`, `app.roles`, `app.permissions` y `app.is_system` mediante `set_config(..., true)` (con alcance de transacción), para que las políticas nativas puedan leerlos con `current_setting()`.
- `clearPostgresContext(db)` — restablece esos ajustes.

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

## Véase también {#see-also}

- [Descripción general de plugins](/es/docs/plugins/overview)
- [Guía de creación de plugins](/es/docs/plugins/authoring-guide)
- [Referencia de la API de @kysera/rls](/es/docs/api/rls)
- [Referencia de la API de @kysera/executor](/es/docs/api/executor)
- [Referencia de la API de @kysera/dal](/es/docs/api/dal)
- [Guía de Repositorio vs DAL](/es/docs/guides/dal-vs-repository)
