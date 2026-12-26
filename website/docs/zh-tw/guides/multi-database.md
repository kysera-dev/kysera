---
title: "多資料庫設定"
description: "在 PostgreSQL、MySQL、SQLite 與 SQL Server 方言之間設定並操作 Kysera。"
slug: "/zh-tw/docs/guides/multi-database"
locale: "zh-tw"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# 多資料庫設定 {#multi-database-configuration}

Kysera 透過 Kysely 的方言（dialect）系統支援多種資料庫系統。本指南說明如何設定及操作 PostgreSQL、MySQL、SQLite 與 MSSQL。

## 概覽 {#overview}

請同時選擇對應的方言、驅動程式與資料表型別。查詢建構器在各個方言之間共用相同的 API，但每種資料庫仍各自決定支援哪些 SQL 子句，以及其驅動程式如何表示值。

- **PostgreSQL** 支援 `RETURNING`、識別欄位（identity columns）以及指定目標的 `ON CONFLICT`。
- **MySQL** 的 repository 寫入操作可透過主鍵重新擷取記錄。[upsert 輔助函式](/zh-tw/docs/api/repository#upsert-helpers) 需要指定衝突目標，而 MySQL 無法表達此語法。
- **SQLite** 通常以整數儲存布林旗標，並以文字儲存時間戳記。請確認您的 SQLite 版本是否支援 `RETURNING`。
- **SQL Server** 支援 `OUTPUT`，且使用 `OFFSET/FETCH` 時必須搭配排序。需要 `OUTPUT` 的寫入操作請直接使用 Kysely 查詢建構器，repository 不會產生此子句。

## 資料庫連線設定 {#database-connection-setup}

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

**安裝：**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**連線選項：**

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

**安裝：**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**連線選項：**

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

**安裝：**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**記憶體內（in-memory）資料庫：**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**連線選項：**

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

**安裝：**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## 特定方言的注意事項 {#dialect-specific-considerations}

### 布林值處理 {#boolean-handling}

Kysely 的資料表定義描述的是驅動程式回傳的型別。單靠 TypeScript 型別標註無法將整數轉換為布林值。舉例來說，PostgreSQL 通常會直接回傳布林值，而 SQLite 與 MySQL 的 `TINYINT(1)` 欄位通常回傳數值。請在映射邊界（mapping boundary）拒絕非預期的值。

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### 自動遞增欄位 {#auto-increment-columns}

不同資料庫對自動遞增主鍵的語法各有差異：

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

### 分頁查詢 {#pagination}

MSSQL 在使用 `OFFSET`/`FETCH` 分頁時必須搭配 `ORDER BY`：

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

使用 SQL Server 方言時，若不需要總筆數，請直接使用 `offset()` 與 `fetch()`。在唯一鍵上指定 `ORDER BY` 可確保分頁結果具決定性。

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### 外鍵約束 {#foreign-key-constraints}

**MSSQL 限制：** 不可對同一張資料表建立多條級聯（cascade）路徑。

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

### JSON 支援 {#json-support}

請根據您的資料庫選用對應的運算式。以下範例假設有一個儲存 JSON 物件的 `metadata` 欄位。在 Kysely 的運算式建構器中，請將 JSON 路徑作為值傳入，因為函式引數列表中的純字串會被視為欄位參考。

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

### 日期與時間處理 {#datetime-handling}

請選擇與您的驅動程式相符的表示方式。例如，PostgreSQL 驅動程式可能會回傳 JavaScript 的 `Date`，而 `better-sqlite3` 則預期支援的 SQLite 繫結型別（例如文字或數值）。若以文字儲存 UTC 時間戳記，請統一寫入一致的 ISO 格式並在讀取時明確解析。SQL Server 的 `timestamp` 代表資料列版本；表示時間值請改用 `datetime2` 或 `datetimeoffset`。

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## 方言工具（@kysera/dialects） {#dialect-utilities-kyseradialects}

`@kysera/dialects` 套件將特定方言的操作封裝在統一的配接器（adapter）介面之後，讓跨資料庫程式碼無需針對個別資料庫撰寫條件分支：

```bash
pnpm add @kysera/dialects
```

### 配接器 {#adapters}

`getAdapter(dialect)` 會回傳一個 `DialectAdapter`，提供內省輔助函式與方言感知的格式化功能：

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

PostgreSQL 與 MSSQL 配接器還額外支援結構描述（schema）管理：

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### 連線 URL {#connection-urls}

無需針對不同方言處理字串，即可解析與建構連線 URL：

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### 錯誤比對器 {#error-matchers}

無需死記各資料庫的錯誤代碼，即可偵測約束違反錯誤：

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

`isForeignKeyError` 與 `isNotNullError` 也採用相同的 `(error, dialect)` 函式簽章。

### 租戶結構描述輔助函式 {#tenant-schema-helpers}

適用於每租戶獨立結構描述（schema-per-tenant）架構（PostgreSQL/MSSQL）：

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

所有租戶輔助函式皆接受選用的 `TenantSchemaConfig` 來自訂 `tenant_` 前綴，例如 `getTenantSchemaName('corp', { prefix: 'org_' })`。

## 基於環境的設定 {#environment-based-configuration}

建立可依執行環境切換的彈性資料庫設定：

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

請為您的執行環境選擇以下其中一組設定，並於本機環境中提供憑證。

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

## 跨資料庫 Repository 範例 {#cross-database-repository-example}

此範例使用下方遷移（migration）所建立的資料表。它在新增資料時依賴資料庫預設值，並在讀取記錄時正規化驅動程式回傳的旗標值。PostgreSQL 使用布林參數，MySQL 與 SQLite 則使用 `1` 作為整數旗標。若為 SQL Server，在需要 `OUTPUT` 的操作中請直接使用查詢建構器。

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

## 跨資料庫測試 {#testing-across-databases}

### 測試設定 {#test-configuration}

請為每個方言使用獨立的測試資料庫，並在開啟測試交易（transaction）前套用遷移。在 Vitest 中，請於測試內部或 `beforeEach` 完成後再存取資料庫；在測試套件註冊階段讀取變數會擷取到設定完成前的值。

### 測試範例 {#test-example}

使用 [`testInTransaction`](/zh-tw/docs/api/testing) 進行隔離的 DML 測試。此範例假設測試資料庫已具備下方遷移建立的 `users` 資料表，該輔助函式會回滾測試交易。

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

### Docker 設定 {#docker-setup}

從 Kysera 檢出目錄中安裝鎖定的工作區依賴，並使用具備 Compose 外掛的本機 Docker 引擎。可先在不連線至 Docker 的情況下預覽專案設定，接著再執行測試套件。

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec 會為每次執行建立一個唯一的 Compose 專案。PostgreSQL 與 MySQL 會從 `docker-compose.test.yml` 載入 `test/fixtures/database/postgres-init.sql` 與 `test/fixtures/database/mysql-init.sql`。當兩個服務都通過健康檢查後，Xec 會讀取 `127.0.0.1` 上動態指派的連接埠，並依序執行 `pnpm run test:multi-db`。它會使用測試設定，而不會繼承現有的資料庫憑證。若引擎無法使用或健康檢查失敗，該次執行將會失敗。

根目錄別名 `pnpm test:docker` 會執行相同的 Xec 指令。若要納入實驗性的 SQL Server 2022 服務，請使用 `pnpm test:docker --mssql`；該映像檔需要 `linux/amd64` 架構支援。即使執行失敗，Xec 仍會嘗試移除該專案及其磁碟區（volumes）。若清理失敗，請使用輸出的專案名稱檢查該次執行，再手動移除相關資源。

### CI/CD 矩陣測試 {#cicd-matrix-testing}

Kysera 的 `.github/workflows/ci.yml` 會自行佈建可拋棄式（disposable）服務，套用相同的 PostgreSQL 與 MySQL 測試資料集，並依序執行共用測試套件；SQL Server 則另有獨立的實驗性步驟。

對於應用程式 CI，請指定單一的測試資料庫管理者。若需可拋棄式的 Compose 執行環境，請在 Kysera 檢出目錄中使用 `xec test-docker`。若 CI runner 已預先提供服務，請設定測試主機與連接埠，並僅在健康檢查通過後才啟用 `TEST_POSTGRES=true` 或 `TEST_MYSQL=true`。測試套件應專門指向可拋棄式資料庫，並搭配[專案登錄檔設定](/zh-tw/docs/getting-started#prerequisites)與凍結的 lockfile；公開套件安裝無需 token。

## 遷移注意事項 {#migration-considerations}

必要時，可搭配特定資料庫的 SQL 使用 Kysera 的遷移系統：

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

## 最佳實務 {#best-practices}

1. **分頁查詢務必搭配 ORDER BY** — MSSQL 強制要求，對所有資料庫亦是良好實務

2. **在目標資料庫上進行測試** — 儘管 Kysera 抽象化了部分差異，仍務必在正式環境所使用的資料庫類型上測試

3. **比對欄位語意與目標驅動程式及方言** — 特別是自動產生的 ID 與時間相關欄位

4. **明確映射旗標值** — 當驅動程式回傳整數值時務必顯式轉換

5. **避免在核心邏輯中使用特定資料庫功能** — 將方言專屬程式碼集中於遷移檔案中

6. **使用環境變數** — 讓資料庫選擇具備可設定性

7. **連線池設定** — 依據工作負載設定適當的連線池大小

8. **外鍵約束** — 留意 MSSQL 的級聯路徑限制

9. **JSON 操作** — 使用 JSON 功能時將其抽象封裝於函式後方

10. **日期與時間時區** — 以 UTC 時間戳記儲存，並在應用層進行轉換

## 後續步驟 {#next-steps}

- [遷移指南](/zh-tw/docs/guides/migrations) - 資料庫結構描述版本控制
- [Repository 模式](/zh-tw/docs/api/repository) - 型別安全的 Repository
- [DAL 模式](/zh-tw/docs/api/dal) - 函式式資料存取
- [外掛](/zh-tw/docs/plugins/overview) - 跨資料庫功能

## 參考資源 {#resources}

- [Kysely 方言文件](https://kysely.dev/docs/dialects)
- [PostgreSQL 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL 方言](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
