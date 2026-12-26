---
title: "Solución de problemas y preguntas frecuentes"
description: "Problemas comunes, soluciones y preguntas frecuentes para Kysera"
slug: "/es/docs/guides/troubleshooting"
locale: "es"
canonicalId: "guides/troubleshooting"
canonicalSha256: "47cb88011d50fe95"
---

# Solución de problemas y preguntas frecuentes {#troubleshooting-faq}

Esta guía cubre los problemas más comunes que puedes encontrar al usar Kysera y ofrece soluciones y alternativas.

## Solución de problemas {#troubleshooting}

### Errores comunes {#common-errors}

#### "OFFSET/FETCH NEXT is not supported without ORDER BY" (MSSQL) {#offsetfetch-next-is-not-supported-without-order-by-mssql}

**Causa:** Microsoft SQL Server requiere una cláusula `ORDER BY` cuando se utiliza paginación basada en offset.

**Solución:** Incluye siempre `.orderBy()` antes de llamar a los métodos de paginación:

<!-- doc-snippet: skip -->
```typescript
// ❌ This will fail on MSSQL
const result = await db
  .selectFrom('users')
  .selectAll()
  .limit(10)
  .offset(20)
  .execute()

// ✅ This works
const result = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .limit(10)
  .offset(20)
  .execute()
```

Al usar los helpers de paginación:

```typescript
import { paginate } from '@kysera/core'

// Always provide orderBy
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('created_at', 'desc'),
  { page: 1, limit: 20 }
)
```

---

#### Errores "Invalid pagination cursor" {#invalid-pagination-cursor-errors}

**Causa:** El cursor proviene de una consulta diferente o ha sido corrompido o manipulado.

**Solución:** Asegúrate de que el cursor coincida con las columnas especificadas en `orderBy`:

```typescript
// paginateCursor applies the ordering itself from `orderBy`
const firstPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, orderBy: [{ column: 'created_at', direction: 'desc' }] }
)

// Use the cursor from the response
const nextPage = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  {
    limit: 20,
    orderBy: [{ column: 'created_at', direction: 'desc' }],
    cursor: firstPage.pagination.nextCursor // Must be from the same query
  }
)
```

**Importante:** Los cursores son específicos de cada consulta y no se pueden reutilizar entre consultas o distintos órdenes de columnas.

---

#### "Cannot find module '@kysera/executor'" {#cannot-find-module-kyseraexecutor}

**Causa:** Falta una dependencia. El paquete executor es necesario para la funcionalidad de plugins.

**Solución:** Instala el paquete executor:

```bash
pnpm add @kysera/executor
```

Asegúrate de que todos los paquetes estén actualizados:

```bash
pnpm update @kysera/core @kysera/executor @kysera/repository @kysera/dal
```

---

#### El plugin no intercepta las consultas {#plugin-not-intercepting-queries}

**Causa:** Estás usando la instancia directa de Kysely en lugar del executor.

**Solución:** Crea y utiliza un executor con tus plugins:

```typescript standalone
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; deleted_at: Date | null }
}

async function compareUsers(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin()])
  const active = await executor.selectFrom('users').selectAll().execute() // filtered

  // Trusted maintenance only. The raw handle bypasses every plugin, including RLS.
  const all = await db.selectFrom('users').selectAll().execute()
  return { active, all }
}
```

Para el patrón Repository:

```typescript
import { createORM } from '@kysera/repository'

// ORM creates executor internally
const orm = await createORM(db, [softDeletePlugin()])
```

Para el patrón DAL:

```typescript
import { createContext } from '@kysera/dal'

const executor = await createExecutor(db, [softDeletePlugin()])
const ctx = createContext(executor) // Pass executor, not db
```

---

#### Errores de tipos con código específico del dialecto {#type-errors-with-dialect-specific-code}

**Causa:** El manejo de valores booleanos y tipos de datos difiere entre bases de datos.

**Solución:** Utiliza valores o utilidades específicos del dialecto:

```typescript standalone
import type { Kysely } from 'kysely'

interface SqliteDB { users: { id: number; is_active: 0 | 1 } }
interface PostgresDB { users: { id: number; is_active: boolean } }

function activeQueries(sqlite: Kysely<SqliteDB>, postgres: Kysely<PostgresDB>) {
  return {
    sqlite: sqlite.selectFrom('users').selectAll().where('is_active', '=', 1),
    postgres: postgres.selectFrom('users').selectAll().where('is_active', '=', true)
  }
}
```

---

#### Tiempo de espera de conexión agotado con MSSQL {#connection-timeout-with-mssql}

**Causa:** La base de datos no existe, la cadena de conexión es incorrecta o hay problemas de red.

**Solución:** Verifica tu configuración de Tedious y que la base de datos exista:

```typescript
import { Kysely, MssqlDialect } from 'kysely'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

const db = new Kysely<Database>({
  dialect: new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max: 10,
      },
    },
    tedious: {
      ...Tedious,
      connectionFactory: () => new Tedious.Connection({
        server: 'localhost',
        authentication: {
          type: 'default',
          options: {
            userName: process.env.DB_USER,
            password: process.env.DB_PASSWORD
          }
        },
        options: {
          port: 1433,
          database: 'kysera_test', // Ensure this database exists
          requestTimeout: 30000, // Increase timeout
          connectTimeout: 30000
        }
      })
    }
  })
})
```

Crea la base de datos si no existe:

```sql
CREATE DATABASE kysera_test;
```

---

### Problemas de rendimiento {#performance-issues}

#### Paginación basada en offset lenta en conjuntos de datos grandes {#slow-offset-pagination-on-large-datasets}

**Problema:** La paginación basada en offset se vuelve más lenta a medida que aumenta el offset porque la base de datos debe escanear y omitir filas.

**Solución:** Usa paginación basada en cursor para conjuntos de datos grandes:

<!-- doc-snippet: skip -->
```typescript
import { paginateCursor } from '@kysera/core'

// ❌ Slow on large offsets
const result = await paginate(
  db.selectFrom('posts').selectAll().orderBy('id', 'asc'),
  { page: 1000, limit: 20 } // offset = 19,980
)

// ✅ Fast and consistent performance
const result = await paginateCursor(
  db.selectFrom('posts').selectAll(),
  { limit: 20, cursor: lastCursor, orderBy: [{ column: 'id', direction: 'asc' }] }
)
```

**Referencia de rendimiento:** La paginación por cursor mantiene un tiempo de consulta de ~1-2 ms independientemente de la posición, mientras que la paginación por offset puede degradarse a más de 100 ms con offsets grandes.

---

#### Problemas de memoria con conjuntos de resultados grandes {#memory-issues-with-large-result-sets}

**Problema:** Cargar miles de filas en memoria provoca errores por falta de memoria.

**Solución:** Usa el streaming nativo de Kysely o limita el tamaño de página:

```typescript
// ❌ Loads all rows into memory
const allUsers = await db.selectFrom('users').selectAll().execute()

// ✅ Use Kysely's native stream() method
const stream = db.selectFrom('users').selectAll().stream()

for await (const user of stream) {
  await processUser(user)
}

// ✅ Or paginate with reasonable limits
import { paginate } from '@kysera/core'

const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 100 } // Process in batches
)
```

**Nota:** Kysera no proporciona una utilidad `executeStream` independiente. Usa directamente el método `.stream()` integrado de Kysely para hacer streaming de conjuntos de datos grandes.

---

#### Consultas lentas con plugins {#slow-queries-with-plugins}

**Problema:** Múltiples plugins encadenados ralentizan las consultas.

**Solución:** El orden de ejecución de los plugins es fijo según `priority` (los de mayor prioridad se ejecutan primero: RLS 1000 → soft-delete 500 → timestamps 100 → audit 50); el orden del array que pases no importa. Optimiza mediante:

1. El uso de índices de base de datos en columnas filtradas por plugins
2. La creación de perfiles con `withDebug` de `@kysera/debug`

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { withDebug } from '@kysera/debug'

// Array order is irrelevant — execution order comes from plugin priority
const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

// withDebug wraps a Kysely instance for profiling (it is not an executor plugin)
const debugDb = withDebug(db, { logQuery: true, slowQueryThreshold: 100 })

// Ensure indexes exist on filtered columns
// CREATE INDEX idx_users_tenant_id ON users(tenant_id);
// CREATE INDEX idx_users_deleted_at ON users(deleted_at);
```

---

## Preguntas frecuentes {#faq}

### Preguntas generales {#general-questions}

#### P: ¿Puedo usar Kysera sin el executor? {#q-can-i-use-kysera-without-the-executor}

**R:** Sí, pero los plugins no interceptarán las consultas. Las utilidades principales (paginación, análisis de errores, logging) funcionan con Kysely directamente:

```typescript
import { paginate, parseDatabaseError } from '@kysera/core'

// Works without executor
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 20 }
)

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  const dbError = parseDatabaseError(error, 'postgres')
  // Handle error
}
```

Para la funcionalidad completa de plugins (soft-delete, RLS, auditoría, etc.), usa `createExecutor()`.

---

#### P: ¿Qué bases de datos son compatibles? {#q-which-databases-are-supported}

**R:** Kysera es compatible con todas las bases de datos que soporta Kysely:

| Base de datos      | Probado | Notas                                   |
| ------------------ | ------- | --------------------------------------- |
| PostgreSQL         | ✅     | Objetivo principal de desarrollo        |
| MySQL              | ✅     | Soporte completo                        |
| SQLite             | ✅     | Los valores booleanos usan 1/0          |
| MSSQL (SQL Server) | ✅     | Requiere ORDER BY para OFFSET           |
| PlanetScale        | ⚠️     | Compatible con MySQL                    |
| CockroachDB        | ⚠️     | Compatible con PostgreSQL               |
| Oracle             | ❓     | Sin probar, debería funcionar con Kysely |

---

#### P: ¿Cómo manejo los distintos tipos booleanos entre bases de datos? {#q-how-do-i-handle-different-boolean-types-across-databases}

**R:** Usa valores específicos del dialecto o crea utilidades de abstracción:

```typescript standalone
import { detectDialect } from '@kysera/core'
import type { Kysely } from 'kysely'

interface Database { users: { id: number; is_active: boolean | 0 | 1 } }

function activeUsers(db: Kysely<Database>) {
  const dialect = detectDialect(db)
  const active = dialect === 'sqlite' ? 1 : true
  return db.selectFrom('users').selectAll().where('is_active', '=', active)
}
```

---

#### P: ¿Puedo usar varios plugins juntos? {#q-can-i-use-multiple-plugins-together}

**R:** Sí, pasa un array a `createExecutor()`:

```typescript
import { createExecutor } from '@kysera/executor'
import { softDeletePlugin } from '@kysera/soft-delete'
import { rlsPlugin } from '@kysera/rls'
import { auditPlugin } from '@kysera/audit'
import { timestampsPlugin } from '@kysera/timestamps'

const executor = await createExecutor(db, [
  timestampsPlugin(),              // Repository-only (extendRepository)
  softDeletePlugin(),               // Query interceptor: filters soft-deleted rows
  rlsPlugin({ schema: rlsSchema }), // Query interceptor: row-level security
  auditPlugin({ auditTable: 'audit_log' }) // Repository-only (extendRepository)
])

// Query-interceptor plugins (soft-delete, RLS) apply to executor/DAL queries
const user = await executor
  .selectFrom('users')
  .selectAll()
  .where('id', '=', 1)
  .executeTakeFirst()
```

Ten en cuenta que `timestampsPlugin` y `auditPlugin` funcionan únicamente a través de `extendRepository`; no hacen nada en consultas directas del executor o del DAL. Para obtener marcas de tiempo automáticas y registro de auditoría, usa `createORM()` y repositorios creados con `orm.createRepository()`.

El orden del array no importa: el orden de ejecución se resuelve a partir de la propiedad `priority` de cada plugin (RLS 1000 → soft-delete 500 → timestamps 100 → audit 50).

---

#### P: ¿Cómo ejecuto pruebas contra múltiples bases de datos? {#q-how-do-i-run-tests-against-multiple-databases}

Ejecuta estos comandos en la raíz de tu copia local de Kysera con un motor
Docker y Compose locales. La vista previa enumera los pasos sin contactar con Docker.

```bash
pnpm test:docker --dry-run
pnpm test:docker --mssql
```

El script `test:docker` invoca `xec test-docker`. Inicia un proyecto desechable de
PostgreSQL y MySQL, espera a que esté listo, ejecuta la suite
serializada y realiza la limpieza. La opción `--mssql` añade SQL Server experimental.
Consulta [Configuración de Docker](/es/docs/guides/multi-database#docker-setup) para más detalles.

Para servicios de prueba dedicados existentes, configura primero sus hosts y puertos.
Usa `TEST_POSTGRES=true TEST_MYSQL=false TEST_MSSQL=false pnpm test:multi-db`
para seleccionar PostgreSQL y deshabilitar el descubrimiento de los otros servicios de red.
Una variable sin configurar puede activar un sondeo de puertos local.

En una suite de aplicación independiente, usa flags explícitos de habilitación para cada
servicio.

```typescript
import { describe, it, beforeAll } from 'vitest'

const shouldTestPostgres = process.env.TEST_POSTGRES === 'true'
const shouldTestMysql = process.env.TEST_MYSQL === 'true'

describe.skipIf(!shouldTestPostgres)('PostgreSQL tests', () => {
  it('should work with PostgreSQL', async () => {
    // Test code
  })
})

describe.skipIf(!shouldTestMysql)('MySQL tests', () => {
  it('should work with MySQL', async () => {
    // Test code
  })
})
```

---

#### P: ¿Cuál es el tamaño máximo de página? {#q-whats-the-maximum-page-size}

**R:** El máximo es de **10,000 elementos por página**. Los límites superiores se recortan internamente; el tope es privado del módulo, por lo que no se puede importar ni configurar:

```typescript
import { paginate } from '@kysera/core'

// Maximum is 10,000
const result = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'),
  { page: 1, limit: 15000 } // Clamped to 10,000
)

console.log(result.pagination.limit) // 10000
```

**¿Por qué este límite?**

- Previene problemas accidentales de memoria
- Protege la base de datos frente a consultas costosas
- Fomenta la paginación por cursor para conjuntos de datos grandes

**Para anularlo (no recomendado):**

```typescript standalone
import type { SelectQueryBuilder } from 'kysely'

// Use an explicit, reviewed limit for an export query with a stable order.
function exportPage<DB, T extends keyof DB, Row>(
  query: SelectQueryBuilder<DB, T, Row>,
  page: number,
  limit: number
) {
  const offset = (page - 1) * limit
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) ||
      limit < 1 || limit > 20000 || !Number.isSafeInteger(offset)) {
    throw new RangeError('Invalid export page')
  }
  return query.limit(limit).offset(offset).execute()
}
```

---

### Preguntas sobre Repository y DAL {#repository--dal-questions}

#### P: ¿Debería usar Repository o DAL? {#q-should-i-use-repository-or-dal}

**R:** Usa ambos juntos (patrón CQRS-lite):

```typescript
import type { Transaction } from 'kysely'

const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Repository for writes — rebind to the transaction (repositories stay
  // bound to the base executor and would otherwise run OUTSIDE it)
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  const user = await txUserRepo.create({
    name: 'Alice',
    email: 'alice@example.com'
  })

  // DAL for complex reads (flexible queries)
  const stats = await getDashboardStats(ctx, user.id)
})
```

**Usa Repository cuando:**
- Operaciones CRUD
- Se necesite validación con Zod
- Mutaciones con seguridad de tipos
- Trabajes con entidades individuales

**Usa DAL cuando:**
- Joins complejos
- Agregaciones
- Consultas personalizadas
- Operaciones de solo lectura

---

#### P: ¿Cómo comparto plugins entre Repository y DAL? {#q-how-do-i-share-plugins-between-repository-and-dal}

**R:** El executor habilita la compartición de plugins:

```typescript standalone
import type { Kysely, Transaction } from 'kysely'
import { createExecutor } from '@kysera/executor'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { createQuery, type DbContext } from '@kysera/dal'
import { softDeletePlugin } from '@kysera/soft-delete'
import { defineRLSSchema, filter, rlsContext, rlsPlugin } from '@kysera/rls'

interface Database {
  users: { id: number; tenant_id: number; deleted_at: Date | null }
  posts: { id: number; user_id: number; tenant_id: number; deleted_at: Date | null }
}

const tenant = filter('read', ctx => ({ tenant_id: ctx.auth.tenantId ?? [] }))
const schema = defineRLSSchema<Database>({
  users: { policies: [tenant] },
  posts: { policies: [tenant] }
})

const countPosts = createQuery((ctx: DbContext<Database>, id: number) =>
  ctx.db.selectFrom('posts').where('user_id', '=', id)
    .select(eb => eb.fn.count('id').as('count')).executeTakeFirstOrThrow()
)

async function dashboard(db: Kysely<Database>) {
  const executor = await createExecutor(db, [softDeletePlugin(), rlsPlugin({ schema })])
  const orm = await createORM<Database>(executor, [])
  const users = orm.createRepository(exec => createSimpleRepository(exec, 'users', row => row))
  return (userId: number, tenantId: number) => rlsContext.runAsync({
    auth: { userId, tenantId, roles: [], isSystem: false },
    timestamp: new Date()
  }, () => orm.transaction(async ctx => {
    const user = await users.withTransaction(ctx.db as Transaction<Database>).findById(userId)
    if (!user) return null
    return { user, stats: await countPosts(ctx, user.id) }
  }))
}
```

---

#### P: ¿Puedo desactivar plugins para consultas específicas? {#q-can-i-disable-plugins-for-specific-queries}

**R:** Sí: omite todos los plugins usando la instancia directa de Kysely, o desactiva el comportamiento de un solo plugin mediante metadatos por consulta:

```typescript
import { createExecutor } from '@kysera/executor'

const db = new Kysely<Database>({ dialect })
const executor = await createExecutor(db, [softDeletePlugin()])

// Plugins applied
const activeUsers = await executor
  .selectFrom('users')
  .selectAll()
  .execute() // Excludes soft-deleted

// Bypass plugins
const allUsers = await db
  .selectFrom('users')
  .selectAll()
  .execute() // Includes soft-deleted
```

Como alternativa, usa metadatos de plugin por consulta: soft-delete omite su filtro cuando se establece `includeDeleted`:

```typescript
import { withPluginMetadata } from '@kysera/executor'

// Soft-delete filter disabled for queries made through this wrapper;
// every other plugin stays active
const allUsers = await withPluginMetadata(executor, { includeDeleted: true })
  .selectFrom('users')
  .selectAll()
  .execute()
```

---

### Preguntas sobre plugins {#plugin-questions}

#### P: ¿Cómo creo plugins personalizados? {#q-how-do-i-create-custom-plugins}

**R:** Implementa la interfaz `Plugin` de `@kysera/executor`:

```typescript example
import type { Plugin, QueryBuilderContext } from '@kysera/executor'

export function customPlugin(): Plugin {
  return {
    name: 'custom-plugin',
    version: '1.0.0',
    priority: 0, // Higher runs first (RLS uses 1000, soft-delete 500)

    // Modify query builders before execution
    interceptQuery<QB>(qb: QB, context: QueryBuilderContext): QB {
      if (context.operation === 'select' && context.table === 'users') {
        // Add WHERE clauses, etc. (cast qb to the specific builder type)
      }
      return qb
    }

    // Also available:
    // extendRepository?(repo) — add methods to repositories (Repository pattern only)
    // onInit?(db) / onDestroy?() — lifecycle hooks
  }
}

// Use it
const executor = await createExecutor(db, [customPlugin()])
```

Los plugins de Kysera interceptan **constructores de consultas** (`interceptQuery`), no los AST de consulta. Un hook `transformQuery` pertenece a la propia API `KyselyPlugin` de Kysely; si necesitas transformaciones a nivel de AST, escribe un plugin de Kysely y adjúntalo con `db.withPlugin()`.

Consulta los plugins existentes para ver ejemplos:
- `@kysera/soft-delete` - Inyección sencilla de cláusula WHERE
- `@kysera/rls` - Filtrado basado en tenant
- `@kysera/audit` - Métodos de extensión de Repository (registro de auditoría + restauración)

---

#### P: ¿Los plugins funcionan con transacciones? {#q-do-plugins-work-with-transactions}

**R:** Sí, los plugins se conservan en las transacciones:

```typescript
import { withTransaction } from '@kysera/dal'

const executor = await createExecutor(db, [
  softDeletePlugin(),
  rlsPlugin({ schema: rlsSchema })
])

const ctx = createContext(executor)

await withTransaction(executor, async txCtx => {
  // Plugins still active in transaction
  const user = await getUserById(txCtx, '1')
  const posts = await getUserPosts(txCtx, '1')

  // Both queries have soft-delete and RLS filters
})
```

Para Repository:

```typescript
const orm = await createORM(db, [softDeletePlugin()])
const userRepo = orm.createRepository(createUserRepository)

await orm.transaction(async ctx => {
  // Rebind so the write actually joins the transaction
  const txUserRepo = userRepo.withTransaction(ctx.db as Transaction<Database>)
  await txUserRepo.softDelete(1) // Works in transaction (rebound repo keeps plugins)
})
```

---

## Recursos adicionales {#additional-resources}

- [Conceptos fundamentales](/es/docs/core-concepts/overview)
- [Guía de paginación](/es/docs/guides/pagination)
- [Guía de manejo de errores](/es/docs/core-concepts/error-handling)
- [Desarrollo de plugins](/es/docs/plugins/authoring-guide)
- [GitHub Issues](https://github.com/kysera-dev/kysera/issues)

---

**¿Sigues teniendo problemas?** [Abre un issue en GitHub](https://github.com/kysera-dev/kysera/issues/new) incluyendo:
- Versión de Kysera (`@kysera/core`, `@kysera/executor`, etc.)
- Tipo y versión de base de datos
- Código mínimo de reproducción
- Mensajes de error y trazas de pila (stack traces)
