---
title: "Multitenancy con RLS"
description: "Aislamiento de tenants con el plugin RLS, alcance de esquema por tenant y RLS nativo de PostgreSQL"
slug: "/es/docs/guides/multi-tenancy"
locale: "es"
canonicalId: "guides/multi-tenancy"
canonicalSha256: "846a0b8923aa929f"
---

# Multitenancy con RLS {#multi-tenancy-with-rls}

Esta guía explica cómo construir una aplicación multitenant con Kysera: cómo elegir una arquitectura de aislamiento, aplicar el aislamiento por filas con `@kysera/rls`, delimitar por esquema con `@kysera/executor` y, opcionalmente, generar políticas RLS nativas de PostgreSQL.

## Elección de la arquitectura {#choosing-an-architecture}

**Aislamiento por filas** — todos los tenants comparten las mismas tablas; cada fila perteneciente a un tenant incluye una columna `tenant_id` y el [plugin RLS](/es/docs/plugins/rls) inyecta `WHERE tenant_id = ...` automáticamente en las consultas. Un único esquema, una única ruta de migraciones y un único pool de conexiones. Es la opción predeterminada adecuada para aplicaciones SaaS con muchos tenants pequeños.

**Esquema por tenant** — cada tenant dispone de su propio esquema de PostgreSQL con tablas idénticas; las consultas se delimitan con `executor.withSchema('tenant_x')`. Ofrece una separación física más estricta y facilita la exportación o eliminación por tenant, a costa de ejecutar las migraciones una vez por cada tenant. Elígela cuando tengas menos tenants pero de mayor tamaño, o cuando los requisitos de aislamiento exijan espacios de nombres separados.

Ambas estrategias se pueden combinar: puedes ejecutar aislamiento por filas dentro de unos pocos esquemas compartidos.

## Aislamiento por filas de principio a fin {#row-based-isolation-end-to-end}

Los ejemplos siguientes utilizan este esquema:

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

`defineRLSSchema` valida y devuelve un mapa de políticas por tabla. Las políticas se crean mediante las funciones constructoras:

- `filter(operation, condition, options?)` — añade condiciones WHERE; `operation` es `'read'` o `'all'`. La condición **debe ser síncrona** y devolver un objeto de pares columna/valor.
- `allow(operation | operations[], condition, options?)` — concede acceso cuando la condición es verdadera (se evalúa sobre la fila afectada en operaciones de actualización o eliminación).
- `deny(operation, condition?, options?)` — bloquea el acceso cuando la condición es verdadera; se ejecuta antes que los permisos `allow` (prioridad predeterminada 100). Sin condición, deniega siempre.
- `validate('create' | 'update' | 'all', condition, options?)` — comprueba los datos de la mutación antes de la ejecución.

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

Las mutaciones en repositorios tienen `defaultDeny: true` de forma predeterminada. Un validador puede rechazar una escritura, pero sigue siendo necesario contar con una política `allow` coincidente. La ausencia de `tenantId` nunca debe eliminar la condición del tenant. El arreglo vacío anterior no coincide con ninguna fila.

### 2. Crear el ejecutor {#2-create-the-executor}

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

Opciones útiles de `rlsPlugin` (todas opcionales excepto `schema`): `tables` / `excludeTables` para delimitar qué tablas procesa el plugin, `bypassRoles` para roles que omiten RLS en **todas** las tablas, `auditDecisions: true` para registrar cada decisión de política, el callback `onViolation` y `primaryKeyColumn` (por defecto `'id'`) para las consultas de filas que realizan las guardas de mutación.

### 3. Establecer el contexto por solicitud {#3-establish-request-scoped-context}

El plugin lee la identidad del tenant desde un contexto respaldado por `AsyncLocalStorage`. Envuelve cada solicitud en `rlsContext.run` / `rlsContext.runAsync` para que todas las consultas dentro del manejador —ya sea a través de Repository, DAL o directamente del ejecutor— se filtren sin tener que pasar los ID de tenant manualmente:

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

`createRLSContext` valida que `userId` esté presente y que `roles` sea un arreglo. El objeto de autenticación también acepta `organizationIds`, `permissions`, `attributes` e `isSystem`.

### 4. Qué se aplica en cada lugar (0.9) {#4-what-is-enforced-where-09}

Desde la v0.9, las políticas de filtro se aplican a **nivel de SQL tanto para UPDATE y DELETE como para SELECT**: una mutación emitida por cualquier vía (Repository, DAL o ejecutor sin procesar) no puede afectar filas fuera del alcance del filtro del llamador, porque los mismos predicados se añaden a la cláusula WHERE de la sentencia.

INSERT no tiene una cláusula WHERE que restringir, por lo que las comprobaciones a nivel de valor (políticas `validate` y `allow`) se ejecutan en los envoltorios de métodos del repositorio (`create` / `update` / `delete` en repositorios creados mediante `createORM`). Si insertas directamente a través de la DAL o del ejecutor, canaliza las creaciones mediante un repositorio —o respáldalas con [RLS nativo de PostgreSQL](#native-postgresql-rls)— para mantener la validación a nivel de valor.

Los repositorios extendidos por el plugin también obtienen dos métodos auxiliares:

```typescript
await repo.withoutRLS(() => repo.findAll())   // run one operation as system
await repo.canAccess('update', row)           // boolean pre-flight check
```

### 5. Tareas del sistema {#5-system-jobs}

Dos casos distintos:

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

`isSystem: true` omite todas las políticas; está vinculado al contexto y queda visible en los registros de auditoría, a diferencia de una vía de escape mediante conexión directa.

### 6. Probar políticas sin base de datos {#6-test-policies-without-a-database}

Las utilidades de pruebas se exportan desde el punto de entrada principal de `@kysera/rls`:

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

`PolicyTester` también ofrece `testPolicy(table, policyName, context)`, `listPolicies(table)` y `getTables()`.

## Esquema por tenant {#schema-per-tenant}

Para el aislamiento basado en esquemas, delimita las consultas con `withSchema` —la instancia devuelta conserva toda la interceptación de plugins— y utiliza el plugin integrado `schemaPlugin` de `@kysera/executor` para validar y establecer esquemas predeterminados de forma centralizada:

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

Notas:

- `schemaPlugin` se ejecuta en el nivel CONTEXT (prioridad 1100, antes de los plugins de seguridad), y también acepta una función `resolveSchema(context)` para enrutamiento dinámico junto con un hook asíncrono `validateSchema` que se comprueba en la inicialización. Otros plugins pueden leer el resultado mediante `getResolvedSchema(context)`.
- Los proxies de `withSchema` se almacenan en caché por ejecutor en una caché LRU limitada a **100 esquemas**; superado ese límite, el proxy usado menos recientemente se reconstruye bajo demanda. Llamar a `withSchema` en cada solicitud tiene un coste mínimo.
- Las migraciones deben ejecutarse una vez por cada esquema de tenant; tenlo en cuenta en tu pipeline de despliegue.

## RLS nativo de PostgreSQL {#native-postgresql-rls}

Para lograr defensa en profundidad en PostgreSQL puedes aplicar las políticas en la propia base de datos, de modo que incluso las conexiones que eluden la aplicación (`psql`, herramientas de BI) queden restringidas. El subpaquete `@kysera/rls/native` genera el DDL a partir del mismo objeto de esquema.

La generación nativa solo cubre políticas `allow` / `deny` que incluyan SQL sin procesar en `using` / `withCheck` — esos campos existen en objetos literales de política planos (las funciones constructoras no los establecen). Las políticas `filter` y `validate` son exclusivas del ORM y se omiten:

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

En tiempo de ejecución, refleja el contexto de la aplicación en la configuración de sesión de PostgreSQL. `syncContextToPostgres` usa `set_config(..., true)`, cuyo alcance es **por transacción** — llámalo dentro de la transacción que ejecuta las consultas protegidas. PostgreSQL borra esta configuración local al confirmar o revertir la transacción.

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

## Errores frecuentes {#pitfalls}

:::warning

- **Nunca uses `getRawDb` en código orientado a tenants.** Devuelve la instancia de Kysely sin envolver y omite *todos* los plugins, incluido RLS. Existe para uso interno de los plugins. Si necesitas desactivar el comportamiento de un plugin concreto (por ejemplo, incluir filas con borrado lógico), usa `withPluginMetadata(executor, {...})` — mantiene activos todos los demás plugins.
- **`withPluginMetadata` no puede desactivar RLS.** El canal de metadatos es accesible para cualquier llamador sin autenticación, por lo que `@kysera/rls` lo ignora deliberadamente. Las omisiones autorizadas están vinculadas al contexto y son auditables: `ctx.auth.isSystem`, `bypassRoles` a nivel de plugin, `skipFor` a nivel de tabla o `repo.withoutRLS()`.
- **`requireContext` tiene `true` como valor predeterminado.** Una consulta sin contexto lanza `RLSContextError` — ese es el comportamiento seguro por defecto; no lo desactives para silenciar errores en tareas programadas, asigna en su lugar un contexto de sistema a la tarea. Si aun así configuras `requireContext: false` manteniendo `allowUnfilteredQueries: false`, las sentencias SELECT/UPDATE/DELETE sin contexto reciben un predicado imposible y no coinciden con ninguna fila.
- **Las condiciones de filtro son síncronas.** Obtén cualquier dato asíncrono (por ejemplo, la consulta de un tenant) *antes* de construir el contexto y léelo desde `ctx.auth` dentro del filtro.

:::

## Relacionado {#related}

- [Plugin RLS](/es/docs/plugins/rls) — documentación completa del plugin
- [Referencia de API de @kysera/rls](/es/docs/api/rls)
- [Ejemplo de SaaS multitenant](/es/docs/examples/multi-tenant-saas)
- [Configuración multibases de datos](/es/docs/guides/multi-database)
