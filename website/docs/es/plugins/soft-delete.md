---
title: "Borrado lógico"
description: "Plugin de borrado lógico para Kysera"
slug: "/es/docs/plugins/soft-delete"
locale: "es"
canonicalId: "plugins/soft-delete"
canonicalSha256: "44b72c427e94d5ab"
---

# Plugin de borrado lógico {#soft-delete-plugin}

Marca registros como eliminados sin quitarlos permanentemente de la base de datos. El filtrado de borrado lógico funciona automáticamente tanto con el patrón **Repository** como con el patrón **DAL** a través de la capa unificada `@kysera/executor`.

## Instalación {#installation}

```bash
npm install @kysera/soft-delete
```

## Inicio rápido {#quick-start}

### Patrón Repository {#repository-pattern}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

const userRepo = orm.createRepository(createUserRepository)

// Soft delete (sets deleted_at timestamp)
await userRepo.softDelete(userId)

// Find only active users (automatic filtering)
const activeUsers = await userRepo.findAll()

// Find including deleted
const allUsers = await userRepo.findAllWithDeleted()

// Restore a soft-deleted user
await userRepo.restore(userId)

// Permanently delete
await userRepo.hardDelete(userId)
```

### Patrón DAL {#dal-pattern}

```typescript
import { createQuery, createContext } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// DAL queries automatically filter soft-deleted records
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const ctx = createContext(executor)
const activeUsers = await getActiveUsers(ctx) // Excludes soft-deleted

// Per-query opt-out: derive an executor whose queries include deleted rows
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(createContext(withDeleted)) // Includes soft-deleted
```

## Configuración {#configuration}

Todas las opciones son opcionales y cuentan con valores predeterminados razonables:

```typescript
interface SoftDeleteOptions {
  /**
   * Column name for soft delete timestamp
   * @default 'deleted_at'
   */
  deletedAtColumn?: string

  /**
   * Include deleted records by default in queries
   * When false, soft-deleted records are automatically filtered out
   * @default false
   */
  includeDeleted?: boolean

  /**
   * List of tables that support soft delete
   * If not provided, all tables are assumed to support it
   * Takes precedence over excludeTables when both are provided
   * @example ['users', 'posts', 'comments']
   */
  tables?: string[]

  /**
   * Tables that should be excluded from soft delete
   * Ignored if the `tables` whitelist is provided
   * @example ['migrations', 'sessions']
   */
  excludeTables?: string[]

  /**
   * Primary key column name used for identifying records
   * @default 'id'
   * @example 'uuid', 'user_id', 'post_id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   * @default silentLogger (no output)
   */
  logger?: KyseraLogger
}
```

### Ejemplos de configuración {#configuration-examples}

```typescript
// Custom deleted column name
softDeletePlugin({ deletedAtColumn: 'removed_at' })

// UUID primary key
softDeletePlugin({ primaryKeyColumn: 'uuid' })

// Table whitelist (only these tables support soft delete)
softDeletePlugin({ tables: ['users', 'posts', 'comments'] })

// Include deleted by default (requires explicit filtering)
softDeletePlugin({ includeDeleted: true })

// Enable logging
import { consoleLogger } from '@kysera/core'
softDeletePlugin({ logger: consoleLogger })
```

## Extensiones de repositorio {#repository-extensions}

El plugin añade los siguientes métodos a los repositorios creados con `@kysera/repository`:

### Operaciones de registro único {#single-record-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDelete(id: number | string): Promise<T>
  restore(id: number | string): Promise<T>
  hardDelete(id: number | string): Promise<void>
  findWithDeleted(id: number | string): Promise<T | null>
}
```

| Método                | Descripción                                                                                                                               | Devuelve                    | Lanza                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------- |
| `softDelete(id)`      | Establece deleted_at en la hora actual (marca de tiempo generada en el cliente con formato del dialecto — no `CURRENT_TIMESTAMP` de SQL)  | Registro con borrado lógico | `NotFoundError` si el registro no existe                                           |
| `restore(id)`         | Establece deleted_at en NULL                                                                                                              | Registro restaurado         | `NotFoundError` si no se encuentra, `RecordNotDeletedError` si no estaba eliminado |
| `hardDelete(id)`      | Elimina el registro permanentemente (DELETE real)                                                                                         | void                        | N/A                                                                                |
| `findWithDeleted(id)` | Busca por ID incluyendo registros con borrado lógico                                                                                      | Registro o null             | N/A                                                                                |

### Operaciones por lotes {#batch-operations}

```typescript
interface SoftDeleteMethods<T> {
  softDeleteMany(ids: (number | string)[]): Promise<T[]>
  restoreMany(ids: (number | string)[]): Promise<T[]>
  hardDeleteMany(ids: (number | string)[]): Promise<void>
}
```

| Método                | Descripción                                   | Devuelve                                | Lanza                                                                      |
| --------------------- | --------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------- |
| `softDeleteMany(ids)` | Realiza borrado lógico de múltiples registros | Array de registros con borrado lógico   | Advierte si no se encuentra algún registro (devuelve resultados parciales) |
| `restoreMany(ids)`    | Restaura múltiples registros                  | Array de registros restaurados          | N/A                                                                        |
| `hardDeleteMany(ids)` | Elimina permanentemente múltiples registros   | void                                    | N/A                                                                        |

### Métodos de consulta {#query-methods}

```typescript
interface SoftDeleteMethods<T> {
  findAllWithDeleted(): Promise<T[]>
  findDeleted(): Promise<T[]>
}
```

| Método                 | Descripción                                                          | Devuelve                        |
| ---------------------- | -------------------------------------------------------------------- | ------------------------------- |
| `findAll()`            | Devuelve solo registros activos (filtrado automático)                | Array de registros no eliminados |
| `findById(id)`         | Devuelve el registro solo si no está eliminado (filtrado automático) | Registro o null                 |
| `findAllWithDeleted()` | Devuelve todos los registros, incluidos los de borrado lógico        | Array de todos los registros    |
| `findDeleted()`        | Devuelve solo los registros con borrado lógico                       | Array de registros eliminados   |

## Filtrado automático de consultas {#automatic-query-filtering}

Las consultas SELECT excluyen automáticamente los registros con borrado lógico tanto en el patrón Repository como en el patrón DAL:

<!-- doc-snippet: skip -->
```typescript
// Repository pattern - automatic filtering
const users = await userRepo.findAll()
// SQL: SELECT * FROM users WHERE deleted_at IS NULL

// DAL pattern - automatic filtering
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getUsers(ctx)
// SQL: SELECT * FROM users WHERE deleted_at IS NULL
```

### Cómo funciona {#how-it-works}

El plugin utiliza la interceptación de consultas de `@kysera/executor`:

1. `createORM` o `createExecutor` envuelve Kysely con un executor compatible con plugins
2. El executor intercepta las llamadas a `.selectFrom()`, `.updateTable()` y `.deleteFrom()` mediante un Proxy
3. Cuando se construye una consulta, se invoca `interceptQuery()` para cada plugin
4. El plugin de borrado lógico añade `WHERE deleted_at IS NULL` al constructor de consultas, filtrando los resultados de SELECT y restringiendo el alcance de filas de UPDATE/DELETE
5. Se ejecuta la consulta filtrada

**Esto funciona automáticamente tanto en el patrón Repository como en el patrón DAL.**

Las referencias con alias se manejan correctamente: para `selectFrom('users as u')` el
plugin recibe el nombre base `users` (de modo que las listas permitidas `tables`/`excludeTables`
siguen coincidiendo) y califica el filtro con el alias
(`WHERE u.deleted_at IS NULL`). La forma de cross-join con array
(`selectFrom(['users as u', 'posts'])`) aplica el filtro una vez por cada entrada
de tabla coincidente.

Las expresiones de tabla comunes (CTE) también se manejan adecuadamente: el executor registra los
nombres de cadena pasados a `with()` / `withRecursive()`, de modo que el nombre de una CTE nunca
se confunde con una tabla de borrado lógico: `selectFrom('active_users')` sobre una CTE no recibe
ningún filtro. El *cuerpo* de la CTE sigue construyéndose a través del executor y se filtra
con normalidad.

### Comportamiento del filtrado {#filtering-behavior}

| Tipo de consulta | ¿Filtrada? | Notas                                                                                        |
| ---------------- | ---------- | -------------------------------------------------------------------------------------------- |
| SELECT           | ✅ Sí      | `WHERE deleted_at IS NULL` automático                                                        |
| INSERT           | ❌ No      | Las inserciones no se ven afectadas                                                          |
| UPDATE           | ✅ Sí      | Restringida con `deleted_at IS NULL` — las filas con borrado lógico no se pueden modificar   |
| DELETE           | ✅ Sí      | Restringida con `deleted_at IS NULL`; no se convierte en borrado lógico — usa `softDelete()` |

**Importante**: Las sentencias DELETE se restringen a las filas activas, pero NO se convierten automáticamente en borrados lógicos. Esto es intencional por simplicidad y claridad explícita. Usa el método `softDelete()` para realizar borrados lógicos.

## Ejemplos de uso {#usage-examples}

### Ejemplos del patrón Repository {#repository-pattern-examples}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Single operations
await userRepo.softDelete(userId)
await userRepo.restore(userId)
await userRepo.hardDelete(userId)

// Batch operations (efficient single queries)
await userRepo.softDeleteMany([1, 2, 3, 4, 5]) // Single UPDATE
await userRepo.restoreMany([1, 2, 3]) // Single UPDATE
await userRepo.hardDeleteMany([1, 2, 3]) // Single DELETE

// Query methods
const active = await userRepo.findAll() // Excludes deleted
const all = await userRepo.findAllWithDeleted() // Includes deleted
const deleted = await userRepo.findDeleted() // Only deleted
const user = await userRepo.findWithDeleted(id) // Find by ID including deleted
```

### Ejemplos del patrón DAL {#dal-pattern-examples}

```typescript
import { createQuery, createContext, withTransaction } from '@kysera/dal'
import { createExecutor, withPluginMetadata } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic filtering
const getActiveUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const users = await getActiveUsers(executor) // Filtered automatically

// Include deleted: scoped opt-out that keeps every other plugin active
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
const getAllUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
const allUsers = await getAllUsers(withDeleted) // Soft-delete filter off

// Manual soft delete in DAL (the target row is still active, so UPDATE
// narrowing does not get in the way)
const softDeleteUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: new Date() }).where('id', '=', userId).execute()
)

// Restore in DAL: the target row IS soft-deleted, and UPDATE statements are
// narrowed with `deleted_at IS NULL` — through the plain executor this UPDATE
// matches zero rows. Run it through the metadata-scoped executor instead:
const restoreUser = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.updateTable('users').set({ deleted_at: null }).where('id', '=', userId).execute()
)
await restoreUser(withDeleted, userId)
```

### Patrón combinado (CQRS-lite) {#combined-pattern-cqrs-lite}

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes
const userRepo = orm.createRepository(createUserRepository)

// DAL for reads
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', 'posts.user_id', 'users.id')
    .select([
      'users.id',
      'users.name',
      db.fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Use in transaction
await orm.transaction(async (ctx) => {
  const txUsers = userRepo.withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await txUsers.create({ email: 'alice@example.com', name: 'Alice' })

  // Read with DAL (same transaction, same plugins)
  const stats = await getUserStats(ctx, user.id)

  // The transaction-bound repository keeps its soft-delete extension.
  await txUsers.softDelete(user.id)
})
```

## Esquema de base de datos {#database-schema}

Asegúrate de que tus tablas tengan la columna deleted_at:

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

## Soporte de transacciones {#transaction-support}

Vincula los repositorios a la transacción con `withTransaction(trx)` antes de realizar cambios. Llamar únicamente a `orm.createRepository` sigue vinculando el repositorio al executor externo.

### Patrón Repository {#repository-pattern-1}

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // All operations in transaction
  await userRepo.softDelete(userId)
  await postRepo.softDeleteMany([1, 2, 3])

  // If transaction fails, all operations roll back
})
```

### Patrón DAL {#dal-pattern-1}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async txCtx => {
  // All queries in transaction have soft-delete filter applied
  const user = await getUser(txCtx, userId)
  const posts = await getUserPosts(txCtx, userId)

  // Manual soft delete in transaction
  await txCtx.db
    .updateTable('users')
    .set({ deleted_at: new Date() })
    .where('id', '=', userId)
    .execute()

  // If transaction fails, all operations roll back
})
```

### Borrado lógico en cascada {#cascade-soft-delete}

Para entidades relacionadas, implementa manualmente el borrado lógico en cascada:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)

  // 1. Find child records
  const userPosts = await postRepo.find({ where: { user_id: userId } })

  // 2. Soft delete children
  await postRepo.softDeleteMany(userPosts.map(p => p.id))

  // 3. Soft delete parent
  await userRepo.softDelete(userId)

  // All operations commit or roll back together
})
```

**Los plugins se propagan automáticamente a las transacciones**, por lo que el filtrado de borrado lógico funciona correctamente en ambos patrones.

## Anulación por consulta {#per-query-override}

Puedes excluir consultas del filtro de borrado lógico sin desactivar ningún otro
plugin derivando un executor con alcance de metadatos.

### Uso de withPluginMetadata (recomendado) {#using-withpluginmetadata-recommended}

```typescript
import { withPluginMetadata } from '@kysera/executor'
import { createQuery } from '@kysera/dal'

const withDeleted = withPluginMetadata(executor, { includeDeleted: true })

const getAllUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().execute()
)

// Soft-delete filter off; every other plugin (RLS, timestamps, ...) stays active
const allUsers = await getAllUsers(withDeleted)
```

El canal de metadatos tiene alcance limitado: solo los plugins que leen explícitamente una clave reaccionan
a ella. El plugin de borrado lógico omite su filtro cuando
`metadata.includeDeleted === true`; los plugins de seguridad como RLS ignoran
deliberadamente este canal, por lo que la exclusión no puede ampliar la visibilidad entre inquilinos.

### ¿Por qué no getRawDb? {#why-not-getrawdb}

`getRawDb()` devuelve la instancia sin procesar de Kysely y omite **todos** los
interceptores de plugins, no solo el de borrado lógico. Con un plugin RLS instalado, eso convierte
una consulta inofensiva de «incluir filas eliminadas» en una filtración de datos entre inquilinos. Reserva
`getRawDb()` para operaciones internas genuinamente libres de plugins y usa `withPluginMetadata`
para exclusiones con alcance controlado.

## Buenas prácticas {#best-practices}

### 1. Diseño del esquema {#1-schema-design}

Usa siempre columnas `deleted_at` que acepten valores nulos:

```typescript
interface UsersTable {
  id: Generated<number>
  email: string
  deleted_at: Date | null // Must be nullable
}
```

### 2. Índices de base de datos {#2-database-indexes}

Crea índices parciales para registros activos (PostgreSQL):

```sql
-- Index only active records
CREATE INDEX idx_users_active ON users(id)
WHERE deleted_at IS NULL;

-- Composite index with deleted_at
CREATE INDEX idx_users_email_active ON users(email)
WHERE deleted_at IS NULL;
```

Para MySQL y SQLite, usa índices normales:

```sql
CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

### 3. Limpieza periódica {#3-periodic-cleanup}

Elimina físicamente los registros antiguos con borrado lógico para evitar el crecimiento excesivo de las tablas:

```typescript
import { createQuery } from '@kysera/dal'
import { withPluginMetadata } from '@kysera/executor'

const cleanupOldDeleted = createQuery(async (ctx: DbContext<Database>, daysOld: number) => {
  const cutoffDate = new Date()
  cutoffDate.setDate(cutoffDate.getDate() - daysOld)

  await ctx.db
    .deleteFrom('users')
    .where('deleted_at', '<', cutoffDate)
    .where('deleted_at', 'is not', null)
    .execute()
})

// DELETE statements are narrowed with `deleted_at IS NULL`, so run the
// cleanup through a metadata-scoped executor that can see soft-deleted rows.
// Deletes records soft-deleted more than 90 days ago:
const withDeleted = withPluginMetadata(executor, { includeDeleted: true })
await cleanupOldDeleted(withDeleted, 90)
```

### 4. Operaciones en cascada {#4-cascade-operations}

Implementa el borrado lógico en cascada para entidades relacionadas:

```typescript
await orm.transaction(async ctx => {
  const trx = ctx.db as import('kysely').Transaction<Database>
  const userRepo = orm.createRepository(createUserRepository).withTransaction(trx)
  const postRepo = orm.createRepository(createPostRepository).withTransaction(trx)
  const commentRepo = orm.createRepository(createCommentRepository).withTransaction(trx)

  // Get all related records
  const posts = await postRepo.find({ where: { user_id: userId } })
  const comments = await commentRepo.find({ where: { user_id: userId } })

  // Soft delete in order: children first, then parent
  await commentRepo.softDeleteMany(comments.map(c => c.id))
  await postRepo.softDeleteMany(posts.map(p => p.id))
  await userRepo.softDelete(userId)
})
```

### 5. Restricciones únicas {#5-unique-constraints}

Para garantizar una única fila activa por correo electrónico, elimina cualquier restricción única incondicional sobre `email` como parte de una migración revisada. `UNIQUE (email, deleted_at)` permite múltiples filas activas porque `deleted_at` admite nulos. Antes de restaurar un registro eliminado, gestiona un posible conflicto con una fila activa más reciente.

PostgreSQL y SQLite admiten un índice único parcial.

```sql
CREATE UNIQUE INDEX idx_users_email_unique ON users(email)
WHERE deleted_at IS NULL;
```

Para MySQL, indexa un valor generado que sea `NULL` únicamente para las filas eliminadas. Haz coincidir la longitud y la intercalación (collation) de la columna email original. Este ejemplo asume que las filas activas tienen un email no nulo.

```sql
ALTER TABLE users
  ADD COLUMN active_email VARCHAR(255)
    GENERATED ALWAYS AS (CASE WHEN deleted_at IS NULL THEN email ELSE NULL END) STORED,
  ADD UNIQUE INDEX idx_users_email_unique (active_email);
```

## Validación de esquema (opcional) {#schema-validation-optional}

El plugin de borrado lógico admite opcionalmente la validación de esquema con Zod para la configuración:

```typescript standalone
import { SoftDeleteOptionsSchema } from '@kysera/soft-delete/schema'
import { z } from 'zod'

// Validate configuration
const config = SoftDeleteOptionsSchema.parse({
  deletedAtColumn: 'deleted_at',
  includeDeleted: false,
  tables: ['users', 'posts']
})
```

:::tip
El paquete principal `@kysera/soft-delete` funciona sin tener Zod instalado. Importa desde `/schema` solo si necesitas validación en tiempo de ejecución.
:::

## Arquitectura {#architecture}

El plugin de borrado lógico utiliza la capa unificada `@kysera/executor`:

### Interfaz del plugin {#plugin-interface}

El plugin implementa la interfaz estándar `Plugin` de `@kysera/executor`:

```typescript
interface Plugin {
  name: string
  version: string
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB
  extendRepository?<T>(repo: T): T
}
```

### Cómo funciona {#how-it-works-1}

1. **Interceptación de consultas**: El hook `interceptQuery()` añade `WHERE deleted_at IS NULL` a las consultas SELECT y restringe el alcance de filas de las sentencias UPDATE/DELETE
2. **Extensiones de repositorio**: El hook `extendRepository()` añade métodos de borrado lógico (softDelete, restore, etc.)
3. **Exclusión con alcance**: Los métodos de extensión que deben alcanzar filas con borrado lógico (`restore()`, `findDeleted()`, ...) utilizan internamente el canal `withPluginMetadata` en lugar de omitir todos los plugins
4. **Soporte entre patrones**: Funciona tanto con el patrón Repository como con el patrón DAL

La comprobación de existencia de `restore()` lee adicionalmente a través de la caché de filas por operación de `@kysera/core` (v0.10+): cuando el plugin de auditoría envuelve la misma llamada, su obtención de valores anteriores tiene idéntica visibilidad y la comprobación reutiliza ese SELECT en lugar de emitir un segundo. El comportamiento no cambia cuando el plugin se ejecuta en solitario.

En PostgreSQL y SQLite, `softDelete()` unifica su relectura posterior a la actualización en una única sentencia `UPDATE ... RETURNING` (v0.10+); MySQL y MSSQL mantienen la ruta de dos sentencias UPDATE + SELECT. Los resultados y errores son idénticos en todos los dialectos.

### Patrón de anulación de métodos {#method-override-pattern}

**IMPORTANTE**: El borrado lógico en sí utiliza el patrón de **anulación de métodos** (*Method Override*) — un `DELETE` nunca se convierte silenciosamente:

| Operación                 | Comportamiento                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| ✅ Consultas SELECT       | Filtradas automáticamente (`WHERE deleted_at IS NULL`)                                   |
| ✅ Sentencias UPDATE      | Restringidas con `deleted_at IS NULL` — las filas con borrado lógico no se pueden tocar  |
| ✅ Sentencias DELETE      | Restringidas con `deleted_at IS NULL`; NO se convierten en borrados lógicos              |
| ✅ Métodos de repositorio | Extendidos con `softDelete()`, `restore()`, etc.                                         |
| ✅ Borrado físico         | Usa el método `hardDelete()` para un DELETE real                                         |

**Este diseño es intencional por simplicidad y claridad explícita.** Los usuarios deben llamar explícitamente a `softDelete()` en lugar de `delete()` para realizar borrados lógicos.

### Características de rendimiento {#performance-characteristics}

- **Sobrecarga en SELECT**: Mínima (añade una cláusula WHERE)
- **Operaciones por lotes**: Consulta única para múltiples registros
- **Soporte de índices**: Se recomiendan índices parciales (PostgreSQL)
- **Soporte de transacciones**: Cumplimiento ACID completo
## Véase también {#see-also}

- [Descripción general de plugins](/es/docs/plugins/overview)
- [Guía de creación de plugins](/es/docs/plugins/authoring-guide)
- [Referencia de API de @kysera/soft-delete](/es/docs/api/soft-delete)
- [Referencia de API de @kysera/executor](/es/docs/api/executor)
- [Referencia de API de @kysera/dal](/es/docs/api/dal)
