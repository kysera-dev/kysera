---
title: "@kysera/debug"
description: "Referencia de la API de utilidades de depuración"
slug: "/es/docs/api/debug"
locale: "es"
canonicalId: "api/debug"
canonicalSha256: "9eca12a4c5e85c14"
---

# @kysera/debug {#kysera-debug}

Utilidades de depuración para Kysera: registro de consultas, perfilado, formateo de SQL y análisis de rendimiento.

## Instalación {#installation}

```bash
npm install @kysera/debug
```

## Descripción general {#overview}

**Dependencias:** @kysera/core (peer: kysely >=0.29.0)

:::info{title="Tipo de paquete"}
Este es un **paquete de utilidades** que proporciona funciones de depuración y monitoreo. No forma parte del patrón Repository/DAL: envuelve directamente instancias de Kysely.
:::

## Características principales {#key-features}

- **Registro de consultas** - Registro automático de consultas SQL y tiempos de ejecución
- **Métricas de rendimiento** - Recopila y analiza datos de rendimiento de consultas
- **Detección de consultas lentas** - Identifica y alerta sobre consultas de base de datos lentas
- **Formateo de SQL** - Formatea y resalta SQL para una mejor legibilidad
- **Perfilado de consultas** - Análisis detallado del rendimiento con estadísticas
- **Búfer circular** - Almacenamiento de métricas eficiente en memoria

## Inicio rápido {#quick-start}

```typescript
import { Kysely } from 'kysely'
import { withDebug } from '@kysera/debug'

// Wrap your database with debug capabilities
const debugDb = withDebug(db)

// Execute queries - they're automatically logged and timed
await debugDb.selectFrom('users').selectAll().execute()

// Get collected metrics
const metrics = debugDb.getMetrics()
console.log(`Executed ${metrics.length} queries`)
```

## withDebug() {#withdebug}

Envuelve una instancia de base de datos de Kysely con capacidades de depuración.

```typescript
const debugDb = withDebug(db, {
  logQuery: true,
  logParams: true,
  slowQueryThreshold: 100,
  maxMetrics: 1000,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query detected: ${duration}ms`)
  }
})
```

### DebugOptions {#debugoptions}

```typescript
interface DebugOptions {
  logQuery?: boolean // Log query SQL (default: true)
  logParams?: boolean // Log query parameters (default: false)
  slowQueryThreshold?: number // Threshold in ms (default: 100)
  onSlowQuery?: (sql: string, duration: number) => void
  logger?: KyseraLogger // Custom logger
  maxMetrics?: number // Max metrics in buffer (default: 1000)
}
```

:::caution{title="Datos de consulta"}
`logParams: false` suprime el registro de parámetros. El búfer de métricas en memoria sigue incluyendo los valores vinculados. Evita exportar métricas sin procesar a registros compartidos. Establece `logQuery: false` para silenciar los registros SQL ordinarios y proporciona un callback `onSlowQuery` seguro si el SQL de las consultas lentas también necesita protección.
:::

Con `logParams: true`, los valores bigint se registran como cadenas decimales. Los ciclos y los hooks `toJSON` que lanzan errores producen `<unserializable>`. Un logger de diagnóstico o un callback de consulta lenta que lance un error o rechace una promesa no convierte una operación de base de datos completada en una fallida.

### Métodos de DebugDatabase {#debugdatabase-methods}

```typescript
interface DebugDatabase<DB> extends Kysely<DB> {
  getMetrics(): QueryMetrics[] // Get all collected metrics
  clearMetrics(): void // Clear collected metrics
}
```

### QueryMetrics {#querymetrics}

```typescript
interface QueryMetrics {
  sql: string // SQL query string
  params?: unknown[] // Query parameters
  duration: number // Execution time in ms
  timestamp: number // When query was executed
}
```

## QueryProfiler {#queryprofiler}

Perfilador avanzado para análisis detallado de rendimiento.

```typescript standalone
import { QueryProfiler } from '@kysera/debug'

const profiler = new QueryProfiler({ maxQueries: 500 })

// Record queries
profiler.record({
  sql: 'SELECT * FROM users WHERE id = $1',
  params: [123],
  duration: 10.5,
  timestamp: Date.now()
})

// Get summary
const summary = profiler.getSummary()
console.log(`Total: ${summary.totalQueries}`)
console.log(`Average: ${summary.averageDuration.toFixed(2)}ms`)
console.log(`Slowest: ${summary.slowestQuery?.duration.toFixed(2)}ms`)

// Get slow queries
const slowQueries = profiler.getSlowQueries(50)

// Get top 10 slowest
const top10 = profiler.getSlowestQueries(10)

// Get count of recorded queries
console.log(`Recorded: ${profiler.count} queries`)

// Clear all recorded queries
profiler.clear()
```

### ProfilerOptions {#profileroptions}

```typescript
interface ProfilerOptions {
  maxQueries?: number // Max queries kept in memory (default: 1000)
}
```

Cuando se alcanza el límite, se sobrescriben las consultas registradas más antiguas (respaldado por un [CircularBuffer](#circularbuffer)).

### Métodos de QueryProfiler {#queryprofiler-methods}

| Método                      | Devuelve          | Descripción                                    |
| --------------------------- | ----------------- | ---------------------------------------------- |
| `record(metrics)`           | `void`            | Registra la ejecución de una consulta          |
| `getSummary()`              | `ProfilerSummary` | Obtiene estadísticas agregadas                 |
| `getSlowQueries(threshold)` | `QueryMetrics[]`  | Obtiene consultas más lentas que el umbral (ms)|
| `getSlowestQueries(n)`      | `QueryMetrics[]`  | Obtiene las N consultas más lentas             |
| `clear()`                   | `void`            | Limpia todas las consultas registradas         |
| `count` (getter)            | `number`          | Obtiene el número de consultas registradas     |

### ProfilerSummary {#profilersummary}

```typescript
interface ProfilerSummary {
  totalQueries: number
  totalDuration: number
  averageDuration: number
  slowestQuery: QueryMetrics | null
  fastestQuery: QueryMetrics | null
  queries: QueryMetrics[]
}
```

## CircularBuffer {#circularbuffer}

El búfer circular de tamaño fijo que respalda el almacenamiento de métricas se exporta para uso independiente. Cuando está lleno, se sobrescribe la entrada más antigua.

```typescript standalone
import { CircularBuffer } from '@kysera/debug'

const buffer = new CircularBuffer<number>(3)

buffer.add(1)
buffer.add(2)
buffer.add(3)
buffer.add(4) // Overwrites oldest (1)

buffer.getOrdered() // [2, 3, 4] - chronological order
buffer.getRaw() // Storage order (not chronological)
buffer.size // 3 (current item count)
buffer.capacity // 3 (maximum size)
buffer.isFull // true
buffer.isEmpty // false
buffer.clear() // Remove all items
```

### API de CircularBuffer {#circularbuffer-api}

| Miembro            | Devuelve  | Descripción                                                     |
| ------------------ | --------- | --------------------------------------------------------------- |
| `add(item)`        | `void`    | Añade un elemento, sobrescribiendo el más antiguo si está lleno - O(1) |
| `getOrdered()`     | `T[]`     | Copia de elementos en orden cronológico - O(n)                  |
| `getRaw()`         | `T[]`     | Copia de elementos en orden de almacenamiento - O(n)            |
| `clear()`          | `void`    | Elimina todos los elementos                                     |
| `size` (getter)    | `number`  | Número actual de elementos                                      |
| `capacity` (getter)| `number`  | Número máximo de elementos                                      |
| `isFull` (getter)  | `boolean` | Indica si el búfer ha alcanzado su capacidad                    |
| `isEmpty` (getter) | `boolean` | Indica si el búfer no tiene elementos                           |

El constructor lanza un error si `maxSize` no es un entero positivo.

## Funciones de formato SQL {#sql-formatting-functions}

### formatSQL() {#formatsql}

Formatea SQL con saltos de línea antes de las palabras clave principales.

```typescript standalone
import { formatSQL } from '@kysera/debug'

const sql = 'SELECT id, name FROM users WHERE active = true ORDER BY name'
console.log(formatSQL(sql))
// SELECT id, name
// FROM users
// WHERE active = true
// ORDER BY name
```

### formatSQLPretty() {#formatsqlpretty}

Formatea SQL con sangría para consultas anidadas.

```typescript standalone
import { formatSQLPretty } from '@kysera/debug'

const sql = 'SELECT * FROM users WHERE id IN (SELECT user_id FROM orders)'
console.log(formatSQLPretty(sql, 2)) // 2 spaces indent
```

### minifySQL() {#minifysql}

Elimina los espacios en blanco innecesarios.

```typescript standalone
import { minifySQL } from '@kysera/debug'

const sql = `
  SELECT id, name
  FROM users
`
console.log(minifySQL(sql))
// SELECT id, name FROM users
```

### highlightSQL() {#highlightsql}

Resalta palabras clave SQL con códigos de color ANSI para terminal.

```typescript standalone
import { highlightSQL } from '@kysera/debug'

console.log(highlightSQL('SELECT * FROM users'))
// Keywords highlighted in blue
```

## Ejemplos de uso {#usage-examples}

### Detección de consultas lentas {#slow-query-detection}

```typescript
const debugDb = withDebug(db, {
  slowQueryThreshold: 50,
  onSlowQuery: (sql, duration) => {
    monitoring.recordSlowQuery({ sql, duration })
    logger.warn(`Slow query: ${duration.toFixed(2)}ms`, { sql })
  }
})
```

### Monitoreo en producción {#production-monitoring}

```typescript
const debugDb = withDebug(db, {
  logQuery: false, // Don't log in production
  slowQueryThreshold: 200,
  maxMetrics: 100,
  onSlowQuery: (sql, duration) => {
    apm.recordTransaction({
      type: 'db.query',
      duration,
      metadata: { sql }
    })

    if (duration > 1000) {
      alerting.critical('Query exceeded 1 second', { sql, duration })
    }
  }
})

// Periodic metrics reporting
setInterval(() => {
  const metrics = debugDb.getMetrics()
  if (metrics.length > 0) {
    const avgDuration = metrics.reduce((sum, m) => sum + m.duration, 0) / metrics.length
    monitoring.gauge('db.query.avg_duration', avgDuration)
    debugDb.clearMetrics()
  }
}, 60000)
```

### Logger personalizado {#custom-logger}

```typescript
import type { KyseraLogger } from '@kysera/core'

const customLogger: KyseraLogger = {
  trace: message => loggingService.trace('db-query', message),
  debug: message => loggingService.debug('db-query', message),
  info: message => loggingService.info('db-query', message),
  warn: message => loggingService.warn('db-query', message),
  error: message => loggingService.error('db-query', message),
  fatal: message => loggingService.fatal('db-query', message)
}

const debugDb = withDebug(db, { logger: customLogger })
```

## Consideraciones de rendimiento {#performance-considerations}

### Gestión de memoria {#memory-management}

El plugin de depuración utiliza un **búfer circular** para un almacenamiento eficiente de métricas:

- Límite predeterminado: 1000 métricas
- Las métricas más antiguas se sobrescriben automáticamente cuando se alcanza el límite
- Configurable mediante la opción `maxMetrics`
- **Inserción O(1)** - sin desplazamiento ni reasignación de arreglos
- **Recuperación O(n)** - `getMetrics()` copia las entradas en orden cronológico (manejando el desbordamiento circular)
- Sobrecarga de memoria mínima - arreglo de tamaño fijo
- Sin presión sobre el recolector de basura por redimensionamiento de arreglos

### Uso en producción {#production-usage}

<!-- doc-snippet: skip -->
```typescript
// Disable verbose logging
const debugDb = withDebug(db, {
  logQuery: false,
  logParams: false
})

// Use slow query detection only
const debugDb = withDebug(db, {
  logQuery: false,
  slowQueryThreshold: 500,
  onSlowQuery: (sql, duration) => monitoring.recordSlowQuery({ sql, duration })
})

// Smaller buffer for production
const debugDb = withDebug(db, {
  maxMetrics: 100
})
```
