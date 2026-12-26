---
title: "Resumen de plugins"
description: "Descripción general del sistema de plugins de Kysera"
slug: "/es/docs/plugins/overview"
locale: "es"
canonicalId: "plugins/overview"
canonicalSha256: "7eb9c8ed7ad59f2d"
---

# Sistema de plugins {#plugin-system}

El sistema de plugins de Kysera te permite ampliar la funcionalidad de los repositorios sin modificar el código del núcleo. Todos los plugins funcionan a través de la capa de ejecución unificada de **@kysera/executor**, proporcionando un comportamiento consistente tanto con el patrón Repository como con el patrón DAL.

## Plugins disponibles {#available-plugins}

| Plugin                                      | Paquete               | Descripción                                       |
| ------------------------------------------- | --------------------- | ------------------------------------------------- |
| [Soft Delete](/es/docs/plugins/soft-delete) | `@kysera/soft-delete` | Marca registros como eliminados sin borrarlos     |
| [Audit](/es/docs/plugins/audit)             | `@kysera/audit`       | Registra todos los cambios de la BD con historial |
| [Timestamps](/es/docs/plugins/timestamps)   | `@kysera/timestamps`  | Gestión automática de `created_at`/`updated_at`   |
| [RLS](/es/docs/plugins/rls)                 | `@kysera/rls`         | Seguridad a nivel de fila para apps multitenant   |

## Uso de plugins {#using-plugins}

### Configuración básica con el patrón Repository {#basic-setup-with-repository-pattern}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { timestampsPlugin, type TimestampMethods } from '@kysera/timestamps'
import type { Kysely } from 'kysely'

interface User {
  id: number
  email: string
  created_at: Date
  updated_at: Date | null
  deleted_at: Date | null
}
interface Database { users: User }

async function userTools(db: Kysely<Database>, getUserId: () => string | null) {
  const orm = await createORM(db, [softDeletePlugin(), auditPlugin({ getUserId }), timestampsPlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User> &
    AuditRepositoryExtensions<User> & TimestampMethods<User>
  return {
    archive: (id: number) => users.softDelete(id),
    history: (id: number) => users.getAuditHistory(id),
    recent: () => users.findRecentlyCreated()
  }
}
```

### Configuración básica con el patrón DAL {#basic-setup-with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, createContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin()
])

// DAL queries automatically get plugin behavior
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

const ctx = createContext(executor)
const users = await getActiveUsers(ctx) // Soft-delete filter applied automatically!
```

## Arquitectura de plugins {#plugin-architecture}

El sistema de plugins de Kysera se basa en **@kysera/executor**, que ofrece una capa de ejecución unificada para los patrones Repository y DAL. Los plugins se validan, se ordenan por dependencias y prioridad, y pueden ampliar la funcionalidad de varias maneras:

### 1. Interceptación de consultas {#1-query-interception}

Modifica los constructores de consultas antes de su ejecución. Funciona **tanto en el patrón Repository como en el patrón DAL**:

<!-- doc-snippet: skip -->
```typescript
interceptQuery(qb, context) {
  if (context.operation === 'select') {
    // Automatically filter soft-deleted records
    return qb.where('deleted_at', 'is', null)
  }
  return qb
}
```

**Operaciones interceptadas:**

- `selectFrom` → `'select'`
- `insertInto` → `'insert'`
- `updateTable` → `'update'`
- `deleteFrom` → `'delete'`
- `replaceInto` → `'replace'` (MySQL REPLACE)
- `mergeInto` → `'merge'` (SQL MERGE, Kysely 0.28+)

### 2. Extensión de repositorios (solo Repository) {#2-repository-extension-repository-only}

Añade nuevos métodos a los repositorios:

<!-- doc-snippet: skip -->
```typescript
extendRepository(repo) {
  return {
    ...repo,
    async softDelete(id) { /* ... */ },
    async restore(id) { /* ... */ }
  }
}
```

### Ciclo de vida de los plugins {#plugin-lifecycle}

Los plugins pasan por un ciclo de vida completo gestionado por el ejecutor:

1. **Validación**: Se comprueban las dependencias, conflictos y referencias circulares de los plugins
2. **Ordenación**: El orden de los plugins se resuelve mediante ordenación topológica con prioridad
3. **Inicialización**: Se llama a `onInit()` para cada plugin en orden
4. **Ejecución**: Se aplican la interceptación de consultas y las extensiones de repositorios
5. **Limpieza**: Se llama a `onDestroy()` cuando se destruye el ejecutor (si está implementado)

### Cómo funciona {#how-it-works}

1. **createORM** o **createExecutor** valida e inicializa los plugins
2. **Executor** envuelve Kysely con un Proxy que intercepta los métodos de construcción de consultas
3. **La interceptación de consultas** se aplica a: `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto`, `mergeInto`
4. **Las extensiones de repositorios** añaden métodos mediante `extendRepository()`
5. **El envoltorio de transacciones** preserva el comportamiento de los plugins en transacciones
6. **La limpieza** se realiza mediante `onDestroy()` cuando se destruye el ejecutor

**Métodos interceptados:**

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → 'select'
  'insertInto',   // INSERT queries → 'insert'
  'updateTable',  // UPDATE queries → 'update'
  'deleteFrom',   // DELETE queries → 'delete'
  'replaceInto',  // MySQL REPLACE  → 'replace'
  'mergeInto'     // SQL MERGE      → 'merge'
] as const
```

## Interfaz de plugin {#plugin-interface}

```typescript
interface Plugin {
  /** Unique plugin name (e.g., '@kysera/soft-delete') */
  readonly name: string

  /** Plugin version (semantic versioning) */
  readonly version: string

  /** Plugins this depends on (must be loaded first) */
  readonly dependencies?: readonly string[]

  /** Higher priority = runs first (default: 0) */
  readonly priority?: number

  /** Incompatible plugins */
  readonly conflictsWith?: readonly string[]

  /**
   * Lifecycle: Called once when plugin is initialized
   * Use for setup, validation, or checking database schema
   */
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void

  /**
   * Query interception: Modify query builder before execution
   * Works in both Repository and DAL patterns
   * Applied to: selectFrom, insertInto, updateTable, deleteFrom, replaceInto, mergeInto
   */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /**
   * Repository extensions: Add methods to repositories
   * Repository pattern only (not available in DAL)
   */
  extendRepository?<T extends object>(repo: T): T

  /**
   * Lifecycle: Called when plugin is destroyed/cleaned up
   * Use for cleanup tasks (close connections, clear intervals, etc.)
   */
  onDestroy?(): Promise<void> | void
}

interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'

  /**
   * Base table name without schema qualifier or alias.
   * For selectFrom('public.users as u') this is 'users'.
   */
  readonly table: string

  /** Table alias when the reference was aliased ('users as u' → 'u') */
  readonly alias?: string

  /** Original table expression as written (e.g. 'public.users as u') */
  readonly tableExpression?: string

  /**
   * Current schema context (from withSchema(), or an explicit qualifier
   * in the table expression, which takes precedence).
   * undefined means default schema is being used.
   */
  readonly schema?: string

  /** Metadata shared across plugin chain */
  readonly metadata: Record<string, unknown>
}
```

:::note{title="Tablas con alias"}
Al añadir condiciones de columna en `interceptQuery`, califícalas con `context.alias ?? context.table` — una vez que una tabla tiene un alias, SQL expone únicamente el alias como nombre de correlación.
:::

## Orden de los plugins {#plugin-order}

El orden de los plugins se determina mediante el algoritmo `resolvePluginOrder`:

1. **Ordenación topológica**: Los plugins con dependencias DEBEN ejecutarse después de sus dependencias
2. **Prioridad**: Dentro del mismo nivel, una `priority` más alta se ejecuta primero (por defecto: 0)
3. **Desempate**: Alfabéticamente por nombre para garantizar estabilidad

```typescript
// Plugins are automatically sorted by priority (higher = runs first)
const orm = await createORM(db, [
  auditPlugin(),        // priority: 50  (AUDIT)
  softDeletePlugin(),   // priority: 500 (FILTER)
  rlsPlugin({ schema }),// priority: 1000 (SECURITY - runs first!)
  timestampsPlugin()    // priority: 100 (TRANSFORM)
])

// Actual execution order (highest priority first):
// 1. RLS        (1000) - Security: enforce access policies
// 2. Soft-delete (500) - Filter: exclude deleted records
// 3. Timestamps  (100) - Transform: inject timestamps
// 4. Audit        (50) - Audit: log final state of operations
```

:::tip{title="Pautas de prioridad"}

- **1100**: Plugins de contexto (enrutamiento de esquemas, alcance por solicitud) - se ejecutan antes que los de seguridad para que estos puedan leer el contexto resuelto; el `schemaPlugin` integrado de `@kysera/executor` se ejecuta aquí
- **1000**: Plugins de seguridad (RLS) - deben aplicar las políticas de acceso antes que nada
- **500**: Plugins de filtrado (soft-delete) - filtran registros después de la seguridad
- **100**: Plugins de transformación (timestamps) - modifican datos
- **50**: Plugins de auditoría - capturan el estado final después de todas las transformaciones
- **0**: Prioridad predeterminada
- **-100**: Plugins de depuración - registro, perfilado (se ejecutan al final)

Estos niveles se exportan como `PLUGIN_PRIORITIES` (`CONTEXT`, `SECURITY`, `FILTER`, `TRANSFORM`, `AUDIT`, `DEFAULT`, `DEBUG`) desde `@kysera/core`.
:::

## Validación de plugins {#plugin-validation}

El paquete **@kysera/executor** valida los plugins durante la inicialización para garantizar su corrección:

**Comprobaciones de validación:**

- ✅ Sin nombres de plugin duplicados
- ✅ Todas las dependencias están presentes
- ✅ Sin dependencias circulares (detectadas mediante DFS)
- ✅ Sin plugins en conflicto

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([pluginA, pluginB])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'DUPLICATE_NAME' | 'MISSING_DEPENDENCY' | 'CIRCULAR_DEPENDENCY' | 'CONFLICT' | 'INITIALIZATION_FAILED'
    console.log(error.details) // { pluginName, missingDependency?, conflictingPlugin?, cycle? }
  }
}
```

**La validación ocurre automáticamente:**

- Al llamar a `createORM(db, plugins)` (mediante `createExecutor`)
- Al llamar a `createExecutor(db, plugins)` directamente

Si el método `onInit()` de un plugin lanza una excepción durante la creación del ejecutor, el fallo se manifiesta como un `PluginValidationError` de tipo `'INITIALIZATION_FAILED'`.

## Creación de plugins personalizados {#creating-custom-plugins}

Consulta la [Guía de creación de plugins](/es/docs/plugins/authoring-guide) para obtener instrucciones detalladas sobre cómo crear tus propios plugins.

```typescript
const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  extendRepository(repo) {
    return {
      ...repo,
      async myCustomMethod() {
        // Custom logic
      }
    }
  }
})
```
