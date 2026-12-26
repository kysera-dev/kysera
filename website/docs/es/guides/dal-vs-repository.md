---
title: "Repository frente a DAL"
description: "Cómo elegir entre el patrón Repository y el DAL funcional"
slug: "/es/docs/guides/dal-vs-repository"
locale: "es"
canonicalId: "guides/dal-vs-repository"
canonicalSha256: "f0bbfb5c81ed0d14"
---

# Repository frente a DAL funcional {#repository-vs-functional-dal}

Kysera ofrece dos enfoques para el acceso a datos: el **patrón Repository** (`@kysera/repository`) y el **DAL funcional** (`@kysera/dal`). Esta guía te ayuda a elegir el enfoque adecuado para tu proyecto.

## Guía rápida de decisión {#quick-decision-guide}

```mermaid
flowchart TD
    q1{"Need repository extension plugins?<br/>audit restore · timestamps"}
    q2{"Need query interceptor plugins?<br/>soft-delete · RLS"}
    q3{"Prefer OOP patterns<br/>with classes and methods?"}
    q4{"Need maximum type inference<br/>and tree-shaking?"}
    useRepo["Use Repository"]
    useEither["Use DAL with KyseraExecutor<br/>or Repository"]
    useDal["Use DAL"]
    anyWorks["Either works —<br/>choose by team preference"]

    q1 -- "Yes" --> useRepo
    q1 -- "No" --> q2
    q2 -- "Yes" --> useEither
    q2 -- "No" --> q3
    q3 -- "Yes" --> useRepo
    q3 -- "No" --> q4
    q4 -- "Yes" --> useDal
    q4 -- "No" --> anyWorks
```

## Comparación de arquitecturas {#architecture-comparison}

### Patrón Repository {#repository-pattern}

El patrón Repository proporciona una abstracción de acceso a datos **orientada a objetos** sobre las tablas de la base de datos:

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

async function useRepository(db: Kysely<Database>) {
  const users = await userRepository(db)
  const created = await users.create({ email: 'test@example.com', name: 'Test' })
  await users.softDelete(created.id)
  const hidden = await users.findById(created.id)
  return { hidden, restored: await users.restore(created.id) }
}
```

### DAL funcional {#functional-dal}

El DAL funcional proporciona **funciones de consulta componibles** con inferencia automática de tipos:

```typescript
import { createQuery, withTransaction, createContext, type DbContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Define queries as functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

// Pass executor directly to queries (plugins automatically included)
const user = await getUserById(executor, 1)

// Or create context for multiple queries
const ctx = createContext(executor)
const user2 = await getUserById(ctx, 2)

// Compose queries
const getUserWithPosts = createQuery(async (ctx: DbContext<Database>, id: number) => {
  const user = await getUserById(ctx, id)
  if (!user) return null
  const posts = await getPostsByUserId(ctx, user.id)
  return { ...user, posts }
})

// Use composed query
const userWithPosts = await getUserWithPosts(executor, 1)
```

## Comparación de características {#feature-comparison}

| Característica                         | Repository                                | DAL funcional                        |
| -------------------------------------- | ----------------------------------------- | ------------------------------------ |
| **Paradigma**                          | Orientado a objetos                       | Funcional                            |
| **Nivel de abstracción**               | Alto (métodos de Repository)              | Bajo (funciones de consulta)         |
| **Inferencia de tipos**                | Genéricos explícitos                      | Automática a partir de las consultas |
| **Plugins interceptores de consultas** | ✅ Nativo                                 | ✅ Nativo (mediante createExecutor)  |
| **Plugins de extensión de Repository** | ✅ Nativo                                 | ❌ No compatible                     |
| **Validación**                         | Integrada (Zod, Valibot, etc.)            | Manual                               |
| **API de transacciones**               | `repo.transaction()`                      | `withTransaction()`                  |
| **Tamaño del paquete**                 | ~12 KB                                    | ~7 KB                                |
| **Curva de aprendizaje**               | Moderada                                  | Pronunciada                          |
| **Código repetitivo**                  | Mayor                                     | Menor                                |
| **Tree-Shaking**                       | Medio                                     | Excelente                            |
| **Pruebas**                            | Simulación de repositorios (mocks)        | Simulación de funciones/contexto     |
| **Compatibilidad con plugins**         | Completa                                  | Mediante createExecutor              |

## Análisis profundo de la arquitectura {#architecture-deep-dive}

Para entender cómo funcionan los plugins con ambos patrones es necesario examinar la arquitectura interna.

### La arquitectura del sistema de plugins {#the-plugin-system-architecture}

El sistema de plugins de Kysera tiene dos mecanismos distintos:

1. **Interceptores de consultas** (`interceptQuery`): modifican los constructores de consultas antes de su ejecución
2. **Extensiones de Repository** (`extendRepository`): añaden nuevos métodos a los repositorios

Ambos patrones admiten **interceptores de consultas** a través de `@kysera/executor`. Solo Repository admite **extensiones de Repository**.

### Modelo de interceptación de plugins {#plugin-interception-model}

```mermaid
flowchart LR
    subgraph repoflow["Repository — with KyseraExecutor"]
        direction TB
        appR["Application code"]
        ormR["createORM()<br/>plugins registered here"]
        chainR["Plugin chain<br/>interceptQuery wraps builders<br/>extendRepository adds methods"]
        repoR["Repository<br/>central execution point"]
        execR["KyseraExecutor"]
        kyselyR["Kysely"]
        dbR[(Database)]
        appR --> ormR --> chainR --> repoR --> execR --> kyselyR --> dbR
    end

    subgraph dalflow["Functional DAL — with KyseraExecutor"]
        direction TB
        appD["Application code"]
        queryD["createQuery()<br/>user-defined function"]
        ctxD["ctx.db access"]
        execD["KyseraExecutor Proxy<br/>interception point"]
        chainD["Plugin chain<br/>interceptQuery wraps builders"]
        kyselyD["Kysely"]
        dbD[(Database)]
        appD --> queryD --> ctxD --> execD --> chainD --> kyselyD --> dbD
    end

    subgraph rawflow["Functional DAL — without KyseraExecutor"]
        direction TB
        appN["Application code"]
        queryN["createQuery()<br/>user-defined function"]
        ctxN["ctx.db access<br/>direct Kysely — no interception point"]
        kyselyN["Kysely"]
        dbN[(Database)]
        appN --> queryN --> ctxN --> kyselyN --> dbN
    end
```

### Cómo habilita KyseraExecutor los plugins en DAL {#how-kyseraexecutor-enables-dal-plugins}

La función `createQuery` acepta tanto una instancia directa de Kysely como un `KyseraExecutor`:

```typescript example
// From @kysera/dal/src/query.ts
export function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult> {
  return (
    dbOrCtx: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
    ...args: TArgs
  ): Promise<TResult> => {
    const ctx: DbContext<DB> = toContext(dbOrCtx)

    return queryFn(ctx, ...args)
  }
}
```

`toContext` reconoce un `DbContext` existente mediante su marcador `DB_CONTEXT_SYMBOL` y lo deja pasar sin cambios; cualquier otro valor (una instancia directa de Kysely o `KyseraExecutor`) se envuelve con `createContext`.

Cuando pasas un `KyseraExecutor` a una consulta de DAL:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// DAL query receives the executor
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// ctx.db is KyseraExecutor, which intercepts selectFrom() via Proxy
await getUsers(executor)
```

`KyseraExecutor` es un **Proxy** que intercepta las llamadas a `selectFrom`, `insertInto`, `updateTable`, `deleteFrom`, `replaceInto` (MySQL) y `mergeInto`, aplicando todos los hooks `interceptQuery` de los plugins antes de devolver el constructor de consultas.

### La diferencia técnica {#the-technical-difference}

| Aspecto                        | Repository                                  | DAL con createExecutor         | DAL sin createExecutor         |
| ------------------------------ | ------------------------------------------- | ------------------------------ | ------------------------------ |
| **Construcción de consultas**  | Mediante métodos del repositorio            | Llamadas directas `ctx.db.xxx()` | Llamadas directas `ctx.db.xxx()` |
| **Punto de interceptación**    | Proxy de KyseraExecutor                     | Proxy de KyseraExecutor        | Ninguno                        |
| **Interceptores de consultas** | ✅ Compatibles                              | ✅ Compatibles                 | ❌ No disponibles              |
| **Extensiones de Repository**  | ✅ Compatibles                              | ❌ No disponibles              | ❌ No disponibles              |
| **Extensión de métodos**       | `extendRepository` envuelve los métodos CRUD | N/A: no hay métodos que envolver | N/A: no hay métodos que envolver |

## Sistema de plugins {#plugin-system}

### Arquitectura de plugins {#plugin-architecture}

Los plugins de Kysera tienen dos mecanismos de integración:

1. **Interceptores de consultas** (`interceptQuery`): funcionan tanto con Repository como con DAL (mediante `KyseraExecutor`)
2. **Extensiones de Repository** (`extendRepository`): solo funcionan con el patrón Repository

### Cómo funcionan los plugins {#how-plugins-work}

Los plugins se definen con la siguiente interfaz:

```typescript
interface Plugin {
  name: string
  version: string
  priority?: number // Higher = runs first (default: 0)
  dependencies?: string[] // Must be loaded before this plugin

  // Intercept and modify query builders BEFORE execution
  interceptQuery?<QB>(qb: QB, context: QueryBuilderContext): QB

  // Extend repository with new methods AFTER creation
  extendRepository?<T extends object>(repo: T): T

  // Lifecycle hook
  onInit?<DB>(executor: Kysely<DB>): Promise<void> | void
}
```

### Comportamiento de los plugins según el patrón {#plugin-behavior-by-pattern}

| Plugin                  | Repository                                                         | DAL con KyseraExecutor                  | DAL sin KyseraExecutor             |
| ----------------------- | ------------------------------------------------------------------ | --------------------------------------- | ---------------------------------- |
| **@kysera/soft-delete** | Filtra automáticamente `deleted_at IS NULL` + métodos de extensión | Filtra automáticamente `deleted_at IS NULL` | Debe filtrarse manualmente     |
| **@kysera/timestamps**  | Establece automáticamente `created_at`/`updated_at`                | N/A (usa `extendRepository`)            | Debe establecerse manualmente      |
| **@kysera/audit**       | Registra automáticamente todos los cambios + métodos de extensión  | N/A (usa `extendRepository`)            | Debe registrarse manualmente       |
| **@kysera/rls**         | Filtra automáticamente por inquilino y valida el acceso            | Filtra automáticamente por inquilino    | Contexto disponible, filtros manuales |

**Idea clave:** Los plugins que solo utilizan `interceptQuery` (como el filtrado de borrado lógico y el filtrado RLS) funcionan con DAL cuando se usa `KyseraExecutor`. Los plugins que dependen de `extendRepository` (como el método `restoreFromAudit()` de auditoría o la asignación automática de marcas de tiempo) solo funcionan con Repository.

### Ejemplo: borrado lógico (Soft Delete) {#example-soft-delete}

**Repository (filtrado automático + métodos de extensión):**

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

// Automatically excludes deleted records via interceptQuery
const users = await userRepo.findAll()

// Plugin adds these extension methods via extendRepository
await userRepo.softDelete(1)
await userRepo.restore(1)
await userRepo.findAllWithDeleted()
```

**DAL con createExecutor (solo filtrado automático):**

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'

// Create executor with soft-delete plugin
const executor = await createExecutor(db, [softDeletePlugin()])

// Define query function
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Pass executor directly - soft-deleted records filtered automatically!
const users = await getUsers(executor)

// Must implement soft delete manually (no extension methods)
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

await softDeleteUser(executor, 1)
```

**DAL sin createExecutor (filtrado manual):**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Must add filter manually - no plugin interception
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual filtering required!
    .execute()
)

// Must implement soft delete manually
const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)

// Pass raw Kysely db instance
await getActiveUsers(db)
await softDeleteUser(db, 1)
```

## Compatibilidad con RLS (seguridad a nivel de fila) {#rls-row-level-security-compatibility}

### Repository con RLS {#repository-with-rls}

RLS funciona sin problemas con Repository (filtrado automático + validación):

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
  return (userId: number, tenantId: string, postId: number, title: string) =>
    rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, async () => {
      // Repository mutations evaluate the ownership policy as well as the SQL filter.
      await posts.update(postId, { title })
      return posts.findAll()
    })
}
```

### DAL con RLS (mediante createExecutor) {#dal-with-rls-via-createexecutor}

El filtrado RLS funciona automáticamente con `createExecutor`:

```typescript
import { createExecutor } from '@kysera/executor'
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsPlugin, defineRLSSchema, filter, rlsContext } from '@kysera/rls'

const rlsSchema = defineRLSSchema<Database>({
  posts: {
    policies: [filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))]
  }
})

// Create executor with RLS plugin
const executor = await createExecutor(db, [rlsPlugin({ schema: rlsSchema })])

const getPosts = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('posts').selectAll().execute())

await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  // Automatically filtered by tenant_id via interceptQuery
  const posts = await getPosts(executor)
})
```

### DAL sin createExecutor (filtrado manual) {#dal-without-createexecutor-manual-filtering}

Sin `createExecutor`, el contexto RLS está disponible pero el filtrado es manual:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'
import { rlsContext } from '@kysera/rls'

const getPostsByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('posts').selectAll()

  // Must apply filter manually - no automatic interception
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Context still works, but filtering is manual
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const posts = await getPostsByTenant(db) // Manually filtered
})
```

### Compatibilidad con funcionalidades RLS {#rls-feature-support}

| Funcionalidad RLS                  | Repository | DAL con createExecutor       | DAL sin createExecutor |
| ---------------------------------- | ---------- | ---------------------------- | ---------------------- |
| `rlsContext.runAsync()`            | ✅ Sí      | ✅ Sí                        | ✅ Sí                  |
| `rlsContext.getContextOrNull()`    | ✅ Sí      | ✅ Sí                        | ✅ Sí                  |
| `rlsContext.asSystemAsync()`       | ✅ Sí      | ✅ Sí                        | ✅ Sí                  |
| Filtrado automático de SELECT      | ✅ Sí      | ✅ Sí                        | ❌ No                  |
| Validación automática de mutaciones | ✅ Sí     | ❌ No (método de extensión)  | ❌ No                  |
| `repo.withoutRLS()`                | ✅ Sí      | ❌ No (método de extensión)  | ❌ No                  |
| `repo.canAccess()`                 | ✅ Sí      | ❌ No (método de extensión)  | ❌ No                  |

## Manejo de transacciones {#transaction-handling}

Ambos patrones admiten transacciones, pero con APIs diferentes:

### Transacciones con Repository {#repository-transactions}

<!-- doc-snippet: skip -->
```typescript
// Method 1: Repository's transaction method
await userRepo.transaction(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});

// Method 2: Kysely transaction with repos
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx);
  await repos.users.create({ ... });
  await repos.posts.create({ ... });
});
```

### Transacciones con DAL {#dal-transactions}

```typescript
import {
  withTransaction,
  createContext,
  createQuery,
  createTransactionalQuery,
  type DbContext
} from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// Using withTransaction with executor (plugins propagated)
const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)
  const post = await createPost(ctx, { userId: user.id, ...postData })
  return { user, post }
})

// Transactional queries (throw if not in transaction)
const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  await debit(ctx, from, amount)
  await credit(ctx, to, amount)
})

await withTransaction(executor, ctx => transferFunds(ctx, 1, 2, 100))
```

## Combinación de ambos patrones (CQRS-lite) {#combining-both-patterns-cqrs-lite}

Puedes usar ambos patrones en la misma aplicación con el patrón **CQRS-lite** mediante `orm.transaction()`:

```typescript
import { createORM } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { sql, type Transaction } from 'kysely'

// Create ORM with plugins (internally uses createExecutor)
const orm = await createORM(db, [softDeletePlugin()])

// Repository for writes (CRUD operations)
const userRepo = orm.createRepository(createUserRepository)

// DAL for complex reads (analytics, reports)
const getAnalytics = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db
    .selectFrom('events')
    .select([sql<number>`count(*)`.as('total'), sql<number>`count(distinct date)`.as('activeDays')])
    .where('user_id', '=', userId)
    .executeTakeFirst()
)

// Use both in same transaction with shared plugins
await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction first (inside
  // orm.transaction, ctx.db is always the transaction)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (plugins applied via context)
  const stats = await getAnalytics(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Patrón CQRS-lite"}
El método `orm.transaction()` crea un `DbContext` que funciona tanto con el patrón Repository como con DAL. Ambos comparten los mismos interceptores de plugins, lo que garantiza un comportamiento coherente. Repository obtiene además los métodos de extensión de los plugins.
:::

:::warning{title="Los repositorios no se unen automáticamente a las transacciones"}
Los repositorios creados con `orm.createRepository()` permanecen vinculados al ejecutor base. Llamar directamente a `userRepo.create()` dentro de `orm.transaction()` se ejecutaría **fuera** de la transacción: la escritura no se revertiría con ella. Vuelve a vincular siempre con `repo.withTransaction(trx)` dentro del callback; el repositorio revinculado conserva todos los plugins.
:::

## Cuándo usar cada patrón {#when-to-use-each-pattern}

### Usa Repository cuando: {#use-repository-when}

- Necesites **métodos de extensión de repositorio** (`restoreFromAudit()`, marcas de tiempo automáticas del repositorio)
- Necesites **validación automática** (Zod, Valibot, etc.) en todas las operaciones
- Tu equipo prefiera los **patrones de programación orientada a objetos (OOP)**
- Quieras una **API coherente** en todas las tablas
- Estés construyendo una **arquitectura tradicional por capas**
- Necesites tanto interceptores de consultas COMO métodos de extensión de los plugins

### Usa DAL con createExecutor cuando: {#use-dal-with-createexecutor-when}

- Necesites **plugins interceptores de consultas** (filtrado de borrado lógico, filtrado RLS)
- Necesites **consultas complejas y personalizadas** más allá del CRUD
- Prefieras patrones de **programación funcional**
- Quieras la **máxima inferencia de tipos** a partir de las consultas
- El **tamaño del paquete** sea crítico (7 KB frente a 12 KB de Repository)
- Estés utilizando **arquitectura de cortes verticales (Vertical Slice Architecture)**
- Quieras que las consultas estén **ubicadas junto al código** de cada funcionalidad
- No necesites métodos de extensión de repositorio

### Usa DAL sin createExecutor cuando: {#use-dal-without-createexecutor-when}

- No necesites ningún plugin
- Quieras una **sobrecarga mínima** y acceso directo a Kysely
- Estés implementando operaciones CRUD sencillas
- La funcionalidad de los plugins pueda implementarse manualmente cuando sea necesario

### Usa ambos cuando: {#use-both-when}

- Uses Repository para **operaciones de escritura** con soporte completo de plugins (crear, actualizar, eliminar)
- Uses DAL para **operaciones de lectura complejas** (informes, analíticas, agregaciones)
- Quieras compartir plugins mediante `createExecutor` entre ambos patrones
- Diferentes equipos tengan distintas preferencias
- Estés migrando de un patrón a otro de forma incremental

## Guía de migración {#migration-guide}

### De Repository a DAL {#from-repository-to-dal}

<!-- doc-snippet: skip -->
```typescript
// Before (Repository)
const user = await userRepo.findById(1)
const users = await userRepo.find({ where: { status: 'active' } })

// After (DAL)
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db.selectFrom('users').selectAll().where('status', '=', 'active').execute()
)

const user = await getUserById(db, 1)
const users = await getActiveUsers(db)
```

### De DAL a Repository {#from-dal-to-repository}

```typescript standalone
import { createQuery, type DbContext } from '@kysera/dal'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

type Input = z.infer<typeof CreateUserSchema>

// Before: parse at the DAL boundary.
const insert = createQuery((ctx: DbContext<Database>, data: Input) =>
  ctx.db.insertInto('users').values(CreateUserSchema.parse(data)).returningAll().executeTakeFirstOrThrow()
)

// After: let the repository validate the input.
function create(db: Kysely<Database>, data: Input) {
  const users = createRepositoryFactory(db).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: { create: zodAdapter(CreateUserSchema) }
  })
  return users.create(data)
}
```
## Buenas prácticas {#best-practices}

### Para Repository {#for-repository}

1. **Mantén los repositorios ligeros** - solo acceso a datos, sin lógica de negocio
2. **Usa el patrón factory** para la inyección de dependencias
3. **Define esquemas claros** para operaciones de creación y actualización
4. **No ordenes los plugins manualmente** - el orden de ejecución proviene de `priority` del plugin (RLS 1000 → borrado lógico 500 → marcas de tiempo 100 → auditoría 50), no del orden en el arreglo

### Para DAL {#for-dal}

1. **Crea funciones de consulta reutilizables** para operaciones comunes
2. **Usa utilidades de composición** (`compose`, `parallel`, `chain`)
3. **Crea helpers de middleware** para aspectos transversales
4. **Usa `createTransactionalQuery`** para operaciones que requieren transacciones

### Para ambos {#for-both}

1. **Elige un patrón como principal** para evitar confusiones
2. **Documenta tu elección** en el README del proyecto
3. **Sé consistente** dentro de cada módulo o funcionalidad
4. **Realiza pruebas exhaustivas** - ambos patrones tienen enfoques de prueba diferentes

## Véase también {#see-also}

- [API de Repository](/es/docs/api/repository) - Referencia del patrón Repository
- [API de DAL](/es/docs/api/dal) - Referencia del DAL funcional
- [Descripción general de plugins](/es/docs/plugins/overview) - Arquitectura del sistema de plugins
- [Plugin de RLS](/es/docs/plugins/rls) - Seguridad a nivel de fila (Row-Level Security)
- [Buenas prácticas](/es/docs/guides/best-practices) - Patrones para producción
