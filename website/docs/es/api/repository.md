---
symbols:
  - ALL_OPERATORS
  - ARRAY_OPERATORS
  - ApplyPluginsFunction
  - ArrayOperators
  - COMPARISON_OPERATORS
  - ColumnValidationOptions
  - ComparisonOperators
  - FieldOperators
  - LOGICAL_OPERATORS
  - NULL_OPERATORS
  - NullOperators
  - PluginOrm
  - RANGE_OPERATORS
  - RangeOperator
  - RepositoriesFromFactory
  - RepositoryFactoryMap
  - STRING_OPERATORS
  - SortSpec
  - StatusTransitionOptions
  - StringOperators
  - TableOperationsOptions
  - UpsertOptions
  - ValidationError
  - ValidationIssue
  - ValidationResult
  - applyCondition
  - applyWhereClause
  - createBaseRepository
  - createTableOperations
  - extractColumns
  - getAllowedColumnsFromPkConfig
  - hasOperators
  - isLogicalOperator
  - isOperatorObject
  - isValidOperator
  - normalizeSchema
  - validateColumnNames
  - validateConditions
  - validateOperators
title: "@kysera/repository"
description: "Referencia de la API del paquete del patrón Repository"
slug: "/es/docs/api/repository"
locale: "es"
canonicalId: "api/repository"
canonicalSha256: "db402e53330d3d12"
---

# @kysera/repository {#kysera-repository}

Implementación con seguridad de tipos del patrón Repository con diseño agnóstico respecto a la validación. Compatible con Zod, Valibot, TypeBox o validación nativa de TypeScript.

## Instalación {#installation}

```bash
npm install @kysera/repository

# Optional: Install your preferred validation library
npm install zod           # Popular schema validation
# or: npm install valibot   # Lightweight alternative
# or: npm install @sinclair/typebox  # JSON Schema based
# or: none - use native TypeScript validation
```

## Descripción general {#overview}

**Dependencias:** @kysera/executor, @kysera/dal, @kysera/core
**Dependencias entre pares (peer):** kysely >=0.29.0, zod ^4.3.6 (opcional)

:::tip{title="Capa de ejecución unificada"}
`@kysera/repository` utiliza `@kysera/executor` internamente para la gestión de plugins. Los plugins funcionan mediante interceptación de consultas (`interceptQuery`) y extensiones de repositorio (`extendRepository`). Los interceptores de consultas se aplican tanto al patrón Repository como al patrón DAL. Las extensiones de repositorio solo funcionan con el patrón Repository.
:::

## Exportaciones principales {#core-exports}

```typescript
// Factory functions
export { createRepositoryFactory } from './repository'
export { createRepositoriesFactory } from './helpers'
export { createSimpleRepository } from './repository'
export type { Executor, RepositoryFactoryMap, RepositoriesFromFactory } from './helpers'

// Repository manager with plugins
export { createORM, withPlugins } from './plugin'
export type { PluginOrm, ApplyPluginsFunction } from './plugin'

// Validation
export { getValidationMode, shouldValidate, createValidator, safeParse } from './validation'

// Validation adapters
export {
  zodAdapter,
  valibotAdapter,
  typeboxAdapter,
  nativeAdapter,
  customAdapter,
  normalizeSchema,
  isValidationSchema
} from './validation-adapter'
export type {
  ValidationSchema,
  ValidationError,
  ValidationIssue,
  ValidationResult
} from './validation-adapter'

// Base repository
export { createBaseRepository } from './base-repository'
export type { BaseRepository, RepositoryConfig, TableOperations } from './base-repository'

// Table operations
export { createTableOperations } from './table-operations'
export type { TableOperationsOptions } from './table-operations'

// Query operators
export {
  isOperatorObject,
  isValidOperator,
  isLogicalOperator,
  hasOperators,
  validateOperators,
  extractColumns,
  applyCondition,
  applyWhereClause,
  InvalidOperatorError,
  InvalidOperatorValueError,
  ALL_OPERATORS,
  COMPARISON_OPERATORS,
  ARRAY_OPERATORS,
  STRING_OPERATORS,
  NULL_OPERATORS,
  RANGE_OPERATORS,
  LOGICAL_OPERATORS
} from './operators'
export type {
  FindOptions,
  FindResult,
  WhereClause,
  SortSpec,
  OperatorKey,
  ComparisonOperators,
  ArrayOperators,
  StringOperators,
  NullOperators,
  RangeOperator,
  FieldOperators,
  ConditionValue
} from './operators'

// Context-aware repository
export { ContextAwareRepository } from './context-aware'

// Upsert helpers
export { upsert, upsertMany, atomicStatusTransition } from './upsert'
export type { UpsertOptions, StatusTransitionOptions } from './upsert'

// Primary key & column-safety utilities
export { extractPrimaryKey } from './primary-key-utils'
export {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from './column-validation'
export type { ColumnValidationOptions } from './column-validation'

// Re-export executor types
export type { Plugin, QueryBuilderContext } from '@kysera/executor'
export { PluginValidationError, validatePlugins, resolvePluginOrder } from '@kysera/executor'

// Types AND runtime primary-key helpers (normalizePrimaryKeyConfig,
// isCompositeKey, getPrimaryKeyColumns, normalizePrimaryKeyInput, isValidRow)
export * from './types'
```

:::note{title="Errores de operadores"}
Se lanza `InvalidOperatorError` para nombres de operador desconocidos (p. ej., `$regex`),
mientras que `InvalidOperatorValueError` se lanza cuando un operador válido recibe un
valor mal formado (`$in` sin un array, `$between` sin una tupla de dos elementos,
un operador de cadena con un valor que no es una cadena, `$isNull` con un valor que no es booleano).
Ambos fallan de forma explícita en lugar de descartar silenciosamente el filtro, lo que devolvería
toda la tabla. Consulta [Operadores de consulta](/es/docs/api/repository/operators#error-handling).
:::

| Exportación | Propósito |
| --- | --- |
| `normalizeSchema` | Normaliza cualquier objeto similar a un esquema a `ValidationSchema`. |
| `ValidationIssue` | Detalles de un problema de validación |
| `isOperatorObject` | Comprueba si un valor es un objeto de operador (tiene claves con prefijo `$`) |
| `isValidOperator` | Comprueba si una clave es un operador válido |
| `isLogicalOperator` | Comprueba si una clave es un operador lógico (`$or`, `$and`) |
| `hasOperators` | Comprueba si la cláusula where utiliza algún operador (frente a igualdad simple) |
| `validateOperators` | Valida todos los operadores en una cláusula where |
| `extractColumns` | Extrae los nombres de columna de una cláusula where (para validación) |
| `applyCondition` | Analiza un valor de condición y lo aplica a un constructor de consultas |
| `applyWhereClause` | Aplica una cláusula where (con soporte para `$or`/`$and`) a un constructor de expresiones |
| `ALL_OPERATORS` | Todos los operadores válidos (para validación) |
| `COMPARISON_OPERATORS` | Todos los operadores de comparación admitidos |
| `ARRAY_OPERATORS` | Todos los operadores de array admitidos |
| `STRING_OPERATORS` | Todos los operadores de cadena admitidos |
| `NULL_OPERATORS` | Todos los operadores nulos admitidos |
| `RANGE_OPERATORS` | Operador de rango |
| `LOGICAL_OPERATORS` | Operadores lógicos |
| `SortSpec` | Especificación de ordenación única |
| `ComparisonOperators` | Operadores de comparación para valores numéricos y comparables |
| `ArrayOperators` | Operadores de array para consultas IN/NOT IN |
| `StringOperators` | Operadores de patrones de cadena |
| `NullOperators` | Operadores de comprobación de nulos |
| `RangeOperator` | Operador de rango para consultas BETWEEN |
| `FieldOperators` | Todos los operadores combinados para el valor de un campo |

## createRepositoryFactory {#createrepositoryfactory}

Crea una fábrica de repositorios tipada que proporciona métodos para crear repositorios individuales.

<!-- doc-snippet: skip -->
```typescript
function createRepositoryFactory<DB>(executor: Executor<DB>): {
  executor: Executor<DB>
  create<TableName extends keyof DB & string, Entity, PK = number>(
    config: RepositoryConfig<DB[TableName], Entity> & { tableName: TableName }
  ): Repository<Entity, DB, PK>
}

// Executor accepts a Kysely instance, a Transaction, or a plugin-aware
// KyseraExecutor from @kysera/executor (alias of AnyExecutor from @kysera/core)
type Executor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

### RepositoryConfig {#repositoryconfig}

```typescript
interface RepositoryConfig<Table, Entity> {
  tableName: string // factory.create() narrows this to keyof DB & string
  /**
   * PostgreSQL schema for this repository.
   * When set, all queries are scoped to this schema.
   * @example 'auth', 'admin', 'tenant_123'
   */
  schema?: string
  primaryKey?: PrimaryKeyColumn // Default: 'id'
  primaryKeyType?: PrimaryKeyTypeHint // Default: 'number'
  /**
   * Database dialect configuration.
   * Recommended for production to avoid relying on Kysely internals.
   * @deprecated Wrapper kept for backwards compatibility — see note below
   */
  dialect?: DialectConfig
  mapRow: (row: Selectable<Table>) => Entity
  schemas: {
    entity?: ValidationSchema<Entity> // Optional result validation
    create: ValidationSchema // Required input validation
    update?: ValidationSchema // Optional update validation (uses create.partial() if omitted)
  }
  validateDbResults?: boolean // Default: NODE_ENV === 'development'
  validationStrategy?: 'none' | 'strict' // Default: 'strict'
  logger?: KyseraLogger // Warnings and diagnostics. Default: silentLogger
}

// Primary key types
type PrimaryKeyColumn = string | string[] // Single: 'id', Composite: ['tenant_id', 'user_id']
type PrimaryKeyTypeHint = 'number' | 'string' | 'uuid'

// Dialect configuration
interface DialectConfig {
  dialect: 'postgres' | 'mysql' | 'sqlite' | 'mssql' // = Dialect from @kysera/core
}
```

:::note{title="DialectConfig está obsoleto"}
`DialectConfig` es un envoltorio heredado alrededor de la unión `Dialect` y se mantiene por
compatibilidad con versiones anteriores. Para código nuevo, importa `Dialect` desde `@kysera/core`
cuando necesites el tipo de dialecto en sí.
:::

**Opción Schema:**

La opción `schema` habilita el soporte de esquemas de PostgreSQL para aplicaciones multiinquilino o separación de dominios:

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

// Resolve tenantId from the authenticated request.
function createUserRepositories(db: Kysely<Database>, tenantId: string) {
  const factory = createRepositoryFactory(db)
  const inSchema = (schema: string) => factory.create({
    tableName: 'users',
    schema,
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return { tenant: inSchema(getTenantSchemaName(tenantId)), auth: inSchema('auth') }
}
```

### Ejemplo con Zod {#example-with-zod}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1)
})

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})
```

### Ejemplo con adaptador nativo (sin validación) {#example-with-native-adapter-no-validation}

```typescript
import { createRepositoryFactory, nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  email: string
  name: string
}

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: nativeAdapter<CreateUserInput>(),
    update: nativeAdapter<Partial<CreateUserInput>>()
  },
  validateDbResults: false
})
```

## Métodos del repositorio {#repository-methods}

Todos los métodos del repositorio tienen seguridad de tipos y se integran con la biblioteca de validación configurada (Zod, Valibot, TypeBox o TypeScript nativo).

### Operaciones sobre un único registro {#single-record-operations}

<!-- doc-snippet: skip -->
```typescript
// Find by ID
async findById(id: PK): Promise<Entity | null>

// Create - validates input with create schema
async create(input: unknown): Promise<Entity>

// Update - validates input with update schema (or create.partial())
async update(id: PK, input: unknown): Promise<Entity>

// Delete - always a hard DELETE. The soft-delete plugin never converts this
// method; it adds separate softDelete()/restore()/hardDelete() methods instead.
async delete(id: PK): Promise<boolean>
```

**Integración de validación:**

Los métodos `create` y `update` validan automáticamente la entrada usando los esquemas configurados:

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  age: z.number().min(18)
})

const factory = createRepositoryFactory(db)
const userRepo = factory.create({
  tableName: 'users',
  mapRow: row => row,
  schemas: {
    create: zodAdapter(CreateUserSchema)
    // update automatically uses CreateUserSchema.partial()
  }
})

// ✅ Valid input - passes validation
const user = await userRepo.create({
  email: 'alice@example.com',
  name: 'Alice',
  age: 25
})

// ❌ Invalid input - throws validation error
await userRepo.create({
  email: 'not-an-email',
  name: '',
  age: 15
})
// ValidationError: email must be valid email, name must not be empty, age must be >= 18

// Update validation (all fields optional by default)
await userRepo.update(user.id, {
  name: 'Alice Updated' // Only updating name - valid!
})
```

### Operaciones por lotes {#batch-operations}

<!-- doc-snippet: skip -->
```typescript
// Find multiple
async findByIds(ids: PK[]): Promise<Entity[]>

// Bulk create
async bulkCreate(inputs: unknown[]): Promise<Entity[]>

// Bulk update
async bulkUpdate(updates: Array<{ id: PK; data: unknown }>): Promise<Entity[]>

// Bulk delete
async bulkDelete(ids: PK[]): Promise<number>
```

**Comportamiento de `bulkCreate`:**

- **PostgreSQL/SQLite:** Utiliza una única consulta `INSERT ... RETURNING` para mayor eficiencia.
- **MySQL:** Inserta registros uno por uno dentro de una transacción automática (MySQL carece de soporte para `RETURNING`). Si alguna inserción falla, se revierte todo el lote.

**Comportamiento de `bulkUpdate`:**

- Las actualizaciones se procesan **secuencialmente** (una a la vez, no en paralelo).
- Si no se encuentra algún registro, se lanza un `NotFoundError` de inmediato y se omiten las actualizaciones restantes.
- Para garantizar atomicidad, envuelve en una transacción: `await repo.transaction(async trx => repo.withTransaction(trx).bulkUpdate(updates))` — el callback debe usar un repositorio vinculado a la transacción (las llamadas al repositorio externo escapan de la transacción y, desde kysely 0.29, provocan un interbloqueo en SQLite de conexión única)

### Operaciones de consulta {#query-operations}

<!-- doc-snippet: skip -->
```typescript
// Find all
async findAll(): Promise<Entity[]>

// Find with conditions (simple equality)
async find(options?: { where?: Record<string, unknown> }): Promise<Entity[]>

// Find with advanced operators, sorting, and column selection
async find<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols>[]>

// Find one
async findOne<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<Pick<Entity, Cols> | null>

// Count
async count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

// Exists
async exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

// Find with count (for pagination UI)
async findAndCount<Cols extends keyof Entity>(options?: FindOptions<Entity, Cols>): Promise<{
  items: Pick<Entity, Cols>[]
  total: number
}>
```

### Método find() mejorado con operadores {#enhanced-find-with-operators}

El método `find()` admite operadores de consulta al estilo de MongoDB para filtrado avanzado, ordenación y selección de columnas:

```typescript standalone
import type { FindOptions, WhereClause } from '@kysera/repository'

interface User { id: number; email: string; status: string }
const where: WhereClause<User> = { status: { $eq: 'active' } }

// Use sort for multiple columns. For a single column, use orderBy and orderDirection.
const page: FindOptions<User, 'id' | 'email'> = {
  where,
  select: ['id', 'email'],
  sort: [{ column: 'email', direction: 'asc' }, { column: 'id', direction: 'asc' }],
  limit: 20,
  offset: 0
}
```

**Operadores admitidos:**

| Operador | Descripción | Ejemplo |
|----------|-------------|---------|
| `$eq` | Igual a | `{ status: { $eq: 'active' } }` |
| `$ne` | Distinto de | `{ status: { $ne: 'deleted' } }` |
| `$gt` | Mayor que | `{ age: { $gt: 18 } }` |
| `$gte` | Mayor o igual que | `{ age: { $gte: 18 } }` |
| `$lt` | Menor que | `{ price: { $lt: 100 } }` |
| `$lte` | Menor o igual que | `{ price: { $lte: 100 } }` |
| `$in` | Valor en array | `{ status: { $in: ['active', 'pending'] } }` |
| `$nin` | Valor no está en array | `{ role: { $nin: ['admin', 'super'] } }` |
| `$like` | Patrón LIKE de SQL | `{ email: { $like: '%@example.com' } }` |
| `$ilike` | LIKE sin distinción de mayúsculas/minúsculas (todos los dialectos) | `{ name: { $ilike: '%john%' } }` |
| `$contains` | Contiene subcadena | `{ title: { $contains: 'hello' } }` |
| `$startsWith` | Empieza por | `{ code: { $startsWith: 'PRE_' } }` |
| `$endsWith` | Termina en | `{ filename: { $endsWith: '.pdf' } }` |
| `$between` | Valor dentro de un rango | `{ price: { $between: [10, 100] } }` |
| `$isNull` | Es NULL | `{ deletedAt: { $isNull: true } }` |
| `$isNotNull` | No es NULL | `{ email: { $isNotNull: true } }` |
| `$or` | OR lógico | `{ $or: [{ status: 'a' }, { status: 'b' }] }` |
| `$and` | AND lógico | `{ $and: [{ age: { $gte: 18 } }, { age: { $lte: 65 } }] }` |

:::info{title="Semántica de NULL en MongoDB"}
`$ne` y `$nin` siguen la semántica de MongoDB: las filas donde la columna es `NULL`
**coinciden**. Kysera los compila a `(col <> ? OR col IS NULL)` y
`(col NOT IN (...) OR col IS NULL)` — en SQL estándar `<>` / `NOT IN` descartarían
silenciosamente las filas NULL. Para excluir también los NULL, añade `null` a la lista
(`$nin: [x, null]`) o combínalo con `$isNotNull: true`. Simétricamente,
`$in: [x, null]` coincide con filas NULL, y `$ne: null` se compila a `IS NOT NULL`.
:::

**Ejemplos:**

```typescript
// Simple equality (backwards compatible)
const activeUsers = await userRepo.find({ where: { status: 'active' } })

// With comparison operators
const adults = await userRepo.find({
  where: {
    age: { $gte: 18, $lte: 65 },
    status: { $in: ['active', 'verified'] }
  }
})

// With string operators
const exampleEmails = await userRepo.find({
  where: {
    email: { $like: '%@example.com' }
  }
})

// With logical operators
const relevantUsers = await userRepo.find({
  where: {
    $or: [
      { role: 'admin' },
      { role: 'moderator' },
      { $and: [{ role: 'user' }, { verified: true }] }
    ]
  }
})

// With sorting
const recentUsers = await userRepo.find({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10
})

// With multiple sort columns
const sortedUsers = await userRepo.find({
  sort: [
    { column: 'lastName', direction: 'asc' },
    { column: 'firstName', direction: 'asc' }
  ]
})

// With column selection
const userEmails = await userRepo.find({
  where: { status: 'active' },
  select: ['id', 'email', 'name']
})
// Returns Pick<User, 'id' | 'email' | 'name'>[]

// findAndCount for pagination UI
const { items, total } = await userRepo.findAndCount({
  where: { status: 'active' },
  orderBy: 'createdAt',
  orderDirection: 'desc',
  limit: 10,
  offset: 0
})
console.log(`Showing ${items.length} of ${total} results`)
```

**Manejo de nulos:**

```typescript
// Find users with no deleted_at (not soft-deleted)
const activeUsers = await userRepo.find({
  where: { deletedAt: { $isNull: true } }
})

// Find users with verified email
const verifiedUsers = await userRepo.find({
  where: { emailVerifiedAt: { $isNotNull: true } }
})

// Direct null comparison
const nullNameUsers = await userRepo.find({
  where: { middleName: null }  // Uses IS NULL
})
```

**Combinación de operadores:**

```typescript
// Multiple operators on same field
const priceRange = await productRepo.find({
  where: {
    price: { $gte: 10, $lte: 100 },
    category: { $in: ['electronics', 'books'] },
    description: { $contains: 'sale' }
  }
})

// Nested logical conditions
const complexQuery = await userRepo.find({
  where: {
    status: 'active',
    $or: [
      { role: 'admin' },
      {
        $and: [
          { role: 'user' },
          { createdAt: { $gte: oneMonthAgo } }
        ]
      }
    ]
  }
})
```

### Paginación {#pagination}

<!-- doc-snippet: skip -->
```typescript
// Offset pagination
async paginate(options: {
  limit: number
  offset?: number
  orderBy?: string
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  total: number
  limit: number
  offset: number
}>

// Cursor pagination
async paginateCursor<K extends keyof Entity>(options: {
  limit: number
  cursor?: { value: Entity[K]; id: PK } | null
  orderBy?: K
  orderDirection?: 'asc' | 'desc'
}): Promise<{
  items: Entity[]
  nextCursor: { value: Entity[K]; id: PK } | null
  hasMore: boolean
}>
```

### Soporte de transacciones {#transaction-support}

<!-- doc-snippet: skip -->
```typescript
// Execute within transaction
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>

// Get repository with transaction
withTransaction(trx: Transaction<DB>): Repository<Entity, DB, PK>
```

## createRepositoriesFactory {#createrepositoriesfactory}

Crea múltiples repositorios a la vez para soporte de transacciones. Este helper ofrece un patrón limpio para gestionar múltiples repositorios con un ejecutor compartido.

<!-- doc-snippet: skip -->
```typescript
function createRepositoriesFactory<DB, Repos extends Record<string, any>>(
  factories: RepositoryFactoryMap<DB, Repos>
): (executor: Executor<DB>) => Repos

type RepositoryFactoryMap<DB, Repos> = {
  [K in keyof Repos]: (executor: Executor<DB>) => Repos[K]
}
```

### Ejemplo {#example}

```typescript standalone
import type { RepositoriesFromFactory } from '@kysera/repository'
import { createSimpleRepository, createRepositoriesFactory, type Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; name: string; email: string }
  posts: { id: number; user_id: number; title: string }
  comments: { id: number; post_id: number; text: string }
}

type Repos = { [K in keyof Database]: Repository<Database[K], Database> }
const createRepos = createRepositoriesFactory<Database, Repos>({
  users: db => createSimpleRepository<Database, 'users', Database['users']>(db, 'users', row => row),
  posts: db => createSimpleRepository<Database, 'posts', Database['posts']>(db, 'posts', row => row),
  comments: db => createSimpleRepository<Database, 'comments', Database['comments']>(db, 'comments', row => row)
})

type Repositories = RepositoriesFromFactory<typeof createRepos>

async function addThread(db: Kysely<Database>) {
  const repo = createRepos(db)
  const previous = await repo.posts.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Alice', email: 'alice@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

## createORM {#createorm}

Crea un contenedor de plugins (gestor de repositorios) con soporte para plugins. A pesar de su nombre, `createORM` no es un ORM tradicional: es un contenedor ligero de plugins que gestiona repositorios y proporciona ejecución unificada de plugins mediante `@kysera/executor`.

<!-- doc-snippet: skip -->
```typescript
async function createORM<DB>(
  db: Kysely<DB>, // a KyseraExecutor is accepted too — it is a Kysely subtype
  plugins?: Plugin[]
): Promise<PluginOrm<DB>>

interface PluginOrm<DB> {
  /** Plugin-aware executor from @kysera/executor (declared as Kysely<DB>) */
  executor: Kysely<DB>
  /** Create a repository with plugin support */
  createRepository: <T extends object>(
    factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T
  ) => T
  /** Apply plugin interceptors to query builders */
  applyPlugins: ApplyPluginsFunction
  /** Registered plugins in resolved order */
  plugins: readonly Plugin[]
  /** Create a DAL context with plugins */
  createContext(): DbContext<DB>
  /** Execute a transaction with both Repository and DAL patterns */
  transaction<T>(fn: (ctx: DbContext<DB>) => Promise<T>): Promise<T>
}

type ApplyPluginsFunction = <QB extends AnyQueryBuilder>(
  qb: QB,
  operation: string,
  table: string,
  metadata?: Record<string, unknown>
) => QB
```

:::note{title="Tipo declarado frente a tipo en tiempo de ejecución"}
`PluginOrm.executor` (y el ejecutor pasado a las fábricas de repositorios) está
declarado como un simple `Kysely<DB>` para que el código existente tipado con Kysely lo acepte sin
conversiones de tipo. En tiempo de ejecución es el ejecutor consciente de plugins creado por
`createExecutor()` — usa `isKyseraExecutor()` / `getPlugins()` de
`@kysera/executor` para inspeccionarlo.
:::

**Parámetros:**

- `db` - Instancia de base de datos de Kysely o `KyseraExecutor` (si se pasa un ejecutor, se usan sus plugins)
- `plugins` - Array opcional de plugins a aplicar (se fusionan con los plugins del ejecutor si se pasa un ejecutor)

**Devuelve:** `Promise<PluginOrm<DB>>` - Contenedor de plugins con ejecutor y fábrica de repositorios

**¿Qué es createORM?**

`createORM` es un **contenedor de plugins** y **gestor de repositorios**, no un ORM tradicional. Proporciona:

- Inicialización y gestión del ciclo de vida de plugins
- Interceptación unificada de consultas en todos los repositorios
- Fábrica de repositorios con extensiones de plugins
- Soporte de transacciones tanto para el patrón Repository como para el patrón DAL

**Cómo funciona:**

1. Crea un ejecutor consciente de plugins usando `createExecutor(db, plugins)` de `@kysera/executor`
2. Los plugins se validan, se resuelven sus dependencias y se inicializan
3. Los interceptores de consultas (`interceptQuery`) se aplican automáticamente mediante la función `applyPlugins`
4. Las extensiones de repositorio (`extendRepository`) añaden métodos personalizados durante `createRepository`
5. Proporciona `createContext()` para integración con DAL y `transaction()` para patrones CQRS-lite

### Ejemplo básico {#basic-example}

```typescript standalone
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const orm = await createORM<Database>(db, [rlsPlugin({ schema }), softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>

  // Authorize the maintenance operation before calling. The filter scopes both writes.
  return (operatorId: number, tenantId: number, targetId: number) =>
    rlsContext.runAsync({ auth: { userId: operatorId, tenantId, roles: [] } }, async () => {
      const active = await users.findAll()
      await users.softDelete(targetId)
      await users.restore(targetId)
      return active
    })
}
```

### Patrón CQRS-lite: Repository + DAL {#cqrs-lite-pattern-repository--dal}

Combina Repository (para escrituras con validación) y DAL (para lecturas complejas) en la misma transacción:

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
  user_stats: { user_id: number; visit_count: number }
  aggregates: { user_id: number; total: number }
}

const stats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats')
    .innerJoin('aggregates', 'aggregates.user_id', 'user_stats.user_id')
    .select(['user_stats.visit_count', 'aggregates.total'])
    .where('user_stats.user_id', '=', id)
    .executeTakeFirst()
)

async function register(db: Kysely<Database>, email: string, name: string) {
  const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email, name })
    return { user, stats: await stats(trx, user.id) }
  })
}
```

### Avanzado: patrón de ejecutor compartido {#advanced-shared-executor-pattern}

Para máximo control y reutilización, crea primero un ejecutor y compártelo entre los patrones Repository y DAL:

```typescript standalone
import { createContext, createQuery, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; tenant_id: number; email: string; deleted_at: Date | null }
}



async function createUserTools(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const dal = createContext<Database>(executor)
  const getUsers = createQuery((ctx: DbContext<Database>) =>
    ctx.db.selectFrom('users').selectAll().execute()
  )
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await getUsers(dal)
    }))
}
```

**Beneficios del ejecutor compartido:**

- Única fuente de verdad para la configuración de plugins
- Los interceptores de consultas funcionan de forma consistente tanto en Repository como en DAL
- Mejor rendimiento (los plugins se inicializan una sola vez)
- Pruebas más sencillas (simula el ejecutor una sola vez)

## Adaptadores de validación {#validation-adapters}

Kysera Repository admite múltiples bibliotecas de validación mediante adaptadores. Esto elimina la dependencia de un único proveedor y te permite elegir tu biblioteca de validación preferida.

### Interfaz ValidationSchema {#validationschema-interface}

Todos los adaptadores implementan esta interfaz unificada:

```typescript
interface ValidationSchema<T = unknown> {
  parse(data: unknown): T // Parse and validate (throws on error)
  safeParse(data: unknown): ValidationResult<T> // Safe parse (returns result)
  partial?(): ValidationSchema<Partial<T>> // Make all fields optional (for update)
}

type ValidationResult<T> = { success: true; data: T } | { success: false; error: ValidationError }
```

### zodAdapter {#zodadapter}

```typescript standalone
import { z } from 'zod'
import { zodAdapter } from '@kysera/repository'

const UserSchema = z.object({
  name: z.string(),
  email: z.string().email(),
  age: z.number().min(18)
})

const schemas = {
  create: zodAdapter(UserSchema),
  update: zodAdapter(UserSchema.partial())
}
```

### valibotAdapter {#valibotadapter}

<!-- doc-snippet: skip -->
```typescript
import * as v from 'valibot'
import { valibotAdapter } from '@kysera/repository'

const UserSchema = v.object({
  name: v.string(),
  email: v.string([v.email()]),
  age: v.number([v.minValue(18)])
})

const validator = valibotAdapter(UserSchema, v)

schemas: {
  create: valibotAdapter(UserSchema, v),
}
```

### typeboxAdapter {#typeboxadapter}

<!-- doc-snippet: skip -->
```typescript
import { Type } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { typeboxAdapter } from '@kysera/repository'

const UserSchema = Type.Object({
  name: Type.String(),
  email: Type.String({ format: 'email' }),
  age: Type.Number({ minimum: 18 })
})

const validator = typeboxAdapter(UserSchema, Value)

schemas: {
  create: typeboxAdapter(UserSchema, Value),
}
```

### nativeAdapter {#nativeadapter}

Sin validación en tiempo de ejecución — solo conversión de tipos. Úsalo cuando confíes en tus fuentes de datos.

```typescript standalone
import { nativeAdapter } from '@kysera/repository'

interface CreateUserInput {
  name: string
  email: string
  age: number
}

const schemas = {
  create: nativeAdapter<CreateUserInput>(),
  update: nativeAdapter<Partial<CreateUserInput>>(),
}
```

### customAdapter {#customadapter}

Crea tu propio adaptador de validación a partir de una función simple de validación:

```typescript standalone
import { customAdapter } from '@kysera/repository'

interface CreateUserInput { email: string }

const schemas = {
  create: customAdapter<CreateUserInput>(data => {
    if (typeof data !== 'object' || !data || !('email' in data) ||
        typeof data.email !== 'string' || !data.email.includes('@')) {
      throw new Error('Invalid email')
    }
    return { email: data.email }
  })
}
```

## withPlugins {#withplugins}

Función helper simplificada para crear un único repositorio con plugins. Es un envoltorio conveniente alrededor de `createORM`.

<!-- doc-snippet: skip -->
```typescript
async function withPlugins<DB, T extends object>(
  factory: (executor: Kysely<DB>, applyPlugins: ApplyPluginsFunction) => T,
  executor: Kysely<DB>,
  plugins: Plugin[]
): Promise<T>
```

### Ejemplo básico {#basic-example-1}

```typescript standalone
import { withPlugins } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string; deleted_at: Date | null }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

const createUsers = (db: Kysely<Database>) =>
  createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => ({ id: row.id, email: row.email, name: row.name }),
    schemas: { create: zodAdapter(CreateUserSchema) }
  })

async function createUserTools(db: Kysely<Database>) {
  const users = await withPlugins(createUsers, db, [softDeletePlugin()])
  type User = Pick<Database['users'], 'id' | 'name' | 'email'>
  const extended = users as typeof users & SoftDeleteMethods<User>
  return {
    archive: (id: number) => extended.softDelete(id),
    restore: (id: number) => extended.restore(id)
  }
}
```

**Cuándo usarlo:**

- Configuración sencilla de un único repositorio con plugins
- No necesitas integración con DAL
- Quieres el mínimo código repetitivo

**Usa `createORM()` en su lugar cuando:**

- Crees múltiples repositorios con plugins compartidos
- Necesites integración con DAL (`createContext`, `transaction`)
- Quieras soporte para el patrón CQRS-lite
## ContextAwareRepository {#contextawarerepository}

Clase base abstracta para repositorios que necesitan un manejo limpio de transacciones mediante el cambio de ejecutor.

<!-- doc-snippet: skip -->
```typescript
abstract class ContextAwareRepository<DB, Table extends string> {
  constructor(executor: Executor<DB>, tableName: Table)

  /** Create a new repository instance with a different executor (e.g., transaction) */
  withExecutor(executor: Executor<DB>): this

  /** Protected accessor for the current executor */
  protected get db(): Executor<DB>

  /** The table name this repository operates on */
  readonly tableName: Table
}
```

### Ejemplo de uso {#example-usage}

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>

class UserRepository extends ContextAwareRepository<Database, 'users'> {
  async create(data: { email: string; name: string }): Promise<User> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }

  async findById(id: number): Promise<User | null> {
    return (
      (await this.db.selectFrom(this.tableName).selectAll().where('id', '=', id).executeTakeFirst()) ?? null
    )
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await trx.insertInto('posts').values({ title: 'First post', user_id: author.id }).returningAll().executeTakeFirstOrThrow()
    return { author, post }
  })
}
```

**Beneficios:**

- API limpia: Sin parámetro `executor` en cada método
- Seguridad de tipos: `withExecutor()` devuelve el mismo tipo de repositorio con todos sus métodos
- Conserva la instancia: Se preservan las propiedades y métodos personalizados

## Helpers de upsert {#upsert-helpers}

`upsert` y `upsertMany` emiten `INSERT ... ON CONFLICT (...) DO UPDATE` en PostgreSQL y SQLite. Usa una clave primaria o una restricción única como objetivo de conflicto. La opción `returning: true` requiere una versión de base de datos compatible con `RETURNING`.

`ON DUPLICATE KEY UPDATE` de MySQL puede coincidir con cualquier índice único y no puede expresar el objetivo de conflicto explícito que requieren estos helpers. No uses ninguno de los dos helpers con MySQL ni con SQL Server. Si tu aplicación MySQL acepta deliberadamente cualquier clave única coincidente, usa `onDuplicateKeyUpdate()` de Kysely directamente.

### upsert {#upsert}

Pasa una instancia o transacción de Kysely, el nombre de la tabla, una fila y un conjunto de opciones. Las columnas de entrada usan el tipo `Insertable` de Kysely. El resultado usa `Selectable`, por lo que las columnas generadas tienen sus tipos de lectura de base de datos.

```typescript
import type { Insertable, Selectable } from 'kysely'
import type { Executor, UpsertOptions } from '@kysera/repository'

declare function upsert<DB, Table extends keyof DB & string>(
  db: Executor<DB>,
  table: Table,
  data: Insertable<DB[Table]>,
  options: UpsertOptions<Insertable<DB[Table]>>
): Promise<Selectable<DB[Table]> | undefined>
```

| Opción | Comportamiento |
| --- | --- |
| `conflictColumns` | Arreglo obligatorio de nombres de columnas, en una clave compuesta si es necesario. |
| `updateColumns` | Proporciona una lista no vacía para limitar las actualizaciones. Por defecto, se actualizan todas las columnas proporcionadas excepto las columnas de conflicto. |
| `returning` | Por defecto es `false`, lo que resuelve a `undefined`. Pasa `true` para solicitar la fila insertada o actualizada. |

### upsertMany {#upsertmany}

Pasa un arreglo de filas con la misma estructura. Por defecto, la primera fila determina qué columnas se actualizan, excluyendo el objetivo de conflicto. Cada actualización lee sus valores de la fila `excluded` correspondiente. Usa `updateColumns` para especificar explícitamente una lista compartida.

| Opciones | Tipo de retorno | Entrada vacía |
| --- | --- | --- |
| `returning` omitido o `false` | `Promise<void>` | `undefined` |
| `returning: true` | `Promise<Selectable<DB[Table]>[]>` | `[]` |

### Ejemplos de upsert {#upsert-examples}

Este ejemplo asume una restricción única en `users.email`.

```typescript
import { upsert, upsertMany } from '@kysera/repository'

const alice = await upsert(
  db,
  'users',
  { email: 'alice@example.com', name: 'Alice' },
  { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
)
console.log(alice?.id)

const rows = await db.transaction().execute(trx =>
  upsertMany(
    trx,
    'users',
    [
      { email: 'alice@example.com', name: 'Alice Smith' },
      { email: 'bob@example.com', name: 'Bob Jones' }
    ],
    { conflictColumns: ['email'], updateColumns: ['name'], returning: true }
  )
)
console.log(rows.map(row => row.id))
```

### atomicStatusTransition {#atomicstatustransition}

Usa una clave única en `where` y proporciona los estados actual y objetivo requeridos. El `UPDATE` condicional se aplica solo a las filas en el estado esperado. Un `where` amplio puede modificar varias filas aunque el helper devuelva solo una.

Por defecto, el helper usa `UPDATE ... RETURNING`. Un resultado `null` significa que no se devolvió ninguna fila: la clave puede no existir o su estado ya puede haber cambiado. En Kysera 0.10.7, `returning: false` comprueba primero el recuento de filas afectadas. Si la actualización no modificó ninguna fila, el helper devuelve `null` sin realizar una lectura. De lo contrario, lee la fila usando la misma clave y el estado objetivo. El estado objetivo tiene prioridad sobre un campo `additionalUpdates` en conflicto. Puede producirse otro cambio entre estas sentencias; usa una transacción cuando el estado devuelto y las operaciones posteriores deban ser consistentes.

```typescript
import type { Selectable } from 'kysely'
import type { Executor } from '@kysera/repository'

declare function atomicStatusTransition<DB, Table extends keyof DB & string, S>(
  db: Executor<DB>,
  table: Table,
  where: Partial<Selectable<DB[Table]>>,
  options: StatusTransitionOptions<Selectable<DB[Table]>, S>
): Promise<Selectable<DB[Table]> | null>

interface StatusTransitionOptions<T, S> {
  /** Column name containing the status (default: 'status') */
  statusColumn?: string
  /** Current status that must match for the transition to occur */
  fromStatus: S
  /** New status to set */
  toStatus: S
  /** Additional data to update along with the status */
  additionalUpdates?: Partial<T>
  /** Use UPDATE RETURNING. Set false for a separate read after a successful write. */
  returning?: boolean
}
```

La tabla siguiente usa una clave primaria en `id`. Reintentar la misma reclamación sobre una fila que ya está en `processing` no puede ganar la actualización condicional.

```typescript standalone
import type { Kysely } from 'kysely'
import { atomicStatusTransition } from '@kysera/repository'

interface PaymentDatabase {
  payments: {
    id: number
    status: 'pending' | 'processing' | 'completed'
    started_at: Date | null
  }
}

async function claimPayment(db: Kysely<PaymentDatabase>, paymentId: number) {
  return atomicStatusTransition(db, 'payments', { id: paymentId }, {
    fromStatus: 'pending',
    toStatus: 'processing',
    additionalUpdates: { started_at: new Date() }
  })
}
```

Esto protege una transición de estado en la base de datos. Para una operación externa como enviar un pago, usa además una clave de idempotencia o un outbox transaccional.

## TableOperations {#tableoperations}

Interfaz de bajo nivel para operaciones de base de datos. Se usa internamente en `createBaseRepository`, pero puede utilizarse directamente para implementaciones de repositorios personalizados.

<!-- doc-snippet: skip -->
```typescript
function createTableOperations<DB, TableName extends keyof DB & string>(
  db: Executor<DB>,
  tableName: TableName,
  pkConfig?: PrimaryKeyConfig,
  options?: TableOperationsOptions | DialectConfig
): TableOperations<DB[TableName]>

interface TableOperationsOptions {
  /** Database dialect type (optional, defaults to auto-detection) */
  dialect?: 'postgres' | 'mysql' | 'sqlite' | 'mssql'
  /** PostgreSQL schema for queries. When set, all queries are scoped to this schema. */
  schema?: string
}

interface TableOperations<Table> {
  selectAll(): Promise<Selectable<Table>[]>
  selectById(id: PrimaryKeyInput): Promise<Selectable<Table> | undefined>
  selectByIds(ids: PrimaryKeyInput[]): Promise<Selectable<Table>[]>
  selectWhere(conditions: Record<string, unknown>): Promise<Selectable<Table>[]>
  selectOneWhere(conditions: Record<string, unknown>): Promise<Selectable<Table> | undefined>
  insert(data: unknown): Promise<Selectable<Table>>
  insertMany(data: unknown[]): Promise<Selectable<Table>[]>
  updateById(id: PrimaryKeyInput, data: unknown): Promise<Selectable<Table> | undefined>
  deleteById(id: PrimaryKeyInput): Promise<boolean>
  deleteByIds(ids: PrimaryKeyInput[]): Promise<number>
  count(conditions?: Record<string, unknown>): Promise<number>
  paginate(options: {
    limit: number
    offset: number
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
  paginateCursor(options: {
    limit: number
    cursor?: { value: unknown; id: PrimaryKeyInput } | null
    orderBy: string
    orderDirection: 'asc' | 'desc'
  }): Promise<Selectable<Table>[]>
}
```

**Soporte de esquemas:**

Cuando se proporciona `options.schema`, todas las consultas se limitan automáticamente a ese esquema de PostgreSQL usando `.withSchema()` de Kysely:

```typescript
const operations = createTableOperations(db, 'users', pkConfig, {
  schema: 'auth',
  dialect: 'postgres'
})

// All operations use auth.users
const users = await operations.selectAll()
// Executes: SELECT * FROM "auth"."users"
```

### Ejemplo: Repositorio personalizado {#example-custom-repository}

```typescript
import { createTableOperations } from '@kysera/repository'

const operations = createTableOperations(db, 'users', {
  columns: 'id',
  type: 'number'
})

// Use operations directly
const users = await operations.selectAll()
const user = await operations.selectById(1)
await operations.insert({ name: 'Alice', email: 'alice@example.com' })
```

### Ejemplo: Multi-tenant con esquema {#example-multi-tenant-with-schema}

```typescript
import { createTableOperations } from '@kysera/repository'

function createTenantOperations(tenantId: string) {
  return createTableOperations(db, 'users', { columns: 'id', type: 'number' }, {
    schema: `tenant_${tenantId}`,
    dialect: 'postgres'
  })
}

// Each tenant's operations are scoped to their schema
const tenant1Ops = createTenantOperations('acme')
const tenant2Ops = createTenantOperations('globex')

const acmeUsers = await tenant1Ops.selectAll() // FROM "tenant_acme"."users"
const globexUsers = await tenant2Ops.selectAll() // FROM "tenant_globex"."users"
```

## Interfaz BaseRepository {#baserepository-interface}

La interfaz central de repositorio que implementan todos los repositorios:

```typescript
interface BaseRepository<DB, Entity, PK = number> {
  // Single operations
  findById(id: PK): Promise<Entity | null>
  findAll(): Promise<Entity[]>
  create(input: unknown): Promise<Entity>
  update(id: PK, input: unknown): Promise<Entity>
  delete(id: PK): Promise<boolean>

  // Batch operations
  findByIds(ids: PK[]): Promise<Entity[]>
  bulkCreate(inputs: unknown[]): Promise<Entity[]>
  bulkUpdate(updates: { id: PK; data: unknown }[]): Promise<Entity[]>
  bulkDelete(ids: PK[]): Promise<number>

  // Query operations with operator support
  find<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]>

  findOne<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<(Cols extends keyof Entity ? Pick<Entity, Cols> : Entity) | null>

  count(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<number>

  exists(options?: { where?: WhereClause<Entity> | Record<string, unknown> }): Promise<boolean>

  findAndCount<Cols extends keyof Entity = keyof Entity>(
    options?: FindOptions<Entity, Cols>
  ): Promise<{
    items: Cols extends keyof Entity ? Pick<Entity, Cols>[] : Entity[]
    total: number
  }>

  // Pagination (option/result shapes are inline — see the Pagination section)
  paginate(options: {
    limit: number
    offset?: number
    orderBy?: string
    orderDirection?: 'asc' | 'desc'
  }): Promise<{ items: Entity[]; total: number; limit: number; offset: number }>
  paginateCursor<K extends keyof Entity>(options: {
    limit: number
    cursor?: { value: Entity[K]; id: PK } | null
    orderBy?: K
    orderDirection?: 'asc' | 'desc'
  }): Promise<{
    items: Entity[]
    nextCursor: { value: Entity[K]; id: PK } | null
    hasMore: boolean
  }>

  // Transaction
  transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R>
}
```

## Integración de plugins {#plugin-integration}

### Tipos de plugins {#plugin-types}

Los plugins pueden proporcionar dos tipos de funcionalidad:

1. **Interceptores de consultas** (`interceptQuery`) - Modifican las consultas antes de su ejecución
   - Ejemplos: filtrado de borrado lógico (soft-delete), políticas de RLS
   - Funcionan tanto con el patrón Repository como con el patrón DAL
   - Se aplican automáticamente mediante el ejecutor compatible con plugins

2. **Extensiones de repositorio** (`extendRepository`) - Añaden métodos a los repositorios
   - Ejemplos: `repo.softDelete()`, `repo.restore()`, `repo.getAuditHistory()`
   - Funcionan únicamente con el patrón Repository
   - Se aplican mediante `createORM` durante la creación del repositorio

### Flujo de ejecución de plugins {#plugin-execution-flow}

```typescript standalone
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin, type SoftDeleteMethods } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

type User = Database['users']

async function archiveUser(db: Kysely<Database>, userId: number) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const base = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const users = base as typeof base & SoftDeleteMethods<User>
  // The plugin adds a method and filters ordinary queries.
  await users.softDelete(userId)
  return users.findAll() // SELECT ... FROM users WHERE deleted_at IS NULL
}
```

### Trabajar con el ejecutor {#working-with-executor}

Puedes acceder al ejecutor subyacente desde el gestor de repositorios:

```typescript standalone
import { createORM } from '@kysera/repository'
import { isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function inspectExecutor(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const executor = orm.executor
  if (!isKyseraExecutor<Database>(executor)) throw new Error('Expected a Kysera executor')
  return {
    plugins: getPlugins<Database>(executor).map(p => p.name),
    wrapsOriginal: getRawDb<Database>(executor) === db
  }
}
```

### Propagación de plugins en transacciones {#transaction-plugin-propagation}

Los plugins se propagan automáticamente a través de las transacciones:

```typescript
const orm = await createORM(db, [
  rlsPlugin({ schema: rlsSchema }),
  softDeletePlugin()
])

await orm.transaction(async (ctx) => {
  // Keep the transaction and its active interceptors.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)

  // All queries inherit plugins from executor
  const users = await userRepo.findAll()  // RLS + soft-delete applied
  await userRepo.create({ email: 'new@example.com', name: 'New User' })
})
```

## Tipos de clave primaria {#primary-key-types}

Kysera Repository admite varias configuraciones de clave primaria:

<!-- doc-snippet: skip -->
```typescript
// Single column with auto-increment (default)
{
  primaryKey: 'id',
  primaryKeyType: 'number'
}

// UUID primary key
{
  primaryKey: 'uuid',
  primaryKeyType: 'uuid'
}

// Custom column name
{
  primaryKey: 'user_id',
  primaryKeyType: 'number'
}

// String-based ID
{
  primaryKey: 'slug',
  primaryKeyType: 'string'
}

// Composite primary key
{
  primaryKey: ['tenant_id', 'user_id'],
  primaryKeyType: 'number'
}
```

### Trabajar con claves compuestas {#working-with-composite-keys}

```typescript standalone
import type { Kysely } from 'kysely'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'

const keySchema = z.object({ tenant_id: z.number().int(), user_id: z.number().int() })
type Key = z.infer<typeof keySchema>
interface Database { tenant_users: Key }

async function removeMember(db: Kysely<Database>, key: Key, peers: Key[]) {
  const members = createRepositoryFactory(db).create<'tenant_users', Key, Key>({
    tableName: 'tenant_users',
    primaryKey: ['tenant_id', 'user_id'],
    mapRow: row => row,
    schemas: { create: zodAdapter(keySchema) }
  })
  const previous = await members.findById(key)
  if (previous) await members.delete(key)
  return members.findByIds(peers)
}
```

### extractPrimaryKey {#extractprimarykey}

Extrae el valor de la clave primaria de una fila o entidad: un escalar para claves de una sola columna o un objeto para claves compuestas:

```typescript
import { extractPrimaryKey } from '@kysera/repository'

extractPrimaryKey({ id: 1, name: 'Alice' }, { columns: 'id', type: 'number' })
// 1

extractPrimaryKey(
  { tenant_id: 1, user_id: 42, role: 'admin' },
  { columns: ['tenant_id', 'user_id'], type: 'number' }
)
// { tenant_id: 1, user_id: 42 }
```

## Seguridad de columnas dinámicas {#dynamic-column-safety}

Los métodos de repositorio que aceptan nombres de columnas dinámicos (condiciones de `find`, cadenas de `orderBy`, `selectWhere`, …) los validan antes de que lleguen al SQL. La superficie de protección se exporta para usarla en código de consulta personalizado:

```typescript
import {
  assertValidIdentifier,
  validateColumnNames,
  validateConditions,
  getAllowedColumnsFromPkConfig
} from '@kysera/repository'
import type { ColumnValidationOptions } from '@kysera/repository'

// Reject anything that is not a plain SQL identifier
assertValidIdentifier('created_at', 'orderBy column') // OK
assertValidIdentifier('name desc', 'orderBy column') // throws

// Strict whitelist check for condition keys
validateColumnNames({ name: 'Alice' }, new Set(['id', 'name', 'email'])) // OK
validateColumnNames({ evil: '1' }, new Set(['id', 'name'])) // throws

// Combined helper used by table operations:
// - with options.allowedColumns: strict whitelist membership
// - without: identifier-shape check on every key
validateConditions(conditions, pkConfig, {
  allowedColumns: new Set(['id', 'name', 'email'])
})

// Derive a minimal whitelist from a PrimaryKeyConfig
const allowed = getAllowedColumnsFromPkConfig({
  columns: ['tenant_id', 'user_id'],
  type: 'number'
})
// Set { 'tenant_id', 'user_id' }
```

`ColumnValidationOptions` es `{ enabled?: boolean; allowedColumns?: ReadonlySet<string> }`; la validación está activada por defecto y es lo suficientemente económica como para mantenerla habilitada en producción. Los valores dinámicos de `orderBy` que no son identificadores simples (p. ej. `'name desc'`) lanzan una excepción en lugar de enviarse a la base de datos, lo que también evita el modo de fallo de SQLite en el que dicho valor se trataría como un literal de cadena.

## Patrón CQRS-lite {#cqrs-lite-pattern}

Usa `orm.createContext()` y `orm.transaction()` para combinar los patrones Repository (escrituras con validación) y DAL (lecturas complejas):

```typescript
import { createORM } from '@kysera/repository'
import { createQuery } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries for complex reads
const getDashboardStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('users')
    .innerJoin('posts', 'posts.user_id', 'users.id')
    .innerJoin('comments', 'comments.post_id', 'posts.id')
    .select([
      'users.id',
      'users.name',
      eb => eb.fn.count('posts.id').as('post_count'),
      eb => eb.fn.count('comments.id').as('comment_count')
    ])
    .where('users.id', '=', userId)
    .groupBy(['users.id', 'users.name'])
    .executeTakeFirst()
)

// Mix patterns in transaction
const result = await orm.transaction(async ctx => {
  // Bind the write to the same transaction as the DAL read.
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({
    email: 'test@example.com',
    name: 'Test User'
  })

  // DAL for complex reads (same transaction, same plugins)
  const stats = await getDashboardStats(ctx, user.id)

  return { user, stats }
})
```

**Beneficios:**

- Repository para CRUD con validación y seguridad de tipos
- DAL para consultas complejas con total flexibilidad de Kysely
- Plugins compartidos entre ambos patrones (borrado lógico, RLS, etc.)
- Transacción única para garantizar la consistencia

## Control de validación {#validation-control}

La validación del repositorio se controla **por repositorio** mediante opciones de configuración; las variables de entorno nunca cambian el comportamiento de los repositorios creados mediante fábrica:

```typescript standalone
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

const UserSchema = CreateUserSchema.extend({ id: z.number().int() })

function createUsers(db: Kysely<Database>) {
  const factory = createRepositoryFactory(db)
  return factory.create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      entity: zodAdapter(UserSchema),
      create: zodAdapter(CreateUserSchema)
    },
    validationStrategy: 'strict',
    validateDbResults: true
  })
}
```

- La **validación de entrada** (`create`, `update` y variantes masivas) se ejecuta a través de `schemas.create` / `schemas.update`, a menos que se establezca `validationStrategy: 'none'`.
- La **validación de salida** vuelve a analizar las filas mapeadas con `schemas.entity`, solo cuando `validateDbResults` es `true`. Su valor predeterminado se deriva de `NODE_ENV` al crear el repositorio (`'development'` → activado, cualquier otro valor → desactivado).

La variable de entorno `KYSERA_VALIDATION_MODE` afecta **únicamente** a los helpers independientes `shouldValidate()` y `createValidator().validateConditional()`; nunca es consultada por los repositorios creados mediante fábrica:

```typescript standalone
import { getValidationMode, shouldValidate } from '@kysera/repository'

// KYSERA_VALIDATION_MODE=always|never|development|production (falls back to NODE_ENV)
console.log(getValidationMode()) // 'development' | 'production' | 'always' | 'never'
console.log(shouldValidate()) // single boolean derived from the mode
```

## Compatibilidad con bases de datos {#database-support}

| Característica | PostgreSQL | MySQL | SQLite |
| -------------- | ------------ | --------------------------- | ------------ |
| RETURNING | Nativo | Emulado (inserción + recarga) | Nativo |
| Inserción masiva | Consulta única | Fila por fila en una transacción | Consulta única |
| Claves compuestas | ✓ | ✓ | ✓ |
| UUID | ✓ | ✓ | ✓ |
| Paginación | LIMIT/OFFSET | LIMIT/OFFSET | LIMIT/OFFSET |

**Notas:**

- Para las inserciones y actualizaciones habituales en repositorios MySQL, Kysera vuelve a consultar los registros por clave primaria (usando `insertId` para claves autoincrementales). Este comportamiento no se aplica a los [helpers de upsert](#upsert-helpers) ni a `atomicStatusTransition`.
- Las inserciones masivas en MySQL se ejecutan fila por fila dentro de una transacción automática y se revierten por completo en caso de fallo; consulta el [comportamiento de `bulkCreate`](#batch-operations).
- `'mssql'` se acepta como valor de `DialectConfig`, pero las operaciones de repositorio no contienen rutas de código específicas para MSSQL (en particular, no hay manejo de la cláusula OUTPUT).
- `paginate()` y `paginateCursor()` siempre emiten `ORDER BY`, tomando por defecto la primera columna de la clave primaria como `orderBy` cuando no se indica. `find({ limit, offset })` no añade ningún ordenamiento por defecto; pasa `orderBy` o `sort` para obtener páginas deterministas.
- Los valores booleanos se devuelven tal como los proporciona el controlador (p. ej. `1`/`0` en MySQL y SQLite); Kysera no realiza ninguna normalización; conviértelos en `mapRow` si tu entidad usa `boolean`.
- Todas las bases de datos admiten claves primarias compuestas.

Consulta [Fábrica](/es/docs/api/repository/factory), [Validación](/es/docs/api/repository/validation) y [Tipos](/es/docs/api/repository/types) para más detalles.
