---
title: "Resumen de la API"
description: "Resumen de la referencia de API para todos los paquetes de Kysera"
slug: "/es/docs/api/overview"
locale: "es"
canonicalId: "api/overview"
canonicalSha256: "06b23cb9e748c5b5"
---

# Referencia de la API {#api-reference}

Documentación completa de la API para todos los paquetes de Kysera.

:::info{title="¿Qué es Kysera?"}
Kysera es un **kit de herramientas de acceso a datos con seguridad de tipos** construido sobre Kysely, no un ORM tradicional. Proporciona patrones componibles (Repository, DAL) y plugins para funcionalidades comunes de bases de datos, manteniendo la filosofía ligera de Kysely y el control total sobre SQL.
:::

:::tip{title="Capa de ejecución unificada"}
Kysera ahora incluye una **Capa de ejecución unificada** impulsada por `@kysera/executor`. Este paquete base permite que los plugins funcionen sin problemas tanto con el patrón Repository como con el patrón DAL mediante la interceptación de consultas. [Más información sobre la arquitectura](#architecture-overview).
:::

## Descripción general de la arquitectura {#architecture-overview}

Kysera sigue una arquitectura por capas con `@kysera/executor` como base:

```mermaid
flowchart TB
    app["Application layer<br/>@kysera/repository — validation · @kysera/dal — composition"]
    plugins["Plugin layer<br/>@kysera/soft-delete · @kysera/rls · @kysera/audit · @kysera/timestamps"]
    executor["Unified execution layer<br/>@kysera/executor — plugin-aware Kysely wrapper"]
    kysely["Kysely query builder — peer dependency"]

    app --> executor
    plugins -. "intercept queries · extend repositories" .-> executor
    executor --> kysely
```

**Conceptos clave:**

- **@kysera/executor** envuelve las instancias de Kysely con capacidades de interceptación de plugins
- Los **interceptores de consultas** (por ejemplo, filtros de borrado lógico o políticas de RLS) se aplican a las llamadas compatibles del constructor de consultas a través del ejecutor, tanto en el código de Repository como en el de DAL. Consulta los [límites de interceptación](/es/docs/api/executor#limitations).
- Las **extensiones de repositorio** proporcionan métodos como `repo.softDelete()` y `repo.restore()`, y envuelven las escrituras del repositorio para gestionar marcas de tiempo y registros de auditoría.

## Índice de paquetes {#package-index}

### Paquetes principales {#core-packages}

| Paquete                                    | Descripción                                                    | Tamaño del bundle |
| ------------------------------------------ | -------------------------------------------------------------- | ----------------- |
| [@kysera/core](/es/docs/api/core)             | Utilidades principales: errores, paginación, logger y tipos | ~8 KB             |
| [@kysera/executor](/es/docs/api/executor)     | **Base**: capa unificada de ejecución de plugins              | ~8 KB             |
| [@kysera/repository](/es/docs/api/repository) | Patrón Repository con validación                               | ~22 KB            |
| [@kysera/dal](/es/docs/api/dal)               | Capa de acceso a datos funcional (DAL)                         | ~4 KB             |

### Paquetes de infraestructura {#infrastructure-packages}

| Paquete                                    | Descripción                                                                   | Tamaño del bundle |
| ------------------------------------------ | ----------------------------------------------------------------------------- | ----------------- |
| [@kysera/infra](/es/docs/api/infra)           | Comprobaciones de estado, reintentos, disyuntor (circuit breaker) y apagado controlado | ~12 KB            |
| [@kysera/dialects](/es/docs/api/dialects)     | Utilidades específicas por dialecto: PostgreSQL, MySQL, SQLite, MSSQL         | ~22 KB            |
| [@kysera/debug](/es/docs/api/debug)           | Registro de consultas, perfilado y formateo de SQL                            | ~5 KB             |
| [@kysera/testing](/es/docs/api/testing)       | Utilidades de pruebas y factorías                                             | ~6 KB             |
| [@kysera/migrations](/es/docs/api/migrations) | Sistema de migraciones de base de datos                                       | ~12 KB            |

### Paquetes de plugins {#plugin-packages}

| Paquete                                      | Descripción                                            | Tamaño del bundle |
| -------------------------------------------- | ------------------------------------------------------ | ----------------- |
| [@kysera/soft-delete](/es/docs/api/soft-delete) | Funcionalidad de borrado lógico (soft delete)          | ~4 KB             |
| [@kysera/timestamps](/es/docs/api/timestamps)   | Gestión automática de marcas de tiempo                 | ~4 KB             |
| [@kysera/audit](/es/docs/api/audit)             | Registro completo de auditoría                         | ~12 KB            |
| [@kysera/rls](/es/docs/api/rls)                 | Row-Level Security para multiinquilinato (multi-tenancy) | ~53 KB            |

## @kysera/core {#kyseracore}

Utilidades principales que incluyen manejo de errores, paginación y registro de logs.

| Módulo                                     | Descripción                                       |
| ------------------------------------------ | ------------------------------------------------- |
| [Errores](/es/docs/api/core/errors)        | Análisis de errores para múltiples bases de datos |
| [Paginación](/es/docs/api/core/pagination) | Paginación por desplazamiento (offset) y por cursor |
| [Logger](/es/docs/api/core/logger)         | Interfaz de registro configurable                 |

```typescript
import { parseDatabaseError, paginate, consoleLogger } from '@kysera/core'
```

## Dependencias entre paquetes {#package-dependencies}

Comprender la jerarquía de dependencias te ayuda a elegir los paquetes adecuados. Las flechas continuas indican dependencias en tiempo de ejecución; las flechas discontinuas indican dependencias peer o importaciones solo de tipos:

```mermaid
flowchart TD
    subgraph access["Layer 2 · Data access patterns"]
        repository["@kysera/repository<br/>repository pattern · validation · CRUD"]
        dal["@kysera/dal<br/>functional queries · composition"]
    end

    subgraph plugs["Layer 3 · Plugins"]
        softdelete["@kysera/soft-delete<br/>interceptQuery + extendRepository"]
        rls["@kysera/rls<br/>interceptQuery + extendRepository"]
        timestamps["@kysera/timestamps<br/>extendRepository only"]
        audit["@kysera/audit<br/>extendRepository only"]
    end

    subgraph infrastructure["Layer 4 · Infrastructure"]
        infra["@kysera/infra<br/>health · retry · circuit breaker"]
        debug["@kysera/debug<br/>query logging · profiling"]
        testing["@kysera/testing<br/>transaction isolation · factories"]
        migrations["@kysera/migrations<br/>migration runner · versioning"]
    end

    subgraph foundation["Layer 1 · Foundation"]
        core["@kysera/core<br/>errors · pagination · logging · types"]
        dialects["@kysera/dialects<br/>dialect adapters · introspection"]
        executor["@kysera/executor<br/>plugin-aware wrapper · 0 deps"]
    end

    repository --> dal
    repository --> core
    repository --> executor
    dal --> core
    dal --> executor
    dialects --> core
    core -. "type-only" .-> executor
    plugs --> core
    plugs -. "peer" .-> executor
    infrastructure --> core
```

Los cuatro paquetes de plugins dependen de `@kysera/core` en tiempo de ejecución y declaran `@kysera/executor` como dependencia peer obligatoria para la interfaz `Plugin`; `@kysera/audit`, `@kysera/rls` y `@kysera/timestamps` también declaran `@kysera/repository` como dependencia peer para sus extensiones de repositorio. En la capa de infraestructura, todos los paquetes dependen de `@kysera/core`, y `@kysera/testing` declara además `@kysera/executor` y `better-sqlite3` como dependencias peer.

:::note
`@kysera/core` incluye `@kysera/executor` en sus `dependencies` de npm, pero solo importa tipos de él; no se incorpora código de ejecución del ejecutor en los bundles del paquete core.
:::

**Capacidades de los plugins:**

| Característica del plugin                      | Funciona con Repository | Funciona con DAL      |
| ---------------------------------------------- | ----------------------- | --------------------- |
| Interceptores de consultas (`interceptQuery`)  | ✅ Sí                   | ✅ Sí (vía executor)  |
| Extensiones de repositorio (`extendRepository`) | ✅ Sí                  | ❌ No                 |

**Ejemplos:**

- `@kysera/soft-delete`: el filtrado automático funciona en ambos; el método `repo.softDelete()` solo en Repository
- `@kysera/rls`: las políticas RLS funcionan en ambos; los métodos de validación solo en Repository
- `@kysera/timestamps`: solo Repository (no requiere interceptación de consultas)
- `@kysera/audit`: solo Repository (no requiere interceptación de consultas)

## @kysera/executor {#kyseraexecutor}

**Paquete base**: capa unificada de ejecución de plugins que permite que los plugins funcionen tanto con el patrón Repository como con DAL. [Documentación completa →](/es/docs/api/executor)

```typescript
import { createExecutor, isKyseraExecutor, getPlugins, getRawDb } from '@kysera/executor'
```

**Concepto central:** Envuelve instancias de Kysely con interceptación de plugins, lo que permite modificar consultas automáticamente (filtrado, políticas) antes de su ejecución manteniendo la seguridad de tipos completa.

**Características principales:**

- Sin sobrecarga cuando no hay plugins interceptores registrados
- Validación automática de plugins (conflictos, dependencias, dependencias circulares)
- Propagación de transacciones: los plugins funcionan automáticamente dentro de las transacciones
- Resolución de prioridades y dependencias entre plugins
- `getRawDb()` para omitir los interceptores cuando sea necesario

**Ejemplo rápido:**

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

// Automatic soft-delete filtering
const users = await executor.selectFrom('users').selectAll().execute()

// Works in transactions
await executor.transaction().execute(async trx => {
  // Plugins automatically applied
  const user = await trx.selectFrom('users').where('id', '=', 1).executeTakeFirst()
})
```

## @kysera/repository {#kyserarepository}

Implementación del patrón Repository con seguridad de tipos y soporte completo de plugins. [Documentación completa →](/es/docs/api/repository)

| Módulo                                           | Descripción                         |
| ------------------------------------------------ | ----------------------------------- |
| [Factory](/es/docs/api/repository/factory)       | Funciones de factoría de repositorios |
| [Validation](/es/docs/api/repository/validation) | Utilidades de validación            |
| [Types](/es/docs/api/repository/types)           | Definiciones de tipos               |

```typescript
import { createRepositoryFactory, createORM, withPlugins } from '@kysera/repository'
```

**Integración de plugins:** Utiliza `@kysera/executor` internamente, soportando tanto interceptores de consultas (`interceptQuery`) como extensiones de repositorio (`extendRepository`).

## @kysera/dal {#kyseradal}

Capa de acceso a datos funcional (DAL) para consultas componibles con soporte de interceptores de consultas mediante `KyseraExecutor`. [Documentación completa →](/es/docs/api/dal)

```typescript
import { createQuery, withTransaction, createContext, compose, parallel } from '@kysera/dal'
```

**Integración de plugins:** Funciona con `@kysera/executor` para soportar plugins interceptores de consultas (soft-delete, RLS, etc.). Los plugins de extensión de repositorio no están disponibles en DAL.

## @kysera/dialects {#kyseradialects}

Utilidades específicas por dialecto para PostgreSQL, MySQL, SQLite y MSSQL. [Documentación completa →](/es/docs/api/dialects)

```typescript
import {
  getAdapter,
  parseConnectionUrl,
  buildConnectionUrl,
  tableExists,
  escapeIdentifier,
  isUniqueConstraintError
} from '@kysera/dialects'
```

**Concepto central:** Proporciona una interfaz de adaptador unificada para operaciones específicas de cada dialecto, permitiendo escribir código portable que funciona en PostgreSQL, MySQL, SQLite y MSSQL.

**Características principales:**

- Interfaz de adaptador unificada para todos los dialectos soportados
- Análisis y construcción de URLs de conexión
- Introspección de base de datos (tableExists, getTableColumns, getTables)
- Detección de errores (restricciones de unicidad, clave foránea y not-null)
- Ayudantes SQL específicos por dialecto (escapeIdentifier, getCurrentTimestamp, formatDate)
- Utilidades de pruebas (truncateAllTables, getDatabaseSize)

**Ejemplo rápido:**

```typescript
import { getAdapter, parseConnectionUrl } from '@kysera/dialects'

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')

// Get dialect adapter
const adapter = getAdapter('postgres')

// Check table existence
const exists = await adapter.tableExists(db, 'users')

// Detect constraint errors
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Email already exists')
  }
}
```

## @kysera/infra {#kyserainfra}

Utilidades de infraestructura para aplicaciones en producción.

```typescript
import {
  checkDatabaseHealth,
  HealthMonitor,
  withRetry,
  CircuitBreaker,
  registerShutdownHandlers
} from '@kysera/infra'
```

## @kysera/debug {#kyseradebug}

Utilidades de depuración y perfilado.

```typescript
import { withDebug, QueryProfiler, formatSQL, highlightSQL } from '@kysera/debug'
```

## @kysera/testing {#kyseratesting}

Utilidades de pruebas para aplicaciones Kysera.

```typescript
import { testInTransaction, createFactory, cleanDatabase, seedDatabase } from '@kysera/testing'
```

## @kysera/migrations {#kyseramigrations}

Sistema de migraciones de base de datos.

```typescript
import {
  createMigration,
  createMigrationRunner,
  runMigrations,
  getMigrationStatus
} from '@kysera/migrations'
```

## Paquetes de plugins {#plugin-packages-1}

### @kysera/soft-delete {#kyserasoft-delete}

Marca registros como eliminados sin borrarlos físicamente.

```typescript
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin({ deletedAtColumn: 'deleted_at' })])

// Methods added: softDelete, restore, hardDelete, findWithDeleted, etc.
```

### @kysera/timestamps {#kyseratimestamps}

Gestión automática de marcas de tiempo.

```typescript
import { timestampsPlugin } from '@kysera/timestamps'

const orm = await createORM(db, [
  timestampsPlugin() // Zero config!
])

// created_at and updated_at are set automatically
```

### @kysera/audit {#kyseraaudit}

Registro completo de auditoría.

```typescript
import { auditPlugin } from '@kysera/audit'

const orm = await createORM(db, [
  auditPlugin({
    getUserId: () => currentUser?.id,
    captureOldValues: true,
    captureNewValues: true
  })
])

// Methods added: getAuditHistory, getAuditLog, restoreFromAudit
```

### @kysera/rls {#kyserarls}

Row-Level Security para aplicaciones multiinquilino (multi-tenant).

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { rlsPlugin, defineRLSSchema, filter, allow, rlsContext } from '@kysera/rls'

interface Database {
  posts: { id: number; title: string; author_id: number; tenant_id: string; status: string }
}

const schema = defineRLSSchema<Database>({
  posts: {
    policies: [
      filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] })),
      allow(['update', 'delete'], ({ row, auth }) =>
        typeof row === 'object' && row !== null && 'author_id' in row && row.author_id === auth.userId
      )
    ],
    defaultDeny: true
  }
})

async function createPosts(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [rlsPlugin({ schema })])
  const posts = orm.createRepository(executor =>
    createSimpleRepository(executor, 'posts', row => row)
  )

  // Pass only verified user and tenant IDs.
  return (userId: number, tenantId: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () => posts.findAll())
}
```

## Referencia rápida {#quick-reference}

### Creación de un repositorio {#creating-a-repository}

```typescript
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { z } from 'zod'

const factory = createRepositoryFactory(db)

const userRepo = factory.create({
  tableName: 'users' as const,
  mapRow: row => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at
  }),
  schemas: {
    create: zodAdapter(
      z.object({
        email: z.string().email(),
        name: z.string().min(1)
      })
    )
  }
})
```

Los esquemas Zod sin envolver no cumplen con la interfaz `ValidationSchema` esperada por `schemas`: envuélvelos con `zodAdapter()` (o `valibotAdapter()` / `typeboxAdapter()` para otros validadores).

### Uso de plugins (enfoque unificado) {#using-plugins-unified-approach}

Con la Capa de ejecución unificada, crea un ejecutor con plugins que funcionen tanto en Repository como en DAL:

```typescript standalone
import type { Kysely } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { auditPlugin } from '@kysera/audit'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null; created_at: Date; updated_at: Date | null }
}

async function createReaders(db: Kysely<Database>) {
  const schema = defineRLSSchema<Database>({
    users: { policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))] }
  })
  // Register each plugin once. Only repositories have lifecycle methods for writes.
  const executor = await createExecutor(db, [
    rlsPlugin({ schema }), softDeletePlugin(), timestampsPlugin(),
    auditPlugin({ getUserId: () => String(rlsContext.getUserId()) })
  ])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const query = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())
  return (userId: number, tenantId: number) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: [] } }, async () => ({
      repository: await users.findAll(),
      dal: await query(executor)
    }))
}
```

**Puntos clave:**

- **Plugins interceptores de consultas** (soft-delete, RLS) → Añadir al ejecutor
- **Plugins de extensión de repositorio** (timestamps, audit) → Añadir a `createORM` (contenedor de plugins)
- Ambos patrones comparten los mismos interceptores de consultas para un comportamiento coherente
- `createORM` es un contenedor de plugins/gestor de repositorios, no un ORM tradicional

### Manejo de errores {#error-handling}

```typescript
import { parseDatabaseError, UniqueConstraintError, ForeignKeyError } from '@kysera/core'

try {
  await userRepo.create({ email: 'existing@example.com', name: 'Test' })
} catch (rawError) {
  const error = parseDatabaseError(rawError, 'postgres')

  if (error instanceof UniqueConstraintError) {
    console.log(`Duplicate value in columns: ${error.columns.join(', ')}`)
  }

  if (error instanceof ForeignKeyError) {
    console.log(`Foreign key violation: ${error.constraint}`)
  }
}
```

### Comprobaciones de estado {#health-checks}

```typescript
import { checkDatabaseHealth, HealthMonitor } from '@kysera/infra'

// One-time check
const health = await checkDatabaseHealth(db)
console.log(health.status) // 'healthy' | 'degraded' | 'unhealthy'

// Continuous monitoring
const monitor = new HealthMonitor(db, { intervalMs: 30000 })
monitor.start(result => {
  if (result.status !== 'healthy') {
    alerting.send('Database health issue', result)
  }
})
```

### Paginación {#pagination}

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(db.selectFrom('posts').selectAll(), { page: 1, limit: 20 })
// {
//   data: [...],
//   pagination: { page: 1, limit: 20, total: 100, totalPages: 5, hasNext: true, hasPrev: false }
// }

// Cursor pagination
const result = await paginateCursor(db.selectFrom('posts').selectAll(), {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20,
  cursor: previousCursor
})
// {
//   data: [...],
//   pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' }
// }
```

### Transacciones con plugins {#transactions-with-plugins}

Utiliza el identificador de la transacción para cada escritura y el contexto del callback para cada lectura de DAL.

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createORM } from '@kysera/repository'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Repository pattern - plugins in transactions
const orm = await createORM<Database>(executor)
await orm.transaction(async ctx => {
  const userRepo = orm.createRepository(createUserRepository)
    .withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'new@example.com', name: 'New User' })
  // Soft-delete filter applied within transaction
  const activeUsers = await userRepo.findAll()
})

// DAL pattern - plugins in transactions
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

await withTransaction(executor, async ctx => {
  // Soft-delete filter automatically applied
  const users = await getUsers(ctx)
})

// Repository factory pattern
import { createRepositoriesFactory } from '@kysera/repository'

type Repositories = {
  users: ReturnType<typeof createUserRepository>
  posts: ReturnType<typeof createPostRepository>
}
const createRepos = createRepositoriesFactory<Database, Repositories>({
  users: executor => createUserRepository(executor),
  posts: executor => createPostRepository(executor)
})

await executor.transaction().execute(async trx => {
  const repos = createRepos(trx)
  // All queries inherit plugins from executor
  const user = await repos.users.create({ email: 'another@example.com', name: 'Another User' })
  await repos.posts.create({ title: 'First Post', user_id: user.id })
})
```

## Compatibilidad de versiones {#version-compatibility}

| Paquete | Kysely | Node.js | Bun |
| --- | --- | --- | --- |
| Las 13 bibliotecas | `>=0.29.0` peer | `>=22` | `>=1.0` |
| `@kysera/cli` 0.10.7 | `^0.29.10` dependencia en tiempo de ejecución | `>=22.18.0` | `>=1.0` |

El workspace usa Kysely 0.29.10. Zod `^4.3.6` es obligatorio para `@kysera/migrations` y opcional para `@kysera/repository`. Consulta [Node.js, Bun y Deno](/es/docs/guides/runtimes) para ver la matriz de pruebas de controladores y entornos de ejecución.
## Soporte de bases de datos {#database-support}

La tabla resume las características de las bases de datos. La compatibilidad de cada helper individual varía. En particular, los [helpers de upsert del repositorio](/es/docs/api/repository#upsert-helpers) requieren un destino `ON CONFLICT` explícito, y el repositorio no traduce `RETURNING` a `OUTPUT` de SQL Server.

| Característica            | PostgreSQL          | MySQL               | SQLite              | MSSQL               |
| ------------------------- | ------------------- | ------------------- | ------------------- | ------------------- |
| Cláusula RETURNING        | Nativa              | Emulada             | Nativa              | OUTPUT              |
| Columnas JSONB            | Nativas             | Tipo JSON           | TEXT                | NVARCHAR            |
| Índices parciales         | Soportados          | Limitados           | Soportados          | Filtrados           |
| Seguridad a nivel de fila | Nativa + Aplicación | Nivel de aplicación | Nivel de aplicación | Nivel de aplicación |
| Tipo booleano             | true/false          | 1/0                 | 1/0                 | BIT (1/0)           |
| Paginación                | LIMIT/OFFSET        | LIMIT/OFFSET        | LIMIT/OFFSET        | OFFSET/FETCH        |
