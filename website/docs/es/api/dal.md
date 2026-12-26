---
title: "@kysera/dal"
description: "Referencia de la API de la capa de acceso a datos funcional"
slug: "/es/docs/api/dal"
locale: "es"
canonicalId: "api/dal"
canonicalSha256: "3cb748bf7489d278"
---

# @kysera/dal {#kysera-dal}

Capa de acceso a datos funcional para Kysera: funciones de consulta, paso de contexto, soporte de plugins y utilidades de composición.

## Instalación {#installation}

```bash
# Basic installation (Kysely only)
npm install @kysera/dal kysely

# With plugin support (recommended)
npm install @kysera/dal @kysera/executor kysely

# Add plugins as needed
npm install @kysera/soft-delete @kysera/rls @kysera/audit
```

## Descripción general {#overview}

**Dependencias:** `@kysera/core`, `@kysera/executor` (peer: kysely >=0.29.0)

`@kysera/dal` ofrece un enfoque funcional para el acceso a bases de datos como alternativa a los patrones de repositorio tradicionales. En lugar de clases y métodos, escribes **funciones de consulta** que son componibles, con seguridad de tipos y fáciles de probar.

:::info
Pasa un ejecutor de Kysera para compartir interceptores de consulta, como filtros de eliminación lógica (soft-delete) y políticas RLS. La inyección de marcas de tiempo y el registro de auditoría son extensiones del repositorio. Las escrituras directas en DAL requieren su propio manejo para esas funcionalidades.
:::

## Características principales {#key-features}

- **Funciones de consulta** - Funciones puras en lugar de métodos de repositorio
- **Inferencia de tipos** - Tipos de retorno inferidos automáticamente a partir de las consultas
- **Paso de contexto** - Contexto de base de datos explícito (sin contenedores de inyección de dependencias)
- **Soporte de plugins** - Interceptación automática de plugins mediante la integración con `@kysera/executor`
- **Soporte de transacciones** - Manejo de transacciones de primera clase con propagación automática de plugins
- **Utilidades de composición** - Combina consultas con `compose`, `chain`, `parallel`, `conditional` y `mapResult`
- **Dependencias ligeras** - Dependencias en tiempo de ejecución únicamente de `@kysera/core` y `@kysera/executor` (peer: Kysely)
- **Completamente tipado** - Soporte completo de TypeScript con el modo estricto habilitado

## Inicio rápido {#quick-start}

### Uso básico (sin plugins) {#basic-usage-without-plugins}

```typescript
import { Kysely } from 'kysely'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create query functions
const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

const createUser = createQuery((ctx: DbContext<Database>, data: { email: string; name: string }) =>
  ctx.db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
)

// Use directly
const user = await getUserById(db, 1)

// Use in transactions
const result = await withTransaction(db, async ctx => {
  return createUser(ctx, { email: 'test@example.com', name: 'Test' })
})
```

### Con plugins (a través de KyseraExecutor) {#with-plugins-via-kyseraexecutor}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define query functions - plugins automatically applied
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Soft-deleted records automatically filtered + RLS policies applied
const users = await getUsers(executor)

// Plugins automatically propagate to transactions
const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter and RLS policies applied
  const activeUsers = await getUsers(ctx)
  return activeUsers
})
```

## Conceptos básicos {#core-concepts}

### Funciones de consulta {#query-functions}

Las funciones de consulta son los bloques fundamentales de Functional DAL. Aceptan un contexto de base de datos y argumentos, y devuelven una Promise con el resultado:

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

// Select query
const findUserByEmail = createQuery((ctx: DbContext<Database>, email: string) =>
  ctx.db.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst()
)

// Insert query
const insertPost = createQuery((ctx: DbContext<Database>, data: { title: string; userId: number }) =>
  ctx.db.insertInto('posts').values(data).returningAll().executeTakeFirstOrThrow()
)

// Update query
const updateUserName = createQuery((ctx: DbContext<Database>, id: number, name: string) =>
  ctx.db.updateTable('users').set({ name }).where('id', '=', id).returningAll().executeTakeFirst()
)

// Delete query
const deletePost = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.deleteFrom('posts').where('id', '=', id).executeTakeFirst()
)
```

**Inferencia del tipo de retorno:** TypeScript infiere automáticamente el tipo de retorno a partir de tu consulta:

```typescript
const user = await findUserByEmail(db, 'test@example.com')
// Type: { id: number; email: string; name: string } | undefined
```

### Contexto de base de datos {#database-context}

`DbContext` envuelve una instancia de Kysely, una Transaction o un KyseraExecutor, proporcionando metadatos sobre el contexto de ejecución:

```typescript
import { createContext, isInTransaction, withContext } from '@kysera/dal'

// Create a context manually
const ctx = createContext(db)

// Create context from KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const pluginCtx = createContext(executor)

// Use with a context wrapper
const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})

// Check if in transaction
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

### Transacciones {#transactions}

`withTransaction()` conserva la cadena de ejecutores activa, los metadatos de los plugins y el esquema. Un interceptor deshabilitado permanece deshabilitado. Pasa el contexto del callback a cada consulta que pertenezca a la transacción. Cuando lo combines con un repositorio, utiliza la [revinculación de transacciones](/es/docs/core-concepts/transactions).

Ejecuta múltiples consultas de forma atómica dentro de una transacción:

```typescript
import { withTransaction, createTransactionalQuery, type DbContext } from '@kysera/dal'

// Regular transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})

// Query that REQUIRES a transaction
const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()
    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw: "Query requires a transaction"
await transferFunds(db, 1, 2, 100)
```

**Propagación de plugins en transacciones:** Al usar `KyseraExecutor`, los plugins se propagan automáticamente a los contextos de transacción:

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const users = await getUsers(ctx)
  // Returns only non-deleted users
})
```

## Utilidades de composición {#composition-utilities}

### compose {#compose}

Compone dos consultas secuencialmente:

```typescript
import { compose } from '@kysera/dal'

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, email: '...', posts: [...] }
```

### chain {#chain}

Encadena múltiples transformaciones:

```typescript
import { chain } from '@kysera/dal'

const getUserComplete = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

### parallel {#parallel}

Ejecuta múltiples consultas de forma concurrente:

```typescript standalone
import { parallel, type QueryFunction } from '@kysera/dal'

function dashboard<DB>(
  user: QueryFunction<DB, [number], { email: string } | undefined>,
  stats: QueryFunction<DB, [number], { post_count: number } | undefined>,
  notifications: QueryFunction<DB, [number], { message: string }[]>
) {
  const queries = { user, stats, notifications }
  return parallel<DB, [number], typeof queries>(queries)
}
```

### conditional {#conditional}

Ejecuta de forma condicional:

```typescript
import { conditional } from '@kysera/dal'

const getFeatures = conditional(
  (ctx, userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  [] // Fallback for non-premium users
)
```

### mapResult {#mapresult}

Transforma resultados en forma de arreglo:

```typescript
import { mapResult } from '@kysera/dal'

const getUserNames = mapResult(getAllUsers, user => user.name)
const names = await getUserNames(db) // string[]
```

## Referencia de la API {#api-reference}

### Gestión de contexto {#context-management}

#### createContext {#createcontext}

Crea un contexto de base de datos a partir de cualquier instancia de base de datos.

<!-- doc-snippet: skip -->
```typescript
function createContext<DB>(
  db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>,
  options?: CreateContextOptions | boolean
): DbContext<DB>

interface CreateContextOptions {
  /** Override transaction detection */
  isTransaction?: boolean
  /** PostgreSQL schema for all queries in this context */
  schema?: string
}
```

**Parámetros:**

- `db` - Instancia de base de datos (Kysely, Transaction, KyseraExecutor o KyseraTransaction)
- `options` - Objeto de configuración opcional o booleano (booleano por compatibilidad hacia atrás con `isTransaction`)

**Devuelve:** `DbContext<DB>` con las siguientes propiedades:

- `db` - La instancia de base de datos (envuelta con el esquema si se especifica)
- `isTransaction` - Booleano que indica si el contexto está dentro de una transacción
- `schema` - El esquema de PostgreSQL (si se especifica)

**Notas:**

- Admite instancias puras de Kysely y KyseraExecutor con soporte de plugins
- Al usar KyseraExecutor, los plugins se conservan automáticamente en el contexto
- El estado de la transacción se detecta mediante la propiedad `isTransaction` de la instancia de base de datos
- El contexto es inmutable: cualquier modificación devuelve un nuevo contexto
- Cuando se especifica `schema`, la instancia `db` se envuelve con `.withSchema(schema)`

**Integración con @kysera/executor:**

Cuando pasas un `KyseraExecutor` a `createContext()`, los interceptores de plugins del ejecutor quedan disponibles automáticamente para todas las consultas que utilicen el contexto. Esto permite que las consultas de DAL se beneficien del filtrado automático (soft-delete, RLS) sin ninguna configuración adicional.

**Ejemplo:**

```typescript
import { createContext } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'

// With KyseraExecutor (plugins preserved)
const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor)
const user = await findUserById(ctx, 1) // soft-delete filter applied

// With plain Kysely
const plainCtx = createContext(db)
const allUsers = await findUserById(plainCtx, 1) // no plugin filtering

// With schema option
const schemaCtx = createContext(executor, { schema: 'auth' })
const authUsers = await findUserById(schemaCtx, 1) // queries use 'auth' schema
```

#### createSchemaContext {#createschemacontext}

Función de conveniencia para crear un contexto con ámbito de esquema.

<!-- doc-snippet: skip -->
```typescript
function createSchemaContext<DB>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  schema: string
): DbContext<DB>
```

**Parámetros:**

- `db` - Instancia de base de datos o ejecutor (no transacciones; usa `createContext` para ellas)
- `schema` - Nombre del esquema de PostgreSQL al que se limitarán todas las consultas

**Devuelve:** `DbContext<DB>` con el esquema aplicado

**Notas:**

- API más sencilla que `createContext` cuando solo se necesita el esquema
- No acepta `Transaction<DB>` ni `KyseraTransaction<DB>` (solo a nivel superior)
- Internamente llama a `createContext(db, { schema })`

**Casos de uso:**

1. **Aplicaciones multi-tenant (patrón esquema por inquilino):**

```typescript
import { createSchemaContext } from '@kysera/dal'

const tenantSchema = `tenant_${request.tenantId}`
const ctx = createSchemaContext(executor, tenantSchema)

// All queries scoped to tenant's schema
const users = await getUsers(ctx) // SELECT * FROM "tenant_123"."users"
```

2. **Separación de dominios:**

```typescript
// Separate contexts for different domains
const authCtx = createSchemaContext(executor, 'auth')
const adminCtx = createSchemaContext(executor, 'admin')

const user = await getUser(authCtx, userId) // auth.users
const settings = await getSettings(adminCtx) // admin.settings
```

#### withContext {#withcontext}

Ejecuta una función con un contexto de base de datos.

<!-- doc-snippet: skip -->
```typescript
function withContext<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>
): Promise<T>
```

Crea un contexto sin transacción. Admite tanto instancias de Kysely como de KyseraExecutor.

**Ejemplo:**

```typescript
import { withContext } from '@kysera/dal'

const users = await withContext(db, async ctx => {
  return getAllUsers(ctx)
})
```

#### isInTransaction {#isintransaction}

Comprueba si el contexto está dentro de una transacción.

<!-- doc-snippet: skip -->
```typescript
function isInTransaction<DB>(ctx: DbContext<DB>): boolean
```

**Ejemplo:**

```typescript
const myQuery = createQuery((ctx: DbContext<Database>, id: number) => {
  if (isInTransaction(ctx)) {
    console.log('Running inside transaction')
  }
  return ctx.db.selectFrom('users').where('id', '=', id).executeTakeFirst()
})
```

#### toContext {#tocontext}

Normaliza cualquier entrada aceptada a un `DbContext`.

<!-- doc-snippet: skip -->
```typescript
function toContext<DB>(
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>
): DbContext<DB>
```

Devuelve la entrada tal cual si ya es un `DbContext` (detectado mediante `isDbContext()`); de lo contrario, la envuelve con `createContext()`. Este es el mismo normalizador que usan internamente las utilidades de composición integradas (`compose`, `chain`, `parallel`, ...); utilízalo al escribir tus propios combinadores para que acepten un contexto o una instancia de base de datos pura indistintamente:

```typescript standalone
import { toContext, type DbContext, type QueryFunction } from '@kysera/dal'

function withTiming<DB, TArgs extends readonly unknown[], TResult>(
  query: QueryFunction<DB, TArgs, TResult>
): QueryFunction<DB, TArgs, TResult> {
  return async (ctxOrDb, ...args) => {
    const ctx = toContext(ctxOrDb)
    const start = performance.now()
    try {
      return await query(ctx, ...args)
    } finally {
      console.log(`Query took ${performance.now() - start}ms`)
    }
  }
}
```

### Creación de consultas {#query-creation}

#### createQuery {#createquery}

Crea una función de consulta tipada.

<!-- doc-snippet: skip -->
```typescript
function createQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Las funciones de consulta son los bloques fundamentales de Functional DAL. Reciben un contexto de base de datos y argumentos, y devuelven una Promise. El tipo de resultado se infiere automáticamente de la consulta. Admite instancias puras de Kysely y KyseraExecutor con soporte de plugins.

**Ejemplo:**

```typescript
import { createQuery, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'email', 'name']).where('id', '=', id).executeTakeFirst()
)

// Usage with raw Kysely
const user = await getUserById(db, 1)
// Type: { id: number; email: string; name: string } | undefined
```

#### createTransactionalQuery {#createtransactionalquery}

Crea una función de consulta que requiere una transacción.

<!-- doc-snippet: skip -->
```typescript
function createTransactionalQuery<DB, TArgs extends readonly unknown[], TResult>(
  queryFn: (ctx: DbContext<DB>, ...args: TArgs) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

Lanza un error si se llama fuera de un contexto de transacción.

**Ejemplo:**

```typescript
import { createTransactionalQuery, withTransaction, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(
  async (ctx: DbContext<Database>, fromId: number, toId: number, amount: number) => {
    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '-', amount) }))
      .where('id', '=', fromId)
      .execute()

    await ctx.db
      .updateTable('accounts')
      .set(eb => ({ balance: eb('balance', '+', amount) }))
      .where('id', '=', toId)
      .execute()

    return { success: true }
  }
)

// This will work
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))

// This will throw an error
await transferFunds(db, 1, 2, 100) // Error: Query requires transaction
```

#### withTransaction {#withtransaction}

Ejecuta una función dentro de una transacción.

<!-- doc-snippet: skip -->
```typescript
function withTransaction<DB, T>(
  db: Kysely<DB> | KyseraExecutor<DB> | DbContext<DB>,
  fn: (ctx: DbContext<DB>) => Promise<T>,
  options?: TransactionOptionsWithLogger
): Promise<T>
```

**Parámetros:**

- `db` - Instancia de base de datos (Kysely o KyseraExecutor) o un `DbContext` existente (pasa el contexto para conservar su esquema y habilitar el anidamiento de savepoints)
- `fn` - Función a ejecutar dentro del contexto de la transacción
- `options` - Opciones de transacción opcionales (nivel de aislamiento, logger, manejo de errores de rollback; ver más abajo)

**Devuelve:** `Promise<T>` - Resultado de la función

**Notas:**

- Si la base de datos es un `KyseraExecutor`, los plugins se propagan automáticamente al contexto de transacción usando `wrapTransaction()`
- Para instancias simples de Kysely, crea una transacción estándar de Kysely sin plugins
- La función recibe un `DbContext<DB>` con `isTransaction: true`
- Sigue la semántica de transacciones de Kysely (commit automático en caso de éxito, rollback automático en caso de error)
- Pasar un `DbContext` existente (por ejemplo, de `createSchemaContext`) conserva su esquema en el contexto de la transacción

**Transacciones anidadas (savepoints):**

`withTransaction()` admite anidamiento. Cuando se llama dentro de una transacción existente, no abre una nueva transacción de nivel superior: crea automáticamente un savepoint en su lugar (`SAVEPOINT kysera_sp_N`; `SAVE TRANSACTION` en MSSQL). En caso de éxito, el savepoint se libera; si la función anidada lanza una excepción, solo se revierte el savepoint y la transacción externa permanece intacta:

```typescript
await withTransaction(executor, async ctx => {
  const user = await createUser(ctx, userData)

  try {
    // ✅ Nested call automatically issues SAVEPOINT kysera_sp_N
    await withTransaction(ctx, async innerCtx => {
      await createProfile(innerCtx, profileData)
      throw new Error('Profile validation failed')
    })
  } catch (error) {
    // Rolled back to the savepoint only - the user created above
    // is still part of the outer transaction and will be committed
  }
})
```

**No** llames a `ctx.db.transaction().execute()` dentro de una transacción para obtener un savepoint: eso intenta iniciar una transacción anidada de nivel superior, lo cual Kysely 0.29 rechaza. En su lugar, utiliza llamadas anidadas a `withTransaction()`.

**Opciones de transacción:**

El parámetro `options` permite especificar el nivel de aislamiento:

```typescript
interface TransactionOptions {
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Nota:** La opción `isolationLevel` se pasa a Kysely, pero puede no ser compatible con todos los controladores de bases de datos. Consulta la documentación de tu base de datos y controlador para verificar la compatibilidad con los niveles de aislamiento.

**Ejemplo:**

```typescript
import { withTransaction } from '@kysera/dal'

// Basic transaction
const result = await withTransaction(db, async ctx => {
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id, ...profileData })
  return { user, profile }
})
```

**Con KyseraExecutor (plugins propagados):**

```typescript
import { createExecutor } from '@kysera/executor'
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async ctx => {
  // All queries in transaction have soft-delete filter applied
  // ctx.db is a KyseraTransaction with plugins wrapped
  const users = await getUsers(ctx)
  return users
})
```

### Utilidades de composición {#composition-utilities-1}

#### compose {#compose-1}

Compone dos funciones de consulta secuencialmente. El resultado de la primera consulta se pasa a la segunda.

<!-- doc-snippet: skip -->
```typescript
function compose<DB, TArgs extends readonly unknown[], TFirst, TResult>(
  first: QueryFunction<DB, TArgs, TFirst>,
  second: (ctx: DbContext<DB>, result: TFirst) => Promise<TResult>
): QueryFunction<DB, TArgs, TResult>
```

**Ejemplo:**

```typescript
import { createQuery, compose, type DbContext } from '@kysera/dal'

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getPostsByUserId = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('posts').selectAll().where('user_id', '=', userId).execute()
)

const getUserWithPosts = compose(getUserById, async (ctx, user) => ({
  ...user,
  posts: await getPostsByUserId(ctx, user.id)
}))

const result = await getUserWithPosts(db, 1)
// { id: 1, name: '...', posts: [...] }
```

#### chain {#chain-1}

Encadena múltiples operaciones sobre el resultado de una consulta.

<!-- doc-snippet: skip -->
```typescript
function chain<DB, TArgs extends readonly unknown[], T1, T2>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>
): QueryFunction<DB, TArgs, T2>

// Overloads accept up to 7 transform functions
function chain<DB, TArgs extends readonly unknown[], T1, T2, T3, T4, T5, T6, T7, T8>(
  query: QueryFunction<DB, TArgs, T1>,
  t1: (ctx: DbContext<DB>, result: T1) => Promise<T2>,
  t2: (ctx: DbContext<DB>, result: T2) => Promise<T3>,
  t3: (ctx: DbContext<DB>, result: T3) => Promise<T4>,
  t4: (ctx: DbContext<DB>, result: T4) => Promise<T5>,
  t5: (ctx: DbContext<DB>, result: T5) => Promise<T6>,
  t6: (ctx: DbContext<DB>, result: T6) => Promise<T7>,
  t7: (ctx: DbContext<DB>, result: T7) => Promise<T8>
): QueryFunction<DB, TArgs, T8>
```

¿Necesitas más de 7 transformaciones? Encadena la consulta encadenada: `chain(chain(getUser, t1, ..., t7), t8, t9)`.

**Ejemplo:**

```typescript
import { createQuery, chain, type DbContext } from '@kysera/dal'

const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
)

const getUserFull = chain(
  getUser,
  async (ctx, user) => ({ ...user, posts: await getPosts(ctx, user.id) }),
  async (ctx, data) => ({ ...data, followers: await getFollowers(ctx, data.id) })
)
```

#### parallel {#parallel-1}

Ejecuta múltiples consultas en paralelo. Todas las consultas reciben los mismos argumentos y se ejecutan de forma concurrente.

<!-- doc-snippet: skip -->
```typescript
function parallel<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
>(
  queries: T
): QueryFunction<
  DB,
  TArgs,
  { [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never }
>
```

**Ejemplo:**

```typescript standalone
import { createQuery, parallel, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; email: string }
  user_stats: { user_id: number; post_count: number }
  notifications: { user_id: number; message: string }
}

const getUserById = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
)

const getUserStats = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', id).executeTakeFirst()
)

const getNotifications = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('notifications').selectAll().where('user_id', '=', id).execute()
)

const queries = {
  user: getUserById,
  stats: getUserStats,
  notifications: getNotifications
}

// Each query takes the same user ID. Keep the individual result types.
const getDashboardData = parallel<Database, [number], typeof queries>(queries)
```

#### conditional {#conditional-1}

Ejecuta una consulta de forma condicional.

<!-- doc-snippet: skip -->
```typescript
function conditional<DB, TArgs extends readonly unknown[], TResult, TFallback = undefined>(
  condition: (ctx: DbContext<DB>, ...args: TArgs) => boolean | Promise<boolean>,
  query: QueryFunction<DB, TArgs, TResult>,
  fallback?: TFallback
): QueryFunction<DB, TArgs, TResult | TFallback>
```

**Ejemplo:**

```typescript standalone
import { conditional, createQuery, type DbContext } from '@kysera/dal'

interface Database {
  premium_features: { user_id: number; name: string }
}

// Both callbacks receive the same arguments. Read entitlement from a trusted source.
const getPremiumFeatures = createQuery((ctx: DbContext<Database>, userId: number, _premium: boolean) =>
  ctx.db.selectFrom('premium_features').selectAll().where('user_id', '=', userId).execute()
)

const getFeatures = conditional(
  (_ctx, _userId: number, isPremium: boolean) => isPremium,
  getPremiumFeatures,
  []
)
```

#### mapResult {#mapresult-1}

Mapea sobre los resultados de una consulta.

<!-- doc-snippet: skip -->
```typescript
function mapResult<DB, TArgs extends readonly unknown[], TItem, TResult>(
  query: QueryFunction<DB, TArgs, TItem[]>,
  mapper: (item: TItem, index: number) => TResult
): QueryFunction<DB, TArgs, TResult[]>
```

**Ejemplo:**

```typescript
import { mapResult } from '@kysera/dal'

const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

const getUserNames = mapResult(getUsers, user => user.name)

const names = await getUserNames(db) // string[]
```
## Tipos de TypeScript {#typescript-types}

### DbContext {#dbcontext}

Contexto de base de datos para funciones de consulta. Admite tanto instancias puras de Kysely como KyseraExecutor compatible con plugins.

```typescript
interface DbContext<DB = Record<string, unknown>> {
  /** Marker symbol for reliable type detection */
  readonly [DB_CONTEXT_SYMBOL]: true
  /** Database or transaction instance (raw or plugin-aware) */
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  /** Whether the context is within a transaction */
  readonly isTransaction: boolean
  /** PostgreSQL schema context (when using createSchemaContext or schema option) */
  readonly schema?: string
}
```

:::caution{title="Crea siempre los contextos a través de la API"}
`DbContext` incluye la propiedad marcadora `[DB_CONTEXT_SYMBOL]: true`. Los literales de objeto construidos manualmente como `{ db, isTransaction: false }` carecen de este marcador y fallan en `isDbContext()` — las funciones de DAL los tratarán como instancias de base de datos puras (perdiendo la preservación del esquema, entre otras cosas). Crea siempre los contextos con `createContext()`, `createSchemaContext()` o `toContext()`.
:::

**Propiedad Schema:**

Cuando se establece `schema`, todas las consultas ejecutadas a través de `ctx.db` utilizan el esquema de PostgreSQL especificado en lugar del predeterminado (normalmente 'public'). El esquema se aplica mediante el método `.withSchema()` de Kysely.

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')
console.log(ctx.schema) // 'tenant_123'

// All queries through ctx.db are scoped to 'tenant_123' schema
const users = await ctx.db.selectFrom('users').selectAll().execute()
// Executes: SELECT * FROM "tenant_123"."users"
```

### QueryFunction {#queryfunction}

Firma de función de consulta. Una función de consulta acepta un contexto de base de datos o cualquier instancia de base de datos y argumentos, y devuelve una Promise con el resultado.

```typescript
type QueryFunction<DB, TArgs extends readonly unknown[], TResult> = (
  ctxOrDb: DbContext<DB> | Kysely<DB> | KyseraExecutor<DB>,
  ...args: TArgs
) => Promise<TResult>
```

### TransactionOptions {#transactionoptions}

Opciones para la ejecución de transacciones.

```typescript
interface TransactionOptions {
  /**
   * Isolation level for the transaction.
   */
  isolationLevel?: 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
}
```

**Nota:** La opción `isolationLevel` se aplica únicamente a las transacciones de nivel superior — se establece mediante `transactionBuilder.setIsolationLevel()` de Kysely antes de que comience la transacción. Se ignora en las llamadas anidadas (savepoints) y la compatibilidad del controlador varía; consulta la documentación de tu base de datos y controlador para conocer el soporte de niveles de aislamiento.

### TransactionOptionsWithLogger {#transactionoptionswithlogger}

Opciones de transacción extendidas con soporte de logger y manejo de errores de rollback.

```typescript
interface TransactionOptionsWithLogger extends TransactionOptions {
  /**
   * Logger for transaction operations.
   * Defaults to silentLogger (no-op).
   */
  logger?: KyseraLogger

  /**
   * How to handle savepoint rollback errors in nested transactions.
   *
   * - 'log-only' (default): Log rollback errors but don't throw (original error is more important)
   * - 'throw': Throw rollback error instead of original error (useful for debugging)
   * - 'callback': Call onRollbackError callback with both errors (for custom handling)
   *
   * @default 'log-only'
   */
  rollbackErrorMode?: 'log-only' | 'throw' | 'callback'

  /**
   * Callback invoked when savepoint rollback fails (only used with rollbackErrorMode: 'callback').
   *
   * Receives both the original error that triggered the rollback and the rollback error.
   * This allows custom error handling logic (e.g., logging to external service, alerting, etc.)
   *
   * @param originalError - The error that caused the savepoint to rollback
   * @param rollbackError - The error that occurred during rollback
   */
  onRollbackError?: (originalError: unknown, rollbackError: unknown) => void | Promise<void>
}
```

**Ejemplos:**

```typescript
import { withTransaction } from '@kysera/dal'
import { consoleLogger } from '@kysera/core'

// With logger
await withTransaction(
  executor,
  async ctx => {
    return await createUser(ctx, userData)
  },
  { logger: consoleLogger }
)

// Throw rollback error instead of original error (debugging)
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  { rollbackErrorMode: 'throw' }
)

// Custom error handling callback
await withTransaction(
  executor,
  async ctx => {
    // ...
  },
  {
    rollbackErrorMode: 'callback',
    onRollbackError: async (originalError, rollbackError) => {
      await logToMonitoring({
        type: 'savepoint_rollback_failure',
        originalError,
        rollbackError
      })
    }
  }
)
```

### TransactionRequiredError {#transactionrequirederror}

Error que se lanza cuando se ejecuta una consulta transaccional fuera de un contexto de transacción.

<!-- doc-snippet: skip -->
```typescript
class TransactionRequiredError extends DatabaseError {
  name: 'TransactionRequiredError'
  code: 'DB_TRANSACTION_FAILED'
  constructor(message?: string)
}
```

Extiende `DatabaseError` de `@kysera/core` para mantener una jerarquía de errores consistente — incluye `code: 'DB_TRANSACTION_FAILED'` y admite `.toJSON()`.

**Mensaje predeterminado:** `'Query requires a transaction. Use withTransaction() to execute this query.'`

**Cuándo se lanza:** Por las consultas creadas con `createTransactionalQuery()` cuando se llaman fuera de una transacción.

**Ejemplo:**

```typescript
import { createTransactionalQuery, withTransaction, TransactionRequiredError, type DbContext } from '@kysera/dal'

const transferFunds = createTransactionalQuery(async (ctx: DbContext<Database>, from, to, amount) => {
  // ... transfer logic
})

// This throws TransactionRequiredError:
try {
  await transferFunds(db, 1, 2, 100)
} catch (error) {
  if (error instanceof TransactionRequiredError) {
    console.log('Must use withTransaction()')
  }
}

// This works:
await withTransaction(db, ctx => transferFunds(ctx, 1, 2, 100))
```

### Utilidades de inferencia de tipos {#type-inference-utilities}

```typescript
/** Infer result type from a query function */
type InferResult<T> =
  T extends QueryFunction<Record<string, unknown>, readonly unknown[], infer R> ? R : never

/** Infer arguments type from a query function */
type InferArgs<T> = T extends QueryFunction<Record<string, unknown>, infer A, unknown> ? A : never

/** Infer database type from a query function */
type InferDB<T> = T extends QueryFunction<infer DB, readonly unknown[], unknown> ? DB : never
```

### ParallelResult {#parallelresult}

Tipo de resultado para la ejecución de consultas en paralelo.

```typescript
type ParallelResult<
  DB,
  TArgs extends readonly unknown[],
  T extends Record<string, QueryFunction<DB, TArgs, unknown>>
> = {
  [K in keyof T]: T[K] extends QueryFunction<DB, TArgs, infer R> ? R : never
}
```

**Nota:** El tipo tiene 3 parámetros de tipo: `DB` (esquema de base de datos), `TArgs` (argumentos de consulta) y `T` (objeto de consultas).

### Símbolos y utilidades avanzadas {#advanced-symbols-and-utilities}

Para casos de uso avanzados (pruebas, detección de contexto personalizada, depuración), DAL exporta símbolos internos:

```typescript
import {
  DB_CONTEXT_SYMBOL,
  IN_TRANSACTION_SYMBOL,
  SAVEPOINT_COUNTER_SYMBOL,
  isDbContext
} from '@kysera/dal'
```

**Símbolos exportados:**

- **`DB_CONTEXT_SYMBOL`** - Símbolo utilizado para identificar objetos `DbContext`. Comprueba si un objeto es un contexto: `obj[DB_CONTEXT_SYMBOL] === true`
- **`IN_TRANSACTION_SYMBOL`** - Símbolo marcador establecido en las instancias de base de datos durante `withTransaction()`. Se utiliza para detectar transacciones anidadas.
- **`SAVEPOINT_COUNTER_SYMBOL`** - Símbolo que refleja el último ID de savepoint emitido para una instancia de base de datos. El contador en sí es global para el proceso y monótono — los nombres de savepoint (`kysera_sp_N`) son únicos en todo el proceso, no numerados de `1..n` por transacción. Esto garantiza nombres sin colisiones incluso cuando intervienen instancias derivadas (`withSchema()`, reenvolturas del ejecutor).

**Guarda de tipos:**

- **`isDbContext<DB>(obj)`** - Guarda de tipos que devuelve `true` si `obj` es un objeto `DbContext` válido

```typescript
import { isDbContext } from '@kysera/dal'

function processDbOrContext(input: Kysely<DB> | DbContext<DB>) {
  if (isDbContext(input)) {
    // input is DbContext<DB>
    console.log('In transaction:', input.isTransaction)
    console.log('Schema:', input.schema)
  } else {
    // input is Kysely<DB>
    console.log('Raw Kysely instance')
  }
}
```

:::caution{title="Símbolos internos"}
Estos símbolos se exportan para casos de uso avanzados, pero se consideran parte de la API interna. Úsalos solo cuando sea necesario (por ejemplo, pruebas, depuración, gestión personalizada de contextos). Los valores de los símbolos pueden cambiar entre versiones.
:::

### Tipos de Executor reexportados {#re-exported-executor-types}

Por comodidad, `@kysera/dal` reexporta tipos desde `@kysera/executor`:

```typescript
// Types
import type {
  Plugin,
  KyseraExecutor,
  KyseraTransaction,
  AnyKyseraExecutor,
  QueryBuilderContext,
  ExecutorConfig,
  KyseraExecutorMarker,
  PluginValidationDetails,
  PluginValidationErrorType
} from '@kysera/dal'

// Error class
import { PluginValidationError } from '@kysera/dal'
```

**Tipos reexportados:**

- **`Plugin`** - Interfaz de plugin para crear plugins personalizados
- **`KyseraExecutor<DB>`** - Tipo envoltorio de Kysely compatible con plugins
- **`KyseraTransaction<DB>`** - Tipo envoltorio de Transaction compatible con plugins
- **`AnyKyseraExecutor<DB>`** - Unión de KyseraExecutor o KyseraTransaction
- **`QueryBuilderContext`** - Contexto pasado a los hooks `interceptQuery`
- **`ExecutorConfig`** - Configuración para la creación de ejecutores
- **`KyseraExecutorMarker<DB>`** - Interfaz marcadora para identificar ejecutores
- **`PluginValidationDetails`** - Detalles de los errores de validación de plugins
- **`PluginValidationErrorType`** - Tipo de error de validación de plugins

**Clases reexportadas:**

- **`PluginValidationError`** - Error que se lanza cuando falla la validación de un plugin

:::note{title="Funciones de Executor no reexportadas"}
Funciones como `createExecutor()`, `destroyExecutor()`, `isKyseraExecutor()`, `getPlugins()`, `getRawDb()` y `wrapTransaction()` **no** se reexportan desde `@kysera/dal`. Impórtalas directamente desde `@kysera/executor`:

```typescript
import { createExecutor, destroyExecutor, isKyseraExecutor } from '@kysera/executor'
```
:::

**Funciones relacionadas con esquemas (nativas de DAL):**

- **`createSchemaContext()`** - Crea un contexto con ámbito de esquema (ver arriba)
- **`CreateContextOptions`** - Interfaz de opciones con la propiedad `schema`

Consulta la [documentación de @kysera/executor](/es/docs/api/executor) para obtener todos los detalles sobre los tipos y funciones del ejecutor.

### Preservación de esquema en transacciones {#schema-preservation-in-transactions}

Al usar `withTransaction()` con un contexto con esquema habilitado, pasa el **propio contexto** (no `ctx.db`) y el esquema se conservará automáticamente:

```typescript
const ctx = createSchemaContext(executor, 'tenant_123')

await withTransaction(ctx, async txCtx => {
  // txCtx.schema === 'tenant_123' (preserved from parent)
  const users = await getUsers(txCtx) // Uses tenant_123 schema
  const posts = await getPosts(txCtx) // Uses tenant_123 schema
})
```

**Cómo funciona:**

1. `withTransaction()` comprueba su primer argumento con `isDbContext()` — solo un `DbContext` real (que lleva el marcador `DB_CONTEXT_SYMBOL`) expone el `schema` del padre
2. La transacción se envuelve con `.withSchema()` usando el esquema del padre
3. El contexto resultante tiene tanto `isTransaction: true` como `schema` establecidos
4. Los savepoints anidados también conservan el esquema

:::caution{title="Pasa el contexto, no ctx.db"}
Si pasas `ctx.db` (o un ejecutor sin envolver) en lugar del contexto, `isDbContext()` devuelve `false` y `txCtx.schema` será `undefined` — la garantía `txCtx.schema === 'tenant_123'` solo se cumple cuando se pasa el propio `DbContext` a `withTransaction()`.
:::

## Integración de plugins {#plugin-integration}

:::tip{title="Integración con KyseraExecutor"}
**¡DAL se integra perfectamente con `@kysera/executor` para el soporte de plugins!** Cuando pasas un `KyseraExecutor` a las consultas de DAL, los plugins interceptores de consultas como `@kysera/soft-delete` y `@kysera/rls` se aplican automáticamente.
:::

### Cómo funciona el soporte de plugins {#how-plugin-support-works}

DAL se integra con `@kysera/executor` para habilitar el soporte de plugins. La integración funciona a través de los dos mecanismos del sistema de plugins:

1. **`interceptQuery`** - Modifica los constructores de consultas (añade cláusulas WHERE, filtros, políticas) - **✅ Totalmente compatible en DAL mediante KyseraExecutor**
2. **`extendRepository`** - Añade métodos a los repositorios (softDelete, restore, etc.) - **⚠️ Solo para repositorios (no aplicable a DAL)**

### Uso de plugins con DAL {#using-plugins-with-dal}

Para usar plugins con DAL, crea un `KyseraExecutor` con tus plugins y pásalo a tus funciones de consulta:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, type DbContext } from '@kysera/dal'

// Create plugin-aware executor
const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema: rlsSchema })])

// Define DAL query
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Plugins automatically applied via interceptQuery!
const users = await getUsers(executor)
// - Soft-deleted records automatically filtered
// - RLS policies automatically applied
```

**Qué obtienes con DAL + KyseraExecutor:**

- ✅ **Interceptores de consultas** (`interceptQuery`) - Filtrado automático y políticas RLS (el registro de auditoría se basa en `extendRepository` y no se aplica en la ruta de DAL — consulta la matriz a continuación)
- ✅ **Propagación de plugins en transacciones** - Los plugins funcionan automáticamente en `withTransaction()`
- ✅ **Seguridad de tipos** - Soporte completo de TypeScript preservando el esquema de la base de datos
- ⚠️ **Sin extensiones de repositorio** (`extendRepository`) - Métodos de conveniencia como `repo.softDelete()` no están disponibles

DAL obtiene el filtrado automático y las políticas, pero no los métodos de conveniencia. Esto es ideal para operaciones con gran carga de lectura y consultas complejas en las que deseas el comportamiento de los plugins sin el código repetitivo de los repositorios.

### Matriz de compatibilidad de plugins {#plugin-compatibility-matrix}

| Plugin                | Repositorio                      | DAL con KyseraExecutor      | DAL sin KyseraExecutor              |
| --------------------- | -------------------------------- | --------------------------- | ----------------------------------- |
| `@kysera/soft-delete` | Filtrado automático + métodos    | Filtrado automático ✅      | Filtrado manual requerido           |
| `@kysera/timestamps`  | Marcas de tiempo automáticas     | N/A (usa extendRepository)  | Marcas de tiempo manuales requeridas|
| `@kysera/audit`       | Registro automático + métodos    | N/A (usa extendRepository)  | Registro manual requerido           |
| `@kysera/rls`         | Filtrado automático + validación | Filtrado automático ✅      | Contexto disponible, filtrado manual|

### Ejemplos de plugins {#plugin-examples}

#### Uso básico de plugins {#basic-plugin-usage}

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { createQuery, withTransaction, type DbContext } from '@kysera/dal'

// Create executor with multiple plugins
const executor = await createExecutor(db, [
  softDeletePlugin(), // Priority: 500 (FILTER)
  rlsPlugin({ schema: rlsSchema }) // Priority: 1000 (SECURITY) - runs first
])
// Execution order is by priority, not array order: rls (1000) then soft-delete (500)

// Define query functions - same as without plugins!
const getUsers = createQuery((ctx: DbContext<Database>) => ctx.db.selectFrom('users').selectAll().execute())

// Queries automatically have all plugin interceptors applied
const users = await getUsers(executor)
// - Soft-delete filter applied (deleted_at IS NULL)
// - RLS policies applied (tenant filtering, etc.)
```

#### Transacciones con propagación de plugins {#transactions-with-plugin-propagation}

Al usar `withTransaction()` con un `KyseraExecutor`, los plugins se propagan automáticamente al contexto de la transacción:

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async ctx => {
  // ctx.db is a KyseraTransaction with soft-delete plugin automatically applied
  const user = await createUser(ctx, userData)
  const posts = await getUserPosts(ctx, user.id)
  // Both queries have soft-delete filter applied within the transaction
  return { user, posts }
})
```

**Cómo se preserva el contexto de la transacción**

El constructor de transacciones de nivel superior se crea a partir de la base de datos o contexto proporcionado. Un ejecutor de Kysera pasa sus interceptores activos y metadatos a la transacción. DAL lo marca como transaccional, conserva el esquema padre y lo pasa al callback. Reconstruir la cadena a partir de la lista completa de plugins configurados volvería a habilitar interceptores desactivados. Una instancia pura de Kysely no tiene ninguna cadena de Kysera que heredar.

### Patrones de integración manual (sin KyseraExecutor) {#manual-integration-patterns-without-kyseraexecutor}

Si no utilizas `KyseraExecutor`, aún puedes implementar un comportamiento similar al de los plugins manualmente:

#### Borrado lógico (Soft Delete) en DAL {#soft-delete-in-dal}

```typescript
const getActiveUsers = createQuery((ctx: DbContext<Database>) =>
  ctx.db
    .selectFrom('users')
    .selectAll()
    .where('deleted_at', 'is', null) // Manual soft-delete filter
    .execute()
)

const softDeleteUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db
    .updateTable('users')
    .set({ deleted_at: new Date().toISOString() })
    .where('id', '=', id)
    .execute()
)
```

#### Marcas de tiempo (Timestamps) en DAL {#timestamps-in-dal}

Usa `formatTimestampForDb` de `@kysera/core` para obtener cadenas de marcas de tiempo válidas según el dialecto (MySQL/MSSQL rechazan el separador `T` y el sufijo `Z` de ISO 8601):

```typescript
import { formatTimestampForDb } from '@kysera/core'

const createUser = createQuery((ctx: DbContext<Database>, data: CreateUserInput) => {
  const now = formatTimestampForDb() // ISO 8601 by default; pass dialect for MySQL/MSSQL
  return ctx.db
    .insertInto('users')
    .values({
      ...data,
      created_at: now, // Manual timestamp
      updated_at: now
    })
    .returningAll()
    .executeTakeFirstOrThrow()
})
```

#### Contexto RLS en DAL {#rls-context-in-dal}

Se puede acceder al contexto RLS (`rlsContext`) en DAL, pero debes aplicar los filtros manualmente:

```typescript
import { rlsContext } from '@kysera/rls'

const getUsersByTenant = createQuery((ctx: DbContext<Database>) => {
  const rlsCtx = rlsContext.getContextOrNull()

  let query = ctx.db.selectFrom('users').selectAll()

  // Apply RLS filter manually
  if (rlsCtx && !rlsCtx.auth.isSystem && rlsCtx.auth.tenantId) {
    query = query.where('tenant_id', '=', rlsCtx.auth.tenantId)
  }

  return query.execute()
})

// Usage within RLS context
await rlsContext.runAsync({ auth: { userId: 1, tenantId: 'acme', roles: ['user'] } }, async () => {
  const users = await getUsersByTenant(db) // Filtered by tenant
})
```

### Creación de middleware reutilizable {#creating-reusable-middleware}

Para un comportamiento consistente similar al de los plugins en las consultas de DAL:

```typescript
// Helper function for RLS filtering
function withTenantFilter<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string
): SelectQueryBuilder<DB, any, T> {
  const ctx = rlsContext.getContextOrNull()
  if (!ctx || ctx.auth.isSystem) return query
  if (!ctx.auth.tenantId) return query

  return query.where(`${tableName}.tenant_id` as any, '=', ctx.auth.tenantId)
}

// Helper function for soft-delete filtering
function excludeDeleted<T>(
  query: SelectQueryBuilder<DB, any, T>,
  tableName: string,
  column = 'deleted_at'
): SelectQueryBuilder<DB, any, T> {
  return query.where(`${tableName}.${column}` as any, 'is', null)
}

// Usage
const getUsers = createQuery((ctx: DbContext<Database>) =>
  excludeDeleted(
    withTenantFilter(ctx.db.selectFrom('users').selectAll(), 'users'),
    'users'
  ).execute()
)
```
## Cuándo usar DAL frente a Repository {#when-to-use-dal-vs-repository}

| Escenario                                                      | Repository     | DAL con KyseraExecutor | DAL sin KyseraExecutor |
| -------------------------------------------------------------- | -------------- | ---------------------- | ---------------------- |
| Operaciones CRUD con validación                                | ✅ Mejor       | ⚠️ Validación manual   | ⚠️ Validación manual   |
| Consultas personalizadas complejas                             | ⚠️ Limitado    | ✅ Excelente           | ✅ Excelente           |
| Transacciones multitabla                                       | ⚠️ Verboso     | ✅ Mejor               | ✅ Mejor               |
| Arquitectura Vertical Slice                                    | ⚠️ No es ideal | ✅ Ideal               | ✅ Ideal               |
| Inferencia de tipos máxima                                     | ⚠️ Media       | ✅ Excelente           | ✅ Excelente           |
| Tree-shaking                                                   | ⚠️ Media       | ✅ Excelente           | ✅ Excelente           |
| Plugins interceptores de consultas (soft-delete, RLS)          | ✅ Nativo      | ✅ Nativo              | ❌ Manual              |
| Plugins de extensión de Repository (auditoría, marcas de tiempo) | ✅ Nativo    | ❌ No soportado        | ❌ No soportado        |
| Multi-tenant con RLS                                           | ✅ Nativo      | ✅ Nativo              | ⚠️ Filtrado manual     |
| Tamaño del bundle                                              | ~12 KB         | ~7 KB                  | ~7 KB                  |

## Combinación de DAL y Repository (patrón CQRS-lite) {#combining-dal-and-repository-cqrs-lite-pattern}

Puedes usar ambos patrones en la misma aplicación para distintos propósitos. Esto se conoce como el **patrón CQRS-lite**: Repository para escrituras (Comandos) y DAL para lecturas (Consultas).

### Enfoque 1: KyseraExecutor compartido (recomendado) {#approach-1-shared-kyseraexecutor-recommended}

Usa un único `KyseraExecutor` tanto para las consultas DAL como para los patrones Repository. Esto garantiza un comportamiento consistente de los plugins:

```typescript
import { createExecutor } from '@kysera/executor'
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { withTransaction, createQuery, type DbContext } from '@kysera/dal'

// Create executor with plugins
const executor = await createExecutor(db, [softDeletePlugin()])

// Create repository manager - pass raw db, plugins already initialized via executor
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL queries - use executor for plugin support
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use both patterns with DAL executor
await withTransaction(executor, async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (with plugin filtering)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

### Enfoque 2: Contexto de transacción de createORM (más sencillo) {#approach-2-createorm-transaction-context-simpler}

Usa directamente el contexto de transacción del gestor de repositorios tanto para las consultas de Repository como para las de DAL. El contexto de transacción es un `DbContext`, que las consultas DAL pueden aceptar:

```typescript
import { createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { createQuery, type DbContext } from '@kysera/dal'

// Create repository manager with plugins
const orm = await createORM(db, [softDeletePlugin()])

// Define DAL query functions
const getUserStats = createQuery((ctx: DbContext<Database>, userId: number) =>
  ctx.db.selectFrom('user_stats').selectAll().where('user_id', '=', userId).executeTakeFirst()
)

// Use orm.transaction() - context works with both Repository and DAL
await orm.transaction(async ctx => {
  // Bind the repository to the transaction shared with the read.
  const userRepo = orm.createRepository(createUserRepository).withTransaction(ctx.db as import('kysely').Transaction<Database>)
  const user = await userRepo.create({ email: 'test@example.com' })

  // DAL for complex reads (same transaction context)
  const stats = await getUserStats(ctx, user.id)

  return { user, stats }
})
```

:::tip{title="Contexto de plugins compartido"}
Ambos enfoques garantizan un comportamiento consistente de los plugins entre Repository y DAL:

- **Interceptores de consultas** (`interceptQuery`) se comparten - ambos patrones obtienen filtrado y políticas automáticas
- **Extensiones de Repository** (`extendRepository`) son exclusivas de Repository - métodos como `softDelete()` y `restore()`
- **Contexto de transacción** - Los plugins se propagan automáticamente a las consultas transaccionales en ambos patrones
  :::

**Beneficios del patrón CQRS-lite:**

- ✅ **Repository para escrituras** - Validación, métodos de extensión (softDelete, restore, auditoría)
- ✅ **DAL para lecturas complejas** - Joins multitabla, agregaciones, consultas personalizadas
- ✅ **Filtrado de soft-delete compartido** - Comportamiento consistente en ambos patrones
- ✅ **Políticas de RLS compartidas** - Las mismas reglas de seguridad para lecturas y escrituras
- ✅ **Transacciones consistentes** - Ambos patrones funcionan sin problemas en la misma transacción
- ✅ **Composición con seguridad de tipos** - Soporte completo de TypeScript entre patrones

## Ejemplo completo {#complete-example}

Pasa una instancia existente de Kysely a `createDashboard` una vez al iniciar. En cada petición, proporciona los ID numéricos de usuario y tenant desde tu capa de autenticación. Ambas consultas usan la misma transacción y excluyen las filas eliminadas. Si el usuario no existe o no pertenece al tenant, la segunda consulta nunca se ejecuta. Llama a `close` antes de destruir el pool de base de datos.

```typescript example standalone
import type { Kysely } from 'kysely'
import { createExecutor, destroyExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { allow, defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'
import { compose, createQuery, withTransaction, type DbContext } from '@kysera/dal'

interface Database {
  users: { id: number; name: string; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; title: string; tenant_id: number; deleted_at: Date | null }
}

const tenantReads = () => ({
  defaultDeny: true,
  policies: [
    allow('read', ctx => typeof ctx.auth.tenantId === 'number'),
    filter('read', ctx => {
      if (typeof ctx.auth.tenantId !== 'number') throw new Error('Missing tenant')
      return { tenant_id: ctx.auth.tenantId }
    })
  ]
})

const schema = defineRLSSchema<Database>({ users: tenantReads(), posts: tenantReads() })
const getUser = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('users').select(['id', 'name']).where('id', '=', id).executeTakeFirstOrThrow()
)
const getDashboard = compose(getUser, async (ctx, user) => {
  const posts = await ctx.db.selectFrom('posts')
    .select(['id', 'title'])
    .where('user_id', '=', user.id)
    .orderBy('id')
    .execute()
  return { user, posts }
})

async function createDashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [rlsPlugin({ schema }), softDeletePlugin()])
  return {
    read(userId: number, tenantId: number) {
      return rlsContext.runAsync({ auth: { userId, tenantId, roles: ['user'] } }, () =>
        withTransaction(executor, ctx => getDashboard(ctx, userId))
      )
    },
    close: () => destroyExecutor(executor)
  }
}
```

## Véase también {#see-also}

- [API de Executor](/es/docs/api/executor) - Referencia del sistema de plugins y KyseraExecutor
- [Guía de Repository frente a DAL](/es/docs/guides/dal-vs-repository) - Comparación detallada y guía de decisión
- [API de Repository](/es/docs/api/repository) - Referencia del patrón Repository
- [Plugin Soft Delete](/es/docs/plugins/soft-delete) - Documentación del plugin de borrado lógico
- [Plugin RLS](/es/docs/plugins/rls) - Documentación del plugin de Row-Level Security
