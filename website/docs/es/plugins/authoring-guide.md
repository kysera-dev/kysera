---
title: "Guía de creación de plugins"
description: "Cómo crear plugins personalizados para Kysera"
slug: "/es/docs/plugins/authoring-guide"
locale: "es"
canonicalId: "plugins/authoring-guide"
canonicalSha256: "0d43c0499b9dcf96"
---

# Guía de creación de plugins {#plugin-authoring-guide}

Aprende a crear plugins personalizados para ampliar la funcionalidad de Kysera mediante la capa de ejecución unificada de **@kysera/executor**.

## Arquitectura de plugins {#plugin-architecture}

Los plugins de Kysera funcionan sobre **@kysera/executor**, que proporciona una capa de ejecución unificada tanto para el patrón Repository como para el patrón DAL. La arquitectura combina:

- **Interceptación de consultas**: modifica consultas antes de su ejecución (funciona en ambos patrones)
- **Sobrescritura de métodos**: agrega o envuelve métodos de repositorio (solo en Repository)
- **Hooks de ciclo de vida**: inicializa plugins con `onInit`
- **Seguridad de tipos**: soporte completo de TypeScript en todo el flujo
- **Gestión de dependencias**: validación automática, ordenamiento y detección de conflictos

Los plugins pueden usar la interceptación y la sobrescritura de métodos en conjunto, lo que ofrece flexibilidad sin perder previsibilidad.

## Interfaz de plugin {#plugin-interface}

Solo `name` y `version` son obligatorios. Declara `dependencies` para los plugins que deben cargarse primero y `conflictsWith` para plugins incompatibles. `onInit` recibe la base de datos sin procesar. `extendRepository` puede envolver métodos de repositorio. Este plugin cuenta la **creación de constructores** tanto en Repository como en DAL, por lo que incluso una consulta que nunca ejecutes incrementa el contador.

```typescript standalone
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

function countQueries() {
  const counts = new Map<QueryBuilderContext['operation'], number>()
  const plugin = {
    name: 'query-counts',
    version: '1.0.0',
    priority: 10, // higher priorities run first
    onInit() {
      counts.clear()
    },
    interceptQuery<QB>(builder: QB, { operation }: QueryBuilderContext): QB {
      counts.set(operation, (counts.get(operation) ?? 0) + 1)
      return builder
    },
    onDestroy() {
      counts.clear()
    }
  } satisfies Plugin
  return { plugin, counts }
}
```

**Propiedades del contexto:**

- **`schema`**: se establece cuando el usuario llama a `executor.withSchema('schema_name')`. Úsala para acceder al esquema especificado por el usuario en aplicaciones multiinquilino.
- **`alias` / `tableExpression`**: califica las condiciones de columna con `context.alias ?? context.table` — una vez que una tabla recibe un alias, SQL expone únicamente el alias como nombre de correlación.
- **`metadata`**: comunicación entre plugins, que también se puede inicializar desde el código de la aplicación mediante `withPluginMetadata(executor, {...})`. Los plugins pueden respetar exclusiones *de comportamiento* desde este canal (visibilidad de filas, nivel de detalle), pero NO deben respetar omisiones de seguridad — el canal es accesible para cualquier llamador que tenga el executor.

### Métodos interceptados {#intercepted-methods}

El executor intercepta estos métodos de Kysely para el procesamiento de plugins:

```typescript
// From @kysera/executor/src/executor.ts
const INTERCEPTED_METHODS = [
  'selectFrom',   // SELECT queries → operation: 'select'
  'insertInto',   // INSERT queries → operation: 'insert'
  'updateTable',  // UPDATE queries → operation: 'update'
  'deleteFrom',   // DELETE queries → operation: 'delete'
  'replaceInto',  // MySQL REPLACE → operation: 'replace'
  'mergeInto'     // SQL MERGE → operation: 'merge'
] as const
```

## Creación de un plugin {#creating-a-plugin}

### Paso 1: Definir las opciones {#step-1-define-options}

```typescript example standalone
import type { KyseraLogger } from '@kysera/core'

export interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}
```

### Paso 2: Crear la fábrica del plugin {#step-2-create-plugin-factory}

```typescript example standalone
// src/plugin.ts
import { isRepositoryLike, type Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

interface MyPluginOptions {
  enabled?: boolean
  customField?: string
  logger?: KyseraLogger
}

function myPlugin(options: MyPluginOptions = {}): Plugin {
  const { enabled = true, customField = 'queryCount', logger = silentLogger } = options
  const counts = new Map<string, number>()
  let interval: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() {
      if (!enabled || interval !== undefined) return
      interval = setInterval(() => {
        logger.debug('Builder counts', Object.fromEntries(counts))
        counts.clear()
      }, 60000)
    },
    interceptQuery(qb, context) {
      // A builder may never execute. Count constructions, not database requests.
      if (enabled) {
        const count = (counts.get(context.table) ?? 0) + 1
        counts.set(context.table, count)
        context.metadata[customField] = count
      }
      return qb
    },
    extendRepository(repo) {
      if (!enabled || !isRepositoryLike(repo)) return repo
      const table = repo.tableName
      return { ...repo, builderCount: () => counts.get(table) ?? 0 }
    },
    onDestroy() {
      if (interval !== undefined) clearInterval(interval)
      interval = undefined
      counts.clear()
    }
  }
}
```

### Paso 3: Exportar el plugin {#step-3-export-plugin}

```typescript example
// src/index.ts
export { myPlugin } from './plugin'
export type { MyPluginOptions } from './plugin'
```

## Patrones de plugins {#plugin-patterns}

### 1. Interceptación de consultas (recomendado para filtrado) {#1-query-interception-recommended-for-filtering}

Modifica consultas antes de su ejecución. Funciona en **ambos patrones, Repository y DAL**:

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Delegate alias handling and scoped opt-outs to the existing filter.
// Register this plugin once, in place of a separate softDeletePlugin instance.
function loggedFilter(): Plugin {
  const visibility = softDeletePlugin({ tables: ['users'] })
  const apply = visibility.interceptQuery
  if (!apply) throw new Error('Missing visibility filter')

  return {
    ...visibility,
    interceptQuery(qb, context) {
      if (context.operation === 'insert') console.debug('Insert into', context.table)
      // QB is generic. Only the filter needs to know which builders support where().
      return apply(qb, context)
    }
  }
}
```

**Métodos interceptados:**

- `selectFrom` → `operation: 'select'`
- `insertInto` → `operation: 'insert'`
- `updateTable` → `operation: 'update'`
- `deleteFrom` → `operation: 'delete'`
- `replaceInto` → `operation: 'replace'`
- `mergeInto` → `operation: 'merge'`

### 2. Extensión de repositorio (recomendado para nuevos métodos) {#2-repository-extension-recommended-for-new-methods}

Agrega o reemplaza métodos de repositorio (solo patrón Repository):

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

// Wrap findAll so that the original mapping and query filters still run.
const listMetrics: Plugin = {
  name: '@myorg/list-metrics',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo) || !repo.findAll) return repo
    const list = repo.findAll.bind(repo)
    let lastCount = 0
    return {
      ...repo,
      async findAll() {
        const rows = await list()
        lastCount = rows.length
        return rows
      },
      lastListSize: () => lastCount
    }
  }
}
```

### 3. Exclusiones con ámbito mediante withPluginMetadata {#3-scoped-opt-outs-with-withpluginmetadata}

A veces los métodos de extensión necesitan ver filas que su propio plugin normalmente oculta — `findWithDeleted()` debe omitir el filtro de borrado lógico, por ejemplo. **No** omitas el executor para esto. Deriva un executor con metadatos acotados usando `withPluginMetadata` y haz que tu interceptor respete el indicador:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
}

// Bind the supplied executor to both soft-delete and RLS at startup.
function userVisibility(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst(),
    findActive: (id: number) =>
      executor.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
  }
}
```

El canal de metadatos tiene ámbito acotado: solo los plugins que leen explícitamente una clave reaccionan a ella, y todos los demás interceptores siguen ejecutándose. Así es como los plugins oficiales de borrado lógico y auditoría implementan `findWithDeleted()`, `restore()` y la captura de valores anteriores. Los plugins pueden respetar exclusiones *de comportamiento* de esta forma (visibilidad de filas, nivel de detalle), pero nunca deben respetar omisiones de seguridad — el canal es accesible para cualquier llamador que tenga el executor.

:::danger{title="getRawDb omite todos los plugins"}
`getRawDb(executor)` devuelve la instancia de Kysely sin procesar con **toda** interceptación desactivada — incluidos los plugins de seguridad. Implementar `findWithDeleted()` con `getRawDb` es exactamente el antipatrón eliminado en Kysera 0.9: combinado con RLS filtraba filas de otros inquilinos. Reserva `getRawDb` para aspectos internos genuinamente libres de plugins (por ejemplo, detección de dialecto), nunca para exclusiones de visibilidad de filas.
:::

## Kit de herramientas para plugins (@kysera/core) {#plugin-toolkit-kyseracore}

`@kysera/core` exporta un pequeño kit de herramientas base para plugins sobre el cual están construidos los plugins oficiales. Úsalo para obtener opciones, valores predeterminados y filtrado de tablas consistentes:

```typescript example
import {
  createPluginConfig,
  createPluginMetadata,
  shouldApplyToTable,
  PLUGIN_PRIORITIES,
  type BasePluginOptionsWithPrimaryKey
} from '@kysera/core'
import type { Plugin } from '@kysera/executor'

// Extend the base options: logger + tables/excludeTables (+ primaryKeyColumn)
export interface MyPluginOptions extends BasePluginOptionsWithPrimaryKey {
  myColumn?: string
}

export const myPlugin = (options: MyPluginOptions = {}): Plugin => {
  // Resolve defaults once: logger → silentLogger, primaryKeyColumn → 'id', ...
  const config = createPluginConfig('my-plugin', options)

  return {
    ...createPluginMetadata('@myorg/my-plugin', '1.0.0', {
      priority: PLUGIN_PRIORITIES.FILTER // 500
    }),

    interceptQuery(qb, context) {
      // Consistent whitelist/blacklist filtering across the ecosystem
      if (!shouldApplyToTable(context.table, config)) {
        return qb
      }
      // ... plugin logic
      return qb
    }
  }
}
```

| Exportación | Propósito |
| ----------- | --------- |
| `BasePluginOptions` | Opciones estándar que todo plugin debería aceptar: `logger` más los campos de `TableFilterConfig` (`tables`, `excludeTables`) |
| `BasePluginOptionsWithPrimaryKey` | Agrega `primaryKeyColumn` (por defecto `'id'`) |
| `createPluginConfig(name, options)` | Resuelve opciones en una configuración con valores predeterminados aplicados |
| `createPluginMetadata(name, version, options?)` | Construye el bloque `name`/`version`/`priority`/`dependencies`/`conflictsWith` |
| `PLUGIN_PRIORITIES` | Niveles de prioridad: `CONTEXT` 1100, `SECURITY` 1000, `FILTER` 500, `TRANSFORM` 100, `AUDIT` 50, `DEFAULT` 0, `DEBUG` -100 |
| `TableFilterConfig` / `shouldApplyToTable(table, config)` | Coincidencia por lista blanca/lista negra — una lista blanca `tables` tiene prioridad sobre `excludeTables` |

## Seguridad de tipos {#type-safety}

### Definir el tipo de repositorio extendido {#define-extended-repository-type}

```typescript example
interface SoftDeleteMethods<T> {
  softDelete(id: number): Promise<T>
  restore(id: number): Promise<T>
  hardDelete(id: number): Promise<void>
  findWithDeleted(id: number): Promise<T | null>
}

export type SoftDeleteRepository<T, DB> = Repository<T, DB> & SoftDeleteMethods<T>
```

### Exportar el esquema de opciones {#export-options-schema}

```typescript example standalone
import { z } from 'zod'

export const SoftDeleteOptionsSchema = z.object({
  deletedAtColumn: z.string().default('deleted_at'),
  includeDeleted: z.boolean().default(false),
  tables: z.array(z.string()).optional(),
  primaryKeyColumn: z.string().default('id')
})

export type SoftDeleteOptions = z.infer<typeof SoftDeleteOptionsSchema>
```

## Pruebas de plugins {#testing-plugins}

### Pruebas unitarias {#unit-tests}

```typescript
import { describe, it, expect } from 'vitest'
import { myPlugin } from '../src'

describe('MyPlugin', () => {
  it('should create plugin with default options', () => {
    const plugin = myPlugin()

    expect(plugin.name).toBe('@myorg/my-plugin')
    expect(plugin.version).toBe('1.0.0')
  })

  it('should extend repository', () => {
    const plugin = myPlugin()

    const repo = {
      tableName: 'users',
      executor: {} as any,
      findAll: async () => []
    }

    const extended = plugin.extendRepository!(repo)

    expect(extended).toHaveProperty('myCustomMethod')
  })
})
```

### Pruebas de integración {#integration-tests}

```typescript
import { createORM } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { myPlugin } from '../src'

describe('MyPlugin Integration', () => {
  it('should work with createORM', async () => {
    const orm = await createORM(db, [myPlugin()])

    const repo = orm.createRepository(createUserRepository)

    const result = await repo.myCustomMethod()
    expect(result).toBe('result')
  })

  it('should work with executor directly', async () => {
    const executor = await createExecutor(db, [myPlugin()])

    // Query interception works with executor
    const users = await executor.selectFrom('users').selectAll().execute()

    // Plugin filtering applied automatically
    expect(users.every(u => u.is_active === true)).toBe(true)
  })
})
```

## Mejores prácticas {#best-practices}

### 1. Usa versionado semántico {#1-use-semantic-versioning}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0' // Follow semver
})
```

### 2. Documenta las limitaciones {#2-document-limitations}

```typescript
/**
 * MyPlugin
 *
 * NOTE: This plugin does not intercept DELETE operations.
 * Use the softDelete() method instead of delete().
 */
```

### 3. Maneja los errores adecuadamente {#3-handle-errors-gracefully}

```typescript standalone
import { isRepositoryLike, type Plugin } from '@kysera/executor'

const descriptions: Plugin = {
  name: '@myorg/descriptions',
  version: '1.0.0',
  extendRepository(repo) {
    if (!isRepositoryLike(repo)) return repo
    return { ...repo, describeTable: () => repo.tableName }
  }
}
```

### 4. Admite configuración {#4-support-configuration}

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface MyPluginOptions { enabled?: boolean }

function myPlugin({ enabled = true }: MyPluginOptions = {}): Plugin {
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    interceptQuery(qb, context) {
      if (enabled) context.metadata['tracked'] = true
      return qb
    }
  }
}
```

### 5. Usa el registro de logs {#5-use-logging}

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { silentLogger, type KyseraLogger } from '@kysera/core'

function myPlugin(options: { logger?: KyseraLogger } = {}): Plugin {
  const logger = options.logger ?? silentLogger
  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    onInit() { logger.debug('Plugin ready') },
    onDestroy() { logger.debug('Plugin stopped') }
  }
}
```

### 6. Declara dependencias y prioridad {#6-declare-dependencies-and-priority}

```typescript example
export const myPlugin = (): Plugin => ({
  name: '@myorg/my-plugin',
  version: '1.0.0',

  // Dependencies: Must load after these plugins
  dependencies: ['@kysera/soft-delete'],

  // Conflicts: Cannot be used with these plugins
  conflictsWith: ['@other/similar-plugin'],

  // Priority: Higher runs first (default: 0)
  // 1100: Schema/context plugins
  // 1000: Security plugins (RLS)
  //  500: Filter plugins (soft-delete)
  //  100: Transform plugins (timestamps)
  //   50: Audit plugins
  //    0: Standard plugins (default)
  priority: 100
})
```

**Resolución del orden de plugins:**

1. Ordenamiento topológico por dependencias
2. Ordenamiento por prioridad (mayor primero)
3. Orden alfabético por nombre (para estabilidad)

**Validación:**

- Nombres duplicados → `PluginValidationError`
- Dependencias faltantes → `PluginValidationError`
- Dependencias circulares → `PluginValidationError`
- Conflictos → `PluginValidationError`

## Ejemplo completo: plugin de caché con ciclo de vida {#complete-example-cache-plugin-with-lifecycle}

Este plugin almacena en caché valores de cadena públicos por clave explícita. Registra el objeto devuelto con `createExecutor` y luego usa sus métodos `get`, `set` e `invalidate` alrededor de lecturas y escrituras. Mantén los resultados privados de consultas fuera de esta caché compartida. `destroyExecutor` detiene el temporizador de limpieza y borra las entradas.

```typescript example standalone
import type { Plugin } from '@kysera/executor'
import { z } from 'zod'

export const CachePluginOptionsSchema = z.object({
  ttl: z.number().int().positive().default(60000),
  maxSize: z.number().int().positive().default(100),
  enabled: z.boolean().default(true)
})

type CachePluginOptions = z.input<typeof CachePluginOptionsSchema>

function cachePlugin(options: CachePluginOptions = {}) {
  const { ttl, maxSize, enabled } = CachePluginOptionsSchema.parse(options)
  const cache = new Map<string, { value: string; expires: number }>()
  let timer: ReturnType<typeof setInterval> | undefined

  function get(key: string): string | undefined {
    const entry = cache.get(key)
    if (!entry) return undefined
    if (entry.expires > Date.now()) return entry.value
    cache.delete(key)
    return undefined
  }

  const plugin = {
    name: '@kysera/cache',
    version: '1.0.0',
    onInit() {
      if (!enabled || timer !== undefined) return
      timer = setInterval(() => {
        for (const key of cache.keys()) get(key)
      }, 60000)
    },
    onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      cache.clear()
    }
  } satisfies Plugin

  return {
    ...plugin,
    get,
    set(key: string, value: string) {
      if (timer === undefined) return
      cache.delete(key)
      if (cache.size >= maxSize) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, { value, expires: Date.now() + ttl })
    },
    invalidate(key: string) {
      cache.delete(key)
    }
  }
}
```

### Mejores prácticas de ciclo de vida {#lifecycle-best-practices}

1. **onInit**: configura recursos (conexiones, intervalos, cachés)
2. **interceptQuery/extendRepository**: implementa la funcionalidad del plugin
3. **onDestroy**: limpia recursos para evitar fugas de memoria

```typescript example standalone
import type { Plugin } from '@kysera/executor'

interface Resource {
  cleanup(): void
  close(): Promise<void>
}

// Inject an application-owned factory and close only what the plugin opens.
function myPlugin(open: () => Promise<Resource>): Plugin {
  let resource: Resource | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  return {
    name: '@myorg/my-plugin',
    version: '1.0.0',
    async onInit() {
      resource = await open()
      timer = setInterval(() => resource?.cleanup(), 60000)
    },
    async onDestroy() {
      if (timer !== undefined) clearInterval(timer)
      timer = undefined
      await resource?.close()
      resource = undefined
    }
  }
}
```
