---
title: Multi-Database Configuration
description: Configure and operate Kysera across PostgreSQL, MySQL, SQLite, and SQL Server dialects.
---

# Multi-Database Configuration {#multi-database-configuration}

Kysera supports multiple database systems through Kysely's dialect system. This guide covers how to configure and work with PostgreSQL, MySQL, SQLite, and MSSQL.

## Overview {#overview}

Choose the dialect, driver and table types together. Query builders share an API across dialects. Each database still determines which SQL clauses it accepts and how its driver represents values.

- **PostgreSQL** supports `RETURNING`, identity columns and targeted `ON CONFLICT`.
- **MySQL** repository writes can re-fetch a record by primary key. The [upsert helpers](/docs/api/repository#upsert-helpers) require a conflict target that MySQL cannot express.
- **SQLite** commonly stores flags as integers and timestamps as text. Check your SQLite version for `RETURNING` support.
- **SQL Server** supports `OUTPUT` and requires ordering for `OFFSET/FETCH`. Use the Kysely query builder for writes that need `OUTPUT`. The repository does not generate this clause.

## Database Connection Setup {#database-connection-setup}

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

**Installation:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Connection options:**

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

**Installation:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Connection options:**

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

**Installation:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**In-memory database:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Connection options:**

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

**Installation:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Dialect-Specific Considerations {#dialect-specific-considerations}

### Boolean Handling {#boolean-handling}

Kysely's table definitions describe what the driver returns. A TypeScript annotation alone cannot convert an integer to a boolean. For example, PostgreSQL generally returns booleans while SQLite and MySQL `TINYINT(1)` columns commonly return numbers. Reject unexpected values at the mapping boundary.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Auto-Increment Columns {#auto-increment-columns}

Each database has different syntax for auto-incrementing primary keys:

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

### Pagination {#pagination}

MSSQL requires `ORDER BY` for `OFFSET`/`FETCH` pagination:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

With the SQL Server dialect, use `offset()` and `fetch()` directly when you do not need a total. An `ORDER BY` on a unique key keeps pages deterministic.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Foreign Key Constraints {#foreign-key-constraints}

**MSSQL limitation:** Cannot have multiple cascade paths to the same table.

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

### JSON Support {#json-support}

Choose the expression for your database. These examples assume a `metadata` column with a JSON object. In Kysely's expression builder, pass JSON paths as values, since a plain string in the function argument list denotes a column reference.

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

### Date/Time Handling {#datetime-handling}

Choose a representation that matches your driver. For example, a PostgreSQL driver may return a JavaScript `Date`, while `better-sqlite3` expects supported SQLite binding types such as text or numbers. When storing UTC timestamps as text, write a consistent ISO format and parse it explicitly on read. SQL Server's `timestamp` is a row version. Use `datetime2` or `datetimeoffset` for time values.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Dialect Utilities (@kysera/dialects) {#dialect-utilities-kyseradialects}

The `@kysera/dialects` package bundles dialect-specific operations behind a unified adapter interface, so multi-database code doesn't need per-database branches:

```bash
pnpm add @kysera/dialects
```

### Adapters {#adapters}

`getAdapter(dialect)` returns a `DialectAdapter` with introspection helpers and dialect-aware formatting:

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

The PostgreSQL and MSSQL adapters additionally support schema management:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### Connection URLs {#connection-urls}

Parse and build connection URLs without per-dialect string handling:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Error Matchers {#error-matchers}

Detect constraint violations without memorizing per-database error codes:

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

`isForeignKeyError` and `isNotNullError` follow the same `(error, dialect)` signature.

### Tenant Schema Helpers {#tenant-schema-helpers}

For schema-per-tenant architectures (PostgreSQL/MSSQL):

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

All tenant helpers accept an optional `TenantSchemaConfig` to customize the `tenant_` prefix, e.g. `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Environment-Based Configuration {#environment-based-configuration}

Create a flexible database configuration that switches based on environment:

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

Choose one of the following groups for your environment. Supply credentials locally.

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

## Cross-Database Repository Example {#cross-database-repository-example}

This example uses the table from the migration below. It relies on database defaults for inserts and normalizes the driver's flag when reading a record. PostgreSQL uses a boolean parameter. MySQL and SQLite use `1` for the integer flag. For SQL Server, use the query builder directly when the operation needs `OUTPUT`.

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

## Testing Across Databases {#testing-across-databases}

### Test Configuration {#test-configuration}

Use a separate test database per dialect. Apply the migrations before opening a test transaction. In Vitest, access the database inside a test or after `beforeEach` completes. Reading a variable during suite registration captures its value before setup.

### Test Example {#test-example}

Use [`testInTransaction`](/docs/api/testing) for isolated DML. This example assumes the test database has the `users` table from the migration below. The helper rolls back the test transaction.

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

### Docker Setup {#docker-setup}

From the Kysera checkout, install the locked workspace and use a local
Docker engine with the Compose plugin. Preview the project without
contacting Docker, then run the suite.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec creates a unique Compose project for each run. PostgreSQL and MySQL
load `test/fixtures/database/postgres-init.sql` and
`test/fixtures/database/mysql-init.sql` from `docker-compose.test.yml`.
After both services pass their health checks, Xec reads the dynamically
assigned ports on `127.0.0.1` and runs `pnpm run test:multi-db` serially.
It uses the test settings instead of inheriting database credentials.
An unavailable engine or a failed health check fails the run.

The root alias `pnpm test:docker` runs the same Xec command. Use
`pnpm test:docker --mssql` to include the experimental SQL Server 2022 service.
The image requires `linux/amd64` support. Xec attempts to remove the
project and its volumes even after a failure. If cleanup fails, use the
printed project name to inspect that run before removing any resources.

### CI/CD Matrix Testing {#cicd-matrix-testing}

Kysera's `.github/workflows/ci.yml` provisions its own disposable
services. It applies the same PostgreSQL and MySQL fixtures and runs the
shared suites serially. SQL Server has a separate experimental step.

For application CI, choose one owner of the test databases. Use
`xec test-docker` in the Kysera checkout for a disposable Compose run.
When the CI runner already supplies services, configure the test hosts
and ports and enable `TEST_POSTGRES=true` or `TEST_MYSQL=true` only after
health checks pass. Point the suite exclusively at disposable databases.
Use the [project registry settings](/docs/getting-started#prerequisites)
and frozen lockfile. Public installation needs no token.

## Migration Considerations {#migration-considerations}

Use Kysera's migration system with database-specific SQL when needed:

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

## Best Practices {#best-practices}

1. **Always use ORDER BY with pagination** - Required for MSSQL, good practice for all databases

2. **Test on target database** - While Kysera abstracts differences, always test on your production database type

3. **Check column semantics** against the target driver and dialect, especially generated IDs and temporal fields.

4. **Map flags explicitly** when drivers expose integer values.

5. **Avoid database-specific features in core logic** - Keep dialect-specific code in migrations

6. **Use environment variables** - Make database selection configurable

7. **Connection pooling** - Configure appropriate pool sizes for your workload

8. **Foreign key constraints** - Be aware of MSSQL cascade limitations

9. **JSON operations** - Abstract behind functions when using JSON features

10. **Date/time zones** - Store UTC timestamps, convert in application layer

## Next Steps {#next-steps}

- [Migrations Guide](/docs/guides/migrations) - Database schema versioning
- [Repository Pattern](/docs/api/repository) - Type-safe repositories
- [DAL Pattern](/docs/api/dal) - Functional data access
- [Plugins](/docs/plugins/overview) - Cross-database features

## Resources {#resources}

- [Kysely Dialects Documentation](https://kysely.dev/docs/dialects)
- [PostgreSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
