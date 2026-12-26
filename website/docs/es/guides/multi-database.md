---
title: "Configuración multibases de datos"
description: "Configura y opera Kysera en los dialectos de PostgreSQL, MySQL, SQLite y SQL Server."
slug: "/es/docs/guides/multi-database"
locale: "es"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Configuración multibases de datos {#multi-database-configuration}

Kysera admite múltiples sistemas de bases de datos a través del sistema de dialectos de Kysely. Esta guía cubre cómo configurar y trabajar con PostgreSQL, MySQL, SQLite y MSSQL.

## Descripción general {#overview}

Elige el dialecto, el controlador y los tipos de tabla de forma conjunta. Los constructores de consultas comparten una misma API entre dialectos. Aun así, cada base de datos determina qué cláusulas SQL acepta y cómo representa los valores su controlador.

- **PostgreSQL** admite `RETURNING`, columnas de identidad y `ON CONFLICT` dirigido.
- **MySQL** permite que las escrituras de repositorio vuelvan a consultar un registro por su clave primaria. Los [helpers de upsert](/es/docs/api/repository#upsert-helpers) requieren un objetivo de conflicto que MySQL no puede expresar.
- **SQLite** suele almacenar las banderas como enteros y las marcas de tiempo como texto. Verifica la compatibilidad con `RETURNING` en tu versión de SQLite.
- **SQL Server** admite `OUTPUT` y requiere ordenación para `OFFSET/FETCH`. Usa el constructor de consultas de Kysely para escrituras que necesiten `OUTPUT`. El repositorio no genera esta cláusula.

## Configuración de conexión a la base de datos {#database-connection-setup}

### PostgreSQL {#postgresql}

```typescript standalone
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

interface Database {
  users: {
    id: number
    name: string
    email: string
    is_active: boolean
    created_at: Date
  }
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10
    })
  })
})
```

**Instalación:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Opciones de conexión:**

```typescript
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'mydb',
  user: 'postgres',
  password: process.env.DB_PASSWORD,
  max: 10, // Connection pool size
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000
})
```

### MySQL {#mysql}

```typescript
import { Kysely, MysqlDialect } from 'kysely'
import { createPool } from 'mysql2'

const db = new Kysely<Database>({
  dialect: new MysqlDialect({
    pool: createPool({
      uri: process.env.DATABASE_URL,
      connectionLimit: 10
    })
  })
})
```

**Instalación:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Opciones de conexión:**

```typescript
const pool = createPool({
  host: 'localhost',
  port: 3306,
  database: 'mydb',
  user: 'root',
  password: process.env.DB_PASSWORD,
  connectionLimit: 10,
  waitForConnections: true,
  queueLimit: 0
})
```

### SQLite {#sqlite}

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite('mydb.sqlite')
  })
})
```

**Instalación:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Base de datos en memoria:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Opciones de conexión:**

```typescript standalone
import SQLite from 'better-sqlite3'

const database = new SQLite('mydb.sqlite', {
  readonly: false,
  fileMustExist: false,
  timeout: 5000,
  verbose: console.log // Enable query logging
})
```

### MSSQL {#mssql}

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
        max: 10
      }
    },
    tedious: {
      ...Tedious,
      connectionFactory: () =>
        new Tedious.Connection({
          server: 'localhost',
          authentication: {
            type: 'default',
            options: {
              userName: process.env.DB_USER,
              password: process.env.DB_PASSWORD
            }
          },
          options: {
            database: 'mydb',
            port: 1433
          }
        })
    }
  })
})
```

**Instalación:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Consideraciones específicas por dialecto {#dialect-specific-considerations}

### Manejo de booleanos {#boolean-handling}

Las definiciones de tabla de Kysely describen lo que devuelve el controlador. Una anotación de TypeScript por sí sola no puede convertir un entero en un booleano. Por ejemplo, PostgreSQL suele devolver booleanos, mientras que SQLite y las columnas `TINYINT(1)` de MySQL suelen devolver números. Rechaza los valores inesperados en el límite de mapeo.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Columnas autoincrementales {#auto-increment-columns}

Cada base de datos tiene una sintaxis diferente para las claves primarias autoincrementales:

**PostgreSQL:**

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL
);

-- Or with BIGSERIAL for larger IDs
CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL
);
```

**MySQL:**

```sql
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL
);
```

**SQLite:**

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);
```

**MSSQL:**

```sql
CREATE TABLE users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(255) NOT NULL
);
```

### Paginación {#pagination}

MSSQL requiere `ORDER BY` para la paginación con `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

Con el dialecto de SQL Server, usa `offset()` y `fetch()` directamente cuando no necesites un total. Un `ORDER BY` sobre una clave única mantiene las páginas deterministas.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Restricciones de clave foránea {#foreign-key-constraints}

**Limitación de MSSQL:** No puede haber múltiples rutas en cascada hacia la misma tabla.

```sql
-- ❌ ERROR on MSSQL: Multiple cascade paths
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- ✅ SOLUTION: Use NO ACTION for one of the constraints
CREATE TABLE orders (
  id INT IDENTITY(1,1) PRIMARY KEY,
  user_id INT NOT NULL,
  created_by INT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE NO ACTION
);
```

### Soporte JSON {#json-support}

Elige la expresión adecuada para tu base de datos. Estos ejemplos asumen una columna `metadata` con un objeto JSON. En el constructor de expresiones de Kysely, pasa las rutas JSON como valores, ya que una cadena simple en la lista de argumentos de la función indica una referencia a una columna.

```sql
-- PostgreSQL
SELECT metadata ->> 'age' AS age FROM users;

-- MySQL
SELECT JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.age')) AS age FROM users;

-- SQLite with JSON support
SELECT json_extract(metadata, '$.age') AS age FROM users;

-- SQL Server
SELECT JSON_VALUE(metadata, '$.age') AS age FROM users;
```

### Manejo de fechas y horas {#datetime-handling}

Elige una representación que coincida con tu controlador. Por ejemplo, un controlador de PostgreSQL puede devolver un `Date` de JavaScript, mientras que `better-sqlite3` espera tipos de enlace compatibles con SQLite, como texto o números. Al almacenar marcas de tiempo UTC como texto, escribe un formato ISO coherente y analízalo explícitamente al leer. El tipo `timestamp` de SQL Server es una versión de fila. Usa `datetime2` o `datetimeoffset` para valores temporales.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Utilidades de dialecto (@kysera/dialects) {#dialect-utilities-kyseradialects}

El paquete `@kysera/dialects` agrupa las operaciones específicas de cada dialecto detrás de una interfaz de adaptador unificada, de modo que el código multibases de datos no necesite ramificaciones por base de datos:

```bash
pnpm add @kysera/dialects
```

### Adaptadores {#adapters}

`getAdapter(dialect)` devuelve un `DialectAdapter` con helpers de introspección y formato adaptado al dialecto:

```typescript
import { getAdapter, createDialectAdapter } from '@kysera/dialects'

const adapter = getAdapter('postgres')

const exists = await adapter.tableExists(db, 'users')
const tables = await adapter.getTables(db, { schema: 'admin' })
adapter.escapeIdentifier('user-data') // Dialect-correct quoting
adapter.isUniqueConstraintError(error) // Dialect pre-bound

// Adapter with a custom default schema
const authAdapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
```

Los adaptadores de PostgreSQL y MSSQL también admiten la gestión de esquemas:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URLs de conexión {#connection-urls}

Analiza y construye URLs de conexión sin manipular cadenas específicas de cada dialecto:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Comparadores de errores {#error-matchers}

Detecta infracciones de restricciones sin memorizar los códigos de error de cada base de datos:

```typescript
import { isUniqueConstraintError, errorMatchers, createErrorMatcher } from '@kysera/dialects'

try {
  await db.insertInto('users').values({ email: 'taken@example.com' }).execute()
} catch (error) {
  // Standalone helpers take the dialect explicitly
  if (isUniqueConstraintError(error, 'mysql')) {
    // Handle duplicate email
  }

  // Or use the pre-built matcher table
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    // Handle duplicate email
  }
}

// Custom matcher: codes for PostgreSQL/MySQL, numbers for MSSQL, message patterns everywhere
const isDeadlock = createErrorMatcher({ codes: ['40P01'], messages: ['deadlock'] })
```

`isForeignKeyError` y `isNotNullError` siguen la misma firma `(error, dialect)`.

### Helpers de esquemas por inquilino {#tenant-schema-helpers}

Para arquitecturas de esquema por inquilino (PostgreSQL/MSSQL):

```typescript
import {
  getTenantSchemaName,
  parseTenantSchemaName,
  isTenantSchema,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

getTenantSchemaName('acme') // 'tenant_acme'
parseTenantSchemaName('tenant_acme') // 'acme'
isTenantSchema('tenant_acme') // true

const allSchemas = await pg.getSchemas(db)
const tenantSchemas = filterTenantSchemas(allSchemas) // Only tenant_* schemas
const tenantIds = extractTenantIds(allSchemas) // Tenant IDs without prefix
```

Todos los helpers de inquilino aceptan un parámetro opcional `TenantSchemaConfig` para personalizar el prefijo `tenant_`, por ejemplo `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Configuración basada en el entorno {#environment-based-configuration}

Crea una configuración de base de datos flexible que cambie según el entorno:

```typescript example standalone
// db.ts
import { Kysely, PostgresDialect, MysqlDialect, SqliteDialect, MssqlDialect, type Generated } from 'kysely'
import { Pool } from 'pg'
import { createPool } from 'mysql2'
import SQLite from 'better-sqlite3'
import * as Tedious from 'tedious'
import * as Tarn from 'tarn'

export interface Database {
  users: {
    id: Generated<number>
    name: string
    email: string
    is_active: Generated<boolean | 0 | 1>
    created_at: Generated<Date | string>
    deleted_at: Date | string | null
  }
}

function createDialect() {
  const dbType = process.env.DATABASE_TYPE || 'sqlite'

  switch (dbType) {
    case 'postgres':
      return new PostgresDialect({
        pool: new Pool({
          connectionString: process.env.DATABASE_URL,
          max: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mysql':
      return new MysqlDialect({
        pool: createPool({
          uri: process.env.DATABASE_URL,
          connectionLimit: Number(process.env.DB_POOL_MAX) || 10
        })
      })

    case 'mssql':
      return new MssqlDialect({
        tarn: {
          ...Tarn,
          options: {
            min: 0,
            max: Number(process.env.DB_POOL_MAX) || 10
          }
        },
        tedious: {
          ...Tedious,
          connectionFactory: () => new Tedious.Connection({
            server: process.env.DB_HOST || 'localhost',
            authentication: {
              type: 'default',
              options: {
                userName: process.env.DB_USER || 'sa',
                password: process.env.DB_PASSWORD || ''
              }
            },
            options: {
              database: process.env.DB_NAME || 'mydb',
              port: Number(process.env.DB_PORT) || 1433
            }
          })
        }
      })

    case 'sqlite':
      return new SqliteDialect({
        database: new SQLite(process.env.DATABASE_URL || 'mydb.sqlite')
      })
    default:
      throw new Error('Unknown DATABASE_TYPE: ' + dbType)
  }
}

export const db = new Kysely<Database>({
  dialect: createDialect()
})
```

Elige uno de los siguientes grupos para tu entorno. Proporciona las credenciales de forma local.

```bash
# PostgreSQL
DATABASE_TYPE=postgres
DATABASE_URL=postgresql://user:password@localhost:5432/mydb
DB_POOL_MAX=10

# MySQL
DATABASE_TYPE=mysql
DATABASE_URL=mysql://user:password@localhost:3306/mydb
DB_POOL_MAX=10

# SQLite
DATABASE_TYPE=sqlite
DATABASE_URL=mydb.sqlite

# MSSQL
DATABASE_TYPE=mssql
DB_HOST=localhost
DB_PORT=1433
DB_USER=sa
DB_PASSWORD=
DB_NAME=mydb
DB_POOL_MAX=10
```

## Ejemplo de repositorio entre bases de datos {#cross-database-repository-example}

Este ejemplo utiliza la tabla de la migración siguiente. Se apoya en los valores predeterminados de la base de datos para las inserciones y normaliza la bandera del controlador al leer un registro. PostgreSQL usa un parámetro booleano. MySQL y SQLite usan `1` para la bandera entera. Para SQL Server, usa el constructor de consultas directamente cuando la operación necesite `OUTPUT`.

```typescript
import { detectDialect } from '@kysera/core'
import { createORM, createRepositoryFactory, zodAdapter } from '@kysera/repository'
import { softDeletePlugin } from '@kysera/soft-delete'
import { z } from 'zod'
import { db } from './db'

const storedFlag = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(Boolean)
const orm = await createORM(db, [softDeletePlugin({ tables: ['users'] })])
const userRepo = orm.createRepository(executor => {
  const factory = createRepositoryFactory(executor)
  return factory.create({
    tableName: 'users',
    mapRow: row => ({ ...row, is_active: storedFlag.parse(row.is_active) }),
    schemas: {
      create: zodAdapter(z.object({ name: z.string(), email: z.email() }))
    }
  })
})

const active = detectDialect(db) === 'postgres' ? true : 1
const users = await userRepo.find({ where: { is_active: active }, orderBy: 'id' })
```

## Pruebas en múltiples bases de datos {#testing-across-databases}

### Configuración de pruebas {#test-configuration}

Usa una base de datos de pruebas independiente por dialecto. Aplica las migraciones antes de abrir una transacción de prueba. En Vitest, accede a la base de datos dentro de una prueba o después de que se complete `beforeEach`. Leer una variable durante el registro de la suite captura su valor antes de la configuración.

### Ejemplo de prueba {#test-example}

Usa [`testInTransaction`](/es/docs/api/testing) para DML aislado. Este ejemplo asume que la base de datos de pruebas tiene la tabla `users` de la migración siguiente. El helper revierte la transacción de prueba.

```typescript
import { testInTransaction } from '@kysera/testing'
import { expect, test } from 'vitest'

test('inserts and reads a user', async () => {
  await testInTransaction(db, async trx => {
    const email = 'alice@example.com'
    await trx.insertInto('users').values({ email, name: 'Alice' }).execute()
    const row = await trx.selectFrom('users')
      .select(['id', 'name']).where('email', '=', email).executeTakeFirstOrThrow()
    expect(row.id).toBeGreaterThan(0)
    expect(row.name).toBe('Alice')
  })
})
```

### Configuración con Docker {#docker-setup}

Desde la copia local de Kysera, instala el espacio de trabajo bloqueado y usa un motor Docker local con el plugin Compose. Previsualiza el proyecto sin contactar con Docker y luego ejecuta la suite.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec crea un proyecto Compose único para cada ejecución. PostgreSQL y MySQL cargan `test/fixtures/database/postgres-init.sql` y `test/fixtures/database/mysql-init.sql` desde `docker-compose.test.yml`. Una vez que ambos servicios superan sus comprobaciones de estado, Xec lee los puertos asignados dinámicamente en `127.0.0.1` y ejecuta `pnpm run test:multi-db` en serie. Usa la configuración de pruebas en lugar de heredar credenciales de base de datos. Si el motor no está disponible o falla una comprobación de estado, la ejecución falla.

El alias raíz `pnpm test:docker` ejecuta el mismo comando de Xec. Usa `pnpm test:docker --mssql` para incluir el servicio experimental de SQL Server 2022. La imagen requiere soporte para `linux/amd64`. Xec intenta eliminar el proyecto y sus volúmenes incluso después de un fallo. Si falla la limpieza, usa el nombre de proyecto impreso para inspeccionar esa ejecución antes de eliminar cualquier recurso.

### Pruebas en matriz de CI/CD {#cicd-matrix-testing}

El flujo `.github/workflows/ci.yml` de Kysera aprovisiona sus propios servicios desechables. Aplica los mismos fixtures de PostgreSQL y MySQL y ejecuta las suites compartidas en serie. SQL Server tiene un paso experimental separado.

Para la CI de aplicaciones, elige un único propietario de las bases de datos de prueba. Usa `xec test-docker` en la copia local de Kysera para una ejecución desechable de Compose. Cuando el runner de CI ya proporcione servicios, configura los hosts y puertos de prueba y activa `TEST_POSTGRES=true` o `TEST_MYSQL=true` solo después de que pasen las comprobaciones de estado. Apunta la suite exclusivamente a bases de datos desechables. Usa la [configuración de registro del proyecto](/es/docs/getting-started#prerequisites) y el archivo de bloqueo congelado. La instalación pública no requiere ningún token.

## Consideraciones sobre migraciones {#migration-considerations}

Usa el sistema de migraciones de Kysera con SQL específico de cada base de datos cuando sea necesario:

```typescript example
import { Kysely, sql } from 'kysely'
import { detectDialect } from '@kysera/core'

export async function up(db: Kysely<any>): Promise<void> {
  const dialect = detectDialect(db) // 'postgres' | 'mysql' | 'sqlite' | 'mssql'

  // Common structure
  await db.schema
    .createTable('users')
    .addColumn('id', 'integer', col => {
      // Dialect-specific auto-increment
      if (dialect === 'postgres') {
        return col.generatedAlwaysAsIdentity().primaryKey()
      } else if (dialect === 'mysql') {
        return col.autoIncrement().primaryKey()
      } else if (dialect === 'mssql') {
        return col.identity().primaryKey()
      } else {
        // SQLite
        return col.autoIncrement().primaryKey()
      }
    })
    .addColumn('name', 'varchar(255)', col => col.notNull())
    .addColumn('email', 'varchar(255)', col => col.notNull().unique())
    .addColumn('is_active', dialect === 'postgres' ? 'boolean' : 'integer', col =>
      col.notNull().defaultTo(dialect === 'postgres' ? true : 1)
    )
    .addColumn('created_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp', col =>
      col.notNull().defaultTo(sql`CURRENT_TIMESTAMP`)
    )
    .addColumn('deleted_at', dialect === 'mssql' ? sql`datetime2` : 'timestamp')
    .execute()
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('users').execute()
}
```

## Buenas prácticas {#best-practices}

1. **Usa siempre ORDER BY con la paginación**: obligatorio para MSSQL y buena práctica para todas las bases de datos.

2. **Prueba en la base de datos de destino**: aunque Kysera abstrae las diferencias, prueba siempre en el tipo de base de datos de producción.

3. **Verifica la semántica de las columnas** frente al controlador y dialecto de destino, especialmente los ID generados y los campos temporales.

4. **Mapea las banderas explícitamente** cuando los controladores expongan valores enteros.

5. **Evita funciones específicas de la base de datos en la lógica principal**: mantén el código específico del dialecto en las migraciones.

6. **Usa variables de entorno**: haz que la selección de la base de datos sea configurable.

7. **Agrupación de conexiones (connection pooling)**: configura tamaños de pool adecuados para tu carga de trabajo.

8. **Restricciones de clave foránea**: ten en cuenta las limitaciones de cascada de MSSQL.

9. **Operaciones JSON**: abstrae detrás de funciones cuando uses características JSON.

10. **Zonas horarias y fechas**: almacena marcas de tiempo UTC y conviértelas en la capa de aplicación.

## Próximos pasos {#next-steps}

- [Guía de migraciones](/es/docs/guides/migrations): versionado del esquema de la base de datos
- [Patrón Repository](/es/docs/api/repository): repositorios con seguridad de tipos
- [Patrón DAL](/es/docs/api/dal): acceso funcional a datos
- [Plugins](/es/docs/plugins/overview): funcionalidades entre bases de datos

## Recursos {#resources}

- [Documentación de dialectos de Kysely](https://kysely.dev/docs/dialects)
- [Dialecto de PostgreSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [Dialecto de MySQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [Dialecto de SQLite](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [Dialecto de MSSQL](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
