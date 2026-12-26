---
title: "Migraciones"
description: "Estrategias de migración de bases de datos"
slug: "/es/docs/guides/migrations"
locale: "es"
canonicalId: "guides/migrations"
canonicalSha256: "0ca1e70450a2f907"
---

# Migraciones {#migrations}

Mejores prácticas para las migraciones de bases de datos con Kysera.

## Contrato de ejecución y recuperación {#execution-and-recovery-contract}

La biblioteca y la CLI comparten un único motor de ejecución. Con `useTransactions: true`,
el cuerpo de la migración, la fila de historial y el checksum se confirman en la misma transacción.
El bloqueo consultivo de PostgreSQL y la propia migración utilizan la **misma conexión**,
incluso con un pool de una conexión. La adquisición del bloqueo precede a la configuración inicial y a la lectura de planes pendientes.
Las llamadas que se solapan sobre la misma instancia del ejecutor son rechazadas; los ejecutores separados
se coordinan mediante el bloqueo de la base de datos.

Activa las transacciones explícitamente al usar la biblioteca (el valor predeterminado por compatibilidad
es `false`). PostgreSQL y SQLite admiten cambios de esquema transaccionales. El DDL de MySQL
puede confirmarse implícitamente: una opción de transacción no puede hacer que esas sentencias
sean seguras frente a reversiones. Utiliza un despliegue expand/contract y un procedimiento de recuperación probado.
Consulta el [contrato de bloqueos consultivos de PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS)
y los [commits implícitos en MySQL](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
SQLite no tiene bloqueo consultivo entre procesos; los escritores concurrentes pueden fallar con un error
de base de datos ocupada. Ni el ejecutor ni sus adaptadores de framework reintentan a ciegas los cuerpos
de migración fallidos. Los efectos secundarios externos, como el envío de correos, no se revierten con SQL.

```ts
import { createMigrationRunner, createMigrationHistory } from '@kysera/migrations'

const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  history: createMigrationHistory({
    checksumColumn: 'checksum',
    orderColumn: 'execution_order', // explicit opt-in for a new journal
  }),
  strictRollback: true,
  missingMigrationPolicy: 'error',
})

const report = await runner.inspect() // read-only; also works before setup
// report: executed, pending, drift, missingFiles, unknownChecksums
await runner.up()
```

`status()`, `inspect()` y las ejecuciones en seco (dry runs) no crean tablas ni adoptan checksums.
`down(0)` no revierte nada; se rechazan los conteos negativos, fraccionarios y no finitos.
`strictRollback` comprueba todo el plan de reversión antes de ejecutar cualquier función `down`.
`upTo` y `reset` utilizan el mismo ciclo de vida de plugins que `up` y `down`.

Proporciona un `checksum` estable en cada migración para verificar su contenido. La CLI calcula el hash
de los archivos de migración. La biblioteca deliberadamente no aplica hash a `Function.toString()`:
los cierres (closures) pueden cambiar sin alterar esa cadena, y las herramientas de compilación pueden cambiar la
cadena sin alterar el comportamiento. `inspect().unknownChecksums` significa que no se pudo
establecer la integridad, **no** que la fuente fuera verificada. `adoptChecksums()`
es una decisión de confianza explícita; rellena los checksums faltantes y nunca reemplaza un
valor registrado. `baseline(names)` registra un esquema existente revisado sin
ejecutar DDL. Ambas operaciones toman el bloqueo de migración y actualizan el historial de forma atómica.

El historial existente se puede reutilizar en lugar de copiarlo a un segundo registro:

```ts
const history = createMigrationHistory({
  tableName: 'schema_migrations',
  keyColumn: 'version',
  keyType: 'integer',
  executedAtColumn: 'applied_at', // null for version-only journals
})
// Migration names are canonical integer strings: '1', '2', ...
```

`checksumColumn` almacena los resúmenes en línea; `checksumTable` admite una tabla auxiliar heredada
`name/checksum/recorded_at`. Usa una de las dos opciones. Una columna de checksum en línea configurada
se añade durante la configuración de escritura si no existe. `orderColumn` es más estricto: un registro
existente ya debe contenerla; el ejecutor nunca añade silenciosamente una columna de ordenación.
Sin ella, los empates de marca de tiempo se resuelven mediante la clave de la migración. Los registros con enteros pueden
usar su orden numérico de versión. Conserva la identidad de bloqueo desplegada con
`advisoryLockKey`; las identidades de texto de PostgreSQL usan `hashtext`, lo que permite compatibilidad
con bloqueos de aplicación existentes.

Un `MigrationChecksumError` impide que una migración modificada se ejecute en cualquier
dirección. Un `MigrationHookError` con `applied: true` significa que el SQL se confirmó y falló un
hook posterior. Un fallo al liberar el bloqueo es un error, no una ejecución exitosa. Ante una conexión
perdida o una confirmación de commit incierta, reconecta e inspecciona el historial
antes de tomar medidas de recuperación. Conserva la causa original de la base de datos en los registros operativos;
no vuelvas a aplicar automáticamente basándote únicamente en un error de red.

El propietario de un pool de PostgreSQL también debe observar los eventos `error` asíncronos del pool/cliente.
El manejo de rechazos de consultas por sí solo no cubre todos los fallos de conexión.
Mantén la entrega de diagnósticos separada del éxito de la migración: un fallo de notificación
no puede convertir un cambio de esquema confirmado en una migración no aplicada.

## Creación de migraciones {#creating-migrations}

### Uso de la CLI {#using-cli}

```bash
kysera migrate create add_users_table
```

### Creación manual {#manual-creation}

```typescript example
// migrations/001_create_users.ts
import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('name', 'varchar(100)', col => col.notNull())
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Patrones de migración {#migration-patterns}

### Creación de tablas {#creating-tables}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('posts')
    .addColumn('id', 'serial', col => col.primaryKey())
    .addColumn('user_id', 'integer', col =>
      col.notNull().references('users.id').onDelete('cascade')
    )
    .addColumn('title', 'varchar(255)', col => col.notNull())
    .addColumn('content', 'text')
    .addColumn('status', 'varchar(20)', col => col.notNull().defaultTo('draft'))
    .addColumn('created_at', 'timestamp', col => col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`))
    .addColumn('updated_at', 'timestamp')
    .execute()

  // Create indexes
  await db.schema.createIndex('idx_posts_user_id').on('posts').column('user_id').execute()

  await db.schema.createIndex('idx_posts_status').on('posts').column('status').execute()
}
```

### Incorporación de columnas {#adding-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('users')
    .addColumn('avatar_url', 'varchar(500)')
    .addColumn('bio', 'text')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users').dropColumn('avatar_url').dropColumn('bio').execute()
}
```

### Modificación de columnas {#modifying-columns}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // PostgreSQL
  await sql`ALTER TABLE users ALTER COLUMN name TYPE varchar(200)`.execute(db)

  // Or using schema builder
  await db.schema
    .alterTable('users')
    .alterColumn('name', col => col.setDataType('varchar(200)'))
    .execute()
}
```

### Incorporación de índices {#adding-indexes}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  // Simple index
  await db.schema.createIndex('idx_users_email').on('users').column('email').execute()

  // Composite index
  await db.schema
    .createIndex('idx_posts_created_user')
    .on('posts')
    .columns(['created_at', 'user_id'])
    .execute()

  // Unique index
  await db.schema
    .createIndex('idx_users_username')
    .on('users')
    .column('username')
    .unique()
    .execute()

  // Partial index (PostgreSQL)
  await sql`
    CREATE INDEX idx_active_users ON users (id)
    WHERE status = 'active'
  `.execute(db)
}
```

### Incorporación de claves foráneas {#adding-foreign-keys}

```typescript example
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('posts')
    .addForeignKeyConstraint('fk_posts_category', ['category_id'], 'categories', ['id'])
    .onDelete('set null')
    .execute()
}
```

## Ejecución de migraciones {#running-migrations}

### Uso de la API {#using-api}

<!-- doc-snippet: skip -->
```typescript
import { createMigrationRunner, runMigrations } from '@kysera/migrations'
import type { Kysely } from 'kysely'

// Full control
const runner = createMigrationRunner(db, migrations)
const result = await runner.up()
const status = await runner.status()
await runner.down(1)

// One-liner
await runMigrations(db, migrations)

// With options
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true, // Wrap each migration in transaction
  logger: console // Enable logging
})
```

### Despliegues concurrentes (bloqueo consultivo) {#concurrent-deployments-advisory-lock}

Si dos instancias de la aplicación migraran a la vez, ambas verían la misma lista
de pendientes y ejecutarían cada migración dos veces. Desde la versión v0.9, el ejecutor serializa
las ejecuciones concurrentes mediante un bloqueo consultivo de base de datos (habilitado por defecto):

- **PostgreSQL** — `pg_try_advisory_lock` consultado periódicamente hasta `lockTimeoutMs`
- **MySQL** — `GET_LOCK('kysera_migrations', timeout)`
- **SQLite** — sin operación (un solo escritor por diseño)
- **MSSQL** — aún no compatible (sin operación)

```typescript
const runner = createMigrationRunner(db, migrations, {
  advisoryLock: true, // default
  lockTimeoutMs: 60000 // fail with MigrationLockError after 60s
})
```

Si no se puede adquirir el bloqueo a tiempo, `up()`/`down()` lanzan
`MigrationLockError` — probablemente otro ejecutor sigue migrando.

### Uso de la CLI {#using-cli-1}

```bash
# Run all pending
kysera migrate up

# Run specific number
kysera migrate up --steps 2

# Preview
kysera migrate up --dry-run

# Rollback
kysera migrate down --steps 1

# Status
kysera migrate status
```

## Avanzado {#advanced}

### Definición de migraciones con helpers {#defining-migrations-with-helpers}

`createMigration` y `createMigrationWithMeta` construyen objetos de migración; `defineMigrations` convierte un objeto literal en un array de migraciones con metadatos:

```typescript standalone
import { createMigration, createMigrationWithMeta, defineMigrations } from '@kysera/migrations'

// Simple: name + up + optional down
const createUsers = createMigration(
  '001_create_users',
  async db => {
    await db.schema
      .createTable('users')
      .addColumn('id', 'serial', col => col.primaryKey())
      .execute()
  },
  async db => {
    await db.schema.dropTable('users').execute()
  }
)

// With metadata
const addPhone = createMigrationWithMeta('002_add_users_phone', {
  up: async db => {
    await db.schema.alterTable('users').addColumn('phone', 'varchar(20)').execute()
  },
  down: async db => {
    await db.schema.alterTable('users').dropColumn('phone').execute()
  },
  description: 'Add phone number to users',
  breaking: false,
  estimatedDuration: 100, // ms
  tags: ['users']
})

// Object syntax - keys become migration names
const migrations = defineMigrations({
  '001_create_users': {
    up: async db => { /* ... */ },
    down: async db => { /* ... */ },
    description: 'Create users table'
  },
  '002_add_users_phone': {
    up: async db => { /* ... */ },
    tags: ['users']
  }
})
```

### Ejecuciones parciales y línea base {#partial-runs-and-baselining}

```typescript
const runner = createMigrationRunner(db, migrations)

// Run pending migrations up to (and including) a target
await runner.upTo('002_add_users_phone')

// Baseline: record a migration as executed WITHOUT running it
// (useful when adopting Kysera on an existing schema)
await runner.markAsExecuted('001_create_users')
```

### Plugins del ejecutor {#runner-plugins}

`MigrationRunnerWithPlugins` invoca hooks del ciclo de vida (`onInit`, `beforeMigration`, `afterMigration`, `onMigrationError`) alrededor de cada migración. El paquete incluye dos plugins:

```typescript standalone
import type { Kysely } from 'kysely'
import { consoleLogger } from '@kysera/core'
import {
  createMigrationRunnerWithPlugins, createLoggingPlugin, createMetricsPlugin, type Migration
} from '@kysera/migrations'

async function apply<DB>(db: Kysely<DB>, migrations: Migration<DB>[]) {
  const metrics = createMetricsPlugin<DB>()
  const runner = await createMigrationRunnerWithPlugins<DB>(db, migrations, {
    plugins: [createLoggingPlugin<DB>(consoleLogger), metrics]
  })
  await runner.up()
  return metrics.getMetrics()
}
```

Los plugins personalizados implementan la interfaz `MigrationPlugin`:

```typescript
import type { MigrationPlugin } from '@kysera/migrations'

const slackNotifier: MigrationPlugin = {
  name: 'slack-notifier',
  version: '1.0.0',
  async afterMigration(migration, operation, duration) {
    await notifySlack(`${migration.name} ${operation} completed in ${duration}ms`)
  },
  async onMigrationError(migration, operation, error) {
    await notifySlack(`${migration.name} ${operation} FAILED: ${String(error)}`)
  }
}
```

## Migraciones seguras {#safe-migrations}

### Cambios no destructivos {#non-destructive-changes}

Seguros para ejecutar en producción sin tiempo de inactividad:

<!-- doc-snippet: skip -->
```typescript
// Safe: Add nullable column
await db.schema
  .alterTable('users')
  .addColumn('phone', 'varchar(20)')  // Nullable by default
  .execute()

// Safe: Add index concurrently (PostgreSQL)
await sql`
  CREATE INDEX CONCURRENTLY idx_users_phone ON users (phone)
`.execute(db)

// Safe: Add new table
await db.schema.createTable('audit_logs')./* ... */.execute()
```

### Cambios destructivos {#destructive-changes}

Requieren una planificación cuidadosa:

```typescript
// Dangerous: Drop column
await db.schema.alterTable('users').dropColumn('legacy_field').execute()

// Dangerous: Change column type
await sql`ALTER TABLE users ALTER COLUMN age TYPE bigint`.execute(db)

// Dangerous: Add NOT NULL constraint
await db.schema
  .alterTable('users')
  .alterColumn('email', col => col.setNotNull())
  .execute()
```

### Patrones seguros para cambios destructivos {#safe-patterns-for-destructive-changes}

<!-- doc-snippet: skip -->
```typescript example
// Step 1: Add new nullable column
export async function up(db: Kysely<any>) {
  await db.schema.alterTable('users').addColumn('email_new', 'varchar(255)').execute()
}

// Step 2: Migrate data (separate migration)
export async function up(db: Kysely<any>) {
  await db
    .updateTable('users')
    .set(eb => ({ email_new: eb.ref('email') }))
    .execute()
}

// Step 3: Make new column not null, drop old (separate migration)
export async function up(db: Kysely<any>) {
  await db.schema
    .alterTable('users')
    .alterColumn('email_new', col => col.setNotNull())
    .dropColumn('email')
    .execute()

  await sql`ALTER TABLE users RENAME COLUMN email_new TO email`.execute(db)
}
```

## Mejores prácticas {#best-practices}

### 1. Un cambio por migración {#1-one-change-per-migration}

```
001_create_users.ts        // Just users table
002_create_posts.ts        // Just posts table
003_add_users_phone.ts     // Just phone column
```

### 2. Incluye siempre una migración de reversión {#2-always-include-down-migration}

```typescript example
export async function down(db: Kysely<any>) {
  await db.schema.dropTable('users').execute()
}
```

### 3. Usa transacciones (cuando sea posible) {#3-use-transactions-when-possible}

```typescript
const runner = createMigrationRunner(db, migrations, {
  useTransactions: true,
  logger: consoleLogger // Optional: enable logging
})
```

### 4. Prueba las migraciones {#4-test-migrations}

```typescript
it('should migrate up and down', async () => {
  const result = await runner.up()
  expect(result.executed.length).toBeGreaterThan(0)

  const status = await runner.status()
  expect(status.pending).toHaveLength(0)

  await runner.reset()
  const statusAfterReset = await runner.status()
  expect(statusAfterReset.pending).toHaveLength(migrations.length)
})
```

### 5. Usa primero la ejecución en seco {#5-use-dry-run-first}

```bash
kysera migrate up --dry-run
kysera migrate down --dry-run
```

### 6. Haz copias de seguridad antes de migrar en producción {#6-back-up-before-production-migrations}

```bash
kysera db dump -o backup-before-migration.sql
kysera migrate up
```

### Lotes de migración atómicos {#atomic-migration-batches}

Usa `useTransactions: true, transactionMode: 'batch', stopOnError: true` para confirmar
junta toda una operación `up`, `upTo`, `down` o `reset`. El ejecutor toma el
bloqueo consultivo, inicia una transacción en esa misma conexión y confirma todos
los cambios de esquema e historial antes de liberar el bloqueo. Una migración fallida revierte
todo el lote; los hooks de plugin posteriores a la migración se ejecutan solo tras el commit. Un
fallo en un hook posterior sigue informando `MigrationHookError` con `applied: true`.

El modo predeterminado `transactionMode: 'migration'` confirma cada migración por separado.
El modo por lotes rechaza MySQL (commits implícitos de DDL) y una transacción controlada por el llamador;
requiere un identificador raíz de Kysely y `stopOnError: true`. Las ejecuciones en seco siguen siendo de solo lectura.
Los lotes largos mantienen los bloqueos durante más tiempo, así que elige este modo solo cuando la atomicidad
de todo el lote forme parte del contrato de despliegue de la aplicación.

### Resolución de esquemas en PostgreSQL {#postgresql-schema-resolution}

El adaptador de historial resuelve nombres de registro no cualificados a través del
`search_path` de la conexión, incluido el respaldo a esquemas posteriores. Define `schema` explícitamente cuando
el registro deba residir en un esquema fijo. La inspección y las escrituras resuelven la misma
relación, de modo que un registro de inquilino no se confunda con un registro público.
