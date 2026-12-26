---
title: "@kysera/testing"
description: "Referencia de la API de utilidades de pruebas"
slug: "/es/docs/api/testing"
locale: "es"
canonicalId: "api/testing"
canonicalSha256: "3fe8881f2bda148c"
---

# @kysera/testing {#kysera-testing}

Utilidades de pruebas para Kysera: aislamiento de transacciones, factorías, carga de datos iniciales y ayudantes de prueba.

## Instalación {#installation}

Instálalo como dependencia de desarrollo:

```bash
npm install --save-dev @kysera/testing
```

## Descripción general {#overview}

**Dependencias:** @kysera/core
**Dependencias entre pares:** kysely >=0.29.0; opcionales: @kysera/executor, better-sqlite3

:::info{title="Tipo de paquete"}
Este es un **paquete de utilidades** para pruebas. No forma parte del patrón Repository/DAL: proporciona ayudantes de pruebas que funcionan directamente con instancias de Kysely.
:::

## Características principales {#key-features}

- **Pruebas con reversión de transacciones** - Reversión automática para pruebas rápidas y aisladas
- **Estrategias de limpieza de base de datos** - Múltiples estrategias para limpiar bases de datos de prueba
- **Factorías de datos de prueba** - Genera datos de prueba con valores predeterminados razonables
- **Carga de datos en base de datos** - Cargadores componibles para datos de prueba consistentes
- **Ayudantes de prueba** - Utilidades para aserciones, esperas y capturas de estado

## Inicio rápido {#quick-start}

```typescript
import { testInTransaction, createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

it('creates user', async () => {
  await testInTransaction(db, async trx => {
    const userData = createUser({ name: 'Alice' })
    const user = await trx.insertInto('users').values(userData).returningAll().executeTakeFirst()
    expect(user?.name).toBe('Alice')
  })
  // Database automatically rolled back - no cleanup needed!
})
```

## Pruebas con transacciones {#transaction-testing}

### testInTransaction() {#testintransaction}

Realiza pruebas dentro de una transacción que se revierte automáticamente. **El enfoque de prueba más rápido.**

```typescript
import { testInTransaction } from '@kysera/testing'

it('creates and queries user', async () => {
  await testInTransaction(db, async trx => {
    await trx.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()
    const user = await trx
      .selectFrom('users')
      .where('email', '=', 'test@example.com')
      .selectAll()
      .executeTakeFirst()
    expect(user?.name).toBe('Test')
  })
  // Automatically rolled back
})
```

### testWithSavepoints() {#testwithsavepoints}

Realiza pruebas con puntos de guardado para probar transacciones anidadas.

```typescript
import { testWithSavepoints } from '@kysera/testing'

it('handles nested operations', async () => {
  await testWithSavepoints(db, async trx => {
    await createUserWithProfile(trx, userData)
    // Verify results...
  })
})
```

Un tercer argumento opcional `logger` (por defecto `silentLogger`) recibe
advertencias cuando ocurre un error inesperado al revertir al punto de guardado.

### testWithIsolation() {#testwithisolation}

Realiza pruebas con un nivel específico de aislamiento de transacciones.

```typescript
import { testWithIsolation } from '@kysera/testing'

it('handles serializable isolation', async () => {
  await testWithIsolation(db, 'serializable', async trx => {
    // Test behavior under serializable isolation
  })
})
```

**Niveles de aislamiento:** `'read uncommitted'`, `'read committed'`, `'repeatable read'`, `'serializable'`

Utiliza internamente el método `setIsolationLevel()` adaptado al dialecto de kysely; se emiten
las sentencias correctas según cada base de datos (MySQL establece el nivel *antes* de iniciar
la transacción; un `SET TRANSACTION` sin procesar dentro de una transacción activa de MySQL
fallaría). El controlador de SQLite ignora los ajustes de aislamiento (escritor único).

## Limpieza de la base de datos {#database-cleanup}

### cleanDatabase() {#cleandatabase}

Limpia la base de datos usando la estrategia especificada.

```typescript
import { cleanDatabase } from '@kysera/testing'

// Truncate - fast bulk cleanup
afterEach(async () => {
  await cleanDatabase(db, 'truncate', ['users', 'orders', 'order_items'])
})

// Delete - requires FK-safe order (children first)
afterEach(async () => {
  await cleanDatabase(db, 'delete', ['order_items', 'orders', 'users'])
})

// Options form - pass the dialect explicitly (recommended)
afterEach(async () => {
  await cleanDatabase(db, 'truncate', {
    dialect: 'postgres',
    tables: ['users', 'orders', 'order_items']
  })
})
```

El tercer argumento es la lista de tablas o un objeto `CleanupOptions`
(`{ tables, dialect?, logger? }`). Cuando se omite `dialect`, `cleanDatabase`
intenta detectarlo a partir de la instancia de Kysely; se recomienda pasarlo
explícitamente. La lista `tables` es obligatoria para las estrategias `'delete'` y
`'truncate'`.

**Estrategias:**

- `'transaction'` - Sin limpieza (usar con `testInTransaction`)
- `'delete'` - DELETE FROM en cada tabla (velocidad media, requiere orden seguro para claves foráneas)
- `'truncate'` - TRUNCATE TABLE (limpieza masiva más rápida, gestiona claves foráneas automáticamente)

**Características de seguridad:**
- **Prevención de inyección SQL** - Los nombres de las tablas se validan con una expresión regular estricta de identificador (debe comenzar con una letra o guion bajo; solo letras, dígitos y guiones bajos) antes de interpolarlos en las sentencias `TRUNCATE` sin procesar
- **Entrecomillado de identificadores** - Las rutas de truncado de MySQL y MSSQL además entrecomillan el nombre validado (comillas invertidas / corchetes); la ruta de PostgreSQL lo interpola sin comillas, por lo que la seguridad recae en la validación mediante expresión regular en lugar del escape

## Factorías de datos de prueba {#test-data-factories}

### createFactory() {#createfactory}

Crea una factoría genérica de datos de prueba.

```typescript standalone
import { createFactory } from '@kysera/testing'

const createUser = createFactory({
  email: () => `user-${Date.now()}@example.com`,
  name: 'Test User',
  role: 'user'
})

const user1 = createUser() // Use defaults
const admin = createUser({ role: 'admin' }) // Override
```

### createMany() {#createmany}

Crea múltiples instancias.

```typescript
import { createMany } from '@kysera/testing'

const users = createMany(createUser, 5)
const admins = createMany(createUser, 3, i => ({
  name: `Admin ${i + 1}`,
  role: 'admin'
}))
```

### createSequenceFactory() {#createsequencefactory}

Factoría con contador secuencial integrado.

```typescript standalone
import { createSequenceFactory } from '@kysera/testing'

const createUser = createSequenceFactory(seq => ({
  id: seq,
  email: `user-${seq}@example.com`,
  name: `User ${seq}`
}))

const user1 = createUser() // { id: 1, email: 'user-1@...' }
const user2 = createUser() // { id: 2, email: 'user-2@...' }
```

## Carga de datos en base de datos {#database-seeding}

### seedDatabase() {#seeddatabase}

Carga datos de prueba en la base de datos.

```typescript
import { seedDatabase } from '@kysera/testing'

beforeAll(async () => {
  await seedDatabase(db, async trx => {
    await trx
      .insertInto('users')
      .values([
        { email: 'alice@example.com', name: 'Alice' },
        { email: 'bob@example.com', name: 'Bob' }
      ])
      .execute()
  })
})
```

### composeSeeders() {#composeseeders}

Combina múltiples funciones de carga de datos.

```typescript standalone
import type { Kysely } from 'kysely'
import { composeSeeders, seedDatabase, type SeedFunction } from '@kysera/testing'

interface Database {
  users: { id: number; name: string }
  posts: { id: number; user_id: number; title: string }
}

const seedUsers: SeedFunction<Database> = async trx => {
  await trx.insertInto('users').values({ id: 1, name: 'Alice' }).execute()
}
const seedPosts: SeedFunction<Database> = async trx => {
  await trx.insertInto('posts').values({ id: 2, user_id: 1, title: 'Welcome' }).execute()
}

// Call from beforeAll with an empty test database.
function seed(db: Kysely<Database>) {
  return seedDatabase(db, composeSeeders([seedUsers, seedPosts]))
}
```

## Ayudantes de prueba {#test-helpers}

### waitFor() {#waitfor}

Espera a que una condición sea verdadera.

```typescript
import { waitFor } from '@kysera/testing'

await waitFor(async () => {
  const user = await db
    .selectFrom('users')
    .where('email', '=', 'test@example.com')
    .executeTakeFirst()
  return user !== undefined
})

// With options
await waitFor(async () => (await getProcessedCount()) >= 10, {
  timeout: 10000,
  interval: 200,
  timeoutMessage: 'Jobs did not complete'
})
```

### snapshotTable() {#snapshottable}

Captura el estado de una tabla para compararlo.

```typescript
import { snapshotTable } from '@kysera/testing'

const before = await snapshotTable(db, 'users')
await createUser(db, userData)
const after = await snapshotTable(db, 'users')
expect(after.length).toBe(before.length + 1)
```

### countRows() {#countrows}

Cuenta las filas de una tabla.

```typescript
import { countRows } from '@kysera/testing'

const count = await countRows(db, 'users')
expect(count).toBe(5)
```

### assertRowExists() {#assertrowexists}

Asevera que existe una fila.

```typescript standalone
import { assertRowExists } from '@kysera/testing'
import { z } from 'zod'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

async function checkUser(db: Kysely<Database>) {
  const row = await assertRowExists(db, 'users', { email: 'test@example.com' })
  // assertRowExists verifies presence, then validate the returned unknown row.
  return z.object({ name: z.literal('Test User') }).parse(row)
}
```

### assertRowNotExists() {#assertrownotexists}

Asevera que no existe ninguna fila.

```typescript
import { assertRowNotExists } from '@kysera/testing'

await deleteUser(db, userId)
await assertRowNotExists(db, 'users', { id: userId })
```

## Tipos de TypeScript {#typescript-types}

```typescript
type IsolationLevel = 'read uncommitted' | 'read committed' | 'repeatable read' | 'serializable'
type CleanupStrategy = 'truncate' | 'transaction' | 'delete'
type FactoryFunction<T> = (overrides?: Partial<T>) => T
type SeedFunction<DB> = (trx: Transaction<DB>) => Promise<void>

// Per-field defaults for createFactory: plain values or zero-arg functions
type FactoryDefaults<T extends Record<string, unknown>> = {
  [K in keyof T]: T[K] | (() => T[K])
}

// Re-exported from @kysera/core for convenience
type Dialect = 'postgres' | 'mysql' | 'sqlite' | 'mssql'

interface WaitForOptions {
  timeout?: number // Default: 5000
  interval?: number // Default: 100
  timeoutMessage?: string
}
```

## Mejores prácticas {#best-practices}

### 1. Usa la reversión de transacciones para mayor velocidad {#1-use-transaction-rollback-for-speed}

```typescript
// Fast - automatic rollback
await testInTransaction(db, async trx => {
  /* test */
})

// Slower - manual cleanup
await createUser(db, userData)
await cleanDatabase(db, 'truncate', ['users'])
```

### 2. Define las factorías una sola vez {#2-define-factories-once}

```typescript example standalone
import { createFactory } from '@kysera/testing'

// factories.ts
let sequence = 0
export const createUser = createFactory({
  email: () => 'user-' + ++sequence + '@example.com',
  name: 'Test User'
})
```

### 3. Compón los cargadores de datos {#3-compose-seeders}

<!-- doc-snippet: skip -->
```typescript example
// seeders.ts
export const seedUsers: SeedFunction<DB> = async (trx) => { ... };
export const seedPosts: SeedFunction<DB> = async (trx) => { ... };
export const seedAll = composeSeeders([seedUsers, seedPosts]);
```

### 4. Elige la estrategia de limpieza adecuada {#4-choose-right-cleanup-strategy}

- **Transaction**: La más rápida (usar con `testInTransaction`)
- **Truncate**: Limpieza masiva rápida, gestiona claves foráneas automáticamente
- **Delete**: Velocidad media, requiere orden seguro para claves foráneas

## Pruebas de plugins {#plugin-testing}

Utilidades para probar plugins de Kysera de forma aislada y en escenarios de integración.

### createMockPlugin() {#createmockplugin}

Crea un plugin simulado para probar interacciones entre plugins y el orden de ejecución.

```typescript
import { createMockPlugin } from '@kysera/testing'

const mockPlugin = createMockPlugin('test-plugin', {
  onIntercept: (qb, ctx) => {
    console.log(`Intercepted ${ctx.operation} on ${ctx.table}`)
    return qb // Return unmodified
  },
  priority: 100
})

const executor = await createExecutor(db, [mockPlugin, softDeletePlugin()])

// Run some queries
await executor.selectFrom('users').selectAll().execute()

// Check recorded operations
expect(mockPlugin.operations).toHaveLength(1)
expect(mockPlugin.operations[0].operation).toBe('select')
expect(mockPlugin.operations[0].table).toBe('users')

// Reset tracking
mockPlugin.reset()
```

**Devuelve:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named MockPlugin interface to import
Plugin & {
  operations: RecordedOperation[]
  reset: () => void
}

interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}
```

### spyOnPlugin() {#spyonplugin}

Envuelve un plugin existente para registrar todas las operaciones manteniendo el comportamiento original.

```typescript
import { spyOnPlugin } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const spiedPlugin = spyOnPlugin(softDeletePlugin())

const executor = await createExecutor(db, [spiedPlugin])

await executor.deleteFrom('users').where('id', '=', 1).execute()

// Verify the plugin was called
expect(spiedPlugin.calls).toHaveLength(1)
expect(spiedPlugin.calls[0].operation).toBe('delete')

// Reset call tracking
spiedPlugin.reset()
```

**Devuelve:**

<!-- doc-snippet: skip -->
```typescript
// Anonymous intersection type — there is no named SpiedPlugin interface to import
Plugin & {
  calls: RecordedOperation[]
  reset: () => void
}
```

### assertPluginBehavior() {#assertpluginbehavior}

Asevera que un plugin se comporta como se espera para una operación dada.

```typescript
import { assertPluginBehavior } from '@kysera/testing'
import type { QueryBuilderContext } from '@kysera/executor'

const plugin = softDeletePlugin({ deletedAtColumn: 'deleted_at' })

const result = assertPluginBehavior(
  plugin,
  { where: () => mockQb }, // Mock query builder
  { operation: 'select', table: 'users', metadata: {} } as QueryBuilderContext,
  { shouldModifyQuery: true }
)

expect(result.intercepted).toBe(true)
expect(result.modified).toBe(true)
expect(result.error).toBeUndefined()
```

**Devuelve:**

```typescript
interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}
```

### createInMemoryDatabase() {#createinmemorydatabase}

Crea una base de datos SQLite en memoria para pruebas rápidas y aisladas de plugins.

```typescript
import { createInMemoryDatabase } from '@kysera/testing'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    name TEXT,
    deleted_at TEXT
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    user_id INTEGER
  )
`)

const executor = await createExecutor(db, [softDeletePlugin()])

// Run tests against in-memory database
await executor.insertInto('users').values({ email: 'test@example.com', name: 'Test' }).execute()

// Clean up
await db.destroy()
```

:::note{title="Dependencia"}
Requiere `better-sqlite3` como dependencia de desarrollo:
```bash
pnpm add -D better-sqlite3
```
:::

### createPluginTestHarness() {#createplugintestharness}

Crea un entorno de pruebas estructurado para pruebas de integración de plugins con fases de configuración, ejecución, verificación y desmontaje.

```typescript standalone
import { createPluginTestHarness } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'
import { timestampsPlugin } from '@kysera/timestamps'
import { createORM, createSimpleRepository } from '@kysera/repository'
import type { Generated } from 'kysely'
import assert from 'node:assert/strict'

interface Database {
  posts: {
    id: Generated<number>
    title: string
    deleted_at: string | null
    created_at: string | null
    updated_at: string | null
  }
}

const harness = createPluginTestHarness<Database>({
  plugins: [softDeletePlugin(), timestampsPlugin({ setUpdatedAtOnInsert: true })],
  schema: `CREATE TABLE posts (
    id INTEGER PRIMARY KEY, title TEXT, deleted_at TEXT, created_at TEXT, updated_at TEXT
  )`,
  seedData: async executor => {
    await executor.insertInto('posts').values({ title: 'Seed Post' }).execute()
  }
})

try {
  await harness.setup()
  const post = await harness.execute(async executor => {
    // Timestamps are added by repository extensions, not by raw insertInto().
    const orm = await createORM<Database>(executor, [])
    const posts = orm.createRepository(db => createSimpleRepository(db, 'posts', row => row))
    return posts.create({ title: 'Test Post' })
  })
  harness.verify(post, row => {
    assert.equal(row.title, 'Test Post')
    assert.ok(row.created_at)
    assert.ok(row.updated_at)
  })
} finally {
  await harness.teardown()
}
```

**Métodos del entorno de pruebas:**

| Método | Descripción |
|--------|-------------|
| `setup()` | Crea la base de datos, aplica el esquema y ejecuta `seedData` |
| `execute(fn)` | Ejecuta la función de prueba con el ejecutor |
| `verify(result, assertions)` | Ejecuta aserciones sobre el resultado |
| `getDb()` | Devuelve la instancia sin procesar de Kysely |
| `teardown()` | Destruye la base de datos y limpia los recursos |

### createTestExecutor() {#createtestexecutor}

Alternativa de un solo uso al entorno de pruebas: envuelve una base de datos de prueba existente (por ejemplo, de `createInMemoryDatabase`) en un ejecutor compatible con plugins. Con `debug: true`, se añade un plugin registrador de baja prioridad que captura cada operación interceptada en el arreglo `operations` devuelto.

```typescript
import { createInMemoryDatabase, createTestExecutor } from '@kysera/testing'
import { softDeletePlugin } from '@kysera/soft-delete'

const db = await createInMemoryDatabase<MyDB>(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, deleted_at TEXT)
`)

const { executor, operations, cleanup } = await createTestExecutor({
  db,
  plugins: [softDeletePlugin()],
  debug: true
})

// Queries through `executor` are intercepted by the plugins;
// queries through `db` bypass them
const users = await executor.selectFrom('users').selectAll().execute()
expect(operations[0]?.operation).toBe('select')

await cleanup() // destroys the underlying database
```

<!-- doc-snippet: skip -->
```typescript
function createTestExecutor<DB>(
  options: CreateTestExecutorOptions<DB>
): Promise<TestExecutorResult<DB>>
```

Requiere la dependencia entre pares opcional `@kysera/executor` (el ejecutor se crea internamente mediante `createExecutor`).

### Tipos para pruebas de plugins {#plugin-testing-types}

```typescript
interface RecordedOperation {
  operation: 'select' | 'insert' | 'update' | 'delete' | 'replace' | 'merge'
  table: string
  timestamp: Date
  metadata: Record<string, unknown>
}

interface PluginTestResult {
  intercepted: boolean
  modified: boolean
  error?: Error
}

interface PluginAssertionOptions {
  expectedOperation?: QueryBuilderContext['operation']
  expectedTable?: string
  shouldModifyQuery?: boolean
}

// Mock executor context for unit-testing plugin hooks without a database
interface MockOperationContext {
  operation: QueryBuilderContext['operation']
  table: string
  executor: Kysely<unknown> | Transaction<unknown>
}

// Options for createTestExecutor()
interface CreateTestExecutorOptions<DB> {
  db: Kysely<DB> // database to wrap (e.g. from createInMemoryDatabase)
  plugins: Plugin[] // plugins to apply to the executor
  debug?: boolean // record intercepted operations on the result's `operations`
}

// Result of createTestExecutor()
interface TestExecutorResult<DB> {
  executor: KyseraExecutor<DB> // plugin-aware executor
  db: Kysely<DB> // the underlying database (bypasses plugins)
  operations: RecordedOperation[] // empty unless debug: true
  cleanup: () => Promise<void> // destroys the underlying database
}
```
