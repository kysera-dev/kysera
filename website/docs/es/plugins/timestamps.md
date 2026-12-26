---
title: "Marcas de tiempo"
description: "Plugin de gestión automática de marcas de tiempo para Kysera"
slug: "/es/docs/plugins/timestamps"
locale: "es"
canonicalId: "plugins/timestamps"
canonicalSha256: "ec3fe7068c4ca013"
---

# Plugin de marcas de tiempo {#timestamps-plugin}

Gestiona automáticamente las marcas de tiempo `created_at` y `updated_at` en tus entidades. Este es un **plugin a nivel de repositorio**: funciona envolviendo los métodos de escritura del repositorio mediante `extendRepository()` y no tiene interceptor de consultas — las escrituras realizadas directamente en el ejecutor o mediante consultas DAL **no** reciben marcas de tiempo.

## Instalación {#installation}

```bash
npm install @kysera/timestamps
```

## Uso básico {#basic-usage}

### Con el patrón Repository {#with-repository-pattern}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

### Las escrituras en el ejecutor y en la DAL NO reciben marcas de tiempo {#executor-and-dal-writes-are-not-timestamped}

El plugin no tiene el hook `interceptQuery` — solo extiende repositorios. Una inserción emitida directamente en el ejecutor (o desde una consulta DAL) pasa sin cambios:

```typescript
import { createExecutor } from '@kysera/executor'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [timestampsPlugin()])

// NOT timestamped — the plugin never sees this query
const post = await executor
  .insertInto('posts')
  .values({ title: 'Hello World', content: 'My first post' })
  .returningAll()
  .executeTakeFirst()
// post.created_at is NULL (or whatever your schema default provides)
```

Enruta las escrituras a través de un repositorio para obtener marcas de tiempo automáticas:

```typescript
const orm = await createORM(db, [timestampsPlugin()])
const postRepo = orm.createRepository(createPostRepository)

const post = await postRepo.create({ title: 'Hello World', content: 'My first post' })
console.log(post.created_at) // Set automatically
```

Para escrituras en el ejecutor o la DAL, establece las columnas manualmente o confía en los valores por defecto de la base de datos (`DEFAULT CURRENT_TIMESTAMP`).

## Configuración {#configuration}

```typescript
interface TimestampsOptions {
  createdAtColumn?: string // Default: 'created_at'
  updatedAtColumn?: string // Default: 'updated_at'
  setUpdatedAtOnInsert?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getTimestamp?: () => Date | string | number
  dateFormat?: 'iso' | 'unix' | 'date' // Default: 'iso'
  primaryKeyColumn?: string // Default: 'id' (touch, touchMany, updateMany, createMany fallback)
  logger?: KyseraLogger
}
```

### Soporte de columna de clave primaria {#primary-key-column-support}

Todos los métodos que usan filtrado basado en ID respetan la opción de configuración `primaryKeyColumn`:

| Método            | ¿Usa `primaryKeyColumn`? | Notas                                                            |
| ----------------- | ------------------------ | ---------------------------------------------------------------- |
| `create()`        | N/A                      | Sin filtrado basado en ID                                        |
| `update()`        | N/A                      | Sin filtrado basado en ID                                        |
| `touch(id)`       | ✅ Sí                    | Usa la clave primaria configurada                                |
| `updateMany(ids)` | ✅ Sí                    | Usa la clave primaria configurada                                |
| `touchMany(ids)`  | ✅ Sí                    | Usa la clave primaria configurada                                |
| `createMany()`    | ✅ En MySQL/MSSQL        | El mecanismo alternativo obtiene las filas insertadas por clave primaria |

:::tip{title="Claves primarias UUID"}
Para tablas con UUID o claves primarias personalizadas, configura `primaryKeyColumn`:

```typescript
timestampsPlugin({
  primaryKeyColumn: 'uuid' // All methods will use this column for WHERE clauses
})
```
:::

### Ejemplos de configuración {#configuration-examples}

```typescript
// Custom column names
timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps
timestampsPlugin({
  dateFormat: 'unix',
  getTimestamp: () => Date.now()
})

// Only specific tables
timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Custom timestamp source
timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Custom primary key (affects all ID-based operations)
timestampsPlugin({
  primaryKeyColumn: 'user_id' // touch(), updateMany(), touchMany() will all use user_id
})
```

## Métodos añadidos {#added-methods}

Además de los métodos siguientes, el plugin envuelve de forma transparente los métodos `create()`, `update()`, `bulkCreate()` y `bulkUpdate()` del repositorio base (cuando están presentes), de modo que tanto las escrituras de una sola fila como las masivas reciben la misma inyección de marcas de tiempo — no hace falta ninguna llamada adicional.

### Consultas por rango de fechas {#date-range-queries}

| Método                           | Descripción                                |
| -------------------------------- | ------------------------------------------ |
| `findCreatedAfter(date)`         | Registros creados después de la fecha      |
| `findCreatedBefore(date)`        | Registros creados antes de la fecha        |
| `findCreatedBetween(start, end)` | Registros creados en el rango              |
| `findUpdatedAfter(date)`         | Registros actualizados después de la fecha |

### Registros recientes {#recent-records}

| Método                        | Descripción                                        |
| ----------------------------- | -------------------------------------------------- |
| `findRecentlyCreated(limit?)` | Creados más recientemente (por defecto: 10)        |
| `findRecentlyUpdated(limit?)` | Actualizados más recientemente (por defecto: 10)   |

### Operaciones por lotes {#batch-operations}

| Método                   | Descripción                              | Devuelve |
| ------------------------ | ---------------------------------------- | -------- |
| `createMany(inputs)`     | Crear con marcas de tiempo automáticas   | `T[]`    |
| `updateMany(ids, input)` | Actualizar con marcas de tiempo automáticas | `T[]` |
| `touchMany(ids)`         | Actualizar solo las marcas de tiempo     | `void`   |

### Utilidades {#utilities}

| Método                              | Descripción                         | Devuelve                                   |
| ----------------------------------- | ----------------------------------- | ------------------------------------------ |
| `touch(id)`                         | Actualizar solo `updated_at`        | `void`                                     |
| `createWithoutTimestamps(input)`    | Crear omitiendo el plugin           | `T`                                        |
| `updateWithoutTimestamp(id, input)` | Actualizar omitiendo el plugin      | `T`                                        |
| `getTimestampColumns()`             | Obtener nombres de las columnas     | `{ createdAt: string; updatedAt: string }` |

## Ejemplos de uso {#usage-examples}

### Registros recientes {#recent-records-1}

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)

// Get recently updated
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Consultas por rango de fechas {#date-range-queries-1}

```typescript
// Posts from last week
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)

// Posts in date range
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')

// Recently modified posts
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Touch (seguimiento de última actividad) {#touch-last-activity-tracking}

```typescript
// Update user's last activity
await userRepo.touch(userId)

// User's updated_at now reflects last activity
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

### Operaciones por lotes {#batch-operations-1}

```typescript
// Create many with automatic timestamps
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])

// Update many - respects primaryKeyColumn configuration, returns updated records
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })

// Touch many - respects primaryKeyColumn configuration
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Omitir las marcas de tiempo {#bypassing-timestamps}

```typescript
// Create without automatic timestamps
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})

// Update without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

## Compatibilidad con bases de datos {#database-compatibility}

El plugin de marcas de tiempo gestiona las diferencias específicas de cada base de datos en la forma en que se devuelven los registros tras las operaciones INSERT:

### Soporte de la cláusula RETURNING {#returning-clause-support}

| Base de datos | Soporte de RETURNING | Comportamiento                                                           |
| ------------- | -------------------- | ------------------------------------------------------------------------ |
| PostgreSQL    | ✅ Soporte completo  | Único `INSERT ... RETURNING *`                                           |
| SQLite        | ✅ 3.35+             | Único `INSERT ... RETURNING *`                                           |
| MySQL         | ❌ No soportado      | Mecanismo alternativo: insertar y luego consultar fila por fila          |
| MSSQL         | ❌ No utilizado      | Mecanismo alternativo: insertar y luego consultar fila por fila (el plugin no usa la cláusula OUTPUT) |

### Cómo funciona el mecanismo alternativo {#how-the-fallback-works}

En los dialectos sin soporte de `RETURNING` (MySQL, MSSQL), `createMany()` recurre a insertar las filas **una por una** y recuperar cada fila insertada mediante su clave primaria:

```typescript
// PostgreSQL/SQLite: single bulk query with RETURNING
const rows = await db.insertInto('posts').values(allRows).returningAll().execute()

// MySQL/MSSQL fallback: two queries PER ROW (2N total)
for (const item of allRows) {
  const result = await db.insertInto('posts').values(item).executeTakeFirst()
  // Fetch by insertId (auto-increment PKs) or by the PK value from the input
  const row = await db
    .selectFrom('posts')
    .selectAll()
    .where('id', '=', Number(result.insertId))
    .executeTakeFirst()
}
```

**Implicaciones de rendimiento:**
- MySQL/MSSQL: `createMany()` ejecuta 2 consultas por fila (inserción + lectura) — 2N viajes de ida y vuelta para N filas
- PostgreSQL/SQLite: `createMany()` es un único INSERT masivo con `RETURNING`
- Considera usar valores por defecto de la base de datos para las marcas de tiempo en escenarios de alto rendimiento con MySQL/MSSQL

## Esquema de base de datos {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Rendimiento {#performance}

El plugin de marcas de tiempo añade una sobrecarga mínima:

| Operación                        | Sobrecarga                                          |
| -------------------------------- | --------------------------------------------------- |
| create                           | +0.1ms                                              |
| update                           | +0.1ms                                              |
| findRecentlyCreated              | +0.2ms                                              |
| createMany (PostgreSQL/SQLite)   | Único INSERT masivo con RETURNING                   |
| createMany (MySQL/MSSQL)         | 2 consultas por fila (inserción + lectura por clave primaria) |

## Validación de esquema (opcional) {#schema-validation-optional}

La configuración del plugin puede validarse con Zod mediante la subruta `/schema`:

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true
})
```

:::tip
El paquete principal `@kysera/timestamps` funciona sin tener Zod instalado. Importa desde `/schema` solo si necesitas validación en tiempo de ejecución.
:::

## Buenas prácticas {#best-practices}

### 1. Indexar las columnas de marcas de tiempo {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Usar para el seguimiento de actividad {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Combinar con otros plugins {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

## Véase también {#see-also}

- [Referencia de la API de @kysera/timestamps](/es/docs/api/timestamps)
- [Guía del plugin de auditoría](/es/docs/plugins/audit)
