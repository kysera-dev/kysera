---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Referencia de la API del plugin de marcas de tiempo automáticas"
slug: "/es/docs/api/timestamps"
locale: "es"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Plugin de gestión automática de marcas de tiempo para Kysera: administra automáticamente las marcas de tiempo `created_at` y `updated_at` en tus entidades.

## Instalación {#installation}

```bash
npm install @kysera/timestamps
```

## Descripción general {#overview}

| Métrica                    | Valor                                                                             |
| -------------------------- | --------------------------------------------------------------------------------- |
| **Tamaño del bundle**      | ~4 KB (minificado)                                                                |
| **Dependencias**           | @kysera/core                                                                      |
| **Dependencias pares**     | @kysera/executor, kysely >=0.29.0, @kysera/repository (opcional), zod (opcional)  |

## Exportaciones {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Crea una instancia del plugin de marcas de tiempo.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Ejemplos de configuración {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Métodos del repositorio {#repository-methods}

Cuando el plugin de marcas de tiempo extiende un repositorio, se añaden los siguientes métodos:

### Interfaz TimestampMethods {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Consultas por rango de fechas {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Busca registros creados después de una fecha específica.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Parámetros:**

- `date` - Objeto Date o cadena ISO

**Ejemplo:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Busca registros creados antes de una fecha específica.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Ejemplo:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Busca registros creados dentro de un rango de fechas.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Ejemplo:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Busca registros actualizados después de una fecha específica.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Ejemplo:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Registros recientes {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Obtiene los registros creados más recientemente.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Parámetros:**

- `limit` - Número máximo de registros (por defecto: 10)

**Ejemplo:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Obtiene los registros actualizados más recientemente.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Ejemplo:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Operaciones por lotes {#batch-operations}

:::info{title="bulkCreate y bulkUpdate también se envuelven"}
Cuando el repositorio base proporciona `bulkCreate()` y `bulkUpdate()`, el plugin también los sobrescribe: las escrituras masivas reciben las mismas marcas de tiempo que las operaciones de una sola fila, sin necesidad de llamadas adicionales.
:::

#### createMany {#createmany}

Crea múltiples registros con marcas de tiempo automáticas.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Ejemplo:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Actualiza múltiples registros con `updated_at` automático. Utiliza el `primaryKeyColumn` configurado para la cláusula WHERE.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Devuelve:** Arreglo de registros actualizados.

**Ejemplo:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Actualiza únicamente las marcas de tiempo de múltiples registros. Utiliza el `primaryKeyColumn` configurado para la cláusula WHERE.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Ejemplo:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Utilidades {#utilities}

#### touch {#touch}

Actualiza únicamente la marca de tiempo `updated_at` de un registro. Utiliza el `primaryKeyColumn` configurado para la cláusula WHERE.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Parámetros:**

- `id` - Clave primaria del registro (numérica)

**Devuelve:** void (actualiza el registro en su lugar)

**Ejemplo:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Crea un registro omitiendo la asignación automática de marcas de tiempo.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Ejemplo:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Actualiza un registro sin modificar `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Ejemplo:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Obtiene los nombres de columna configurados.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Ejemplo:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Asignación automática de marcas de tiempo {#automatic-timestamp-setting}

### Al crear {#on-create}

El plugin asigna automáticamente `created_at` al insertar registros:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Al actualizar {#on-update}

El plugin asigna automáticamente `updated_at` al actualizar registros:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Cómo funciona {#how-it-works}

El plugin **no tiene interceptor de consultas** — funciona completamente a través del hook `extendRepository()`. Cuando se crea un repositorio, el plugin sobrescribe sus métodos de escritura para que las marcas de tiempo se inyecten en los datos de entrada antes de que se ejecute el método original:

- `create()`, `createMany()` y `bulkCreate()` establecen `created_at` (y `updated_at` cuando `setUpdatedAtOnInsert` es true)
- `update()`, `updateMany()` y `bulkUpdate()` establecen `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Debido a que el plugin envuelve los métodos del repositorio en lugar de interceptar consultas, las escrituras realizadas directamente a través del ejecutor o la DAL (`executor.insertInto(...)`, consultas Kysely sin procesar) **no** reciben marcas de tiempo — solo los métodos del repositorio.

## Uso con el contenedor de plugins {#usage-with-plugin-container}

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

## Tipos de TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Tipo de esquema de base de datos {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Rendimiento {#performance}

El plugin de marcas de tiempo añade una sobrecarga mínima:

| Operación           | Sobrecarga                                                                        |
| ------------------- | --------------------------------------------------------------------------------- |
| create              | +0.1ms                                                                            |
| update              | +0.1ms                                                                            |
| findRecentlyCreated | +0.2ms                                                                            |
| createMany          | Un único INSERT masivo en PostgreSQL/SQLite; respaldo fila por fila en MySQL/MSSQL |

`createMany()` ejecuta un único `INSERT ... RETURNING` masivo en PostgreSQL y SQLite. MySQL y MSSQL no soportan `RETURNING`, por lo que recurre a insertar fila por fila y recuperar cada registro por su clave primaria — dos consultas por registro, por lo que el costo crece linealmente con la cantidad.

## Soporte para columna de clave primaria {#primary-key-column-support}

La opción `primaryKeyColumn` se utiliza en todos los métodos basados en ID:

| Método            | ¿Respeta `primaryKeyColumn`?     |
| ----------------- | -------------------------------- |
| `create()`        | N/A                              |
| `update()`        | N/A                              |
| `touch(id)`       | ✅ Sí                            |
| `updateMany(ids)` | ✅ Sí                            |
| `touchMany(ids)`  | ✅ Sí                            |
| `createMany()`    | ✅ Sí (para respaldo en MySQL)   |

## Mejores prácticas {#best-practices}

### 1. Indexa las columnas de marcas de tiempo {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Úsalo para seguimiento de actividad {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Combínalo con otros plugins {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Excluye las tablas del sistema {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Validación de esquema (opcional) {#schema-validation-optional}

El plugin de marcas de tiempo proporciona esquemas de Zod opcionales para la validación de la configuración. Esto resulta útil para herramientas CLI, análisis de archivos de configuración y validación en tiempo de ejecución.

:::info{title="Exportación independiente"}
Los esquemas se exportan desde `@kysera/timestamps/schema` para mantener Zod como una dependencia opcional. La exportación principal `@kysera/timestamps` funciona sin Zod instalado.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Esquema de Zod para validar la configuración `TimestampsOptions`.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Campos del esquema {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Inferencia de tipos {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## Véase también {#see-also}

- [Guía del plugin de marcas de tiempo](/es/docs/plugins/timestamps)
- [@kysera/repository](/es/docs/api/repository)
- [@kysera/soft-delete](/es/docs/api/soft-delete)
