---
title: "多数据库配置"
description: "跨 PostgreSQL、MySQL、SQLite 和 SQL Server 方言配置并运行 Kysera。"
slug: "/zh/docs/guides/multi-database"
locale: "zh"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# 多数据库配置 {#multi-database-configuration}

Kysera 通过 Kysely 的方言系统支持多种数据库系统。本指南介绍如何配置并使用 PostgreSQL、MySQL、SQLite 和 MSSQL。

## 概述 {#overview}

请将方言、驱动和表类型搭配选择。查询构建器在不同方言之间共享同一套 API，但具体接受哪些 SQL 子句以及驱动如何表示值，仍由各个数据库自行决定。

- **PostgreSQL** 支持 `RETURNING`、自增标识列（identity columns）以及指定冲突目标的 `ON CONFLICT`。
- **MySQL** 的 Repository 写入操作可以通过主键重新查询记录。[upsert 辅助方法](/zh/docs/api/repository#upsert-helpers)需要指定冲突目标，而 MySQL 无法表达该语法。
- **SQLite** 通常将布尔标志位存储为整数，将时间戳存储为文本。请确认你的 SQLite 版本是否支持 `RETURNING`。
- **SQL Server** 支持 `OUTPUT`，并且要求 `OFFSET/FETCH` 必须配合排序子句使用。对于需要 `OUTPUT` 的写入操作，请直接使用 Kysely 查询构建器，Repository 不会生成该子句。

## 数据库连接配置 {#database-connection-setup}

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

**安装：**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**连接选项：**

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

**安装：**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**连接选项：**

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

**安装：**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**内存数据库：**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**连接选项：**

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

**安装：**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## 特定方言的注意事项 {#dialect-specific-considerations}

### 布尔值处理 {#boolean-handling}

Kysely 的表类型定义描述的是驱动返回的数据格式。仅靠 TypeScript 类型标注无法将整数转换为布尔值。例如，PostgreSQL 通常返回布尔值，而 SQLite 和 MySQL 的 `TINYINT(1)` 列通常返回数字。请在映射边界处拒绝非预期的值。

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### 自增列 {#auto-increment-columns}

不同数据库对自增主键的语法各不相同：

**PostgreSQL：**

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

**MySQL：**

```sql
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL
);
```

**SQLite：**

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);
```

**MSSQL：**

```sql
CREATE TABLE users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  name NVARCHAR(255) NOT NULL
);
```

### 分页 {#pagination}

MSSQL 要求 `OFFSET`/`FETCH` 分页必须配合 `ORDER BY` 使用：

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

在使用 SQL Server 方言时，如果不需要统计总数，可以直接使用 `offset()` 和 `fetch()`。在唯一键上添加 `ORDER BY` 可以保证分页结果具有确定性。

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### 外键约束 {#foreign-key-constraints}

**MSSQL 限制：** 不能对同一张表存在多条级联路径。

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

### JSON 支持 {#json-support}

请根据你的数据库选择对应的表达式。以下示例假设 `metadata` 列中存储了一个 JSON 对象。在 Kysely 的表达式构建器中，请将 JSON 路径作为值传入，因为在函数参数列表中的普通字符串会被视为列引用。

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

### 日期与时间处理 {#datetime-handling}

请选择与所用驱动匹配的表示方式。例如，PostgreSQL 驱动可能会返回 JavaScript 的 `Date` 对象，而 `better-sqlite3` 则要求使用文本或数字等受支持的 SQLite 绑定类型。将 UTC 时间戳存储为文本时，请写入一致的 ISO 格式并在读取时显式解析。SQL Server 中的 `timestamp` 表示行版本（row version），时间值请使用 `datetime2` 或 `datetimeoffset`。

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## 方言工具（@kysera/dialects） {#dialect-utilities-kyseradialects}

`@kysera/dialects` 包将特定方言的操作封装在统一的适配器接口背后，使多数据库代码无需按数据库编写分支逻辑：

```bash
pnpm add @kysera/dialects
```

### 适配器 {#adapters}

`getAdapter(dialect)` 返回一个 `DialectAdapter`，其中包含内省辅助函数和方言感知的格式化方法：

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

PostgreSQL 和 MSSQL 适配器还额外支持 schema 管理：

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### 连接 URL {#connection-urls}

无需按方言手动处理字符串即可解析和构建连接 URL：

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### 错误匹配器 {#error-matchers}

无需记忆各个数据库的错误码即可检测约束冲突：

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

`isForeignKeyError` 和 `isNotNullError` 遵循相同的 `(error, dialect)` 函数签名。

### 租户 Schema 辅助函数 {#tenant-schema-helpers}

适用于按 schema 隔离租户的架构（PostgreSQL/MSSQL）：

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

所有租户辅助函数都接受一个可选的 `TenantSchemaConfig`，用于自定义 `tenant_` 前缀，例如 `getTenantSchemaName('corp', { prefix: 'org_' })`。

## 基于环境的配置 {#environment-based-configuration}

创建可根据运行环境灵活切换的数据库配置：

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

请为你的运行环境选择以下其中一组环境变量，并在本地提供凭据。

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

## 跨数据库 Repository 示例 {#cross-database-repository-example}

此示例使用下方迁移脚本创建的表。它在插入时依赖数据库默认值，并在读取记录时对驱动返回的标志位进行归一化处理。PostgreSQL 使用布尔参数，MySQL 和 SQLite 则使用 `1` 表示整数标志位。对于 SQL Server，如果操作需要 `OUTPUT`，请直接使用查询构建器。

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

## 跨数据库测试 {#testing-across-databases}

### 测试配置 {#test-configuration}

为每种方言使用独立的测试数据库，并在开启测试事务前应用迁移。在 Vitest 中，请在测试内部或 `beforeEach` 完成后访问数据库；在测试套件注册阶段读取变量会捕获到初始化之前的值。

### 测试示例 {#test-example}

使用 [`testInTransaction`](/zh/docs/api/testing) 执行隔离的 DML 操作。此示例假设测试数据库中已包含下方迁移脚本创建的 `users` 表。该辅助函数会在测试结束时回滚测试事务。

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

### Docker 环境搭建 {#docker-setup}

在 Kysera 代码库根目录中安装锁定的工作区依赖，并使用带有 Compose 插件的本地 Docker 引擎。先在不连接 Docker 的情况下预览项目配置，然后再运行测试套件。

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec 会为每次运行创建一个唯一的 Compose 项目。PostgreSQL 和 MySQL 会从 `docker-compose.test.yml` 加载 `test/fixtures/database/postgres-init.sql` 和 `test/fixtures/database/mysql-init.sql`。在两个服务都通过健康检查后，Xec 会读取 `127.0.0.1` 上动态分配的端口，并串行执行 `pnpm run test:multi-db`。它会使用测试专用配置，而不会继承现有的数据库凭据。如果 Docker 引擎不可用或健康检查失败，本次运行将会失败。

根目录别名 `pnpm test:docker` 会运行相同的 Xec 命令。使用 `pnpm test:docker --mssql` 可包含实验性的 SQL Server 2022 服务（该镜像需要 `linux/amd64` 架构支持）。即使运行失败，Xec 也会尝试移除该项目及其数据卷。如果清理失败，请使用打印出的项目名称检查该次运行状态，然后再清理相关资源。

### CI/CD 矩阵测试 {#cicd-matrix-testing}

Kysera 的 `.github/workflows/ci.yml` 会自行配置临时服务实例，应用相同的 PostgreSQL 和 MySQL 初始化脚本，并串行运行共享测试套件。SQL Server 则拥有一个独立的实验性步骤。

在应用自身的 CI 中，请为测试数据库选定单一的生命周期管理方。在 Kysera 代码库中可使用 `xec test-docker` 启动一次性 Compose 运行环境。如果 CI 运行器本身已经提供了数据库服务，请配置测试主机和端口，并仅在健康检查通过后再启用 `TEST_POSTGRES=true` 或 `TEST_MYSQL=true`。务必确保测试套件仅指向一次性测试数据库，并遵循[项目 registry 配置](/zh/docs/getting-started#prerequisites)与冻结的 lockfile（公开包安装无需令牌）。

## 迁移注意事项 {#migration-considerations}

必要时，可在 Kysera 的迁移系统中使用特定数据库的 SQL：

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

## 最佳实践 {#best-practices}

1. **分页时始终使用 ORDER BY** - MSSQL 强制要求，对所有数据库也是良好实践

2. **在目标数据库上进行测试** - 尽管 Kysera 抽象了方言差异，仍应始终在生产环境对应的数据库类型上测试

3. **对照目标驱动和方言核对列语义** - 尤其是自动生成的 ID 和时间字段。

4. **显式映射布尔标志位** - 当驱动返回整数值时尤应如此。

5. **避免在核心逻辑中使用特定数据库特性** - 将方言相关的代码保留在迁移脚本中

6. **使用环境变量** - 让数据库选择可配置

7. **连接池** - 根据你的工作负载配置合适的连接池大小

8. **外键约束** - 留意 MSSQL 的级联路径限制

9. **JSON 操作** - 使用 JSON 特性时通过函数进行抽象封装

10. **日期/时间与时区** - 统一存储 UTC 时间戳，并在应用层进行转换

## 下一步 {#next-steps}

- [迁移指南](/zh/docs/guides/migrations) - 数据库 Schema 版本管理
- [Repository 模式](/zh/docs/api/repository) - 类型安全的 Repository
- [DAL 模式](/zh/docs/api/dal) - 函数式数据访问层
- [插件](/zh/docs/plugins/overview) - 跨数据库特性

## 参考资源 {#resources}

- [Kysely Dialects 文档](https://kysely.dev/docs/dialects)
- [PostgreSQL 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
