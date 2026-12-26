---
title: "Descripción general"
description: "Conceptos fundamentales y arquitectura de Kysera"
slug: "/es/docs/core-concepts/overview"
locale: "es"
canonicalId: "core-concepts/overview"
canonicalSha256: "b5fa1d44547c9531"
---

# Descripción general de los conceptos fundamentales {#core-concepts-overview}


Kysera es un **conjunto de herramientas de acceso a datos con seguridad de tipos** construido sobre una arquitectura por capas que te permite usar solo lo que necesitas, manteniendo la seguridad de tipos completa y la preparación para producción.

:::info{title="Qué NO es Kysera"}
Kysera **no es un ORM tradicional**. No tiene:

- Mapeo de entidades ni patrón Active Record
- Unit of Work ni Identity Map
- Carga diferida (lazy loading) ni carga automática de relaciones
- Gestión de estado oculta ni seguimiento de cambios

En su lugar, Kysera proporciona patrones ligeros (Repository, DAL) y plugins sobre el constructor de consultas de Kysely.
:::

## Arquitectura por capas {#layered-architecture}

```mermaid
flowchart TB
    L4["Layer 4 · Plugins<br/>@kysera/soft-delete · @kysera/audit · @kysera/timestamps · @kysera/rls"]
    L3["Layer 3 · Data access patterns — choose your style<br/>@kysera/repository — CRUD + validation · @kysera/dal — functional queries"]
    L2["Layer 2 · Foundation<br/>@kysera/executor — plugin interception and propagation"]
    L15["Layer 1.5 · Infrastructure — opt-in<br/>@kysera/infra · @kysera/debug · @kysera/testing"]
    L1["Layer 1 · Core utilities<br/>@kysera/core — errors, pagination, types, logger"]
    L0["Layer 0 · Kysely<br/>direct SQL query builder — no wrapper required"]

    L4 --- L3
    L3 --- L2
    L2 --- L1
    L15 -.- L1
    L1 --- L0
```

Las capas son niveles de adopción, no dependencias de paquetes: cada una es opcional y los paquetes de infraestructura se sitúan junto a la pila en lugar de dentro de ella (nada más depende de ellos). Consulta [Arquitectura](/es/docs/core-concepts/architecture) para ver el grafo real de dependencias.

### Capa 0: Base de Kysely {#layer-0-kysely-foundation}

Puedes usar Kysely directamente sin ningún envoltorio de Kysera:

```typescript
const db = new Kysely<Database>({
  dialect: new PostgresDialect({ pool: new Pool({ connectionString: '...' }) })
})

// Direct Kysely usage - no abstraction
const users = await db.selectFrom('users').selectAll().execute()
```

### Capa 1: Utilidades principales {#layer-1-core-utilities}

El paquete principal mínimo (~8KB) proporciona utilidades esenciales:

```typescript
import { parseDatabaseError, UniqueConstraintError, paginate } from '@kysera/core'

// Type-safe error handling
try {
  await db.insertInto('users').values({ email: 'duplicate@test.com' }).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  if (dbError instanceof UniqueConstraintError) {
    // Handle constraint violation
  }
}

// Pagination helpers
const page = await paginate(db.selectFrom('users').selectAll(), { page: 1, limit: 20 })
```

### Capa 2: Capa base - Ejecución unificada {#layer-2-foundation-layer---unified-execution}

El paquete `@kysera/executor` es la **base** del sistema de plugins de Kysera, proporcionando un envoltorio consciente de plugins alrededor de Kysely:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'

// Create plugin-aware executor
const executor = await createExecutor(db, [
  rlsPlugin({ schema: rlsSchema }), // SECURITY priority (1000)
  softDeletePlugin() // FILTER priority (500)
])

// Use like normal Kysely - plugins apply automatically
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE tenant_id = ? AND deleted_at IS NULL

// Works in transactions too
await executor.transaction().execute(async trx => {
  // trx inherits all plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

**Características clave:**

- **Interceptación de consultas** - Los plugins pueden modificar las consultas antes de su ejecución
- **Cero sobrecarga** - Sin penalización de rendimiento cuando no hay plugins interceptores registrados
- **Seguridad de tipos** - Soporte completo de TypeScript preservando los tipos de Kysely
- **Propagación de transacciones** - Los plugins funcionan automáticamente dentro de transacciones
- **Validación de plugins** - Detecta conflictos, dependencias faltantes y dependencias circulares

**Por qué `@kysera/executor` es la base:**

- **Habilita un sistema de plugins unificado** - Los plugins funcionan tanto con el patrón Repository como con DAL
- **Interceptación de consultas** - Filtrado automático (borrado lógico, RLS) sin cambios en el código
- **Dependencias mínimas** - Paquete enfocado del que dependen tanto `@kysera/dal` como `@kysera/repository`
- **Propagación de transacciones** - Los plugins funcionan automáticamente en transacciones anidadas

### Capa 1.5: Infraestructura (opcional) {#layer-15-infrastructure-opt-in}

Añade utilidades de producción desde paquetes independientes:

```typescript
import { withDebug } from '@kysera/debug'
import { checkDatabaseHealth, createMetricsPool, withRetry } from '@kysera/infra'

// Debug wrapper for query logging
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Health checks for monitoring (wrap the pg Pool in a MetricsPool)
const metricsPool = createMetricsPool(pool)
const health = await checkDatabaseHealth(db, metricsPool)

// Retry with exponential backoff
const users = await withRetry(() => db.selectFrom('users').execute())
```

### Capa 3: Acceso a datos {#layer-3-data-access}

Elige tu estilo de acceso a datos:

**Patrón Repository** - CRUD estructurado con validación y **soporte completo de plugins**:

```typescript
import { createRepositoryFactory, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Query interceptors work automatically
const users = await userRepo.findAll() // Soft-deleted records filtered

// Extension methods from plugins
await userRepo.softDelete(1)
await userRepo.restore(1)
```

**DAL funcional** - Consultas con inferencia de tipos y **soporte de interceptores de consultas** mediante `KyseraExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

// Query interceptors applied automatically!
const user = await getUserById(executor, 1) // Soft-deleted records filtered

// Plugins work in transactions too
const result = await withTransaction(executor, async ctx => {
  return getUserById(ctx, 1) // Still filtered
})
```

:::tip{title="Cómo elegir entre Repository y DAL"}
Ambos patrones ahora admiten plugins interceptores de consultas a través de `@kysera/executor`:

- **Repository**: Interceptores de consultas + métodos de extensión (por ejemplo, `repo.softDelete()`)
- **DAL con KyseraExecutor**: Solo interceptores de consultas (filtrado automático)
- **DAL sin KyseraExecutor**: Sin soporte de plugins (todo manual)

Usa **Repository** cuando necesites métodos de extensión y validación.
Usa **DAL con KyseraExecutor** cuando necesites filtrado por plugins sin la sobrecarga de un repositorio.
Consulta la [Guía de Repository vs DAL](/es/docs/guides/dal-vs-repository) para ver una comparación detallada.
:::

### Capa 4: Plugins {#layer-4-plugins}

Amplía la funcionalidad del repositorio con plugins:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [softDeletePlugin(), auditPlugin()])
```

## Conceptos clave {#key-concepts}

### Capa de ejecución unificada {#unified-execution-layer}

El paquete `@kysera/executor` proporciona `KyseraExecutor`, un envoltorio consciente de plugins alrededor de Kysely:

```typescript
type KyseraExecutor<DB> = Kysely<DB> & {
  __kysera: true
  __plugins: readonly Plugin[]
  __rawDb: Kysely<DB>
}
```

Esto habilita:

1. **Interceptación de plugins** - Modifica consultas antes de su ejecución
2. **Propagación de transacciones** - Los plugins funcionan automáticamente en transacciones
3. **Sistema de plugins unificado** - Los mismos plugins funcionan con los patrones Repository y DAL

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin()])

// Works like Kysely, but with plugin interception
const users = await executor.selectFrom('users').selectAll().execute()
// -> SELECT * FROM users WHERE deleted_at IS NULL (plugin applied)

// Plugins propagate to transactions
await executor.transaction().execute(async trx => {
  // trx is KyseraTransaction with plugins
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
  // Soft-delete filter still applied
})
```

**Tipos de plugins:**

- **Interceptores de consultas** (`interceptQuery`) - Funcionan tanto con Repository como con DAL
- **Extensiones de repositorio** (`extendRepository`) - Funcionan solo con Repository

### Patrón Executor (heredado) {#executor-pattern-legacy}

El tipo `Executor` permite que las factorías funcionen tanto con Kysely como con Transaction:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Este patrón ahora se mejora con `KyseraExecutor`, que lo amplía con soporte para plugins:

<!-- doc-snippet: skip -->
```typescript
// Modern approach with plugins
const executor = await createExecutor(db, [softDeletePlugin()])
const orm = await createORM(executor, [])

// Legacy approach without plugins
const repos = createRepositories(db)

// Both work in transactions
await executor.transaction().execute(async (trx) => {
  const repos = createRepositories(trx)
  await repos.users.create({ ... })
})
```

### Validación inteligente {#smart-validation}

Kysera utiliza una estrategia de validación inteligente para un rendimiento óptimo:

- **Validación de entrada**: Siempre habilitada (valida los datos del usuario)
- **Validación de salida**: Configurable (desarrollo frente a producción)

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
  return createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      entity: zodAdapter(UserSchema)
    }
    // By default, output validation runs when NODE_ENV is development at construction.
  })
}
```

### Mapeo de tipos {#type-mapping}

Kysera mantiene la seguridad de tipos completa mediante un sistema de tipos de tres capas:

```typescript
// 1. Table Types (from Kysely)
interface UsersTable {
  id: Generated<number>
  email: string
  created_at: Generated<Date>
}

// 2. Domain Types (Selectable)
type User = Selectable<UsersTable>

// 3. Validation Schemas (Zod)
const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  created_at: z.date()
})
```

## Próximos pasos {#whats-next}

- [Arquitectura](/es/docs/core-concepts/architecture) - Análisis en profundidad de la arquitectura
- [Patrón Repository](/es/docs/core-concepts/repository-pattern) - Aprende sobre los repositorios
- [Repository vs DAL](/es/docs/guides/dal-vs-repository) - Elige el patrón de acceso a datos adecuado
- [Transacciones](/es/docs/core-concepts/transactions) - Gestión de transacciones
- [Validación](/es/docs/core-concepts/validation) - Estrategias de validación
- [Manejo de errores](/es/docs/core-concepts/error-handling) - Tipos y análisis de errores
