---
title: "Guía de migración v0.6 → v0.7"
description: "Actualización de Kysera v0.6 a v0.7"
slug: "/es/docs/guides/migration-v07"
locale: "es"
canonicalId: "guides/migration-v07"
canonicalSha256: "66ad31ef01ea4aff"
---

# Guía de migración: v0.6 → v0.7 {#migration-guide-v0-6-v0-7}

Esta guía cubre la migración de Kysera v0.6 a v0.7, que introduce la **Capa de ejecución unificada** — una mejora arquitectónica significativa que permite que los plugins funcionen sin problemas tanto con el patrón Repository como con el patrón DAL.

## Resumen {#overview}

La **versión 0.7** es un lanzamiento principal que introduce:

- **@kysera/executor** - Nuevo paquete base para la ejecución de consultas compatible con plugins
- **Sistema unificado de plugins** - Los plugins ahora funcionan tanto con el patrón Repository como con DAL
- **Soporte para MSSQL (SQL Server)** - Soporte completo para Microsoft SQL Server
- **Paginación adaptada al dialecto** - Paginación optimizada para cada dialecto de base de datos
- **Arquitectura de plugins mejorada** - Mejor rendimiento y flexibilidad

:::tip{title="Sin cambios incompatibles para la mayoría de los usuarios"}
Si usas Repository o DAL sin plugins, **no se requieren cambios en el código**. La API de la v0.7 es retrocompatible. Esta guía se centra en los usuarios que desean aprovechar las nuevas capacidades de los plugins.
:::

## Novedades en la v0.7 {#whats-new-in-v07}

### 1. Capa de ejecución unificada (@kysera/executor) {#1-unified-execution-layer-kyseraexecutor}

El mayor cambio en la v0.7 es la introducción de `@kysera/executor`, un nuevo paquete base que se sitúa entre Kysely y tu capa de acceso a datos:

```mermaid
flowchart LR
    subgraph before["Before v0.7"]
        direction TB
        repoB["Repository<br/>plugins only here"]
        dalB["DAL<br/>no plugin support"]
        kyselyB["Kysely"]
        dbB[(Database)]
        repoB --> kyselyB
        dalB --> kyselyB
        kyselyB --> dbB
    end

    subgraph after["After v0.7"]
        direction TB
        repoA["Repository<br/>full plugin support"]
        dalA["DAL<br/>plugin support via executor"]
        execA["Executor<br/>plugin interception layer"]
        kyselyA["Kysely"]
        dbA[(Database)]
        repoA --> execA
        dalA --> execA
        execA --> kyselyA
        kyselyA --> dbA
    end
```

En la v0.6 cada patrón se comunicaba directamente con Kysely, por lo que el comportamiento de los plugins vivía (y se detenía) dentro de Repository. En la v0.7 ambos patrones comparten un único ejecutor, que aplica la misma interceptación de plugins a cada consulta sin importar qué patrón la haya emitido.

**Beneficios clave:**

- **Sistema único de plugins** - Escribe plugins una vez y úsalos tanto con Repository como con DAL
- **Sobrecarga nula** - Sin penalización de rendimiento cuando los plugins no están activos
- **Seguridad de tipos** - Soporte completo de TypeScript preservando los tipos de Kysely
- **Propagación de transacciones** - Los plugins funcionan automáticamente en transacciones

### 2. Mejoras en el sistema de plugins {#2-plugin-system-improvements}

**Arquitectura de plugins en v0.6:**
- Los interceptores de consultas solo funcionaban con el patrón Repository
- DAL no tenía soporte para plugins
- Cada patrón tenía su propio mecanismo de carga de plugins

**Arquitectura de plugins en v0.7:**
- `createExecutor` proporciona interceptación unificada de plugins
- Tanto Repository como DAL pueden usar plugins de interceptación de consultas
- Repository además soporta plugins de extensión (`restore()`, `softDelete()`, etc.)
- Comportamiento consistente de plugins en todos los patrones

### 3. Soporte para MSSQL (SQL Server) {#3-mssql-sql-server-support}

Se ha agregado soporte completo para Microsoft SQL Server:

- Paginación específica de MSSQL usando `OFFSET/FETCH NEXT`
- Paginación por cursor con optimización de la cláusula `TOP`
- Detección adecuada del dialecto y generación de SQL
- Todas las funciones de paginación aceptan el parámetro opcional `dialect: 'mssql'`

### 4. Paginación adaptada al dialecto {#4-dialect-aware-pagination}

Las funciones de paginación ahora están optimizadas para cada base de datos:

| Base de datos | Paginación por desplazamiento | Paginación por cursor    |
| ------------- | ----------------------------- | ------------------------ |
| PostgreSQL    | `LIMIT/OFFSET`                | Cláusulas WHERE estándar |
| MySQL         | `LIMIT/OFFSET`                | Cláusulas WHERE estándar |
| SQLite        | `LIMIT/OFFSET`                | Cláusulas WHERE estándar |
| MSSQL         | `OFFSET/FETCH NEXT`           | Cláusula `TOP`           |

## Cambios incompatibles {#breaking-changes}

:::warning{title="Cambios incompatibles"}
Aunque la v0.7 es mayormente retrocompatible, hay algunos cambios incompatibles que debes tener en cuenta.
:::

### 1. Dependencias de paquetes {#1-package-dependencies}

`@kysera/executor` es ahora la base del sistema de plugins:

- `@kysera/repository` y `@kysera/dal` lo incluyen como una **dependencia regular** — se instala automáticamente con ellos
- Los paquetes de plugins (`@kysera/soft-delete`, `@kysera/rls`, etc.) lo declaran como una **dependencia de pares (peer dependency)**

**Acción requerida:** Agrega `@kysera/executor` explícitamente solo si importas directamente desde él (por ejemplo, `createExecutor`), o si tu gestor de paquetes no instala automáticamente las peer dependencies:

```bash
pnpm add @kysera/executor
```

### 2. Cambios en la arquitectura de plugins {#2-plugin-architecture-changes}

**v0.6:** Los plugins se pasaban directamente a `createORM()` o a las fábricas de repositorios.

**v0.7:** Los plugins se cargan primero mediante `createExecutor()`, y luego el ejecutor se pasa a `createORM()`.

**Antes (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

// Plugins passed directly to ORM
const orm = await createORM(db, [softDeletePlugin()])
```

**Después (v0.7):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function createUserORM(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  // Reuse the existing executor. Passing the plugin again registers it twice.
  return createORM<Database>(executor, [])
}
```

:::tip{title="API simplificada"}
En realidad, en la v0.7 `createORM()` sigue aceptando plugins por comodidad. Ambos enfoques funcionan:

<!-- doc-snippet: skip -->
```typescript
// Approach 1: Pass plugins to createORM (backward compatible)
const orm = await createORM(db, [softDeletePlugin()])

// Approach 2: Use createExecutor first (recommended for DAL + Repository)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

Usa el **Enfoque 2** si estás utilizando tanto el patrón Repository como DAL con plugins compartidos.
:::

### 3. Soporte de plugins en DAL {#3-dal-plugin-support}

**v0.6:** Las consultas DAL **no tenían soporte para plugins**. Todo el filtrado era manual.

**v0.7:** Las consultas DAL soportan plugins mediante `createExecutor()`.

**Antes (v0.6) - Filtrado manual:**
```typescript
import { createQuery } from '@kysera/dal'

// Must add soft-delete filter manually
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering!
    .execute()
)

await getActiveUsers(db)
```

**Después (v0.7) - Filtrado automático:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically filters soft-deleted records
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied automatically!
```

### 4. La paginación en MSSQL requiere ORDER BY {#4-mssql-pagination-requires-order-by}

La sintaxis `OFFSET/FETCH NEXT` de MSSQL **requiere** una cláusula `ORDER BY`:

**Antes (v0.6) - Podía funcionar sin ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// This worked in v0.6 for most databases
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Después (v0.7) - MSSQL requiere ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

// MSSQL requires ORDER BY
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
)
```

:::tip{title="Especificación del dialecto"}
El parámetro `dialect` **no** se detecta automáticamente — `paginate` y `paginateCursor` emiten SQL estándar `LIMIT/OFFSET` a menos que lo pases. PostgreSQL, MySQL y SQLite funcionan sin él; en MSSQL debes pasar `dialect: 'mssql'`. Para obtenerlo en tiempo de ejecución, usa `detectDialect(db)` de `@kysera/core`.
:::

## Pasos de migración {#migration-steps}

### Paso 1: Actualizar las dependencias {#step-1-update-dependencies}

Actualiza todos los paquetes de Kysera a la versión v0.7.x:

```bash
# Update all packages
pnpm add @kysera/core@^0.7.3 \
         @kysera/executor@^0.7.3 \
         @kysera/repository@^0.7.3 \
         @kysera/dal@^0.7.3 \
         @kysera/soft-delete@^0.7.3 \
         @kysera/rls@^0.7.3 \
         @kysera/audit@^0.7.3 \
         @kysera/timestamps@^0.7.3
```

**Novedad en la v0.7:**
- `@kysera/executor` ahora es necesario si usas plugins

### Paso 2: Actualizar las importaciones {#step-2-update-imports}

No se necesitan cambios en las importaciones para un uso básico. Si usas plugins, te convendrá importar `createExecutor`:

```typescript
// New import in v0.7
import { createExecutor } from '@kysera/executor'

// Existing imports (unchanged)
import { createORM } from '@kysera/repository'
import { createQuery, withTransaction } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
```

### Paso 3: Actualizar el patrón Repository (si usas plugins) {#step-3-update-repository-pattern-if-using-plugins}

Si usas el patrón Repository con plugins:

**Antes (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Después (v0.7) - Opción 1 (Retrocompatible):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// No changes needed! Still works in v0.7
const orm = await createORM(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const userRepo = orm.createRepository(createUserRepository)

// Plugin methods still available
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**Después (v0.7) - Opción 2 (Recomendada para DAL + Repository):**
```typescript standalone
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      await users.softDelete(targetId)
      return users.restore(targetId)
    })
}
```

**¿Por qué la Opción 2?** Si usas tanto el patrón Repository como DAL, la Opción 2 te permite **compartir el mismo ejecutor y los mismos plugins** entre ambos patrones.

### Paso 4: Actualizar el patrón DAL (NUEVO soporte de plugins) {#step-4-update-dal-pattern-new-plugin-support}

El patrón DAL ahora soporta plugins mediante `createExecutor`:

**Antes (v0.6) - Sin plugins:**
```typescript
import { createQuery } from '@kysera/dal'

// Manual soft-delete filtering
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filter
    .execute()
)

await getUsers(db)
```

**Después (v0.7) - Con plugins:**
```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Query automatically applies soft-delete filter
const getUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

await getUsers(executor) // Soft-delete filter applied!
```

**Las transacciones también funcionan:**
```typescript
import { withTransaction } from '@kysera/dal'

await withTransaction(executor, async ctx => {
  // Plugins still apply inside transaction
  const users = await getUsers(ctx)
})
```

### Paso 5: Actualizar la paginación para MSSQL (si aplica) {#step-5-update-pagination-for-mssql-if-applicable}

Si usas MSSQL, asegúrate de que todas las consultas de paginación por desplazamiento incluyan una cláusula `ORDER BY`:

**Antes (v0.6):**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)
```

**Después (v0.7) - MSSQL requiere ORDER BY:**
```typescript
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // Required for MSSQL!
  { page: 1, limit: 20, dialect: 'mssql' }
  // dialect must be set explicitly - it is not auto-detected
)
```

**Paginación por cursor (optimizada para MSSQL):**
```typescript
import { paginateCursor } from '@kysera/core'

const page1 = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20,
    dialect: 'mssql' // Makes cursor pagination use the TOP clause
  }
)
```

### Paso 6: Actualizar las pruebas {#step-6-update-tests}

Si estás haciendo pruebas con plugins, actualiza tu configuración de pruebas:

**Antes (v0.6):**
```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

describe('User Repository', () => {
  it('soft deletes users', async () => {
    const orm = await createORM(db, [softDeletePlugin()])
    const userRepo = orm.createRepository(createUserRepository)

    await userRepo.softDelete(1)
    const user = await userRepo.findById(1)
    expect(user).toBeNull()
  })
})
```

**Después (v0.7):**
```typescript standalone
import { expect, it } from 'vitest'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { testInTransaction } from '@kysera/testing'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

// Register against a fixture with one active user at id 1.
function testSoftDelete(db: Kysely<Database>) {
  it('hides deleted users', async () => {
    const executor = await createExecutor(db, [softDeletePlugin()])
    try {
      await testInTransaction<Database, void>(executor, async trx => {
        const orm = await createORM<Database>(trx, [])
        const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
        const users = base as typeof base & SoftDeleteMethods<User>
        expect(await users.findById(1)).not.toBeNull()
        await users.softDelete(1)
        expect(await users.findById(1)).toBeNull()
      })
    } finally {
      await destroyExecutor(executor)
    }
  })
}
```

:::tip{title="Limpieza de recursos"}
Llama siempre a `destroyExecutor(executor)` en las pruebas o durante el apagado de la aplicación para liberar los recursos de los plugins (conexiones, temporizadores, etc.). `executor.destroy()` solo destruye la instancia subyacente de Kysely — **no** ejecuta los hooks `onDestroy` de los plugins.
:::

## Nuevas funcionalidades en la v0.7 {#new-features-in-v07}

### 1. Patrón CQRS-lite (Repository + DAL) {#1-cqrs-lite-pattern-repository--dal}

Ahora puedes usar tanto el patrón Repository como DAL en la misma aplicación con **plugins compartidos**:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create ORM using executor
const orm = await createORM(executor, [])

// Repository for writes (CRUD operations with full plugin support)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports with same plugin filtering)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([
      sql<number>`count(*)`.as('total'),
      sql<number>`count(distinct date)`.as('activeDays')
    ])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Rebind the repository to the transaction (inside orm.transaction,
  // ctx.db is always the transaction). userRepo itself stays bound to
  // the base executor - calling it directly would write OUTSIDE the
  // transaction.
  const trx = ctx.db as Transaction<Database>
  const txUserRepo = userRepo.withTransaction(trx)

  // Repository for writes (plugins + extension methods)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

**Beneficios:**
- Repository para escrituras (con métodos de extensión como `softDelete()`, `restore()`)
- DAL para lecturas complejas (mejor inferencia de tipos, menor sobrecarga)
- Plugins compartidos entre ambos patrones
- Una sola transacción que abarca ambos patrones

### 2. Configuración del ejecutor {#2-executor-configuration}

Configura el comportamiento de los plugins en tiempo de ejecución:

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'

// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.rlsEnabled
})
```

### 3. Hooks del ciclo de vida de plugins {#3-plugin-lifecycle-hooks}

Los plugins ahora soportan los hooks de ciclo de vida `onInit` y `onDestroy`:

```typescript
import type { Plugin } from '@kysera/executor'

const myPlugin = (): Plugin => ({
  name: '@myapp/custom-plugin',
  version: '1.0.0',

  async onInit(db) {
    // Called once during createExecutor
    console.log('Plugin initialized')
    // Validate schema, setup resources, etc.
  },

  async onDestroy() {
    // Called during cleanup
    console.log('Plugin destroyed')
    // Close connections, clear timers, etc.
  },

  interceptQuery(qb, context) {
    // Intercept and modify queries
    return qb
  }
})

const executor = await createExecutor(db, [myPlugin()])
// ... use executor ...
await destroyExecutor(executor) // Calls onDestroy for all plugins
await db.destroy() // Then destroy the underlying Kysely instance
```

### 4. Validación de plugins {#4-plugin-validation}

La validación automática de plugins detecta conflictos y dependencias faltantes:

```typescript
import { createExecutor, PluginValidationError } from '@kysera/executor'

try {
  const executor = await createExecutor(db, [
    pluginA(), // depends on pluginB
    // pluginB missing!
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'MISSING_DEPENDENCY'
    console.log(error.details) // { pluginName: 'pluginA', missingDependency: 'pluginB' }
  }
}
```

**Comprobaciones de validación:**
- Nombres de plugins duplicados
- Dependencias faltantes
- Plugins en conflicto
- Dependencias circulares

### 5. Acceso directo a la base de datos {#5-raw-database-access}

Omite los interceptores de plugins cuando sea necesario:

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

**Casos de uso:**
- Operaciones administrativas que requieren acceso completo a la base de datos
- Consultas internas de plugins (evitar doble filtrado)
- Consultas críticas en rendimiento

### 6. Pruebas en múltiples bases de datos {#6-multi-database-testing}

Al verificar una migración contra la versión actual de Kysera, ejecuta la suite multibases de datos en servicios desechables. El comando raíz delega en `xec test-docker`. Docker Compose proporciona PostgreSQL y MySQL.

```bash
pnpm test:docker --dry-run
pnpm test:docker
```

Si tu CI ya aprovisiona servicios de prueba dedicados, configura los hosts y puertos, espera a que estén listos y ejecuta la suite directamente.

```bash
TEST_POSTGRES=true TEST_MYSQL=true TEST_MSSQL=false pnpm test:multi-db
```

## Avisos de obsolescencia {#deprecation-notices}

### 1. Instancia directa de Kysely con plugins (obsolescencia suave) {#1-direct-kysely-instance-with-plugins-soft-deprecation}

**Qué está en desuso:**
Pasar instancias sin procesar de Kysely a Repository o DAL cuando se usan plugins.

**Comportamiento actual (v0.7):**
Todavía funciona, pero los plugins no interceptarán consultas en DAL.

**Enfoque recomendado:**
Usa `createExecutor()` para tener soporte de plugins:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works, but no DAL plugin support)
const orm = await createORM(db, [softDeletePlugin()])

// Recommended (full plugin support for both Repository and DAL)
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])
```

**Cronograma:**
- v0.7: Obsolescencia suave (advertencia en la documentación)
- v0.8: Advertencia de obsolescencia en consola
- v1.0: Podría requerir un ejecutor para los plugins

### 2. Funciones auxiliares en @kysera/dialects (obsolescencia suave) {#2-helper-functions-in-kyseradialects-soft-deprecation}

**Qué está en desuso:**
Funciones auxiliares como `tableExists(db, table, dialect)`.

**Enfoque recomendado:**
Usa el patrón adaptador:

<!-- doc-snippet: skip -->
```typescript
// Deprecated (still works)
import { tableExists } from '@kysera/dialects'
const exists = await tableExists(db, 'users', 'postgres')

// Recommended (better performance, type safety)
import { getAdapter } from '@kysera/dialects'
const adapter = getAdapter('postgres')
const exists = await adapter.tableExists(db, 'users')
```

**Cronograma:**
- v0.7: Obsolescencia suave (recomendación en la documentación)
- Versiones futuras: Podrían eliminarse en favor del patrón adaptador

## Solución de problemas {#troubleshooting}

### Problema: "Cannot find module '@kysera/executor'" {#issue-cannot-find-module-kyseraexecutor}

**Causa:** Falta una dependencia de pares (peer dependency).

**Solución:** Instala `@kysera/executor`:

```bash
pnpm add @kysera/executor
```

### Problema: "MSSQL requires ORDER BY for offset pagination" {#issue-mssql-requires-order-by-for-offset-pagination}

**Causa:** La sintaxis `OFFSET/FETCH NEXT` de MSSQL requiere una cláusula ORDER BY.

**Solución:** Agrega `.orderBy()` a tu consulta:

<!-- doc-snippet: skip -->
```typescript
// Before (fails on MSSQL)
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20 }
)

// After (works on all databases)
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)
```

### Problema: Los plugins no se aplican en consultas DAL {#issue-plugins-not-applying-in-dal-queries}

**Causa:** Se está pasando una instancia directa de Kysely en lugar de un ejecutor.

**Solución:** Crea un ejecutor y pásalo a las consultas DAL:

```typescript
// Before (plugins don't apply)
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
await getUsers(db) // No plugins!

// After (plugins apply)
const executor = await createExecutor(db, [softDeletePlugin()])
await getUsers(executor) // Plugins work!
```

### Problema: Fuga de memoria en las pruebas {#issue-memory-leak-in-tests}

**Causa:** No se destruye el ejecutor después de las pruebas.

**Solución:** Llama a `destroyExecutor(executor)` en la limpieza:

```typescript
describe('Tests', () => {
  let executor: KyseraExecutor<Database>

  beforeEach(async () => {
    executor = await createExecutor(db, [myPlugin()])
  })

  afterEach(async () => {
    await destroyExecutor(executor) // Runs plugin onDestroy hooks
  })

  it('works', async () => {
    // Test code
  })
})
```

### Problema: Errores de tipos después de actualizar {#issue-type-errors-after-upgrade}

**Causa:** Definiciones de tipos desactualizadas.

**Solución:** Limpia las cachés y vuelve a compilar:

```bash
# Clear Turborepo cache
turbo daemon clean

# Clear node_modules and reinstall
rm -rf node_modules pnpm-lock.yaml
pnpm install

# Rebuild all packages
pnpm build

# Run type checking
pnpm typecheck
```
## Consideraciones de rendimiento {#performance-considerations}

### Sobrecarga cero sin plugins {#zero-overhead-when-no-plugins}

El ejecutor tiene **sobrecarga cero** cuando no hay plugins registrados o cuando los plugins no utilizan interceptores:

<!-- doc-snippet: skip -->
```typescript
// No plugins - zero overhead (returns augmented Kysely)
const executor = await createExecutor(db, [])

// No interceptors - minimal overhead (returns augmented Kysely)
const executor = await createExecutor(db, [auditPlugin()]) // Only uses extendRepository

// With interceptors - optimized Proxy
const executor = await createExecutor(db, [softDeletePlugin()]) // Uses interceptQuery
```

### Sobrecarga de intercepción de plugins {#plugin-interception-overhead}

Resultados de benchmarks (en relación con Kysely puro):

| Escenario                       | Sobrecarga |
| ------------------------------- | ---------- |
| Kysely puro                     | 1.0x       |
| Ejecutor sin plugins            | ~1.0x      |
| Ejecutor con 1 plugin           | ~1.1x      |
| Ejecutor con 3 plugins          | ~1.2x      |
| Ejecutor con 5 plugins          | ~1.3x      |

**Optimización:** Usa plugins específicos solo donde sea necesario, no de forma global.

### Rendimiento de transacciones {#transaction-performance}

Las transacciones heredan los plugins con una sobrecarga mínima:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await executor.transaction().execute(async trx => {
  // trx inherits plugins (same overhead as executor)
  const users = await trx.selectFrom('users').selectAll().execute()
})
```

## Actualizaciones de pruebas {#testing-updates}

### Pruebas multibase de datos {#multi-database-testing}

Para incluir SQL Server experimental junto con PostgreSQL y MySQL en
la copia actual de Kysera, usa la misma [configuración de Docker](/es/docs/guides/multi-database#docker-setup)
con `--mssql`. Xec se encarga del arranque, la ejecución de las pruebas y la limpieza.

```bash
pnpm test:docker --mssql
```

### Utilidades de prueba {#test-utilities}

Nuevas utilidades de prueba en v0.7:

```typescript standalone
import { beforeEach, afterEach, it, expect } from 'vitest'
import { createExecutor, destroyExecutor, type KyseraExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { testInTransaction } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

function registerTests(db: Kysely<Database>) {
  let executor: KyseraExecutor<Database>
  beforeEach(async () => {
    executor = await createExecutor(db, [softDeletePlugin()])
  })
  afterEach(async () => {
    await destroyExecutor(executor)
  })
  it('creates a user inside a rolled-back transaction', async () => {
    await testInTransaction<Database, void>(executor, async trx => {
      const orm = await createORM<Database>(trx, [])
      const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
      const user = await users.create({ email: 'test@example.com' })
      expect(user.id).toBeDefined()
    })
  })
}
```

## Próximos pasos {#next-steps}

Después de migrar a v0.7:

1. **Lee la documentación del ejecutor:** [Referencia de la API](/es/docs/api/executor)
2. **Explora las capacidades de los plugins:** [Descripción general de plugins](/es/docs/plugins/overview)
3. **Revisa las mejores prácticas:** [Guía de mejores prácticas](/es/docs/guides/best-practices)
4. **Prueba el patrón CQRS-lite:** [Guía de Repository vs DAL](/es/docs/guides/dal-vs-repository)
5. **Consulta el soporte de MSSQL:** [API de dialectos](/es/docs/api/dialects)

## Cómo obtener ayuda {#getting-help}

Si encuentras problemas durante la migración:

- **Documentación:** Consulta la [Referencia de la API](/es/docs/api/overview)
- **GitHub Issues:** [Reporta un error o haz una pregunta](https://github.com/kysera-dev/kysera/issues)

## Véase también {#see-also}

- [API de Executor](/es/docs/api/executor) - Referencia completa del ejecutor
- [API de Repository](/es/docs/api/repository) - Referencia del patrón Repository
- [API de DAL](/es/docs/api/dal) - Referencia de DAL funcional
- [Mejores prácticas](/es/docs/guides/best-practices) - Patrones de producción
- [Repository vs DAL](/es/docs/guides/dal-vs-repository) - Comparación de patrones
- [Guía de paginación](/es/docs/guides/pagination) - Soporte de paginación para MSSQL
- [API de dialectos](/es/docs/api/dialects) - Soporte multibase de datos
