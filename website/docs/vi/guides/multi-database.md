---
title: "Cấu hình đa cơ sở dữ liệu"
description: "Cấu hình và vận hành Kysera trên các dialect PostgreSQL, MySQL, SQLite và SQL Server."
slug: "/vi/docs/guides/multi-database"
locale: "vi"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# Cấu hình đa cơ sở dữ liệu {#multi-database-configuration}

Kysera hỗ trợ nhiều hệ quản trị cơ sở dữ liệu thông qua hệ thống dialect của Kysely. Hướng dẫn này trình bày cách cấu hình và làm việc với PostgreSQL, MySQL, SQLite và MSSQL.

## Tổng quan {#overview}

Hãy chọn dialect, driver và kiểu bảng đồng bộ với nhau. Các query builder dùng chung một API trên tất cả các dialect. Tuy nhiên, từng cơ sở dữ liệu vẫn quyết định những mệnh đề SQL nào được chấp nhận và cách driver biểu diễn giá trị.

- **PostgreSQL** hỗ trợ `RETURNING`, cột identity và `ON CONFLICT` theo đích xung đột cụ thể.
- **MySQL** cho phép các thao tác ghi của repository truy vấn lại bản ghi theo khóa chính. Các [trình trợ giúp upsert](/vi/docs/api/repository#upsert-helpers) yêu cầu một đích xung đột mà MySQL không thể biểu diễn.
- **SQLite** thường lưu cờ boolean dưới dạng số nguyên và timestamp dưới dạng văn bản. Hãy kiểm tra phiên bản SQLite của bạn để chắc chắn hỗ trợ `RETURNING`.
- **SQL Server** hỗ trợ `OUTPUT` và yêu cầu có sắp xếp khi dùng `OFFSET/FETCH`. Hãy dùng Kysely query builder cho các thao tác ghi cần `OUTPUT`, vì repository không tự sinh mệnh đề này.

## Thiết lập kết nối cơ sở dữ liệu {#database-connection-setup}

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

**Cài đặt:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**Tùy chọn kết nối:**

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

**Cài đặt:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**Tùy chọn kết nối:**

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

**Cài đặt:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**Cơ sở dữ liệu trong bộ nhớ (in-memory):**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**Tùy chọn kết nối:**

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

**Cài đặt:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## Lưu ý riêng theo từng dialect {#dialect-specific-considerations}

### Xử lý kiểu Boolean {#boolean-handling}

Định nghĩa bảng của Kysely mô tả dữ liệu mà driver trả về. Chỉ riêng chú thích kiểu của TypeScript không thể tự chuyển đổi một số nguyên sang boolean. Ví dụ, PostgreSQL thường trả về giá trị boolean, trong khi SQLite và cột `TINYINT(1)` của MySQL thường trả về số. Hãy từ chối các giá trị không mong muốn tại ranh giới ánh xạ dữ liệu.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### Cột tự động tăng {#auto-increment-columns}

Mỗi cơ sở dữ liệu có cú pháp khác nhau cho khóa chính tự động tăng:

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

### Phân trang {#pagination}

MSSQL yêu cầu `ORDER BY` khi phân trang bằng `OFFSET`/`FETCH`:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

Với dialect SQL Server, hãy dùng trực tiếp `offset()` và `fetch()` khi bạn không cần tổng số bản ghi. Một mệnh đề `ORDER BY` trên khóa duy nhất giúp thứ tự các trang luôn nhất quán.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### Ràng buộc khóa ngoại {#foreign-key-constraints}

**Giới hạn của MSSQL:** Không thể có nhiều đường dẫn cascade trỏ đến cùng một bảng.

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

### Hỗ trợ JSON {#json-support}

Hãy chọn biểu thức phù hợp với cơ sở dữ liệu của bạn. Các ví dụ này giả định có cột `metadata` chứa đối tượng JSON. Trong expression builder của Kysely, hãy truyền đường dẫn JSON dưới dạng giá trị, vì một chuỗi thuần túy trong danh sách đối số của hàm được hiểu là tham chiếu cột.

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

### Xử lý ngày/giờ {#datetime-handling}

Hãy chọn kiểu biểu diễn phù hợp với driver của bạn. Ví dụ, driver PostgreSQL có thể trả về đối tượng `Date` của JavaScript, trong khi `better-sqlite3` yêu cầu các kiểu binding được SQLite hỗ trợ như chuỗi văn bản hoặc số. Khi lưu timestamp UTC dưới dạng văn bản, hãy ghi theo một định dạng ISO nhất quán và phân tích cú pháp tường minh khi đọc. Kiểu `timestamp` của SQL Server là phiên bản dòng (row version); hãy dùng `datetime2` hoặc `datetimeoffset` cho giá trị thời gian.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## Tiện ích dialect (@kysera/dialects) {#dialect-utilities-kyseradialects}

Gói `@kysera/dialects` đóng gói các thao tác đặc thù của từng dialect đằng sau một giao diện adapter thống nhất, giúp mã đa cơ sở dữ liệu không cần rẽ nhánh theo từng hệ quản trị:

```bash
pnpm add @kysera/dialects
```

### Adapter {#adapters}

`getAdapter(dialect)` trả về một `DialectAdapter` kèm các trình trợ giúp kiểm tra cấu trúc (introspection) và định dạng theo dialect:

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

Các adapter PostgreSQL và MSSQL còn hỗ trợ thêm việc quản lý schema:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### URL kết nối {#connection-urls}

Phân tích và tạo URL kết nối mà không cần tự xử lý chuỗi theo từng dialect:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### Trình khớp lỗi {#error-matchers}

Phát hiện lỗi vi phạm ràng buộc mà không cần ghi nhớ mã lỗi của từng cơ sở dữ liệu:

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

`isForeignKeyError` và `isNotNullError` sử dụng cùng chữ ký `(error, dialect)`.

### Trình trợ giúp schema theo tenant {#tenant-schema-helpers}

Dành cho kiến trúc mỗi tenant một schema (PostgreSQL/MSSQL):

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

Tất cả các trình trợ giúp tenant đều nhận tham số tùy chọn `TenantSchemaConfig` để tùy biến tiền tố `tenant_`, ví dụ `getTenantSchemaName('corp', { prefix: 'org_' })`.

## Cấu hình theo môi trường {#environment-based-configuration}

Tạo cấu hình cơ sở dữ liệu linh hoạt có thể chuyển đổi dựa trên môi trường:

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

Chọn một trong các nhóm biến môi trường sau cho môi trường của bạn và cung cấp thông tin xác thực cục bộ.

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

## Ví dụ Repository đa cơ sở dữ liệu {#cross-database-repository-example}

Ví dụ này sử dụng bảng từ migration bên dưới. Nó dựa vào giá trị mặc định của cơ sở dữ liệu khi chèn bản ghi và chuẩn hóa cờ do driver trả về khi đọc bản ghi. PostgreSQL dùng tham số boolean; MySQL và SQLite dùng `1` cho cờ số nguyên. Đối với SQL Server, hãy dùng trực tiếp query builder khi thao tác cần `OUTPUT`.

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

## Kiểm thử trên nhiều cơ sở dữ liệu {#testing-across-databases}

### Cấu hình kiểm thử {#test-configuration}

Hãy dùng một cơ sở dữ liệu kiểm thử riêng cho mỗi dialect. Áp dụng các migration trước khi mở transaction kiểm thử. Trong Vitest, hãy truy cập cơ sở dữ liệu bên trong bài kiểm thử hoặc sau khi `beforeEach` hoàn tất. Đọc biến trong lúc đăng ký suite sẽ lấy giá trị của nó trước khi quá trình thiết lập chạy.

### Ví dụ kiểm thử {#test-example}

Dùng [`testInTransaction`](/vi/docs/api/testing) cho các thao tác DML cô lập. Ví dụ này giả định cơ sở dữ liệu kiểm thử đã có bảng `users` từ migration bên dưới. Trình trợ giúp này sẽ rollback transaction kiểm thử sau khi chạy xong.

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

### Thiết lập Docker {#docker-setup}

Từ bản checkout của Kysera, hãy cài đặt workspace đã khóa phiên bản và sử dụng Docker engine cục bộ có plugin Compose. Xem trước cấu hình dự án mà không cần kết nối Docker, sau đó chạy bộ kiểm thử.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec tạo một Compose project riêng cho mỗi lần chạy. PostgreSQL và MySQL nạp `test/fixtures/database/postgres-init.sql` và `test/fixtures/database/mysql-init.sql` từ `docker-compose.test.yml`. Sau khi cả hai dịch vụ vượt qua bước kiểm tra trạng thái (health check), Xec đọc các cổng được cấp phát động trên `127.0.0.1` và chạy tuần tự `pnpm run test:multi-db`. Nó sử dụng các thiết lập kiểm thử thay vì kế thừa thông tin đăng nhập cơ sở dữ liệu. Nếu engine không khả dụng hoặc kiểm tra trạng thái thất bại, lượt chạy sẽ báo lỗi.

Alias ở thư mục gốc `pnpm test:docker` chạy cùng lệnh Xec đó. Dùng `pnpm test:docker --mssql` để bật thêm dịch vụ SQL Server 2022 thử nghiệm. Image này yêu cầu hỗ trợ `linux/amd64`. Xec cố gắng xóa project và các volume của nó ngay cả khi chạy thất bại. Nếu việc dọn dẹp gặp lỗi, hãy dùng tên project được in ra để kiểm tra lượt chạy đó trước khi xóa bất kỳ tài nguyên nào.

### Kiểm thử ma trận CI/CD {#cicd-matrix-testing}

Tệp `.github/workflows/ci.yml` của Kysera tự khởi tạo các dịch vụ dùng một lần riêng. Quy trình này áp dụng cùng các fixture PostgreSQL và MySQL và chạy tuần tự các bộ kiểm thử dùng chung. SQL Server có một bước thử nghiệm riêng.

Đối với CI của ứng dụng, hãy chọn duy nhất một thành phần quản lý các cơ sở dữ liệu kiểm thử. Dùng `xec test-docker` trong bản checkout Kysera để chạy Compose dùng một lần. Khi CI runner đã cung cấp sẵn các dịch vụ, hãy cấu hình host và port kiểm thử, đồng thời chỉ bật `TEST_POSTGRES=true` hoặc `TEST_MYSQL=true` sau khi các kiểm tra trạng thái đạt yêu cầu. Trỏ bộ kiểm thử hoàn toàn vào các cơ sở dữ liệu dùng một lần. Sử dụng [thiết lập registry của dự án](/vi/docs/getting-started#prerequisites) và lockfile cố định. Việc cài đặt gói công khai không cần token.

## Lưu ý khi migration {#migration-considerations}

Sử dụng hệ thống migration của Kysera kèm SQL đặc thù cho từng cơ sở dữ liệu khi cần:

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

## Thực hành tốt nhất {#best-practices}

1. **Luôn dùng ORDER BY khi phân trang** - Bắt buộc đối với MSSQL và là thực hành tốt cho mọi cơ sở dữ liệu

2. **Kiểm thử trên cơ sở dữ liệu đích** - Dù Kysera trừu tượng hóa các điểm khác biệt, hãy luôn kiểm thử trên đúng loại cơ sở dữ liệu production

3. **Kiểm tra ngữ nghĩa cột** theo đúng driver và dialect đích, đặc biệt là các ID tự sinh và trường thời gian.

4. **Ánh xạ cờ tường minh** khi driver trả về giá trị số nguyên.

5. **Tránh tính năng đặc thù cơ sở dữ liệu trong logic lõi** - Giữ mã đặc thù theo dialect trong các migration

6. **Dùng biến môi trường** - Cho phép cấu hình lựa chọn cơ sở dữ liệu linh hoạt

7. **Quản lý connection pool** - Cấu hình kích thước pool phù hợp với tải công việc của bạn

8. **Ràng buộc khóa ngoại** - Lưu ý các giới hạn về cascade của MSSQL

9. **Thao tác JSON** - Trừu tượng hóa sau các hàm riêng khi dùng tính năng JSON

10. **Múi giờ ngày/giờ** - Lưu timestamp theo UTC, chuyển đổi ở tầng ứng dụng

## Các bước tiếp theo {#next-steps}

- [Hướng dẫn Migrations](/vi/docs/guides/migrations) - Quản lý phiên bản schema cơ sở dữ liệu
- [Mô hình Repository](/vi/docs/api/repository) - Repository an toàn kiểu (type-safe)
- [Mô hình DAL](/vi/docs/api/dal) - Truy cập dữ liệu theo phong cách hàm
- [Plugins](/vi/docs/plugins/overview) - Các tính năng đa cơ sở dữ liệu

## Tài nguyên {#resources}

- [Tài liệu Dialects của Kysely](https://kysely.dev/docs/dialects)
- [PostgreSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
