---
title: "Aplicación de blog"
description: "Ejemplo básico de CRUD con Kysera"
slug: "/es/docs/examples/blog-app"
locale: "es"
canonicalId: "examples/blog-app"
canonicalSha256: "3b20c4ae5bd5bcb0"
---

# Aplicación de blog {#blog-application}

Un ejemplo fundamental que demuestra los patrones principales de Kysera para una plataforma de blogs.

## Características {#features}

- Patrón Repository con validación mediante Zod
- Borrado lógico (soft delete) con capacidad de restauración
- Paginación (por desplazamiento y basada en cursor)
- Integración de comprobaciones de salud
- Gestión de transacciones
- Manejo de errores

## Esquema de la base de datos {#database-schema}

La aplicación de blog utiliza tipos de TypeScript para definir el esquema (no sentencias SQL CREATE TABLE):

```typescript
interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
  posts: {
    id: Generated<number>
    user_id: number
    title: string
    content: string
    published: boolean // Note: boolean, not status enum
    created_at: Generated<Date>
    updated_at: Date | null
    deleted_at: Date | null
  }
  comments: {
    id: Generated<number>
    post_id: number
    user_id: number
    content: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}
```

## Conexión a la base de datos {#database-connection}

El ejemplo utiliza `@kysera/infra` y `@kysera/debug` para una configuración de base de datos lista para producción:

```typescript example
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { gracefulShutdown, createMetricsPool } from '@kysera/infra'
import { withDebug } from '@kysera/debug'
import type { Database } from './schema.js'

// Create base pool
const basePool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://localhost/blog_example',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})

// Wrap pool with metrics (for health checks)
export const pool = createMetricsPool(basePool)

// Create Kysely instance
const baseDb = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: basePool }),
  log: process.env['NODE_ENV'] === 'development' ? ['query', 'error'] : ['error']
})

// Add debug wrapper in development
export const db = withDebug(baseDb, {
  logQuery: process.env['NODE_ENV'] === 'development',
  logParams: false,
  slowQueryThreshold: 100,
  onSlowQuery: (sql, duration) => {
    console.warn(`Slow query (${duration}ms):`, sql)
  }
})
```

### Alternativa: con plugins {#alternative-with-plugins}

Para el filtrado automático de borrado lógico y otras funcionalidades de plugins:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
export const executor = await createExecutor(db, [softDeletePlugin()])

// Use executor instead of db in repositories
const userRepo = createUserRepository(executor)

// Queries automatically filter deleted records
const users = await userRepo.findAll() // WHERE deleted_at IS NULL applied automatically
```

## Implementación de repositorios {#repository-implementation}

Este ejemplo demuestra **repositorios escritos a mano** con consultas explícitas de Kysely. El ejemplo muestra el filtrado manual de borrado lógico, pero también puedes usar plugins para el filtrado automático (consulta el patrón alternativo más abajo):

### Repositorio de usuarios {#user-repository}

```typescript example
import type { Selectable } from 'kysely'
import { z } from 'zod'
import type { Executor } from '@kysera/core'
import type { Database, UsersTable } from '../db/schema.js'

// Domain types
export type User = Selectable<UsersTable>

// Validation schemas
export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string().min(1).max(100),
  created_at: z.date(),
  deleted_at: z.date().nullable()
})

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100)
})

export const UpdateUserSchema = CreateUserSchema.partial()

// Mapper function
function mapUserRow(row: Selectable<UsersTable>): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
    deleted_at: row.deleted_at
  }
}

// Repository function
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        .where('deleted_at', 'is', null) // Manual soft-delete filtering
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findByEmail(email: string): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('email', '=', email)
        .where('deleted_at', 'is', null)
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    async create(input: unknown): Promise<User> {
      const validated = CreateUserSchema.parse(input)

      const row = await executor
        .insertInto('users')
        .values({
          ...validated,
          deleted_at: null
        })
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async update(id: number, input: unknown): Promise<User> {
      const validated = UpdateUserSchema.parse(input)

      const row = await executor
        .updateTable('users')
        .set(validated)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirstOrThrow()

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

### Patrón alternativo: con plugins {#alternative-pattern-with-plugins}

Para el filtrado automático de borrado lógico usando `@kysera/executor`:

```typescript example
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Executor } from '@kysera/core'
import { z } from 'zod'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository function (no manual deleted_at filtering needed)
export function createUserRepository(executor: Executor<Database>) {
  const validateDbResults = process.env['NODE_ENV'] === 'development'

  return {
    async findById(id: number): Promise<User | null> {
      const row = await executor
        .selectFrom('users')
        .selectAll()
        .where('id', '=', id)
        // No manual deleted_at filter needed!
        .executeTakeFirst()

      if (!row) return null

      const user = mapUserRow(row)
      return validateDbResults ? UserSchema.parse(user) : user
    },

    async findAll(): Promise<User[]> {
      const rows = await executor
        .selectFrom('users')
        .selectAll()
        // No manual deleted_at filter needed!
        .orderBy('created_at', 'desc')
        .execute()

      const users = rows.map(mapUserRow)
      return validateDbResults ? users.map(u => UserSchema.parse(u)) : users
    },

    // Soft delete and restore still implemented manually
    // (plugin only provides filtering, not extension methods)
    async softDelete(id: number): Promise<void> {
      await executor
        .updateTable('users')
        .set({ deleted_at: new Date() })
        .where('id', '=', id)
        .execute()
    },

    async restore(id: number): Promise<void> {
      await executor.updateTable('users').set({ deleted_at: null }).where('id', '=', id).execute()
    }
  }
}
```

**Ventajas clave:**

- Filtrado automático `deleted_at IS NULL` en todas las consultas SELECT
- Sin riesgo de olvidar el filtro en consultas nuevas
- Comportamiento coherente en todas las consultas
- Permite seguir accediendo a la base de datos sin procesar mediante `getRawDb(executor)` para consultas internas

## Uso por CLI {#cli-usage}

La aplicación de blog es una **demostración por CLI**. Esta variante independiente utiliza un repositorio con el plugin de borrado lógico. Pasa a `main` la instancia dedicada de base de datos de la CLI. La aplicación cierra esa instancia al salir.

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { paginate } from '@kysera/core'
import { checkDatabaseHealth } from '@kysera/infra'

interface Database {
  users: {
    id: Generated<number>
    email: string
    name: string
    created_at: Generated<Date>
    deleted_at: Date | null
  }
}

async function main(db: Kysely<Database>, pool?: Parameters<typeof checkDatabaseHealth>[1]) {
  try {
    const health = await checkDatabaseHealth(db, pool)
    console.log('Database health:', health)
    const orm = await createORM(db, [softDeletePlugin()])
    const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
    const users = base as typeof base & SoftDeleteMethods<Awaited<ReturnType<typeof base.create>>>

    const user = await users.create({ email: 'john@example.com', name: 'John Doe' })
    const found = await db.selectFrom('users').selectAll()
      .where('email', '=', user.email).where('deleted_at', 'is', null).executeTakeFirstOrThrow()
    console.log('Updated:', await users.update(found.id, { name: 'John Updated' }))

    const query = db.selectFrom('users').selectAll().where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc').orderBy('id', 'desc')
    console.log('Page:', await paginate(query, { page: 1, limit: 10 }))

    await users.softDelete(found.id)
    console.log('After soft delete:', await users.findById(found.id)) // null
    await users.restore(found.id)
    console.log('After restore:', await users.findById(found.id))
  } finally {
    await db.destroy()
  }
}
```

## Patrones clave demostrados {#key-patterns-demonstrated}

1. **Repositorios escritos a mano** - Consultas directas de Kysely sin abstracciones envolventes
2. **Patrón factory** - `createUserRepository(executor)` para una inyección de dependencias sencilla
3. **Borrado lógico manual** - Filtrado explícito de `deleted_at` en las consultas
4. **Validación con Zod** - Validación de entrada/salida con seguridad de tipos usando `.parse()`
5. **Funciones mapper** - Separan el mapeo de datos desde filas de base de datos hacia tipos de dominio
6. **Validación consciente del entorno** - Validación de resultados de base de datos solo en desarrollo
7. **Paginación** - Paginación por desplazamiento integrada con `paginate()` de `@kysera/core`
8. **Comprobaciones de salud** - Monitoreo listo para producción con `checkDatabaseHealth()` de `@kysera/infra`
9. **Instrumentación de depuración** - Registro de consultas y seguimiento de rendimiento con `@kysera/debug`
10. **Cierre ordenado** - Limpieza adecuada de conexiones con `@kysera/infra`

## Ejecución del ejemplo {#running-the-example}

La aplicación ejecutable completa se encuentra en el repositorio en
[examples/blog-app](https://github.com/kysera-dev/kysera/tree/main/examples/blog-app).

```bash
# Install dependencies
pnpm install

# Set up PostgreSQL database
createdb blog_example
export DATABASE_URL="postgresql://localhost/blog_example"

# Create tables
pnpm migrate

# Build the example
pnpm build

# Run the CLI demonstration
pnpm start
```

El ejemplo hará lo siguiente:

1. Comprobar la salud de la base de datos
2. Crear un usuario
3. Buscar el usuario por correo electrónico
4. Actualizar el usuario
5. Listar usuarios con paginación
6. Aplicar borrado lógico y restaurar el usuario

## Estructura del proyecto {#project-structure}

```text
blog-app/
├── src/
│   ├── db/
│   │   ├── connection.ts    # Database connection with metrics
│   │   ├── schema.ts        # TypeScript schema definitions
│   │   ├── migrations.ts    # Migration functions
│   │   └── migrate.ts       # Migration runner
│   ├── repositories/
│   │   └── user.repository.ts  # User repository implementation
│   └── index.ts             # Main CLI runner
├── package.json
└── tsconfig.json
```

## ¿En qué se diferencia de los ORM tradicionales? {#whats-different-from-traditional-orms}

Kysera no es un ORM tradicional. A diferencia de los ORM con mapeo de entidades, Unit of Work e Identity Map, Kysera ofrece:

- **Sin magia** - Consultas explícitas de Kysely, no métodos autogenerados
- **Seguridad de tipos** - Inferencia completa de TypeScript sin decoradores
- **Control manual** - Tú escribes las consultas, Kysera te da utilidades
- **Ligereza** - Sin sobrecarga en tiempo de ejecución, solo helpers con seguridad de tipos
- **Flexibilidad** - Usa tanto o tan poco como necesites
