---
title: "Paginación"
description: "Referencia de la API de utilidades de paginación"
slug: "/es/docs/api/core/pagination"
locale: "es"
canonicalId: "api/core/pagination"
canonicalSha256: "2b57194684986755"
---

# Paginación {#pagination}

Utilidades de paginación basada en offset y basada en cursor.

## paginate {#paginate}

Paginación basada en offset para consultas.

<!-- doc-snippet: skip -->
```typescript
async function paginate<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

### PaginationOptions {#paginationoptions}

```typescript
interface PaginationOptions {
  page?: number // Page number (default: 1, max: 1,000,000)
  limit?: number // Items per page (default: 20, max: 10,000)
  cursor?: string // Cursor string for cursor-based pagination
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  count?: 'exact' | 'none' | 'estimated' // Total-count strategy (default: 'exact')
}
```

### Estrategias de conteo {#count-strategies}

En tablas grandes, el `COUNT(*)` detrás de `total` puede costar más que la propia obtención
de la página. La opción `count` elige la estrategia:

| Modo | Comportamiento |
| --- | --- |
| `'exact'` (predeterminado) | Ejecuta `COUNT(*)`. Comportamiento heredado sin cambios. |
| `'none'` | Omite el conteo por completo. Se omiten `total`/`totalPages`; `hasNext` se deduce obteniendo `limit + 1` filas. |
| `'estimated'` | Solo PostgreSQL: lee las estadísticas del planificador (`pg_class.reltuples`) de la tabla base de la consulta en lugar de contar. Vuelve a `'exact'` en otros dialectos, para cláusulas FROM que no son de una sola tabla, para tablas nunca analizadas (`reltuples = -1`), o si falla la consulta de estimación. `hasNext` sigue obteniéndose mediante una comprobación de `limit + 1`. |

Cuando se pasa `count`, la estrategia que realmente produjo el resultado se
informa en `pagination.countMode` (una solicitud `'estimated'` que recurrió al modo alternativo
informa `'exact'`).

:::caution{title="Los conteos estimados son estadísticas de toda la tabla"}
`'estimated'` refleja el conteo de filas de la tabla base tal como lo vio por última vez
ANALYZE/autovacuum: ignora tus cláusulas `WHERE`/`JOIN` y puede estar desactualizado.
Úsalo para indicaciones en la interfaz ("~12,400 resultados"), nunca para lógica sensible
a la exactitud. Ten en cuenta que las estadísticas son de toda la tabla, por lo que bajo seguridad a nivel de fila
la estimación no se limita a las filas visibles para el usuario que realiza la consulta.
:::

```typescript
// Skip the COUNT on an infinite-scroll feed
const feed = await paginate(query, { page: 1, limit: 50, count: 'none' })
feed.pagination.hasNext // derived from limit + 1 probe
feed.pagination.total // undefined

// Planner-statistics estimate on PostgreSQL
const approx = await paginate(query, {
  page: 1,
  limit: 50,
  dialect: 'postgres',
  count: 'estimated'
})
approx.pagination.countMode // 'estimated' (or 'exact' if it fell back)
```

### PaginatedResult {#paginatedresult}

```typescript
interface PaginatedResult<T> {
  data: T[]
  pagination: {
    page?: number
    limit?: number
    total?: number
    totalPages?: number
    hasNext: boolean
    hasPrev?: boolean
    nextCursor?: string
    prevCursor?: string
    countMode?: 'exact' | 'none' | 'estimated' // Present when `count` was passed
  }
}
```

### Ejemplo {#example}

```typescript
import { paginate } from '@kysera/core'

const result = await paginate(db.selectFrom('users').selectAll().where('status', '=', 'active'), {
  page: 1,
  limit: 20
})

console.log(result)
// {
//   data: [...],
//   pagination: {
//     page: 1,
//     limit: 20,
//     total: 150,
//     totalPages: 8,
//     hasNext: true,
//     hasPrev: false
//   }
// }
```

## paginateCursor {#paginatecursor}

Paginación basada en cursor para manejar grandes conjuntos de datos de manera eficiente.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursor<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options: CursorOptions<O>
): Promise<PaginatedResult<O>>
```

### CursorOptions {#cursoroptions}

```typescript
interface CursorOptions<O> {
  orderBy: Array<{
    column: keyof O & string
    direction: 'asc' | 'desc'
  }>
  limit?: number // Default: 20, max: 10,000
  cursor?: string // Cursor from previous page
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // Database dialect (optional)
  security?: CursorSecurityOptions // Security options for cursor signing/encryption
}
```

:::tip{title="Seguridad del cursor"}
La opción `security` habilita la firma HMAC y/o el cifrado AES-256-GCM para los cursores a fin de evitar manipulaciones. Consulta la [sección de Seguridad del cursor en @kysera/core](/es/docs/api/core#cursor-security) para obtener más detalles.
:::

### Ejemplo {#example-1}

```typescript
import { paginateCursor } from '@kysera/core'

// First page
const page1 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Tie-breaker
  ],
  limit: 20
})

// Next page using cursor
const page2 = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' }
  ],
  limit: 20,
  cursor: page1.pagination.nextCursor
})
```

### Resultado {#result}

<!-- doc-snippet: skip -->
```typescript
{
  data: [...],
  pagination: {
    limit: 20,
    hasNext: true,
    hasPrev: true,
    nextCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...',
    prevCursor: 'eyJjcmVhdGVkX2F0IjoiMjAyNC0wMS0xNS4...'
  }
}
```

## Formato del cursor {#cursor-format}

Los cursores están codificados en base64:

- **Una sola columna:** `base64(column):base64(value)`
- **Múltiples columnas:** `base64(JSON.stringify({col1: val1, col2: val2}))`

## Comparación de rendimiento {#performance-comparison}

| Método | Complejidad temporal | Caso de uso                         |
| ------ | -------------------- | ----------------------------------- |
| Offset | O(n) en páginas altas | Conjuntos de datos pequeños, números de página necesarios |
| Cursor | O(log n) con índice  | Grandes conjuntos de datos, desplazamiento infinito |

### Cuándo usar offset {#when-to-use-offset}

- Necesitas números de página (por ejemplo, "Página 3 de 10")
- Conjuntos de datos pequeños o medianos (< 10,000 filas)
- Se necesita acceso aleatorio a páginas

### Cuándo usar cursor {#when-to-use-cursor}

- Grandes conjuntos de datos (> 10,000 filas)
- Interfaz de desplazamiento infinito (infinite scroll)
- Datos en tiempo real (inserciones/eliminaciones durante la paginación)
- Solo acceso secuencial

## Optimizaciones de base de datos {#database-optimizations}

### Condiciones de cursor multicolumna {#multi-column-cursor-conditions}

Los cursores multicolumna generan condiciones de comparación compuestas, con la misma estructura en cada dialecto:

```sql
-- Cursor over (created_at DESC, id DESC):
WHERE created_at < $1 OR (created_at = $1 AND id < $2)
ORDER BY created_at DESC, id DESC
```

Cada columna de ORDER BY añade una rama OR: comparación estricta en la columna actual e igualdad en todas las columnas anteriores. Un índice compuesto coincidente (abajo) mantiene estas búsquedas rápidas.

### Indexación {#indexing}

Crea índices compuestos para la paginación por cursor:

```sql
-- PostgreSQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);

-- MySQL
CREATE INDEX idx_posts_cursor ON posts (created_at DESC, id DESC);
```

## paginateCursorSimple {#paginatecursorsimple}

Paginación por cursor simplificada que usa la columna `id` en orden ascendente. Es un envoltorio conveniente alrededor de `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

Internamente llama a `paginateCursor` con `orderBy: [{ column: 'id', direction: 'asc' }]`. La tabla debe tener una columna `id`.

## Mejores prácticas {#best-practices}

### 1. Incluye siempre un criterio de desempate {#1-always-include-tie-breaker}

```typescript
// Good: Include unique column for consistent ordering
{
  orderBy: [
    { column: 'created_at', direction: 'desc' },
    { column: 'id', direction: 'desc' } // Unique tie-breaker
  ]
}

// Bad: May have inconsistent ordering
{
  orderBy: [{ column: 'created_at', direction: 'desc' }]
}
```

### 2. Crea índices apropiados {#2-create-appropriate-indexes}

```sql
-- Index should match ORDER BY columns
CREATE INDEX idx_posts_pagination ON posts (created_at DESC, id DESC);
```

### 3. Limita el tamaño máximo de página {#3-limit-maximum-page-size}

```typescript
const limit = Math.min(options.limit ?? 20, 10_000) // Max 10,000
```

## Comportamiento específico por base de datos {#database-specific-behavior}

### Bases de datos compatibles {#supported-databases}

La paginación de Kysera es compatible con PostgreSQL, MySQL, SQLite y MSSQL. El dialecto suele detectarse automáticamente, pero puede especificarse de forma explícita.

### Requisitos específicos de MSSQL {#mssql-specific-requirements}

MSSQL tiene requisitos específicos para la paginación por offset:

#### Paginación por offset {#offset-pagination}

MSSQL requiere una cláusula `ORDER BY` al usar paginación por offset. Kysera utiliza la sintaxis `OFFSET/FETCH NEXT`:

```typescript
import { paginate } from '@kysera/core'

// MSSQL offset pagination
const result = await paginate(
  db.selectFrom('users')
    .selectAll()
    .orderBy('id', 'asc'), // ORDER BY required for MSSQL
  {
    page: 1,
    limit: 20,
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT * FROM users
// ORDER BY id ASC
// OFFSET 0 ROWS
// FETCH NEXT 20 ROWS ONLY
```

**Importante:** Si intentas realizar una paginación por offset en MSSQL sin una cláusula `ORDER BY`, la consulta fallará.

#### Paginación por cursor {#cursor-pagination}

La paginación por cursor en MSSQL utiliza la cláusula `TOP` para consultas eficientes:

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
    dialect: 'mssql'
  }
)

// Generated SQL (MSSQL):
// SELECT TOP 21 * FROM posts
// WHERE (created_at < @p1 OR (created_at = @p1 AND id < @p2))
// ORDER BY created_at DESC, id DESC
```

### PostgreSQL {#postgresql}

PostgreSQL utiliza la sintaxis estándar `LIMIT`; los cursores multicolumna producen las mismas condiciones compuestas que en otros dialectos:

```typescript
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    orderBy: [
      { column: 'created_at', direction: 'desc' },
      { column: 'id', direction: 'desc' }
    ],
    limit: 20
  }
)

// Generated SQL:
// SELECT * FROM posts
// WHERE created_at < $1 OR (created_at = $1 AND id < $2)
// ORDER BY created_at DESC, id DESC
// LIMIT 21
```

(La fila extra — `LIMIT 21` para `limit: 20` — se obtiene para calcular `hasNext` y luego se descarta.)

### MySQL y SQLite {#mysql-and-sqlite}

MySQL y SQLite utilizan la sintaxis estándar `LIMIT/OFFSET`:

```typescript
// MySQL/SQLite pagination
const result = await paginate(
  db.selectFrom('users').selectAll(),
  { page: 1, limit: 20, dialect: 'mysql' }
)

// Generated SQL:
// SELECT * FROM users LIMIT 20 OFFSET 0
```

### Detección automática frente a dialecto explícito {#auto-detection-vs-explicit-dialect}

El parámetro de dialecto es opcional. Kysera normalmente detecta automáticamente el tipo de base de datos a partir de la instancia de Kysely, pero puedes anularlo:

<!-- doc-snippet: skip -->
```typescript
// Auto-detected (recommended)
const result = await paginate(query, { page: 1, limit: 20 })

// Explicit dialect (for testing or specific optimizations)
const result = await paginate(query, {
  page: 1,
  limit: 20,
  dialect: 'mssql'
})
```
