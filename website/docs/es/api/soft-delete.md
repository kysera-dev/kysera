---
symbols:
  - SoftDeleteOptionsSchema
  - SoftDeleteOptionsSchemaType
title: "@kysera/soft-delete"
description: "Referencia de la API del plugin de eliminación lógica"
slug: "/es/docs/api/soft-delete"
locale: "es"
canonicalId: "api/soft-delete"
canonicalSha256: "6d3cdae8cb87b890"
---

# @kysera/soft-delete {#kysera-soft-delete}

Plugin de eliminación lógica para Kysera: marca registros como eliminados sin borrarlos de forma permanente de la base de datos.

## Instalación {#installation}

```bash
npm install @kysera/soft-delete
```

## Resumen {#overview}

| Métrica               | Valor                                                 |
| --------------------- | ----------------------------------------------------- |
| **Tamaño del bundle** | ~4 KB (minificado)                                    |
| **Dependencias**      | @kysera/core                                          |
| **Dependencias peer** | @kysera/executor, kysely >=0.29.0, zod (opcional)     |

## Exportaciones {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { softDeletePlugin } from './index'

// Types
export type { SoftDeleteOptions, SoftDeleteMethods, SoftDeleteRepository }

// Zod schema (optional, requires Zod) - only via the /schema subpath
export { SoftDeleteOptionsSchema, type SoftDeleteOptionsSchemaType } from './schema'
```

:::info{title="Exportación separada"}
`SoftDeleteOptionsSchema` y `SoftDeleteOptionsSchemaType` **no** se exportan desde la raíz del paquete. Impórtalos desde `@kysera/soft-delete/schema`; esto mantiene a Zod como una dependencia opcional.
:::

## Arquitectura {#architecture}

El plugin de eliminación lógica utiliza la **Capa de Ejecución Unificada** (`@kysera/executor`) para funcionar tanto con el patrón **Repository** como con el patrón **DAL**:

- **Interfaz de plugin**: Implementa la interfaz estándar `Plugin` de `@kysera/executor`
- **Interceptación de consultas**: Utiliza el hook `interceptQuery()` para filtrar los registros eliminados lógicamente en consultas SELECT y acotar el alcance de filas en sentencias UPDATE/DELETE
- **Extensiones de repositorio**: Utiliza el hook `extendRepository()` para añadir métodos de eliminación lógica a los repositorios
- **Exclusión con ámbito definido**: Utiliza el canal `withPluginMetadata()` del ejecutor cuando una consulta debe ver filas eliminadas lógicamente, manteniendo activos todos los demás plugins

### Cómo funciona {#how-it-works}

1. El ejecutor envuelve Kysely con un Proxy que intercepta las llamadas a `.selectFrom()`, `.updateTable()` y `.deleteFrom()`
2. Cuando se construye una consulta, se invoca el hook `interceptQuery()` del plugin
3. El plugin añade `WHERE deleted_at IS NULL` al constructor de consultas, filtrando los resultados SELECT y acotando el alcance de filas de UPDATE/DELETE
4. Se ejecuta la consulta filtrada
5. Esto funciona automáticamente **tanto en el patrón Repository como en el patrón DAL**

## softDeletePlugin {#softdeleteplugin}

Crea una instancia del plugin de eliminación lógica.

<!-- doc-snippet: skip -->
```typescript
function softDeletePlugin(options?: SoftDeleteOptions): Plugin
```

### SoftDeleteOptions {#softdeleteoptions}

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp.
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include soft-deleted records by default in queries.
   * When false, soft-deleted records are automatically filtered out.
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete.
   * If not provided, all tables are assumed to support it.
   * Takes precedence over excludeTables when both are provided.
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete.
   * Ignored if the `tables` whitelist is provided.
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records.
   * Tables with different primary key names can be configured.
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations.
   * Uses KyseraLogger interface from @kysera/core.
   * @default silentLogger
   */
  logger?: KyseraLogger
}
```

### Ejemplos de configuración {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

// Default configuration
const plugin = softDeletePlugin()

// Custom column name
const plugin = softDeletePlugin({
  deletedAtColumn: 'removed_at'
})

// UUID primary key
const plugin = softDeletePlugin({
  primaryKeyColumn: 'uuid'
})

// Only specific tables
const plugin = softDeletePlugin({
  tables: ['users', 'posts', 'comments']
})

// Include deleted by default (not recommended)
const plugin = softDeletePlugin({
  includeDeleted: true
})

// Custom logger
import { consoleLogger, createPrefixedLogger } from '@kysera/core'
const plugin = softDeletePlugin({
  logger: createPrefixedLogger('soft-delete', consoleLogger)
})
```

## Patrón Repository {#repository-pattern}

Cuando se utiliza con `@kysera/repository`, el plugin extiende los repositorios con métodos adicionales.

### Configuración con Repository {#setup-with-repository}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [
  softDeletePlugin({
    deletedAtColumn: 'deleted_at',
    tables: ['users', 'posts']
  })
])

const userRepo = orm.createRepository(createUserRepository)

// Automatic filtering - findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// Soft delete operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
```

### Interfaz SoftDeleteMethods {#softdeletemethods-interface}

Los repositorios se extienden con estos métodos:

```typescript
interface SoftDeleteMethods<T> {
  // Single record operations
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>

  // Query methods
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>

  // Bulk operations
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

### softDelete {#softdelete}

Elimina lógicamente un registro estableciendo la marca de tiempo `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async softDelete(id: number | string): Promise<T>
```

**Parámetros:**

- `id` - Clave primaria del registro

**Devuelve:** El registro eliminado lógicamente con `deleted_at` establecido

**Lanza:** `NotFoundError` si el registro no existe

**Ejemplo:**

```typescript
const deletedUser = await userRepo.softDelete(userId)
console.log(deletedUser.deleted_at) // Date timestamp
```

### restore {#restore}

Restaura un registro eliminado lógicamente limpiando la marca de tiempo `deleted_at`.

<!-- doc-snippet: skip -->
```typescript
async restore(id: number | string): Promise<T>
```

**Parámetros:**

- `id` - Clave primaria del registro

**Devuelve:** El registro restaurado con `deleted_at` establecido en null

**Lanza:**

- `NotFoundError` si el registro no existe
- `RecordNotDeletedError` si el registro existe pero no está eliminado lógicamente
- `SoftDeleteError` si el registro desaparece en medio de la restauración (condición de carrera)

Las tres clases de error se exportan desde `@kysera/core`.

**Ejemplo:**

```typescript
const restoredUser = await userRepo.restore(userId)
console.log(restoredUser.deleted_at) // null
```

### hardDelete {#harddelete}

Elimina de forma permanente un registro de la base de datos (omite la eliminación lógica).

<!-- doc-snippet: skip -->
```typescript
async hardDelete(id: number | string): Promise<void>
```

**Parámetros:**

- `id` - Clave primaria del registro

**Ejemplo:**

```typescript
await userRepo.hardDelete(userId)
// Record is permanently removed from database
```

### findWithDeleted {#findwithdeleted}

Busca un registro por ID incluyendo los registros eliminados lógicamente.

<!-- doc-snippet: skip -->
```typescript
async findWithDeleted(id: number | string): Promise<T | null>
```

**Parámetros:**

- `id` - Clave primaria del registro

**Devuelve:** El registro o `null` si no se encuentra

**Ejemplo:**

<!-- doc-snippet: skip -->
```typescript
// Regular findById excludes soft-deleted
const user = await userRepo.findById(userId) // null if soft-deleted

// findWithDeleted includes soft-deleted
const user = await userRepo.findWithDeleted(userId) // Returns even if soft-deleted
```

### findAllWithDeleted {#findallwithdeleted}

Busca todos los registros incluyendo los eliminados lógicamente.

<!-- doc-snippet: skip -->
```typescript
async findAllWithDeleted(): Promise<T[]>
```

**Devuelve:** Array con todos los registros, incluidos los eliminados lógicamente

**Ejemplo:**

```typescript
// Regular findAll excludes soft-deleted
const activeUsers = await userRepo.findAll()

// findAllWithDeleted includes soft-deleted
const allUsers = await userRepo.findAllWithDeleted()
```

### findDeleted {#finddeleted}

Busca únicamente los registros eliminados lógicamente.

<!-- doc-snippet: skip -->
```typescript
async findDeleted(): Promise<T[]>
```

**Devuelve:** Array únicamente con los registros eliminados lógicamente

**Ejemplo:**

```typescript
const deletedUsers = await userRepo.findDeleted()
console.log(`${deletedUsers.length} users in trash`)
```

### softDeleteMany {#softdeletemany}

Elimina lógicamente múltiples registros en una sola consulta (operación en lote).

<!-- doc-snippet: skip -->
```typescript
async softDeleteMany(ids: (number | string)[]): Promise<T[]>
```

**Parámetros:**

- `ids` - Array de claves primarias

**Devuelve:** Array de registros eliminados lógicamente

**Nota:** Si no se encuentran algunos ID, se registra una advertencia y se devuelven resultados parciales. La operación no lanza errores por registros faltantes: quien llama puede comprobar la longitud del array devuelto para detectar registros faltantes.

**Ejemplo:**

```typescript
const deleted = await userRepo.softDeleteMany([1, 2, 3, 4, 5])
console.log(`Soft-deleted ${deleted.length} users`)

// Check for missing records
if (deleted.length < 5) {
  console.warn('Some records were not found')
}
```

### restoreMany {#restoremany}

Restaura múltiples registros eliminados lógicamente en una sola consulta (operación en lote).

<!-- doc-snippet: skip -->
```typescript
async restoreMany(ids: (number | string)[]): Promise<T[]>
```

**Parámetros:**

- `ids` - Array de claves primarias

**Devuelve:** Array de registros restaurados

**Ejemplo:**

```typescript
const restored = await userRepo.restoreMany([1, 2, 3])
console.log(`Restored ${restored.length} users`)
```

### hardDeleteMany {#harddeletemany}

Elimina de forma permanente múltiples registros en una sola consulta (operación en lote).

<!-- doc-snippet: skip -->
```typescript
async hardDeleteMany(ids: (number | string)[]): Promise<void>
```

**Parámetros:**

- `ids` - Array de claves primarias

**Ejemplo:**

```typescript
await userRepo.hardDeleteMany([1, 2, 3])
// Records are permanently removed from database
```

## Patrón DAL {#dal-pattern}

El plugin funciona sin problemas con `@kysera/dal` a través de la capa de ejecución unificada.

### Configuración con DAL {#setup-with-dal}

```typescript standalone
import { createQuery, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

async function createReader(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const ctx = createContext<Database>(executor)
  return (id: number) => getUser(ctx, id)
}
```

### Soporte de transacciones (DAL) {#transaction-support-dal}

Los plugins se propagan automáticamente a las transacciones:

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Both queries automatically filter soft-deleted records
})
```

### Omitir filtros (DAL) {#bypassing-filters-dal}

Para incluir filas eliminadas lógicamente en consultas DAL, deriva un ejecutor con ámbito de metadatos
mediante `withPluginMetadata()` — solo se desactiva el filtro de eliminación lógica, y
todos los demás plugins (RLS, marcas de tiempo, ...) permanecen activos:

```typescript
import { withPluginMetadata } from '@kysera/executor'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  // This query includes soft-deleted records
  ctx.db.selectFrom('users').selectAll().execute()
)

const allUsers = await getAllUsers(withDeleted)
```

:::warning{title="Evita usar getRawDb() para esto"}
`getRawDb()` omite **todos** los interceptores de plugins, no solo el de eliminación lógica. Con
un plugin RLS instalado también elimina el filtrado por tenant, lo que provoca una fuga de datos
entre tenants. Usa `withPluginMetadata()` para exclusiones con ámbito definido.
:::

## Patrón CQRS-lite {#cqrs-lite-pattern}

Combina Repository (escrituras) y DAL (lecturas) con plugins compartidos:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Filtrado automático de consultas {#automatic-query-filtering}

El plugin filtra automáticamente los registros eliminados lógicamente en las consultas SELECT:

```typescript
// This query automatically adds WHERE deleted_at IS NULL
const users = await userRepo.findAll()

// Equivalent SQL:
// SELECT * FROM users WHERE deleted_at IS NULL

// To include soft-deleted records:
const allUsers = await userRepo.findAllWithDeleted()
// SELECT * FROM users
```

## Implementación de interceptación de consultas {#query-interception-implementation}

El plugin utiliza `interceptQuery()` de la interfaz `Plugin` de `@kysera/executor`:

<!-- doc-snippet: skip -->
```typescript
// Simplified plugin implementation
{
  name: '@kysera/soft-delete',
  version: '0.10.7', // injected from package.json at build time

  interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
    // Filter SELECT/UPDATE/DELETE when not explicitly including deleted
    if (
      ['select', 'update', 'delete'].includes(context.operation) &&
      !context.metadata['includeDeleted'] &&
      !includeDeleted
    ) {
      return qb.where(`${context.table}.${deletedAtColumn}`, 'is', null)
    }
    return qb
  },

  extendRepository<T>(repo: T): T {
    // Add softDelete, restore, hardDelete methods...
  }
}
```

**Cómo funciona:**

1. `createExecutor` envuelve Kysely con un Proxy
2. Cuando se llama a `.selectFrom()`, `.updateTable()` o `.deleteFrom()`, se invoca el hook `interceptQuery()` del plugin
3. Se aplica el filtro `WHERE deleted_at IS NULL` al constructor de consultas, filtrando los resultados SELECT y acotando el alcance de filas de UPDATE/DELETE
4. Se ejecuta la consulta modificada
5. Funciona automáticamente **tanto en el patrón Repository como en el patrón DAL**

## Patrón de sobrescritura de métodos {#method-override-pattern}

**IMPORTANTE**: La eliminación lógica en sí utiliza el patrón de **sobrescritura de métodos** — un `DELETE` nunca se convierte de forma silenciosa:

- ✅ **Las consultas SELECT** se filtran automáticamente para excluir los registros eliminados lógicamente
- ✅ **Las sentencias UPDATE/DELETE** se acotan con `deleted_at IS NULL` (las filas eliminadas lógicamente son intocables)
- ❌ **Las operaciones DELETE** NO se convierten automáticamente en eliminaciones lógicas
- ✅ Usa explícitamente el método `softDelete()` en lugar de `delete()`
- ✅ Usa el método `hardDelete()` para omitir la eliminación lógica y realizar un DELETE real

Este diseño es intencional por simplicidad y explicitud.

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId) // Permanently deletes!

// ✅ CORRECT - use softDelete()
await userRepo.softDelete(userId) // Sets deleted_at

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId) // Permanently deletes
```

## Soporte de transacciones {#transaction-support}

Las operaciones de eliminación lógica respetan las propiedades ACID y funcionan correctamente con transacciones.

### Transacciones con el patrón Repository {#repository-pattern-transactions}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

function archiveUsers(db: Kysely<Database>) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<User>
    await users.softDelete(1)
    await users.softDeleteMany([2, 3, 4])
  })
}
```

### Transacciones con el patrón DAL {#dal-pattern-transactions}

```typescript
await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)

  // Soft-delete filter is automatically applied
  const posts = await getUserPosts(txCtx, userId)
})
```

### Patrón de eliminación lógica en cascada {#cascade-soft-delete-pattern}

Para entidades relacionadas, implementa manualmente la eliminación lógica en cascada:

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

## withPluginMetadata() - Exclusión con ámbito definido {#withpluginmetadata---scoped-opt-out}

Los métodos de extensión que deben alcanzar filas eliminadas lógicamente (`restore()`,
`findAllWithDeleted()`, `findDeleted()`, ...) derivan un ejecutor con ámbito de metadatos
mediante `withPluginMetadata()` de `@kysera/executor`. Solo el filtro de eliminación lógica
reacciona a los metadatos; todos los demás plugins permanecen activos:

```typescript standalone
import { withPluginMetadata, type KyseraExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

const list = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

function createReaders(executor: KyseraExecutor<Database>) {
  const withDeleted = withPluginMetadata<Database>(executor, { includeDeleted: true })
  return {
    active: () => list(executor),
    // Both reads still pass through every other interceptor, including RLS.
    includingDeleted: () => list(withDeleted),
    findWithDeleted: (id: number) =>
      withDeleted.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
  }
}
```

:::warning{title="¿Por qué no usar getRawDb()?"}
La vía de escape anterior con `getRawDb()` omitía **todos** los plugins; combinada con RLS,
`findAllWithDeleted()` filtraba filas de otros tenants. `getRawDb()` sigue estando
disponible para componentes internos genuinamente libres de plugins, pero las exclusiones con ámbito definido deben usar
`withPluginMetadata()`.
:::

## Esquema de base de datos {#database-schema}

Asegúrate de que tus tablas tengan la columna `deleted_at`:

```sql
-- PostgreSQL
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMP DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at) WHERE deleted_at IS NULL;

-- MySQL
ALTER TABLE users ADD COLUMN deleted_at DATETIME DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);

-- SQLite
ALTER TABLE users ADD COLUMN deleted_at TEXT DEFAULT NULL;
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

## Tipos de TypeScript {#typescript-types}

### SoftDeleteRepository {#softdeleterepository}

```typescript
type SoftDeleteRepository<
  Entity,
  BaseRepo extends object = Record<string, never>
> = BaseRepo & SoftDeleteMethods<Entity>
```

El segundo parámetro es el tipo de tu repositorio base — el resultado combina sus métodos con `SoftDeleteMethods<Entity>`:

```typescript
type UserRepoWithSoftDelete = SoftDeleteRepository<User, Repository<User, Database>>
```

### Tipo de esquema de base de datos {#database-schema-type}

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  name: string
  deleted_at: Date | null // Must be nullable
}
```

### Tipo de plugin {#plugin-type}

```typescript
const plugin: Plugin = softDeletePlugin({
  deletedAtColumn: 'deleted_at',
  tables: ['users', 'posts']
})
```

## Consideraciones de rendimiento {#performance-considerations}

### Operaciones en lote {#batch-operations}

Las operaciones en lote utilizan consultas únicas eficientes:

| Registros | Tiempo en bucle | Tiempo en lote | Aceleración |
| --------- | --------------- | -------------- | ----------- |
| 10        | 200ms           | 15ms           | 13x         |
| 100       | 2000ms          | 20ms           | 100x        |
| 1000      | 20000ms         | 50ms           | 400x        |

### Índice parcial (PostgreSQL) {#partial-index-postgresql}

```sql
-- Optimizes queries for active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;
```

### Rendimiento de consultas {#query-performance}

El filtro de eliminación lógica añade una sobrecarga mínima:

<!-- doc-snippet: skip -->
```typescript
// Automatic filter adds WHERE clause
SELECT * FROM users WHERE deleted_at IS NULL

// With index, this is very fast (index-only scan)
```

## Mejores prácticas {#best-practices}

### 1. Usa deleted_at anulable {#1-use-nullable-deleted_at}

```typescript
interface UsersTable {
  deleted_at: Date | null // ✅ Must be nullable
}
```

### 2. Gestiona la eliminación en cascada {#2-handle-cascade-delete}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'

interface Database {
  users: { id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

function archiveUser(db: Kysely<Database>, userId: number) {
  return db.transaction().execute(async trx => {
    const orm = await createORM<Database>(trx, [softDeletePlugin()])
    const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
    const children = posts as typeof posts & SoftDeleteMethods<Database['posts']>
    const parent = users as typeof users & SoftDeleteMethods<Database['users']>
    const active = await children.find({ where: { user_id: userId } })
    if (active.length) await children.softDeleteMany(active.map(post => post.id))
    return parent.softDelete(userId)
  })
}
```

### 3. Limpia registros antiguos {#3-clean-up-old-records}

```typescript
// Periodically hard delete old soft-deleted records
const cutoffDate = new Date()
cutoffDate.setDate(cutoffDate.getDate() - 90)

await db.deleteFrom('users').where('deleted_at', '<', cutoffDate).execute()
```

### 4. Combina con otros plugins {#4-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  softDeletePlugin(), // Soft delete
  timestampsPlugin(), // Automatic timestamps
  auditPlugin() // Audit logging
])
```

### 5. Usa métodos explícitos {#5-use-explicit-methods}

```typescript
// ❌ WRONG - delete() does NOT soft delete
await userRepo.delete(userId)

// ✅ CORRECT - use softDelete() explicitly
await userRepo.softDelete(userId)

// ✅ CORRECT - use hardDelete() for permanent deletion
await userRepo.hardDelete(userId)
```

## Manejo de errores {#error-handling}

```typescript
import { NotFoundError } from '@kysera/core'

try {
  await userRepo.softDelete(userId)
} catch (error) {
  if (error instanceof NotFoundError) {
    console.error(error.message) // 'Record not found'
    console.error(error.detail) // '{"id":123}' — JSON string of the lookup filters
  }
}
```

## Ejemplos completos {#complete-examples}

### Ejemplo con patrón Repository {#repository-pattern-example}

```typescript standalone
import { createORM } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function userRepository(db: Kysely<Database>) {
  const orm = await createORM(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  return base as typeof base & SoftDeleteMethods<Database['users']>
}

async function compare(db: Kysely<Database>, id: number) {
  const users = await userRepository(db)
  await users.softDelete(id)
  const active = await users.findAll()
  const includingDeleted = await users.findAllWithDeleted()
  await users.restore(id)
  return { active, includingDeleted }
}
```

### Ejemplo con patrón DAL {#dal-pattern-example}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Define queries
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Execute queries
const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Scoped opt-out: soft-delete filter off, all other plugins stay active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const allUsers = await getAllUsers(withDeleted) // Includes soft-deleted
```

### Ejemplo CQRS-lite {#cqrs-lite-example}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  posts: { id: number; user_id: number; deleted_at: Date | null }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users')
    .leftJoin('posts', join => join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null))
    .where('users.id', '=', id)
    .select(['users.id', 'users.name'])
    .select(eb => eb.fn.count('posts.id').as('post_count'))
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirstOrThrow()
)

async function rename(db: Kysely<Database>, id: number, name: string) {
  const orm = await createORM(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).update(id, { name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

## Véase también {#see-also}

- [Guía del plugin de eliminación lógica](/es/docs/plugins/soft-delete)
- [@kysera/executor](/es/docs/api/executor) - Capa de ejecución unificada
- [@kysera/repository](/es/docs/api/repository) - Patrón Repository
- [@kysera/dal](/es/docs/api/dal) - Capa de acceso a datos
- [@kysera/audit](/es/docs/api/audit) - Registro de auditoría
