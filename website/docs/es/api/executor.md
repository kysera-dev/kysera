---
title: "@kysera/executor"
description: "Referencia de API de la capa de ejecución unificada"
slug: "/es/docs/api/executor"
locale: "es"
canonicalId: "api/executor"
canonicalSha256: "a1cab9060405e5dd"
---

# @kysera/executor {#kysera-executor}

Capa de ejecución unificada para Kysera: envoltorio de Kysely compatible con plugins que permite que los plugins funcionen sin problemas tanto con el patrón Repository como con el patrón DAL.

## Instalación {#installation}

```bash
npm install @kysera/executor kysely
```

## Descripción general {#overview}

**Dependencias:** Ninguna (peer: kysely >=0.29.0)

`@kysera/executor` proporciona un sistema de plugins unificado que funciona sin problemas tanto con el patrón Repository como con el patrón DAL. Envuelve las instancias de Kysely con capacidades de interceptación de plugins, manteniendo la seguridad de tipos completa y una sobrecarga nula cuando no hay plugins activos.

## Características principales {#key-features}

- **Sistema de plugins unificado** - Arquitectura única de plugins tanto para Repository como para DAL
- **Sobrecarga nula** - Sin penalización de rendimiento cuando no hay plugins interceptores registrados
- **Seguridad de tipos** - Soporte completo de TypeScript preservando los tipos de Kysely
- **Soporte para transacciones** - Los plugins se propagan automáticamente a través de las transacciones
- **Validación de plugins** - Detecta conflictos, dependencias faltantes y dependencias circulares
- **Multiplataforma** - Funciona con Node.js, Bun y Deno

## Inicio rápido {#quick-start}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// All queries now have soft-delete filter applied automatically
const users = await executor.selectFrom('users').selectAll().execute()
```

**Métodos interceptados:**

El ejecutor intercepta estos métodos de Kysely para aplicar plugins:

- `selectFrom(table)` - Consultas SELECT
- `insertInto(table)` - Consultas INSERT
- `updateTable(table)` - Consultas UPDATE
- `deleteFrom(table)` - Consultas DELETE
- `replaceInto(table)` - Consultas REPLACE de MySQL
- `mergeInto(table)` - Consultas MERGE de SQL (Kysely 0.28+)

**Formas de referencia de tabla:**

Cada forma de cadena que Kysely acepta se interpreta correctamente — los plugins siempre reciben el
nombre de tabla *base* para que las listas de permitidos sigan coincidiendo, además del alias para una
calificación correcta de columnas:

- `'users'` → `context.table = 'users'`
- `'users as u'` → `context.table = 'users'`, `context.alias = 'u'`
- `'auth.users as u'` → añade `context.schema = 'auth'`
- `['users as u', 'posts']` (cross join) → los plugins se ejecutan una vez por cada entrada
- Los argumentos de subconsulta / constructor dinámico pasan sin interceptación

Los plugins que añaden condiciones de columna deben calificarlas con `context.alias ?? context.table`
(una vez que una tabla tiene alias, SQL expone solo el alias como nombre de correlación).
La expresión sin procesar está disponible como `context.tableExpression`, y
`parseTableReference(expression)` se exporta para herramientas personalizadas.

**Instancias derivadas (cobertura de kysely 0.29):**

Las API de Kysely que devuelven instancias derivadas se vuelven a envolver, por lo que la
interceptación de plugins nunca se pierde silenciosamente:

- `withSchema()` — vuelta a envolver en un proxy con contexto de esquema (con caché LRU)
- `with()` / `withRecursive()` — los callbacks de CTE reciben un creador compatible con plugins;
  la forma de expresión directa de kysely 0.29 (`with(name, query)`) pasa directamente sin cambios
- `$pickTables()` / `$omitTables()` / `$extendTables()` / `withTables()` — vueltas a envolver en un proxy
- `withPlugin()` / `withoutPlugins()` conservan los interceptores de Kysera. `withoutPlugins()` elimina los plugins de Kysely, incluido el esquema establecido por `withSchema()`. Vuelve a aplicar ese ámbito antes de realizar una consulta específica de esquema.
- `transaction()` — superficie completa del constructor, incluidos `setIsolationLevel()` y
  `setAccessMode()`; el callback recibe una transacción compatible con plugins
- `startTransaction()` — las transacciones controladas son compatibles con plugins, incluidas las
  transacciones devueltas por los comandos `savepoint()` / `rollbackToSavepoint()` /
  `releaseSavepoint()`
- `connection()` — el callback recibe una instancia de conexión única compatible con plugins

Todos los demás métodos de Kysely pasan sin cambios (los getters nativos `#private`
como `db.schema`, `db.fn`, `db.dynamic` funcionan correctamente a través del proxy).

## Funciones principales {#core-functions}

### createExecutor {#createexecutor}

Crea un ejecutor compatible con plugins con inicialización asíncrona de plugins.

<!-- doc-snippet: skip -->
```typescript
async function createExecutor<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): Promise<KyseraExecutor<DB>>
```

**Parámetros:**

- `db` - Instancia de base de datos Kysely
- `plugins` - Array de plugins a aplicar (por defecto: `[]`)
- `config.enabled` - Habilita o deshabilita la interceptación de plugins en tiempo de ejecución (por defecto: `true`)

**Devuelve:** `KyseraExecutor<DB>` - Envoltorio de Kysely compatible con plugins

**Ejemplo:**

<!-- doc-snippet: skip -->
```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// With multiple plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// With config
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Use like normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

**Inicialización de plugins:**

Los plugins se procesan de la siguiente manera:

1. Se validan para detectar conflictos y dependencias
2. Se ordenan por prioridad y dependencias (ordenamiento topológico)
3. Se inicializan mediante el hook de ciclo de vida `onInit` (asíncrono)
4. Se almacenan en caché para una interceptación eficiente

**Rendimiento:**

- **Sin plugins / sin interceptores:** Devuelve un Proxy ligero que añade las propiedades marcadoras `__kysera*` y omite por completo la interceptación de consultas (sobrecarga casi nula). Las API de instancias derivadas (`transaction()`, `connection()`, `withSchema()`, `with()`) siguen devolviendo instancias vueltas a envolver para conservar los marcadores y los plugins
- **Con interceptores:** Utiliza un Proxy optimizado con caché de métodos

### destroyExecutor {#destroyexecutor}

Destruye un ejecutor y ejecuta los hooks de limpieza de todos los plugins.

<!-- doc-snippet: skip -->
```typescript
async function destroyExecutor<DB>(executor: KyseraExecutor<DB>): Promise<void>
```

**Parámetros:**

- `executor` - Instancia de KyseraExecutor a destruir

**Devuelve:** `Promise<void>` - Se resuelve cuando todos los hooks `onDestroy` de los plugins han finalizado

**Ejemplo:**

```typescript
import { createExecutor, destroyExecutor } from '@kysera/executor'

const executor = await createExecutor(db, [myPlugin()])

// Use executor...
const users = await executor.selectFrom('users').selectAll().execute()

// Clean up when done (e.g., during application shutdown)
await destroyExecutor(executor)
```

**Casos de uso:**

- Apagado de la aplicación: limpiar recursos de los plugins (conexiones, temporizadores, etc.)
- Pruebas: garantizar un estado limpio entre pruebas
- Recarga en caliente: destruir el ejecutor anterior antes de crear uno nuevo
- Gestión de recursos: liberar explícitamente los recursos de los plugins

**Comportamiento:**

- Llama al hook `onDestroy()` de cada plugin en orden inverso (las dependencias al final)
- Ignora los plugins sin hook `onDestroy`
- Los errores en los hooks `onDestroy` se recopilan — cada hook sigue ejecutándose y luego se lanza un único error agregado al final
- Llamarlo varias veces invocará los hooks `onDestroy` nuevamente; asegúrate de llamarlo solo una vez

### createExecutorSync {#createexecutorsync}

Versión síncrona de `createExecutor` que omite la inicialización asíncrona de plugins.

<!-- doc-snippet: skip -->
```typescript
function createExecutorSync<DB>(
  db: Kysely<DB>,
  plugins?: readonly Plugin[],
  config?: ExecutorConfig
): KyseraExecutor<DB>
```

**Parámetros:**

- `db` - Instancia de base de datos Kysely
- `plugins` - Array de plugins a aplicar (por defecto: `[]`)
- `config.enabled` - Habilita o deshabilita la interceptación de plugins (por defecto: `true`)

**Devuelve:** `KyseraExecutor<DB>` - Envoltorio de Kysely compatible con plugins

**Ejemplo:**

```typescript
import { createExecutorSync } from '@kysera/executor'

// Synchronous creation (no onInit hooks called)
const executor = createExecutorSync(db, [softDeletePlugin()])

// Use immediately
const users = await executor.selectFrom('users').selectAll().execute()
```

**Casos de uso:**

- Plugins sin hooks `onInit`
- Rutas de inicialización críticas en rendimiento
- Escenarios de pruebas donde no se necesita inicialización

**Limitaciones:**

- No llama a los hooks `plugin.onInit()`
- Los plugins que requieren inicialización asíncrona no funcionarán correctamente

### isKyseraExecutor {#iskyseraexecutor}

Guarda de tipo para comprobar si un valor es un `KyseraExecutor`.

<!-- doc-snippet: skip -->
```typescript
function isKyseraExecutor<DB>(value: Kysely<DB> | KyseraExecutor<DB>): value is KyseraExecutor<DB>
```

**Parámetros:**

- `value` - Instancia de Kysely o KyseraExecutor a comprobar

**Devuelve:** `true` si el valor es un KyseraExecutor, `false` en caso contrario

**Ejemplo:**

```typescript
import { isKyseraExecutor, createExecutor } from '@kysera/executor'

function processDb(db: Kysely<DB> | KyseraExecutor<DB>) {
  if (isKyseraExecutor(db)) {
    const plugins = db.__plugins
    console.log(`Using ${plugins.length} plugins`)
  } else {
    console.log('Plain Kysely instance')
  }
}

const executor = await createExecutor(db, [softDeletePlugin()])
processDb(executor) // "Using 1 plugins"
processDb(db) // "Plain Kysely instance"
```

### getPlugins {#getplugins}

Obtiene la lista de plugins de un KyseraExecutor.

<!-- doc-snippet: skip -->
```typescript
function getPlugins<DB>(executor: KyseraExecutor<DB>): readonly Plugin[]
```

**Parámetros:**

- `executor` - Instancia de KyseraExecutor

**Devuelve:** Array de plugins en orden de ejecución

**Ejemplo:**

```typescript
import { getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])

const plugins = getPlugins(executor)
console.log(plugins.map(p => p.name))
// ['@kysera/rls', '@kysera/soft-delete']
// (ordered by priority and dependencies)
```

### getRawDb {#getrawdb}

Obtiene la instancia raw de Kysely de un ejecutor, omitiendo los interceptores de plugins.

<!-- doc-snippet: skip -->
```typescript
function getRawDb<DB>(executor: Kysely<DB>): Kysely<DB>
```

**Parámetros:**

- `executor` - Instancia de Kysely o KyseraExecutor

**Devuelve:** Instancia raw de Kysely sin interceptación de plugins

**Ejemplo:**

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

- Consultas internas de plugins que no deben activar interceptores
- Evitar el doble filtrado (por ejemplo, el plugin de borrado lógico comprobando sus propios registros)
- Operaciones administrativas que necesitan acceso completo a la base de datos
- Consultas críticas en rendimiento donde debe evitarse la sobrecarga de plugins

**Seguridad:**

Úsalo con precaución: omitir los plugins puede exponer registros eliminados, infringir políticas de RLS, etc.
**Prefiere `withPluginMetadata` cuando solo necesites desactivar el comportamiento de UN plugin** — `getRawDb` deshabilita todos los plugins a la vez.

### withPluginMetadata {#withpluginmetadata}

Deriva un ejecutor cuyos contextos de plugin comienzan con los metadatos indicados:
la alternativa segura y con ámbito delimitado a `getRawDb`.

<!-- doc-snippet: skip -->
```typescript
function withPluginMetadata<DB>(
  executor: Kysely<DB>,
  metadata: Readonly<Record<string, unknown>>
): Kysely<DB>
```

**Parámetros:**

- `executor` - Instancia de Kysely o KyseraExecutor (se devuelve sin cambios cuando no es un KyseraExecutor)
- `metadata` - Metadatos base combinados en cada `QueryBuilderContext.metadata`

**Ejemplo:**

```typescript
import { withPluginMetadata } from '@kysera/executor'

const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])

// Soft-delete filter OFF, RLS still ENFORCED:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const rows = await withDeleted.selectFrom('users').selectAll().execute()
```

**Casos de uso:**

- Consultas internas de plugins que deben omitir únicamente el predicado propio de ese plugin
  (`findAllWithDeleted`/`restore`/`hardDelete` de borrado lógico usan exactamente esto)
- Pasar indicadores *de comportamiento* por llamada que un plugin lee desde `context.metadata`

:::danger{title="Contrato de seguridad para autores de plugins"}
Este canal es accesible para cualquier llamador que tenga el ejecutor, **sin ningún
contexto de autenticación**. Los plugins pueden respetar exclusiones de comportamiento aquí
(visibilidad de filas eliminadas lógicamente, nivel de detalle), pero **nunca** deben respetar
omisiones de seguridad. `@kysera/rls` ignora deliberadamente este canal por completo:
sus únicas omisiones están vinculadas al contexto y son auditables (`ctx.auth.isSystem`,
`bypassRoles`, `repo.withoutRLS()`).
:::

### wrapTransaction {#wraptransaction}

Envuelve una transacción con los plugins de un ejecutor.

<!-- doc-snippet: skip -->
```typescript
function wrapTransaction<DB>(
  trx: Transaction<DB>,
  plugins: readonly Plugin[]
): KyseraTransaction<DB>
```

**Parámetros:**

- `trx` - Instancia de transacción de Kysely
- `plugins` - Array de plugins a aplicar

**Devuelve:** `KyseraTransaction<DB>` - Transacción compatible con plugins

**Ejemplo:**

```typescript
import { wrapTransaction, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

await db.transaction().execute(async trx => {
  // Wrap transaction with same plugins as executor
  const wrappedTrx = wrapTransaction(trx, getPlugins(executor))

  // Plugins applied within transaction
  const users = await wrappedTrx.selectFrom('users').selectAll().execute()
})
```

**Nota:** Por lo general no es necesario: `executor.transaction()` envuelve automáticamente las transacciones.

### applyPlugins {#applyplugins}

Aplica manualmente plugins a un constructor de consultas.

<!-- doc-snippet: skip -->
```typescript
function applyPlugins<QB>(qb: QB, plugins: readonly Plugin[], context: QueryBuilderContext): QB
```

**Parámetros:**

- `qb` - Instancia del constructor de consultas
- `plugins` - Array de plugins a aplicar
- `context` - Contexto de la consulta (operación, tabla, metadatos)

**Devuelve:** Constructor de consultas modificado

**Ejemplo:**

```typescript
import { applyPlugins, getPlugins } from '@kysera/executor'

const executor = await createExecutor(db, [softDeletePlugin()])

// Manual plugin application for complex queries
let query = db.selectFrom('users').selectAll()

query = applyPlugins(query, getPlugins(executor), {
  operation: 'select',
  table: 'users',
  metadata: {}
})

const users = await query.execute()
```

**Casos de uso:**

- Construcción dinámica de consultas donde la interceptación automática no funciona
- Patrones personalizados de constructor de consultas
- Pruebas del comportamiento de plugins de forma aislada

### validatePlugins {#validateplugins}

Valida los plugins para detectar conflictos, dependencias y dependencias circulares.

<!-- doc-snippet: skip -->
```typescript
function validatePlugins(plugins: readonly Plugin[]): void
```

**Parámetros:**

- `plugins` - Array de plugins a validar

**Lanza:** `PluginValidationError` si la validación falla

**Ejemplo:**

```typescript standalone
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins([
    { name: 'plugin-a', version: '1.0.0', dependencies: ['plugin-b'] },
    { name: 'plugin-b', version: '1.0.0', dependencies: ['plugin-a'] }
  ])
} catch (error) {
  if (error instanceof PluginValidationError) {
    console.log(error.type) // 'CIRCULAR_DEPENDENCY'
    console.log(error.details) // { pluginName: 'plugin-a', cycle: [...] }
  }
}
```

**Comprobaciones de validación:**

1. **Nombres duplicados** - Cada plugin debe tener un nombre único
2. **Dependencias faltantes** - Todas las dependencias deben estar registradas
3. **Conflictos** - Los plugins en conflicto no pueden cargarse juntos
4. **Dependencias circulares** - El grafo de dependencias debe ser acíclico

**Tipos de error:**

```typescript
type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED'
```

### resolvePluginOrder {#resolvepluginorder}

Resuelve el orden de ejecución de plugins usando ordenamiento topológico con prioridad.

<!-- doc-snippet: skip -->
```typescript
function resolvePluginOrder(plugins: readonly Plugin[]): Plugin[]
```

**Parámetros:**

- `plugins` - Array de plugins a ordenar

**Devuelve:** Array ordenado de plugins en orden de ejecución

**Ejemplo:**

```typescript standalone
import { resolvePluginOrder } from '@kysera/executor'

const sorted = resolvePluginOrder([
  { name: 'audit', version: '1.0.0', priority: 0 },
  { name: 'rls', version: '1.0.0', priority: 1000 },
  { name: 'soft-delete', version: '1.0.0', priority: 0 }
])

console.log(sorted.map(p => p.name))
// ['rls', 'audit', 'soft-delete']
// (rls first due to priority 1000 (SECURITY), then alphabetical)
```

**Algoritmo de ordenamiento:**

1. **Ordenamiento topológico** - Los plugins con dependencias se ejecutan después de sus dependencias
2. **Prioridad** - Dentro del mismo nivel, se ejecuta primero la prioridad más alta (por defecto: 0)
3. **Desempate** - Alfabético por nombre para mayor estabilidad

**Pautas de prioridad:**

- **1100**: Plugins de esquema/contexto - establecen el contexto antes de que se ejecute cualquier otra cosa
- **1000**: Plugins de seguridad (RLS) - deben filtrar antes de que otros plugins vean los datos
- **500**: Plugins de filtrado (soft-delete) - visibilidad de filas
- **100**: Plugins de transformación (timestamps) - modifican valores
- **50**: Plugins de auditoría - capturan el estado final
- **0**: Plugins estándar (por defecto)

### parseTableReference {#parsetablereference}

Analiza una cadena de expresión de tabla exactamente como lo hace Kysely. Resulta útil para
plugins y herramientas personalizadas que necesitan resolver nombres de tabla base a partir de expresiones.

<!-- doc-snippet: skip -->
```typescript
function parseTableReference(expression: string): ParsedTableReference

interface ParsedTableReference {
  /** Base table name without schema qualifier or alias */
  readonly table: string
  /** Schema qualifier when present ('public.users' → 'public') */
  readonly schema?: string
  /** Alias when present ('users as u' → 'u') */
  readonly alias?: string
}
```

**Ejemplos:**

```typescript
import { parseTableReference } from '@kysera/executor'

parseTableReference('users')           // { table: 'users' }
parseTableReference('users as u')      // { table: 'users', alias: 'u' }
parseTableReference('auth.users')      // { table: 'users', schema: 'auth' }
parseTableReference('auth.users as u') // { table: 'users', schema: 'auth', alias: 'u' }
```

Siguiendo la propia gramática de Kysely (`parseAliasedTable`), el separador de alias es
la cadena literal en **minúsculas** `' as '` — `'users AS u'` no se divide — y
el separador de esquema es `.`.
## Tipos {#types}

### Plugin {#plugin}

Interfaz de plugin para ampliar la funcionalidad de Kysera.

```typescript
interface Plugin {
  /** Unique plugin name */
  readonly name: string
  /** Plugin version */
  readonly version: string
  /** Plugin dependencies (must be loaded first) */
  readonly dependencies?: readonly string[]
  /** Higher priority = runs first (default: 0) */
  readonly priority?: number
  /** Plugins that conflict with this one */
  readonly conflictsWith?: readonly string[]

  /** Lifecycle: Called once when plugin is initialized */
  onInit?<DB>(db: Kysely<DB>): Promise<void> | void

  /** Lifecycle: Called when plugin is destroyed (cleanup) */
  onDestroy?(): Promise<void> | void

  /** Query interception: Modify query builder before execution */
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  /** Repository extensions: Add methods to repositories (Repository pattern only) */
  extendRepository?<T extends object>(repo: T): T
}
```

**Envoltura de errores en interceptQuery:**

Si el método `interceptQuery` de un plugin lanza un error, el ejecutor lo envuelve en un `Error` genérico con información de contexto; el error original se conserva como `error.cause`:

```
Plugin "my-plugin" threw during interceptQuery for select on "users": <original error message>
```

Esto aplica tanto a la intercepción automática (a través del proxy) como a las llamadas manuales a `applyPlugins()`. Debido a esta envoltura, las comprobaciones con `instanceof` frente a la propia clase de error del plugin deben hacerse sobre `error.cause`, no sobre el error capturado directamente. (Los errores lanzados desde `onInit` se envuelven de forma distinta: en un `PluginValidationError` de tipo `INITIALIZATION_FAILED`.)

**Hooks de plugin:**

| Hook               | Cuándo se llama                                          | Caso de uso                              |
| ------------------ | -------------------------------------------------------- | ---------------------------------------- |
| `onInit`           | Una vez durante `createExecutor`                         | Configuración, validación, comprobaciones de esquema |
| `onDestroy`        | Durante la limpieza (manual o al apagar)                 | Cerrar conexiones, liberar recursos      |
| `interceptQuery`   | Antes de la ejecución de la consulta                     | Añadir cláusulas WHERE, modificar consultas |
| `extendRepository` | Creación del repositorio (solo patrón Repository)        | Añadir métodos personalizados            |

**Ejemplo:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const loggingPlugin: Plugin = {
  name: '@myapp/logging',
  version: '1.0.0',
  priority: -10, // Run after other plugins

  onInit: async db => {
    console.log('Plugin initialized')
  },

  interceptQuery: (qb, context) => {
    console.log(`Query: ${context.operation} on ${context.table}`)
    return qb
  }
}
```

### QueryBuilderContext {#querybuildercontext}

Contexto pasado a los hooks `interceptQuery`.

```typescript
interface QueryBuilderContext {
  /** Type of operation */
  readonly operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  /** Base table name (alias and schema stripped) */
  readonly table: string
  /** Table alias, if the reference used one ('users as u' → 'u') */
  readonly alias?: string
  /** Original table expression as written ('auth.users as u') */
  readonly tableExpression?: string
  /** Current schema context (if withSchema was called) */
  readonly schema?: string
  /** Additional metadata (shared across plugin chain) */
  readonly metadata: Record<string, unknown>
}
```

**Contexto de esquema:**

Cuando se utiliza `executor.withSchema()`, la propiedad `schema` contiene el nombre del esquema actual. Esto permite que los plugins ajusten su comportamiento según el contexto del esquema:

```typescript standalone
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Plugin } from '@kysera/executor'

function schemaVisibility(): Plugin {
  const plugin = softDeletePlugin()
  const filter = plugin.interceptQuery
  if (!filter) throw new Error('Missing soft-delete interceptor')
  return {
    ...plugin,
    interceptQuery(qb, context) {
      if (context.schema === 'system') return qb
      return filter(qb, context)
    }
  }
}
```

**Ejemplo:**

```typescript standalone
import type { Plugin } from '@kysera/executor'

const operations: Plugin = {
  name: '@example/operations',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.operation === 'select') {
      context.metadata['visibleSource'] = context.alias ?? context.table
    } else {
      context.metadata['processed_by_my_plugin'] = true
    }
    return qb
  }
}
```

**Uso de metadatos:**

El objeto `metadata` cumple dos propósitos: los plugins pueden escribir valores que otros plugins de la cadena leen, y el código de la aplicación puede inicializarlo mediante `withPluginMetadata(executor, {...})` para desactivar el comportamiento de un plugin específico (por ejemplo, `{ includeDeleted: true }` para borrado lógico).

:::note{title="Contrato de seguridad"}
El canal de metadatos es accesible para cualquier invocador que tenga el ejecutor, sin
ningún contexto de autenticación. Los plugins pueden respetar exclusiones voluntarias *de comportamiento* desde él
(visibilidad de filas, nivel de detalle, ...), pero NO deben respetar omisiones de seguridad:
`@kysera/rls` ignora deliberadamente este canal por completo.
:::

Los plugins pueden usar `context.metadata` para comunicarse:

```typescript standalone
import type { Plugin } from '@kysera/executor'

// Tag internal reads so the next plugin can avoid duplicate logging.
const pluginA: Plugin = {
  name: 'plugin-a',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (context.table === 'audit_logs') context.metadata['skip_logging'] = true
    return qb
  }
}

const pluginB: Plugin = {
  name: 'plugin-b',
  version: '1.0.0',
  dependencies: ['plugin-a'],
  interceptQuery(qb, context) {
    if (!context.metadata['skip_logging']) console.log(context.operation, context.table)
    return qb
  }
}
```

### KyseraExecutor {#kyseraexecutor-1}

Tipo envoltorio de Kysely compatible con plugins.

```typescript
type KyseraExecutor<DB> = Kysely<DB> & KyseraExecutorMarker<DB>

interface KyseraExecutorMarker<DB = unknown> {
  readonly __kysera: true
  readonly __plugins: readonly Plugin[]
  readonly __rawDb: Kysely<DB>
  readonly __schema?: string
}
```

**Propiedades:**

- `__kysera` - Marcador de tipo (siempre `true`)
- `__plugins` - Plugins registrados en orden de ejecución
- `__rawDb` - Instancia sin procesar de Kysely que omite los interceptores
- `__schema` - Contexto de esquema actual (cuando se utiliza `withSchema()`)

**Ejemplo:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// Access marker properties
console.log(executor.__kysera) // true
console.log(executor.__plugins.length) // 1
console.log(executor.__rawDb === db) // true

// Use as normal Kysely instance
const users = await executor.selectFrom('users').selectAll().execute()
```

### KyseraTransaction {#kyseratransaction}

Tipo envoltorio de Transaction compatible con plugins.

```typescript
type KyseraTransaction<DB> = Transaction<DB> & KyseraExecutorMarker<DB>
```

Las transacciones creadas desde `KyseraExecutor` heredan automáticamente los plugins:

```typescript standalone
import { createExecutor, isKyseraExecutor, getPlugins } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function readActiveUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    // Kysely types the callback parameter as Transaction. Narrow it before inspecting plugins.
    if (!isKyseraExecutor<Database>(trx)) throw new Error('Missing transaction plugins')
    const plugins = getPlugins<Database>(trx).map(plugin => plugin.name)
    const users = await trx.selectFrom('users').selectAll().execute()
    return { plugins, users }
  })
}
```

### ExecutorConfig {#executorconfig}

Configuración para la creación del ejecutor.

```typescript
interface ExecutorConfig {
  /** Enable/disable plugin interception at runtime */
  readonly enabled?: boolean
}
```

**Ejemplo:**

<!-- doc-snippet: skip -->
```typescript
// Disable plugins in development
const executor = await createExecutor(db, plugins, {
  enabled: process.env.NODE_ENV === 'production'
})

// Conditionally enable plugins
const executor = await createExecutor(db, plugins, {
  enabled: featureFlags.pluginsEnabled
})
```

### PluginValidationError {#pluginvalidationerror}

Error lanzado cuando falla la validación de plugins.

<!-- doc-snippet: skip -->
```typescript
class PluginValidationError extends Error {
  constructor(
    message: string,
    public readonly type: PluginValidationErrorType,
    public readonly details: PluginValidationDetails
  );
}

type PluginValidationErrorType =
  | 'DUPLICATE_NAME'
  | 'MISSING_DEPENDENCY'
  | 'CONFLICT'
  | 'CIRCULAR_DEPENDENCY'
  | 'INITIALIZATION_FAILED';

interface PluginValidationDetails {
  readonly pluginName: string;
  readonly missingDependency?: string;
  readonly conflictingPlugin?: string;
  readonly cycle?: readonly string[];
}
```

**Ejemplo:**

```typescript
import { validatePlugins, PluginValidationError } from '@kysera/executor'

try {
  validatePlugins(plugins)
} catch (error) {
  if (error instanceof PluginValidationError) {
    switch (error.type) {
      case 'DUPLICATE_NAME':
        console.error(`Duplicate plugin: ${error.details.pluginName}`)
        break
      case 'MISSING_DEPENDENCY':
        console.error(
          `Plugin "${error.details.pluginName}" requires "${error.details.missingDependency}"`
        )
        break
      case 'CONFLICT':
        console.error(
          `Plugin "${error.details.pluginName}" conflicts with "${error.details.conflictingPlugin}"`
        )
        break
      case 'CIRCULAR_DEPENDENCY':
        console.error(`Circular dependency: ${error.details.cycle?.join(' -> ')}`)
        break
    }
  }
}
```

### BaseRepositoryLike {#baserepositorylike}

Interfaz base para objetos similares a repositorios que pueden ser extendidos por plugins.

```typescript
interface BaseRepositoryLike<DB = unknown> {
  /** The name of the database table this repository manages */
  readonly tableName: string
  /** The Kysely executor (database or transaction) */
  readonly executor: Kysely<DB>
  /** Find a record by its primary key */
  findById?: (id: unknown) => Promise<unknown>
  /** Find all records in the table */
  findAll?: () => Promise<unknown[]>
  /** Create a new record */
  create?: (data: unknown) => Promise<unknown>
  /** Update an existing record by primary key */
  update?: (id: unknown, data: unknown) => Promise<unknown>
  /** Delete a record by primary key (returns deleted record or boolean) */
  delete?: (id: unknown) => Promise<unknown>
}
```

Esta interfaz representa el contrato mínimo que debe cumplir un objeto similar a un repositorio para poder ser extendido por plugins. Está diseñada para funcionar tanto con el patrón `@kysera/repository` como con implementaciones de repositorio personalizadas.

### isRepositoryLike {#isrepositorylike}

Guarda de tipo para comprobar si un objeto es similar a un repositorio.

<!-- doc-snippet: skip -->
```typescript
function isRepositoryLike<DB = unknown>(obj: unknown): obj is BaseRepositoryLike<DB>
```

**Parámetros:**

- `obj` - El objeto a comprobar

**Devuelve:** `true` si el objeto es similar a un repositorio, `false` en caso contrario

**Ejemplo:**

<!-- doc-snippet: skip -->
```typescript
import { isRepositoryLike } from '@kysera/executor'

// In a plugin's extendRepository method:
extendRepository<T extends object>(repo: T): T {
  if (!isRepositoryLike(repo)) {
    return repo // Not a repository, skip extension
  }

  // Now we can safely access repo.tableName and repo.executor
  const { tableName, executor } = repo
  // ... extend the repository
}
```

## Métodos interceptados {#intercepted-methods}

El ejecutor intercepta estos métodos de Kysely para aplicar plugins:

```typescript
const INTERCEPTED_METHODS = [
  'selectFrom',
  'insertInto',
  'updateTable',
  'deleteFrom',
  'replaceInto', // MySQL REPLACE
  'mergeInto'    // SQL MERGE (Kysely 0.28+)
] as const

type InterceptedMethod = (typeof INTERCEPTED_METHODS)[number]
```

El mapeo de método a operación se gestiona internamente:

| Método           | Operación   |
| ---------------- | ----------- |
| `selectFrom`     | `'select'`  |
| `insertInto`     | `'insert'`  |
| `updateTable`    | `'update'`  |
| `deleteFrom`     | `'delete'`  |
| `replaceInto`    | `'replace'` |
| `mergeInto`      | `'merge'`   |

**Intercepción de métodos:**

| Método de Kysely        | Tipo de operación | Plugins aplicados |
| ----------------------- | ----------------- | ----------------- |
| `selectFrom(table)`     | `'select'`        | ✅ Sí             |
| `insertInto(table)`     | `'insert'`        | ✅ Sí             |
| `updateTable(table)`    | `'update'`        | ✅ Sí             |
| `deleteFrom(table)`     | `'delete'`        | ✅ Sí             |
| `replaceInto(table)`    | `'replace'`       | ✅ Sí             |
| `mergeInto(table)`      | `'merge'`         | ✅ Sí             |
| Métodos no listados arriba | N/A            | ❌ Pasan sin cambios (enlazados al objetivo) |

**Qué significa esto:**

- Solo los métodos que inician una tabla activan la intercepción de plugins
- Los métodos del constructor (`.where()`, `.select()`, `.join()`, etc.) pasan sin cambios
- Los métodos de ejecución (`.execute()`, `.executeTakeFirst()`) pasan sin cambios
- Los métodos de esquema (`.schema`, `.introspection`) pasan sin cambios
- Los métodos de instancias derivadas (`withSchema()`, `transaction()`, `with()`, ...) se vuelven a envolver para que la intercepción nunca se pierda silenciosamente — consulta la lista de instancias derivadas en [Inicio rápido](#quick-start)

**Ejemplo:**

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin intercepted (selectFrom triggers interception)
const users = await executor.selectFrom('users').selectAll().execute()
// WHERE deleted_at IS NULL is added

// ✅ Plugin intercepted inside CTE (.with() is intercepted)
const result = await executor
  .with('active_users', qb => qb.selectFrom('users').selectAll())
  .selectFrom('active_users')
  .selectAll()
  .execute()
// soft-delete filter applied inside CTE definition
```

## Limitaciones {#limitations}

Aunque el ejecutor ofrece potentes capacidades de plugins, hay algunas limitaciones que debes tener en cuenta:

### 1. Cadenas de plantilla SQL {#1-sql-template-strings-sql}

Las cadenas de plantilla SQL sin procesar omiten por completo la intercepción de plugins:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql } from 'kysely'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ NO plugin filtering - raw SQL bypasses interception
const { rows: rawUsers } = await sql<User>`SELECT * FROM users`.execute(executor)
// Returns ALL users including deleted ones

// ✅ Use query builder instead
const users = await executor.selectFrom('users').selectAll().execute()
// Soft-delete filter applied correctly
```

**Solución alternativa:** Utiliza los métodos del constructor de consultas de Kysely en lugar de SQL sin procesar cuando necesites plugins.

### 2. CTEs (Expresiones de tabla comunes) {#2-ctes-common-table-expressions}

Las CTE que usan `.with()` y `.withRecursive()` **sí** se interceptan. El ejecutor envuelve el callback para que las consultas dentro de la definición de la CTE pasen por el proxy de plugins, y el resultado de `.with()` también queda envuelto:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ✅ Plugin filtering applied inside CTE
const result = await executor
  .with('active_users', qb =>
    qb.selectFrom('users').selectAll() // soft-delete filter applied here
  )
  .selectFrom('active_users')
  .selectAll()
  .execute()

// ✅ Recursive CTEs also intercepted
const visible = await executor
  .withRecursive('visible_posts', qb => qb.selectFrom('posts').selectAll())
  .selectFrom('visible_posts')
  .selectAll()
  .execute()
```

### 3. Construcción dinámica de consultas {#3-dynamic-query-building}

Las consultas construidas fuera del contexto del ejecutor no reciben intercepción de plugins:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ❌ Building query before passing to executor
const baseQuery = db.selectFrom('users').selectAll()
const unfiltered = await baseQuery.execute() // No Kysera interceptors

// ✅ Build query through executor
const users = await executor.selectFrom('users').selectAll().execute()
```

**Solución alternativa:** Inicia siempre las consultas desde el ejecutor, no desde la instancia sin procesar de la base de datos.

### 4. Subconsultas {#4-subqueries}

Las subconsultas creadas con `.selectFrom()` dentro de expresiones no activan la intercepción:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
const executor = await createExecutor(db, [softDeletePlugin()])

// ⚠️ Outer query gets filtering, subquery doesn't
const posts = await executor
  .selectFrom('posts')
  .select([
    'posts.id',
    'posts.title',
    eb =>
      eb
        .selectFrom('users') // Subquery - no soft-delete filter!
        .select('name')
        .whereRef('users.id', '=', 'posts.user_id')
        .as('author_name')
  ])
  .execute()

// Filter the joined table explicitly.
const visiblePosts = await executor
  .selectFrom('posts')
  .innerJoin('users', 'users.id', 'posts.user_id')
  .where('users.deleted_at', 'is', null) // Manual filter for join
  .select(['posts.id', 'posts.title', 'users.name as author_name'])
  .execute()
```

**Solución alternativa:** Usa joins en lugar de subconsultas, o aplica manualmente los filtros del plugin.

### 5. Introspección de esquemas {#5-schema-introspection}

Los métodos de introspección de esquemas de Kysely omiten los plugins:

```typescript
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

// ❌ NO RLS filtering on introspection
const tables = await executor.introspection.getTables()
// Returns all tables regardless of RLS context
```

**Nota:** Este es el comportamiento esperado: la introspección es solo metadatos y no debe filtrarse.

## Patrones de uso {#usage-patterns}

### Con el patrón Repository {#with-repository-pattern}

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const orm = await createORM<Database>(executor, [])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  return users.softDelete(userId)
}
```

### Con el patrón DAL {#with-dal-pattern}

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Create DAL queries
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Plugins applied automatically
const users = await getUsers(executor)

// Plugins work in transactions
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  return user
})
```

### Propagación de transacciones {#transaction-propagation}

Los plugins se propagan automáticamente a través de las transacciones:

```typescript
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

await executor.transaction().execute(async trx => {
  // trx inherits all plugins from executor
  const users = await trx.selectFrom('users').selectAll().execute()
  // ✅ Soft-delete filter applied
  // ✅ RLS filter applied

  await trx.insertInto('posts').values({ title: 'Post', user_id: 1 }).execute()
  // ✅ RLS context applied
})
```

### Omitir plugins {#bypassing-plugins}

Usa `getRawDb` para omitir los interceptores de plugins:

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

### Ejemplo de plugin personalizado {#custom-plugin-example}

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor, type Plugin } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database { users: { id: number; tenant_id: string } }

// Delegate the security boundary to the policy engine.
// Do not attach an unrestricted getRawDb() method to a tenant-facing repository.
const tenantPlugin = (): Plugin => {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  return rlsPlugin({ schema })
}

async function userReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [tenantPlugin()])
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, () =>
      executor.selectFrom('users').selectAll().execute()
    )
}
```

## Arquitectura {#architecture}

### Cómo funciona {#how-it-works}

El ejecutor utiliza distintas estrategias según la configuración de plugins:

**1. Ruta solo con marcadores** (sin plugins, o ningún plugin tiene `interceptQuery`):

<!-- doc-snippet: skip -->
```typescript
// Returns a lightweight Proxy that answers the marker properties
// (__kysera, __plugins = the plugins you passed, __rawDb) and skips
// query interception entirely — near-zero overhead
return createProxy(db, sortedPlugins, /* interceptors: */ [])
```

La instancia nunca se muta con `Object.assign`: Kysely depende de
campos `#private`, y mutar la instancia del invocador filtraría los marcadores
en ella. `__plugins` siempre refleja los plugins que pasaste (aún pueden
proporcionar `extendRepository` o hooks de ciclo de vida incluso sin interceptores).

Incluso en esta ruta, no todo se reenvía sin procesar: las API de instancias derivadas
(`transaction()`, `connection()`, `withSchema()`, `with()`, ...) siguen devolviendo
instancias reenvueltas para que los marcadores y los plugins sobrevivan a la derivación. Los métodos
de consulta simples se enlazan a la instancia subyacente de Kysely y pasan directamente.

**2. Ruta con Proxy** (con interceptores):

<!-- doc-snippet: skip -->
```typescript
// Creates Proxy to intercept method calls
return new Proxy(db, {
  get(target, prop) {
    if (prop === 'selectFrom') {
      return table => {
        let qb = target.selectFrom(table)
        const context = { operation: 'select', table, metadata: {} }
        for (const plugin of interceptors) {
          qb = plugin.interceptQuery(qb, context)
        }
        return qb
      }
    }
    // ... similar for insertInto, updateTable, deleteFrom
  }
})
```

### Métodos interceptados {#intercepted-methods-1}

Estos métodos activan la intercepción de plugins:

| Método               | Operación   | Contexto                           |
| -------------------- | ----------- | ---------------------------------- |
| `selectFrom(table)`  | `'select'`  | Constructor de consultas para SELECT  |
| `insertInto(table)`  | `'insert'`  | Constructor de consultas para INSERT  |
| `updateTable(table)` | `'update'`  | Constructor de consultas para UPDATE  |
| `deleteFrom(table)`  | `'delete'`  | Constructor de consultas para DELETE  |
| `replaceInto(table)` | `'replace'` | Constructor de consultas para REPLACE |
| `mergeInto(table)`   | `'merge'`   | Constructor de consultas para MERGE   |

Los métodos no listados arriba pasan sin intercepción (enlazados al objetivo); los métodos de instancias derivadas (`withSchema()`, `transaction()`, `with()`, ...) devuelven instancias reenvueltas para que los plugins nunca se pierdan silenciosamente.

:::note{title="Intercepción dentro de expresiones de tabla comunes"}
En `with()` y `withRecursive()`, el callback recibe un creador de consultas compatible con plugins. Una lectura de tabla física como `qb.selectFrom('users')` dentro de ese callback ejecuta los interceptores de consultas. Una lectura posterior sin calificar del nombre de la CTE los omite, por lo que el ejecutor nunca añade un filtro adicional al resultado de la CTE.

Una tabla física calificada con esquema o un destino de escritura sigue recibiendo intercepción incluso si una CTE tiene el mismo nombre. Una expresión preconstruida pasada directamente a `with()` conserva las reglas del constructor que la creó. Constrúyela a través del ejecutor para aplicar los filtros de Kysera.
:::

### Ciclo de vida de los plugins {#plugin-lifecycle}

1. **Validación** - `validatePlugins()` comprueba conflictos, dependencias y dependencias circulares
2. **Ordenamiento** - `resolvePluginOrder()` realiza un ordenamiento topológico con prioridad
3. **Inicialización** - Se llama a `onInit()` de cada plugin en orden (asíncrono)
4. **Filtrado** - Solo los plugins con `interceptQuery` se almacenan en caché como interceptores
5. **Ejecución** - Los interceptores se aplican en cada llamada a un método interceptado

### Manejo de transacciones {#transaction-handling}

Las transacciones heredan los plugins automáticamente:

```typescript
executor.transaction().execute(async trx => {
  // trx is wrapped with same plugins as executor
  // Uses createProxy() with same interceptor array
})
```

También se admite la envoltura manual mediante `wrapTransaction(trx, plugins)`.

Ten en cuenta que los constructores de transacciones y conexiones envueltos son estructuralmente
compatibles con los constructores de Kysely, pero **no** son `instanceof` de ellos; cuando una
biblioteca insiste en las clases nativas, `__rawDb` es la vía de escape. Sus
tipos se exportan como `WrappedTransactionBuilder<DB>` (desde
`executor.transaction()`, con `setAccessMode` / `setIsolationLevel` /
`execute`) y `WrappedControlledTransactionBuilder<DB>` (desde
`executor.startTransaction()`) para usarlos en tus propias firmas.

## Rendimiento {#performance}

### Rutas rápidas sin sobrecarga {#zero-overhead-fast-paths}

El ejecutor utiliza múltiples estrategias de optimización:

1. **Sin plugins / sin interceptores:** Devuelve un Proxy solo con marcadores (sobrecarga casi nula)
2. **Con interceptores:** Utiliza un Proxy optimizado con:
   - Almacenamiento en caché de métodos (evita llamadas repetidas a `.bind()`)
   - Búsquedas basadas en Set (O(1) en lugar de O(n))
   - Métodos interceptados en caché
   - Envoltorio de transacciones en caché

### Benchmarks {#benchmarks}

<!-- doc-snippet: skip -->
```typescript
// Plain Kysely
const db = new Kysely({ ... });
const users = await db.selectFrom('users').selectAll().execute();
// Baseline: 1.0x

// Executor with no plugins
const executor = await createExecutor(db, []);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (negligible overhead)

// Executor with non-interceptor plugins
const executor = await createExecutor(db, [auditPlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.0x (no interception, minimal overhead)

// Executor with interceptor plugins
const executor = await createExecutor(db, [softDeletePlugin()]);
const users = await executor.selectFrom('users').selectAll().execute();
// ~1.1x (Proxy overhead + plugin execution)
```
## Plugin de esquema {#schema-plugin}

El paquete executor incluye un Plugin de esquema integrado para la gestión unificada de esquemas en todas las consultas.

### schemaPlugin {#schemaplugin}

Crea un plugin de gestión de esquemas con capacidades de validación y resolución.

<!-- doc-snippet: skip -->
```typescript
import { schemaPlugin, getResolvedSchema } from '@kysera/executor'

function schemaPlugin(options?: SchemaPluginOptions): Plugin
```

### SchemaPluginOptions {#schemapluginoptions}

```typescript
interface SchemaPluginOptions {
  /** Default schema for all queries. Default: 'public' */
  defaultSchema?: string
  /** Dynamic schema resolver called per-query */
  resolveSchema?: (context: QueryBuilderContext) => string | undefined
  /** Async function to validate schema exists during onInit() */
  validateSchema?: (schema: string) => boolean | Promise<boolean>
  /** Whitelist of permitted schemas */
  allowedSchemas?: string[]
  /** If true, throws error for invalid schema; if false, falls back to default. Default: true */
  strictValidation?: boolean
}
```

### Ejemplos de uso {#usage-examples}

**Uso básico con esquema predeterminado:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({ defaultSchema: 'public' })
])

// Queries run unchanged; 'public' is recorded as the resolved schema
// in query metadata for other plugins to read via getResolvedSchema()
const users = await executor.selectFrom('users').selectAll().execute()
```

:::info{title="Solo validación y metadatos — no reescritura de consultas"}
`schemaPlugin` **no** reescribe las consultas hacia otro esquema. Su `interceptQuery` solo valida el esquema (frente a `allowedSchemas`) y registra el esquema resuelto en `context.metadata.__resolvedSchema` para los plugins posteriores. Para enrutar realmente las consultas a un esquema, usa `executor.withSchema('...')` — como en el ejemplo multi-tenant a continuación.
:::

**Con lista blanca de esquemas permitidos:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'auth', 'admin'],
    strictValidation: true // throws on invalid schema
  })
])

// Works - schema is in whitelist
const users = await executor.withSchema('auth').selectFrom('users').selectAll().execute()

// Throws SchemaValidationError - 'private' not in whitelist
const data = await executor.withSchema('private').selectFrom('data').selectAll().execute()
```

**Multi-tenant con lista blanca de esquemas:**

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    allowedSchemas: ['public', 'tenant_a', 'tenant_b', 'tenant_c'],
    strictValidation: true // throws SchemaValidationError for unknown schemas
  })
])

// Per-request: use withSchema() to set tenant context
app.use((req, res, next) => {
  const tenantSchema = `tenant_${req.tenantId}`
  req.db = executor.withSchema(tenantSchema)
  next()
})

// In route handlers - automatically uses tenant schema
app.get('/users', async (req, res) => {
  const users = await req.db.selectFrom('users').selectAll().execute()
  res.json(users)
})
```

**Resolución dinámica de esquemas (metadatos por consulta):**

Usa `resolveSchema` para calcular el *esquema resuelto* por consulta — para su validación y para que lo consuman los plugins posteriores. No cambia el esquema contra el cual se ejecuta el SQL:

```typescript
const executor = await createExecutor(db, [
  schemaPlugin({
    defaultSchema: 'public',
    resolveSchema: (context) => {
      // Classify tables into logical schemas
      if (context.table.startsWith('auth_')) return 'auth'
      if (context.table.startsWith('admin_')) return 'admin'
      // Use schema from withSchema() if set, otherwise default
      return context.schema
    }
  })
])

// metadata.__resolvedSchema = 'auth' (query SQL unchanged)
await executor.selectFrom('auth_users').selectAll().execute()

// metadata.__resolvedSchema = 'admin' (query SQL unchanged)
await executor.selectFrom('admin_settings').selectAll().execute()

// metadata.__resolvedSchema = 'public' (default)
await executor.selectFrom('users').selectAll().execute()
```

El valor resuelto se valida frente a `allowedSchemas` (lanzando un error o recurriendo a un valor alternativo según `strictValidation`) y se almacena en `context.metadata.__resolvedSchema`, donde los plugins de seguridad o filtrado pueden leerlo mediante `getResolvedSchema()`. Para un enrutamiento real de esquemas, combínalo con `executor.withSchema()`.

**Con validación de esquema:**

```typescript standalone
import type { Kysely } from 'kysely'
import { createPostgresAdapter } from '@kysera/dialects'
import { createExecutor, schemaPlugin } from '@kysera/executor'

function createTenantExecutor<DB>(db: Kysely<DB>) {
  const postgres = createPostgresAdapter()
  return createExecutor<DB>(db, [
    schemaPlugin({
      defaultSchema: 'tenant_123',
      validateSchema: schema => postgres.schemaExists(db, schema)
    })
  ])
}
```

### getResolvedSchema {#getresolvedschema}

Función de utilidad para obtener el esquema resuelto desde los metadatos del contexto de la consulta.

<!-- doc-snippet: skip -->
```typescript
function getResolvedSchema(context: QueryBuilderContext): string | undefined
```

Utilizada por otros plugins para acceder al esquema resuelto:

```typescript
const myPlugin: Plugin = {
  name: 'my-plugin',
  version: '1.0.0',
  dependencies: ['@kysera/schema'], // Ensure schema plugin runs first

  interceptQuery: (qb, context) => {
    const schema = getResolvedSchema(context)
    console.log(`Query running in schema: ${schema}`)
    return qb
  }
}
```

### SchemaValidationError {#schemavalidationerror}

Error lanzado cuando falla la validación del esquema.

<!-- doc-snippet: skip -->
```typescript
class SchemaValidationError extends Error {
  constructor(
    message: string,
    readonly schema: string,
    readonly allowedSchemas?: string[]
  )
}
```

**Ejemplo:**

Cuando se lanza desde `interceptQuery`, el ejecutor envuelve el error en un `Error` genérico con el original disponible como `error.cause` (consulta [Envoltura de errores en interceptQuery](#plugin)) — así que verifica `error.cause`:

```typescript
import { SchemaValidationError } from '@kysera/executor'

try {
  await executor.withSchema('invalid').selectFrom('users').execute()
} catch (error) {
  if (error instanceof Error && error.cause instanceof SchemaValidationError) {
    console.log(`Invalid schema: ${error.cause.schema}`)
    console.log(`Allowed schemas: ${error.cause.allowedSchemas?.join(', ')}`)
  }
}
```

Durante `createExecutor()` (es decir, si se lanza desde `onInit`, p. ej., un `defaultSchema` inválido), el error aparece en cambio como un `PluginValidationError` de tipo `INITIALIZATION_FAILED`.

### Detalles del plugin {#plugin-details}

- **Nombre:** `@kysera/schema`
- **Versión:** `1.0.0`
- **Prioridad:** `1100` (nivel CONTEXT — deliberadamente por encima de SECURITY/RLS en 1000)

La prioridad de nivel CONTEXT garantiza que el contexto del esquema se resuelva antes de que los plugins de seguridad como RLS (prioridad 1000) y los plugins de filtrado como el borrado lógico (prioridad 500) procesen la consulta, de modo que puedan leer `metadata.__resolvedSchema`.

## Véase también {#see-also}

- [API de Repository](/es/docs/api/repository) - Referencia del patrón Repository
- [API de DAL](/es/docs/api/dal) - Referencia de la capa funcional de acceso a datos
- [Descripción general de plugins](/es/docs/plugins/overview) - Descripción general del sistema de plugins
- [Guía de creación de plugins](/es/docs/plugins/authoring-guide) - Creación de plugins personalizados
- [Plugin de borrado lógico](/es/docs/api/soft-delete) - Funcionalidad de borrado lógico
- [Plugin de RLS](/es/docs/api/rls) - Seguridad a nivel de fila (Row-Level Security)
