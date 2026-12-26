---
title: "Transacciones"
description: "Gestión integral de transacciones en Kysera"
slug: "/es/docs/core-concepts/transactions"
locale: "es"
canonicalId: "core-concepts/transactions"
canonicalSha256: "3f47bf9f7df69b25"
---

# Transacciones {#transactions}

Kysera ofrece **tres patrones de transacciones** para diferentes casos de uso, construidos sobre la capa base **@kysera/executor**. Esto garantiza que los plugins funcionen automáticamente en las transacciones mediante una propagación consistente de plugins.

## Resumen de patrones de transacciones {#transaction-patterns-overview}

| Patrón | Paquete | Ideal para | Savepoints | Plugins |
|--------|---------|------------|------------|---------|
| **DAL `withTransaction`** | `@kysera/dal` | Consultas funcionales, transacciones anidadas | ✅ Sí | ✅ Sí |
| **ORM de Repository `transaction()`** | `@kysera/repository` | Múltiples repositorios, flujos complejos | ✅ Sí (vía DAL) | ✅ Sí |
| **Base Repository `transaction()`** | `@kysera/repository` | Operaciones de un solo repositorio | ✅ Sí (vía DAL) | ✅ Sí (vía DAL) |

:::tip{title="Recomendación"}
Usa el **Patrón 1** (DAL `withTransaction`) o el **Patrón 2** (ORM `transaction()`) para la mayoría de los casos de uso. Ofrecen soporte para savepoints, propagación de plugins y mejor composabilidad.
:::

## Patrón 1: DAL `withTransaction` (Recomendado) {#pattern-1-dal-withtransaction-recommended}

**API principal de transacciones con soporte para savepoints y propagación de plugins.**

### Cuándo usarlo {#use-when}

- Al trabajar con consultas funcionales de DAL
- Cuando necesitas transacciones anidadas (savepoints automáticos)
- Cuando necesitas filtros de plugins en transacciones
- Cuando se requiere máxima flexibilidad y control

### Características {#features}

✅ Manejo automático de savepoints para llamadas anidadas
✅ Interceptación de plugins preservada
✅ Funciona con `KyseraExecutor`
✅ Control del nivel de aislamiento
✅ Rollback ante errores con propagación opcional

### Ejemplo básico {#basic-example}

```typescript
import { withTransaction } from '@kysera/dal'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

const executor = await createExecutor(db, [softDeletePlugin()])

const result = await withTransaction(executor, async (ctx) => {
  // All queries get plugin filters automatically
  const user = await createUser(ctx, userData)
  const profile = await createProfile(ctx, { userId: user.id })

  return { user, profile }
})
```

### Transacciones anidadas con savepoints {#nested-transactions-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    // Nested call creates a savepoint automatically
    // (kysera_sp_<N> — ids come from a process-global counter)
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Savepoint rolled back, user/profile still in transaction
    console.log('Nested operation failed, continuing...')
  }

  return user // Transaction commits
})
```

### Con nivel de aislamiento {#with-isolation-level}

```typescript
await withTransaction(executor, async (ctx) => {
  // Critical operation with serializable isolation
  return await updateAccountBalance(ctx, accountId, amount)
}, { isolationLevel: 'serializable' })
```

**Niveles de aislamiento disponibles:**
- `read uncommitted`
- `read committed` (predeterminado en la mayoría de las bases de datos)
- `repeatable read`
- `serializable`

## Patrón 2: ORM de Repository `transaction()` (Recomendado para el patrón Repository) {#pattern-2-repository-orm-transaction-recommended-for-repository-pattern}

**API de transacciones de alto nivel para trabajar con múltiples repositorios.**

### Cuándo usarlo {#use-when-1}

- Al usar el patrón Repository (`createORM`)
- Cuando necesitas coordinar múltiples repositorios
- Cuando buscas una API de repositorios limpia (sin pasar el executor manualmente)
- Cuando necesitas plugins con repositorios

### Características {#features-1}

✅ Usa `withTransaction` internamente (savepoints + plugins)
✅ API limpia: sin necesidad de pasar el executor
✅ Funciona con repositorios extendidos con plugins
✅ Propagación de contexto con seguridad de tipos

### Ejemplo {#example}

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createQuery, type DbContext } from '@kysera/dal'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
  orders: { id: number; user_id: number; total: number }
}

const orderCount = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('orders')
    .where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('orders'))
    .executeTakeFirstOrThrow()
)

async function firstOrder(db: Kysely<Database>, email: string) {
  const executor = await createExecutor(db, [softDeletePlugin({ tables: ['users'] })])
  // The executor already carries the plugin. Registering it twice fails validation.
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  const orders = orm.createRepository(exec => createSimpleRepository(exec, 'orders', row => row))
  return orm.transaction(async ctx => {
    // Inside orm.transaction, ctx.db is always the transaction.
    const trx = ctx.db as Transaction<Database>
    const user = await users.withTransaction(trx).create({ email })
    const order = await orders.withTransaction(trx).create({ user_id: user.id, total: 100 })
    // The DAL query sees the write before the transaction commits.
    return { user, order, stats: await orderCount(ctx, user.id) }
  })
}
```

:::warning{title="Los repositorios no se unen automáticamente a las transacciones"}
Los repositorios creados con `orm.createRepository()` permanecen vinculados al executor base. Llamar a `userRepo.create()` directamente dentro de `orm.transaction()` se ejecutaría **fuera** de la transacción: la escritura no se revertiría con ella. Vuelve a vincular siempre con `repo.withTransaction(trx)` dentro del callback; el repositorio revinculado conserva todos los plugins.
:::

### Patrón CQRS-lite {#cqrs-lite-pattern}

Combina Repository (escrituras) con DAL (lecturas complejas) en la misma transacción:

```typescript
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async (ctx) => {
  // Repository for writes — rebind to the transaction first
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create(userData)

  // DAL for complex reads (flexible, composable)
  const analytics = await getComplexAnalytics(ctx, user.id)

  return { user, analytics }
})
```

## Patrón 3: Base Repository `transaction()` (Casos simples de un solo repositorio) {#pattern-3-base-repository-transaction-simple-single-repo-cases}

**API de transacciones conveniente para operaciones de un solo repositorio. Delega internamente en `withTransaction` de DAL.**

### Cuándo usarlo {#use-when-2}

- Operaciones de un solo repositorio
- Cuando necesitas una API simple y limpia
- Cuando quieres soporte automático para savepoints y plugins

### Características {#features-2}

✅ Soporte para savepoints (mediante delegación a DAL)
✅ Propagación de plugins (mediante delegación a DAL)
✅ Interfaz de callback simple

:::info{title="Detalle de implementación"}
A partir de la versión v0.7.3, `BaseRepository.transaction()` delega internamente en `withTransaction()` de `@kysera/dal`, proporcionando soporte completo para savepoints y plugins. El callback recibe un `Transaction<DB>` sin envolver por compatibilidad hacia atrás.
:::

### Ejemplo {#example-1}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function addUser(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.insertInto('users').values({ email, deleted_at: null }).returningAll().executeTakeFirstOrThrow()
  )
}
```

### Cuándo usar el Patrón 1/2 en su lugar {#when-to-use-pattern-12-instead}

Usa el Patrón 1 (DAL) o el Patrón 2 (ORM) cuando necesites:

- Coordinar múltiples repositorios en una sola transacción
- Acceso al `DbContext` completo con metadatos
- Control explícito sobre los niveles de aislamiento

## El patrón Executor {#the-executor-pattern}

La clave del soporte de transacciones en Kysera es el tipo `Executor`:

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

Esto permite que las fábricas de repositorios funcionen tanto con instancias normales de base de datos como con transacciones:

```typescript example
export function createUserRepository(executor: Executor<Database>) {
  return {
    async findById(id: number) {
      return executor.selectFrom('users').where('id', '=', id).selectAll().executeTakeFirst()
    },
    async create(data: CreateUserInput) {
      return executor.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
    }
  }
}
```

## Métodos de transacción de repositorios {#repository-transaction-methods}

### Método 1: Paquetes de repositorios {#method-1-repository-bundles}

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
  const previous = await repo.users.findAll()
  return db.transaction().execute(async trx => {
    const repos = createRepos(trx)
    const user = await repos.users.create({ name: 'Jane', email: 'jane@example.com' })
    const post = await repos.posts.create({ user_id: user.id, title: 'Hello World' })
    await repos.comments.create({ post_id: post.id, text: 'Great post!' })
    return { previous, post }
  })
}
```

### Método 2: Patrón ContextAwareRepository {#method-2-contextawarerepository-pattern}

El enfoque más limpio usando la clase abstracta `ContextAwareRepository`:

```typescript standalone
import { ContextAwareRepository } from '@kysera/repository'
import type { Generated, Kysely, Selectable } from 'kysely'

interface Database {
  users: { id: Generated<number>; name: string; email: string }
  posts: { id: Generated<number>; user_id: number; title: string }
}

type User = Selectable<Database['users']>
type Post = Selectable<Database['posts']>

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

class PostRepository extends ContextAwareRepository<Database, 'posts'> {
  async create(data: { user_id: number; title: string }): Promise<Post> {
    return this.db.insertInto(this.tableName).values(data).returningAll().executeTakeFirstOrThrow()
  }
}

async function createAuthor(db: Kysely<Database>, name: string, email: string) {
  const users = new UserRepository(db, 'users')
  const posts = new PostRepository(db, 'posts')
  return db.transaction().execute(async trx => {
    const author = await users.withExecutor(trx).create({ name, email })
    const post = await posts.withExecutor(trx).create({ title: 'First post', user_id: author.id })
    return { author, post }
  })
}
```

**Beneficios:**
- Sin parámetro `executor` en cada método
- Seguridad de tipos: `withExecutor()` devuelve el mismo tipo
- Propiedades personalizadas preservadas

## Transacciones anidadas y savepoints {#nested-transactions-and-savepoints}

### Savepoints automáticos (Patrón 1 y 2) {#automatic-savepoints-pattern-1--2}

```typescript standalone
import type { Kysely } from 'kysely'
import { withTransaction } from '@kysera/dal'

interface Database { users: { id: number; display_name: string } }

function register(db: Kysely<Database>, id: number, name: string) {
  return withTransaction(db, async ctx => {
    await ctx.db.insertInto('users').values({ id, display_name: 'Guest' }).execute()
    const invalidName = new Error('Empty display name')
    try {
      await withTransaction(ctx, async nested => {
        await nested.db.updateTable('users').set({ display_name: name }).where('id', '=', id).execute()
        if (!name.trim()) throw invalidName
      }, { rollbackErrorMode: 'throw' })
    } catch (error) {
      // The inner write was rolled back. Propagate database and rollback failures.
      if (error !== invalidName) throw error
    }
    return ctx.db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  })
}
```

### El Patrón 3 también soporta savepoints {#pattern-3-also-supports-savepoints}

`transaction` delega en `withTransaction` de DAL. Vincula el repositorio a la transacción externa antes de anidar. Llamar a `transaction` nuevamente sobre el repositorio original abre una transacción independiente. Si una llamada anidada falla, la excepción se propaga. Captura un error recuperable dentro del callback externo solo después de que el rollback del savepoint tenga éxito.

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function register(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(async trx => {
    const current = users.withTransaction(trx)
    const user = await current.create({ email })
    // The nested repository is bound to trx, so this call creates a savepoint.
    return current.transaction(async inner =>
      inner.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
    )
  })
}
```

### Validación de savepoints {#savepoint-validation}

- Los nombres de savepoint se generan como `kysera_sp_<N>`, donde `N` proviene de un contador monotónico global del proceso en `@kysera/dal` — único en todos los niveles de anidamiento por construcción
- `@kysera/dal` valida que el contador sea un entero positivo antes de construir el nombre del savepoint y lanza un error descriptivo en caso contrario
- Los errores de rollback se registran con contexto completo para depuración

### Sintaxis de savepoints específica por dialecto {#dialect-specific-savepoint-syntax}

Solo MSSQL usa una sintaxis diferente: PostgreSQL, MySQL y SQLite reciben sentencias idénticas:

**PostgreSQL / MySQL / SQLite:**
```sql
SAVEPOINT kysera_sp_1;
RELEASE SAVEPOINT kysera_sp_1;
ROLLBACK TO SAVEPOINT kysera_sp_1;
```

**MSSQL (SQL Server):**
```sql
SAVE TRANSACTION kysera_sp_1;
-- No explicit RELEASE in MSSQL (released automatically on commit)
ROLLBACK TRANSACTION kysera_sp_1;
```

Kysera gestiona estas diferencias automáticamente según el dialecto.

## Comportamiento de los plugins en transacciones {#plugin-behavior-in-transactions}

### Con `withTransaction` o `transaction()` del ORM {#with-withtransaction-or-orm-transaction}

```typescript
const executor = await createExecutor(db, [softDeletePlugin()])

await withTransaction(executor, async (ctx) => {
  // Plugins automatically applied
  const users = await ctx.db
    .selectFrom('users')
    .selectAll()
    .execute()
  // WHERE deleted_at IS NULL automatically added
})
```

### Con `transaction()` de Base Repository {#with-base-repository-transaction}

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function activeUsers(db: Kysely<Database>) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return users.transaction(trx =>
    trx.selectFrom('users').selectAll().execute()
  )
}
```

## Vía de escape en transacciones {#transaction-escape-hatch}

A veces necesitas omitir la interceptación de plugins dentro de una transacción:

```typescript standalone
import { createExecutor, getRawDb } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function countUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  return executor.transaction().execute(async trx => {
    const active = await trx.selectFrom('users').select('id').execute()
    // Only for authorized maintenance. Keep the raw read in this transaction.
    const all = await getRawDb<Database>(trx).selectFrom('users').select('id').execute()
    return { active: active.length, total: all.length }
  })
}
```

**Cuándo usar `getRawDb()`:**
- Operaciones administrativas que necesitan ver todos los datos (incluidos los eliminados lógicamente)
- Depuración y scripts de migración de datos
- Consultas de auditoría que requieren visibilidad completa de los datos

## Mejores prácticas con transacciones {#transaction-best-practices}

### 1. Mantén las transacciones cortas {#1-keep-transactions-short}

Minimiza la duración de la transacción para evitar contención de bloqueos:

```typescript standalone
import type { Kysely, Generated } from 'kysely'
import { z } from 'zod'

interface Database {
  users: { id: Generated<number>; email: string }
  profiles: { user_id: number; name: string }
}

async function register(
  db: Kysely<Database>,
  input: unknown,
  fetchProfile: (socialId: string) => Promise<unknown>,
  notify: (email: string) => Promise<void>
) {
  const { email, socialId } = z.object({ email: z.email(), socialId: z.string() }).parse(input)
  const { name } = z.object({ name: z.string() }).parse(await fetchProfile(socialId))

  const user = await db.transaction().execute(async trx => {
    // PostgreSQL: return the inserted row, not the array of insert results.
    const row = await trx.insertInto('users').values({ email })
      .returning(['id', 'email']).executeTakeFirstOrThrow()
    await trx.insertInto('profiles').values({ user_id: row.id, name }).execute()
    return row
  })

  // A notification failure here cannot roll back the committed user.
  // For reliable delivery, enqueue an outbox row in the transaction instead.
  await notify(user.email)
  return user
}
```

### 2. No mezcles executors {#2-dont-mix-executors}

<!-- doc-snippet: skip -->
```typescript
// Bad: Mixing executors breaks atomicity
await db.transaction().execute(async (trx) => {
  const trxRepos = createRepos(trx)
  const dbRepos = createRepos(db)  // Wrong!

  await trxRepos.users.create({ ... })   // In transaction
  await dbRepos.audit.log('created')     // Outside transaction!
})

// Good: Consistent executor usage
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)  // All use transaction
  await repos.users.create({ ... })
  await repos.audit.log('created')  // Both in same transaction
})
```

### 3. Maneja los rollbacks explícitamente {#3-handle-rollbacks-explicitly}

```typescript standalone
import type { Kysely } from 'kysely'

interface Database {
  users: { email: string; name: string }
  audit: { event: string }
}

class BusinessError extends Error {}

async function register(db: Kysely<Database>, name: string, email: string) {
  try {
    await db.transaction().execute(async trx => {
      await trx.insertInto('users').values({ name, email }).execute()
      if (!name.trim()) throw new BusinessError('A name is required')
      await trx.insertInto('audit').values({ event: 'user_created' }).execute()
    })
    return true
  } catch (error) {
    if (error instanceof BusinessError) return false
    throw error
  }
}
```

### 4. Usa los niveles de aislamiento adecuadamente {#4-use-isolation-levels-appropriately}

<!-- doc-snippet: skip -->
```typescript
// Default (read committed) - most cases
await withTransaction(executor, async (ctx) => { ... })

// Serializable - critical financial operations
await withTransaction(executor, async (ctx) => {
  await transferMoney(ctx, fromAccount, toAccount, amount)
}, { isolationLevel: 'serializable' })
```

### 5. Maneja los errores anidados explícitamente {#5-handle-nested-errors-explicitly}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData)

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await riskyOperation(nestedCtx)
    })
  } catch (error) {
    // Nested failed, but parent can continue
    await logError(ctx, error)
  }

  return user
})
```

### 6. Evita mezclar patrones {#6-avoid-mixing-patterns}

Elige un patrón por ámbito de transacción:

```typescript standalone
import { createSimpleRepository, createORM } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely, Generated } from 'kysely'

interface Database {
  users: { id: Generated<number>; email: string; deleted_at: Date | null }
}

async function createAndRead(db: Kysely<Database>, email: string) {
  const orm = await createORM<Database>(db, [softDeletePlugin()])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  // Starting a separate orm.transaction inside this callback would lose the binding.
  return users.transaction(async trx => {
    const user = await users.withTransaction(trx).create({ email })
    return trx.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow()
  })
}
```

## Gestión del contexto de transacción {#transaction-context-management}

Al usar los patrones DAL u ORM, el contexto de transacción (`DbContext`) transporta el executor de base de datos y el estado de la transacción:

```typescript
interface DbContext<DB> {
  readonly [DB_CONTEXT_SYMBOL]: true  // marker for reliable detection
  readonly db: Kysely<DB> | Transaction<DB> | KyseraExecutor<DB> | KyseraTransaction<DB>
  readonly isTransaction: boolean
  readonly schema?: string            // PostgreSQL schema context
}
```

Esto te permite:
- Pasar el estado de la transacción a través de consultas funcionales de DAL
- Mantener la interceptación de plugins entre llamadas anidadas

La estructura es fija y de solo lectura (`readonly`): `DbContext` no transporta metadatos personalizados. Para opciones de plugin por consulta usa `withPluginMetadata()` de `@kysera/executor`; para contexto de usuario o tenant usa el contexto RLS (`rlsContext` de `@kysera/rls`).

## Manejo de errores y rollbacks {#error-handling-and-rollbacks}

### Rollback automático {#automatic-rollback}

Todos los patrones de transacción revierten automáticamente los cambios ante errores:

```typescript
try {
  await withTransaction(executor, async (ctx) => {
    await createUser(ctx, userData)
    throw new Error('Something went wrong')
    await createProfile(ctx, profileData) // Never executed
  })
} catch (error) {
  // Transaction rolled back automatically
  console.error('Transaction failed:', error)
}
```

### Rollback parcial con savepoints {#partial-rollback-with-savepoints}

```typescript
await withTransaction(executor, async (ctx) => {
  const user = await createUser(ctx, userData) // Committed if parent succeeds

  try {
    await withTransaction(ctx.db, async (nestedCtx) => {
      await createProfile(nestedCtx, profileData)
      throw new Error('Profile creation failed')
    })
  } catch (error) {
    // Only nested transaction rolled back
    console.log('Profile creation failed, user still created')
  }

  return user // Parent transaction commits
})
```

## Consideraciones específicas por dialecto {#dialect-specific-considerations}

### PostgreSQL {#postgresql}

- Soporte completo para todos los niveles de aislamiento
- Excelente soporte para savepoints
- El aislamiento `SERIALIZABLE` usa SSI (Serializable Snapshot Isolation)
- Maneja bien una alta concurrencia

### MySQL {#mysql}

- Se requiere el motor InnoDB para transacciones
- `READ UNCOMMITTED` y `SERIALIZABLE` se comportan de manera diferente que en PostgreSQL
- Savepoints soportados en InnoDB
- El motor MyISAM NO soporta transacciones

### SQLite {#sqlite}

- Soporte limitado de niveles de aislamiento (solo `SERIALIZABLE` y `READ UNCOMMITTED`)
- Savepoints totalmente soportados
- Modelo de escritor único (lecturas concurrentes, escrituras exclusivas)
- Considera el modo WAL para mejor concurrencia

### MSSQL (SQL Server) {#mssql-sql-server}

- Soporte completo de transacciones con todos los niveles de aislamiento
- Usa `SAVE TRANSACTION` en lugar de `SAVEPOINT`
- Soporta aislamiento por instantáneas (similar al MVCC de PostgreSQL)
- Excelente soporte para transacciones anidadas complejas

## Pruebas con transacciones {#testing-with-transactions}

Usa el rollback de transacciones para pruebas rápidas y aisladas:

```typescript
import { testInTransaction } from '@kysera/testing'

describe('User Repository', () => {
  it('should create user', async () => {
    await testInTransaction(db, async trx => {
      const repos = createRepos(trx)

      const user = await repos.users.create({
        email: 'test@example.com',
        name: 'Test User'
      })

      expect(user.id).toBeDefined()
      expect(user.email).toBe('test@example.com')

      // Transaction auto-rolls back - no cleanup needed!
    })
  })
})
```

## Cuándo usar cada patrón {#when-to-use-each-pattern}

### Usa DAL `withTransaction` si: {#use-dal-withtransaction-if}

✅ Trabajas principalmente con consultas funcionales
✅ Necesitas control de transacciones anidadas
✅ Se requiere máxima flexibilidad
✅ Construyes flujos de transacciones personalizados

### Usa ORM `transaction()` si: {#use-orm-transaction-if}

✅ Usas el patrón Repository de forma extensiva
✅ Coordinas múltiples repositorios
✅ Quieres una API limpia y de alto nivel
✅ Necesitas plugins con repositorios

### Usa Base Repository `transaction()` si: {#use-base-repository-transaction-if}

✅ Un solo repositorio, operación simple
✅ Quieres propagación automática de plugins (delega en DAL internamente)
✅ Quieres soporte para savepoints (mediante delegación a DAL)
✅ Trabajo aislado y autocontenido

## Guía de migración {#migration-guide}

### Del patrón Base Repository al patrón DAL {#from-base-repository-pattern-to-dal-pattern}

<!-- doc-snippet: skip -->
```typescript
// BEFORE (base-repository.ts)
async transaction<R>(fn: (trx: Transaction<DB>) => Promise<R>): Promise<R> {
  return db.transaction().execute(fn)
}

// AFTER (recommended)
import { withTransaction } from '@kysera/dal'

async transaction<R>(fn: (ctx: DbContext<DB>) => Promise<R>): Promise<R> {
  return withTransaction(this.executor, fn)
}
```

Este cambio añade:
- ✅ Soporte para savepoints en llamadas anidadas
- ✅ Propagación de plugins
- ✅ Consistencia con los patrones DAL/ORM

### Consideraciones sobre cambios incompatibles {#breaking-change-considerations}

El cambio de firma de `Transaction<DB>` a `DbContext<DB>` es mínimo:

```typescript
// OLD signature
(trx: Transaction<DB>) => {
  return trx.selectFrom('users').selectAll().execute()
}

// NEW signature (backward compatible)
(ctx: DbContext<DB>) => {
  return ctx.db.selectFrom('users').selectAll().execute()
}
```

Añade el prefijo `ctx.db.` a las referencias de la transacción: ¡eso es todo!

## Recursos adicionales {#additional-resources}

Para ver ejemplos de implementación detallados, consulta:
- DAL: `packages/dal/test/transaction.test.ts`
- Repository: `packages/repository/test/orm.test.ts`
- Anidadas: `packages/testing/test/transaction.test.ts`

Para incidencias o debates, visita el [repositorio de GitHub de Kysera](https://github.com/kysera-dev/kysera).
