---
title: "Primeros pasos"
description: "Instala Kysera, configura tu controlador y ejecuta tu primera consulta PostgreSQL"
slug: "/es/docs/getting-started"
locale: "es"
canonicalId: "getting-started"
canonicalSha256: "0ce78d73cdd96e50"
---

# Primeros pasos {#getting-started}

Instala Kysera 0.10.7 y ejecuta una consulta PostgreSQL usando un repositorio o la capa de acceso a datos funcional.

## Instalación {#installation}

### Requisitos previos {#prerequisites}

- **Entorno de ejecución**: Node.js >=22.0.0 para librerías y >=22.18.0 para la CLI y las plantillas iniciales. Consulta el [soporte de entornos de ejecución](/es/docs/guides/runtimes) para Bun y Deno.
- **TypeScript**: ^6.0.3 (recomendado)
- **Sistema de módulos**: solo ESM (sin CommonJS)

El registro de Omnitron sirve `@kysera/*`, `@xec-sh/*` y `@omnitron-dev/*`, y actúa como proxy para paquetes públicos de terceros. Instalarlos no requiere cuenta ni token. Mantén los scopes privados no relacionados asignados a sus registros autorizados antes de cambiar el registro predeterminado. Fusiona los siguientes ajustes en la configuración del proyecto.

Para npm, usa el archivo `.npmrc` del proyecto.

```ini
registry=https://registry.omnitron.dev/
```

Para pnpm 12, configura los registros predeterminado y con scope en `pnpm-workspace.yaml`.

```yaml
registries:
  https://registry.omnitron.dev/:
    scopes: ["@", "@omnitron-dev", "@xec-sh", "@kysera"]
```

Mantén todos los paquetes de Kysera en la misma versión. Haz commit de tu lockfile. Si tu gestor de paquetes exige una antigüedad mínima de lanzamiento, espera a que la versión sea elegible antes de instalarla.

### Paso 1: Instalar dependencias principales {#step-1-install-core-dependencies}

```bash
# PostgreSQL
npm install kysely@^0.29.10 pg@^8.23.1
npm install -D @types/pg@^8.23.1

# MySQL
# npm install kysely@^0.29.10 mysql2@^3.27.0

# SQLite
# npm install kysely@^0.29.10 better-sqlite3@^13.2.0
# npm install -D @types/better-sqlite3@^9.6.0
```

### Paso 2: Instalar la base de Kysera {#step-2-install-kysera-foundation}

```bash
npm install --save-exact @kysera/core@0.10.7 @kysera/executor@0.10.7
```

### Paso 3: Elegir tu patrón (o usar ambos) {#step-3-choose-your-pattern-or-use-both}

```bash
# Repository pattern (structured CRUD with validation)
npm install --save-exact @kysera/repository@0.10.7

# Functional DAL (type-inferred queries with context)
npm install --save-exact @kysera/dal@0.10.7

# Or install both for CQRS-lite pattern
```

### Paso 4: Añadir validación (opcional) {#step-4-add-validation-optional}

```bash
# Choose one validation library or none
npm install zod@^4.6.7                     # Popular schema validation (recommended)
# OR: npm install valibot                  # Lightweight alternative
# OR: npm install @sinclair/typebox        # JSON Schema based
```

### Paso 5: Añadir plugins (opcional) {#step-5-add-plugins-optional}

```bash
npm install --save-exact @kysera/soft-delete@0.10.7
npm install --save-exact @kysera/audit@0.10.7
npm install --save-exact @kysera/timestamps@0.10.7
npm install --save-exact @kysera/rls@0.10.7
```

### Paso 6: Añadir infraestructura (opcional) {#step-6-add-infrastructure-optional}

```bash
npm install --save-exact @kysera/infra@0.10.7
npm install --save-exact @kysera/debug@0.10.7
npm install --save-exact @kysera/dialects@0.10.7       # Adapter and introspection helpers
npm install --save-dev --save-exact @kysera/testing@0.10.7  # Test utilities
npm install --save-exact @kysera/migrations@0.10.7 zod@4.6.7  # Zod is a required peer for migrations
```

## Inicio rápido {#quick-start}

Los ejemplos usan PostgreSQL, `@kysera/soft-delete` y `@kysera/timestamps`. El ejemplo de repositorio también usa Zod. Establece `DATABASE_URL` con tu cadena de conexión a la base de datos.

### 1. Define el esquema de tu base de datos {#1-define-your-database-schema}

Estas interfaces describen tablas existentes. Créalas primero con claves primarias generadas, una restricción única en `users.email`, una clave foránea de `posts.user_id` a `users.id`, valores predeterminados de marca de tiempo para `created_at` y `updated_at`, y columnas `deleted_at` que permitan valores nulos.

```typescript
import type { Generated } from 'kysely'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    created_at: Generated<Date>
    updated_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

### 2. Crea la conexión a la base de datos {#2-create-database-connection}

```typescript
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })
const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
```

### 3. Crea el ejecutor con plugins {#3-create-executor-with-plugins}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with plugins (foundation layer)
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({ setUpdatedAtOnInsert: true, getTimestamp: () => new Date() })
])
```

Soft delete filtra las llamadas elegibles a `selectFrom`, `updateTable` y `deleteFrom` a través del ejecutor. El plugin de timestamps extiende las escrituras de repositorio. Las inserciones directas de DAL más abajo dependen de los valores predeterminados de la base de datos.

### 4. Opción A: Patrón Repository {#4-option-a-repository-pattern}

```typescript
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { SoftDeleteRepository } from '@kysera/soft-delete'
import type { Selectable } from 'kysely'
import { z } from 'zod'

// Define validation schemas
const userSchema = z.object({
  email: z.email(),
  name: z.string().min(1),
  created_at: z.date().optional(),
  updated_at: z.date().optional()
})

// Create ORM (plugin container, not traditional ORM)
const orm = await createORM<Database>(executor)

// Create repository
const baseUsers = orm.createRepository(exec => {
  const factory = createRepositoryFactory(exec)
  return factory.create({
    tableName: 'users' as const,
    mapRow: row => row,
    schemas: {
      create: zodAdapter(userSchema),
      update: zodAdapter(userSchema.partial())
    }
  })
})

// The registered plugin extends this repository at runtime.
const userRepo = baseUsers as SoftDeleteRepository<Selectable<Database['users']>, typeof baseUsers>
```

### 4. Opción B: Patrón DAL funcional {#4-option-b-functional-dal-pattern}

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define queries with type inference
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
)

const listUsers = createQuery((ctx: DbContext<Database>, limit: number = 10) =>
  ctx.db.selectFrom('users').selectAll().orderBy('id').limit(limit).execute()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

const createPost = createQuery((
  ctx: DbContext<Database>,
  data: { user_id: number; title: string; content: string }
) => ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow())

// Share the executor's query interceptors.
const ctx = createContext(executor)
```

### 5. Usa el patrón elegido {#5-use-your-chosen-pattern}

#### Usando el patrón Repository {#using-repository-pattern}

```typescript
// Create a user (timestamps added automatically)
const user = await userRepo.create({
  email: 'john@example.com',
  name: 'John Doe'
})
// Result: { id: 1, email: '...', name: '...', created_at: Date, updated_at: Date, deleted_at: null }

// Find user by ID
const foundUser = await userRepo.findById(user.id)

// Update user (updated_at set automatically)
const updated = await userRepo.update(user.id, {
  name: 'John Smith'
})

// List all users (soft-deleted automatically excluded)
const users = await userRepo.findAll()

// Paginated listing — compose paginate() from @kysera/core with any query
import { paginate } from '@kysera/core'
const page = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), {
  page: 1,
  limit: 10
})
// page: { data, pagination: { page, limit, total, totalPages, hasNext, hasPrev } }

// Soft delete user (sets deleted_at instead of removing)
await userRepo.softDelete(user.id)

// Include soft-deleted records
const allUsers = await userRepo.findAllWithDeleted()

// Restore soft-deleted user
await userRepo.restore(user.id)
```

#### Usando el patrón DAL funcional {#using-functional-dal-pattern}

```typescript
// Use a different address if you ran the repository example too.
const user = await createUser(ctx, {
  email: 'john.dal@example.com',
  name: 'John Doe'
})
// PostgreSQL supplies the timestamp defaults.

const foundUser = await getUser(ctx, user.id)
// executeTakeFirst() returns undefined if the row is missing or soft-deleted.

const users = await listUsers(ctx, 20)
// Automatically excludes soft-deleted records
```

## Uso de transacciones {#using-transactions}

### Patrón Repository con transacciones {#repository-pattern-with-transactions}

Usa la transacción del callback para cada operación. Llamar a `orm.createRepository()` sobre el ORM externo dentro de un callback seguiría vinculándolo al ejecutor externo.

```typescript
await executor.transaction().execute(async trx => {
  const txUsers = userRepo.withTransaction(trx)
  const user = await txUsers.create({ email: 'jane@example.com', name: 'Jane Doe' })
  await trx.insertInto('posts').values({
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  }).execute()
  // An exception rolls back both writes.
})
```

### DAL funcional con transacciones {#functional-dal-with-transactions}

```typescript
import { withTransaction } from '@kysera/dal'

// Transactions preserve plugins
await withTransaction(executor, async (txCtx) => {
  // All queries use the same transaction
  const user = await createUser(txCtx, {
    email: 'jane.dal@example.com',
    name: 'Jane Doe'
  })

  const post = await createPost(txCtx, {
    user_id: user.id,
    title: 'First Post',
    content: 'Hello World!'
  })

  // If error occurs, both operations roll back
})
```

## Combinación de múltiples plugins {#combining-multiple-plugins}

El ejecutor comparte los interceptores de consultas con ambos patrones. Las extensiones de repositorio se ejecutan cuando creas repositorios a través del ORM. Antes de habilitar audit, [crea la tabla de auditoría](/es/docs/plugins/audit).

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'
import { createORM } from '@kysera/repository'
import { createContext } from '@kysera/dal'
import { timestampsPlugin } from '@kysera/timestamps'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin({ deletedAtColumn: 'deleted_at' }),
  timestampsPlugin({
    createdAtColumn: 'created_at',
    updatedAtColumn: 'updated_at'
  }),
  auditPlugin({
    getUserId: () => currentUser ? String(currentUser.id) : null,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Now use with Repository pattern
const orm = await createORM<Database>(executor)
const userRepo = orm.createRepository(createUserRepository)

// OR use with DAL pattern
const ctx = createContext(executor)

// Both paths filter soft-deleted rows.
// Only the repository applies timestamp and audit extensions.
```

### Métodos específicos de plugins {#plugin-specific-methods}

Algunos plugins añaden métodos a los repositorios:

```typescript
// Soft delete methods (Repository pattern only)
await userRepo.softDelete(userId)        // Sets deleted_at timestamp
await userRepo.restore(userId)           // Clears deleted_at
await userRepo.findAllWithDeleted()      // Include soft-deleted records
await userRepo.findDeleted()             // Only soft-deleted records

// Audit methods (Repository pattern only)
const history = await userRepo.getAuditHistory(userId)
const entry = await userRepo.getAuditLog(auditId)
await userRepo.restoreFromAudit(auditId) // Restore old values

// Query filtering (works in both Repository and DAL)
const users = await listUsers(ctx)        // Automatically excludes soft-deleted
```

## Comprobaciones de estado de salud {#health-checks}

```typescript
import { checkDatabaseHealth, createMetricsPool } from '@kysera/infra'

// Monitor the same pool that the Kysely dialect uses.
const metricsPool = createMetricsPool(pool)

const health = await checkDatabaseHealth(db, metricsPool)
console.log(health)
// {
//   status: 'healthy',
//   checks: [{ name: 'database', status: 'pass', message: '...' }],
//   metrics: {
//     checkLatency: 12,
//     poolMetrics: {
//       totalConnections: 10, activeConnections: 2,
//       idleConnections: 8, waitingRequests: 0
//     }
//   },
//   timestamp: Date
// }
```

## Manejo de errores {#error-handling}

```typescript
import { DatabaseError, UniqueConstraintError, ForeignKeyError, NotFoundError } from '@kysera/core'
import { ZodError } from 'zod'

try {
  await userRepo.create({ email: 'duplicate@example.com', name: 'User' })
} catch (error) {
  if (error instanceof ZodError) {
    // Validation error from Zod schema
    console.error('Invalid input:', error.issues)
  } else if (error instanceof UniqueConstraintError) {
    console.error('Email already exists:', error.constraint)
  } else if (error instanceof ForeignKeyError) {
    console.error('Referenced record not found:', error.constraint)
  } else if (error instanceof NotFoundError) {
    console.error('Record not found')
  } else if (error instanceof DatabaseError) {
    console.error('Database error:', error.code, error.detail)
  } else {
    throw error
  }
}
```

## Paginación {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset-based pagination
const page1 = await paginate(executor.selectFrom('users').selectAll().orderBy('id'), { page: 1, limit: 20 })

// Cursor-based pagination (more efficient for large datasets)
const activeUsers = executor.selectFrom('users').selectAll()
const orderBy = [
  { column: 'created_at' as const, direction: 'desc' as const },
  { column: 'id' as const, direction: 'desc' as const }
]
const result = await paginateCursor(activeUsers, { orderBy, limit: 20 })
if (result.pagination.nextCursor) {
  const nextPage = await paginateCursor(activeUsers, {
    orderBy,
    limit: 20,
    cursor: result.pagination.nextCursor
  })
  console.log(nextPage.data)
}
```

## Patrón CQRS-lite (Repository + DAL) {#cqrs-lite-pattern-repository--dal}

Reutiliza el ejecutor y el repositorio del ejemplo anterior de PostgreSQL. Aplica la condición de borrado lógico de la tabla unida dentro del join para que los usuarios sin publicaciones visibles permanezcan en el resultado.

```typescript
import { createQuery, createContext, type DbContext } from '@kysera/dal'

// Define complex read queries with DAL
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .leftJoin('posts', join =>
      join.onRef('users.id', '=', 'posts.user_id').on('posts.deleted_at', 'is', null)
    )
    .select(({ fn }) => [
      'users.id',
      'users.name',
      fn.count('posts.id').as('post_count')
    ])
    .where('users.id', '=', userId)
    .groupBy('users.id')
    .executeTakeFirst()
)

// Both the write and the read use the same transaction.
await executor.transaction().execute(async trx => {
  const user = await userRepo.withTransaction(trx).create({ email: 'test@example.com', name: 'Test' })
  const stats = await getDashboardStats(createContext(trx), user.id)
  console.log(stats)
})
```

## Próximos pasos {#next-steps}

- [Conceptos básicos](/es/docs/core-concepts/overview) - Comprende la arquitectura
- [Capa de ejecución unificada](/es/docs/api/executor) - Aprende sobre @kysera/executor
- [Patrón Repository](/es/docs/core-concepts/repository-pattern) - Profundiza en los repositorios
- [DAL funcional](/es/docs/api/dal) - Consultas funcionales con seguridad de tipos
- [Plugins](/es/docs/plugins/overview) - Explora los plugins disponibles
- [Mejores prácticas](/es/docs/guides/best-practices) - Patrones listos para producción
- [Referencia de la API](/es/docs/api/overview) - Explora todos los paquetes
- [CLI](/es/docs/cli/overview) - Inicializa un proyecto y ejecuta migraciones
