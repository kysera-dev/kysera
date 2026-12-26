---
title: "다중 데이터베이스 설정"
description: "PostgreSQL, MySQL, SQLite, SQL Server 방언 전반에 걸쳐 Kysera를 설정하고 운영하는 방법을 안내합니다."
slug: "/ko/docs/guides/multi-database"
locale: "ko"
canonicalId: "guides/multi-database"
canonicalSha256: "b4462767a552a038"
---

# 다중 데이터베이스 설정 {#multi-database-configuration}

Kysera는 Kysely의 방언(dialect) 시스템을 통해 여러 데이터베이스 시스템을 지원합니다. 이 가이드에서는 PostgreSQL, MySQL, SQLite 및 MSSQL을 설정하고 사용하는 방법을 다룹니다.

## 개요 {#overview}

방언, 드라이버, 테이블 타입을 함께 선택하세요. 쿼리 빌더는 방언 전반에 걸쳐 동일한 API를 공유합니다. 다만 허용되는 SQL 절과 드라이버가 값을 표현하는 방식은 각 데이터베이스에 따라 결정됩니다.

- **PostgreSQL**은 `RETURNING`, identity 컬럼, 대상이 지정된 `ON CONFLICT`를 지원합니다.
- **MySQL** 리포지토리 쓰기 작업은 기본 키로 레코드를 다시 조회할 수 있습니다. [upsert 헬퍼](/ko/docs/api/repository#upsert-helpers)는 MySQL에서 표현할 수 없는 충돌 대상을 필요로 합니다.
- **SQLite**는 일반적으로 플래그를 정수로, 타임스탬프를 텍스트로 저장합니다. `RETURNING` 지원 여부는 사용 중인 SQLite 버전을 확인하세요.
- **SQL Server**는 `OUTPUT`을 지원하며 `OFFSET/FETCH`에 정렬이 필요합니다. `OUTPUT`이 필요한 쓰기 작업에는 Kysely 쿼리 빌더를 사용하세요. 리포지토리는 이 절을 생성하지 않습니다.

## 데이터베이스 연결 설정 {#database-connection-setup}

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

**설치:**

```bash
pnpm add kysely@^0.29.10 pg@^8.23.1
pnpm add -D @types/pg@^8.23.1
```

**연결 옵션:**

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

**설치:**

```bash
pnpm add kysely@^0.29.10 mysql2@^3.27.0
```

**연결 옵션:**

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

**설치:**

```bash
pnpm add kysely@^0.29.10 better-sqlite3@^13.2.0
pnpm add -D @types/better-sqlite3@^9.6.0
```

**인메모리 데이터베이스:**

```typescript
import { Kysely, SqliteDialect } from 'kysely'
import SQLite from 'better-sqlite3'

const db = new Kysely<Database>({
  dialect: new SqliteDialect({
    database: new SQLite(':memory:')
  })
})
```

**연결 옵션:**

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

**설치:**

```bash
pnpm add kysely@^0.29.10 tedious@^20.6.0 tarn@^3.1.2
```

## 방언별 고려 사항 {#dialect-specific-considerations}

### 불리언 처리 {#boolean-handling}

Kysely의 테이블 정의는 드라이버가 반환하는 값을 기술합니다. TypeScript 타입 주석만으로는 정수를 불리언으로 변환할 수 없습니다. 예를 들어 PostgreSQL은 일반적으로 불리언을 반환하는 반면, SQLite와 MySQL의 `TINYINT(1)` 컬럼은 보통 숫자를 반환합니다. 매핑 경계에서 예상치 못한 값을 거부하도록 처리하세요.

```typescript
function readFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  throw new TypeError('Expected a boolean or a 0/1 flag')
}
```

### 자동 증가 컬럼 {#auto-increment-columns}

자동 증가 기본 키에 대한 문법은 데이터베이스마다 다릅니다:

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

### 페이지네이션 {#pagination}

MSSQL은 `OFFSET`/`FETCH` 페이지네이션에 `ORDER BY`가 필요합니다:

```typescript
import { paginate } from '@kysera/core'

// SQL Server needs OFFSET/FETCH.
const { data, pagination } = await paginate(
  db.selectFrom('users').selectAll().orderBy('id', 'asc'), // ORDER BY required for MSSQL
  { page: 1, limit: 10, dialect: 'mssql' }
)
```

SQL Server 방언에서 전체 개수가 필요하지 않을 때는 `offset()`과 `fetch()`를 직접 사용하세요. 고유 키에 대한 `ORDER BY`를 지정하면 페이지 결과를 결정적으로 유지할 수 있습니다.

```typescript
const rows = await db
  .selectFrom('users')
  .selectAll()
  .orderBy('id', 'asc')
  .offset(20)
  .fetch(10)
  .execute()
```

### 외래 키 제약 조건 {#foreign-key-constraints}

**MSSQL 제한 사항:** 동일한 테이블로 향하는 여러 개의 cascade 경로를 가질 수 없습니다.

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

### JSON 지원 {#json-support}

사용하는 데이터베이스에 맞는 표현식을 선택하세요. 아래 예제는 JSON 객체가 저장된 `metadata` 컬럼을 가정합니다. Kysely의 표현식 빌더에서는 함수 인자 목록의 일반 문자열이 컬럼 참조를 의미하므로 JSON 경로를 값으로 전달하세요.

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

### 날짜/시간 처리 {#datetime-handling}

사용하는 드라이버에 맞는 표현 방식을 선택하세요. 예를 들어 PostgreSQL 드라이버는 JavaScript `Date`를 반환할 수 있는 반면, `better-sqlite3`는 텍스트나 숫자처럼 지원되는 SQLite 바인딩 타입을 요구합니다. UTC 타임스탬프를 텍스트로 저장할 때는 일관된 ISO 형식으로 기록하고 읽을 때 명시적으로 파싱하세요. SQL Server의 `timestamp`는 행 버전(row version)입니다. 시간 값에는 `datetime2` 또는 `datetimeoffset`을 사용하세요.

```typescript
const timestamp = new Date().toISOString()
const parsed = new Date(timestamp)
if (Number.isNaN(parsed.getTime())) throw new Error('Invalid timestamp')
```

## 방언 유틸리티 (@kysera/dialects) {#dialect-utilities-kyseradialects}

`@kysera/dialects` 패키지는 방언별 작업을 통합된 어댑터 인터페이스 뒤로 묶어, 다중 데이터베이스 코드에서 데이터베이스별 분기 처리가 필요 없도록 해줍니다:

```bash
pnpm add @kysera/dialects
```

### 어댑터 {#adapters}

`getAdapter(dialect)`는 인트로스펙션 헬퍼와 방언을 인식하는 포맷팅 기능을 갖춘 `DialectAdapter`를 반환합니다:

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

PostgreSQL과 MSSQL 어댑터는 스키마 관리 기능도 추가로 지원합니다:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

const pg = createPostgresAdapter({ defaultSchema: 'public' })

await pg.createSchema(db, 'tenant_123')
const schemas = await pg.getSchemas(db)
await pg.dropSchema(db, 'tenant_123', { cascade: true })
```

### 연결 URL {#connection-urls}

방언별 문자열 처리 없이 연결 URL을 파싱하고 생성합니다:

```typescript standalone
import { parseConnectionUrl, buildConnectionUrl, getDefaultPort } from '@kysera/dialects'

const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ... }

const url = buildConnectionUrl('postgres', { host: 'localhost', database: 'mydb' })
getDefaultPort('mysql') // 3306
```

### 오류 매처 {#error-matchers}

데이터베이스별 오류 코드를 외우지 않고도 제약 조건 위반을 감지합니다:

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

`isForeignKeyError`와 `isNotNullError`도 동일한 `(error, dialect)` 시그니처를 따릅니다.

### 테넌트 스키마 헬퍼 {#tenant-schema-helpers}

테넌트별 스키마(schema-per-tenant) 아키텍처(PostgreSQL/MSSQL)용:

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

모든 테넌트 헬퍼는 `tenant_` 접두사를 사용자 지정할 수 있도록 선택적 `TenantSchemaConfig`를 받습니다(예: `getTenantSchemaName('corp', { prefix: 'org_' })`).

## 환경 기반 설정 {#environment-based-configuration}

환경에 따라 전환되는 유연한 데이터베이스 설정을 구성하세요:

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

환경에 맞는 다음 그룹 중 하나를 선택하세요. 자격 증명은 로컬에서 제공하세요.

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

## 크로스 데이터베이스 리포지토리 예제 {#cross-database-repository-example}

이 예제는 아래 마이그레이션의 테이블을 사용합니다. 삽입 시 데이터베이스 기본값에 의존하며 레코드를 읽을 때 드라이버의 플래그 값을 정규화합니다. PostgreSQL은 불리언 매개변수를 사용합니다. MySQL과 SQLite는 정수 플래그로 `1`을 사용합니다. SQL Server의 경우 작업에 `OUTPUT`이 필요하면 쿼리 빌더를 직접 사용하세요.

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

## 여러 데이터베이스 환경에서의 테스트 {#testing-across-databases}

### 테스트 설정 {#test-configuration}

방언별로 별도의 테스트 데이터베이스를 사용하세요. 테스트 트랜잭션을 열기 전에 마이그레이션을 적용하세요. Vitest에서는 테스트 내부나 `beforeEach`가 완료된 후에 데이터베이스에 접근하세요. 스위트 등록 중에 변수를 읽으면 설정 전의 값이 캡처됩니다.

### 테스트 예제 {#test-example}

격리된 DML 테스트에는 [`testInTransaction`](/ko/docs/api/testing)을 사용하세요. 이 예제는 테스트 데이터베이스에 아래 마이그레이션의 `users` 테이블이 있다고 가정합니다. 이 헬퍼는 테스트 트랜잭션을 롤백합니다.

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

### Docker 설정 {#docker-setup}

Kysera 체크아웃 디렉터리에서 잠금된 워크스페이스를 설치하고 Compose 플러그인이 포함된 로컬 Docker 엔진을 사용하세요. Docker에 연결하지 않고 프로젝트를 미리 확인한 다음 테스트 스위트를 실행합니다.

```bash
pnpm install --frozen-lockfile
pnpm exec xec test-docker --dry-run
pnpm exec xec test-docker
```

Xec는 실행마다 고유한 Compose 프로젝트를 생성합니다. PostgreSQL과 MySQL은 `docker-compose.test.yml`에서 `test/fixtures/database/postgres-init.sql`과 `test/fixtures/database/mysql-init.sql`을 로드합니다. 두 서비스가 모두 헬스 체크를 통과하면 Xec는 `127.0.0.1`에 동적으로 할당된 포트를 읽어 `pnpm run test:multi-db`를 순차적으로 실행합니다. 이때 기존 데이터베이스 자격 증명을 상속하는 대신 테스트 설정을 사용합니다. 엔진을 사용할 수 없거나 헬스 체크에 실패하면 실행이 실패합니다.

루트 별칭 `pnpm test:docker`도 동일한 Xec 명령을 실행합니다. 실험적인 SQL Server 2022 서비스를 포함하려면 `pnpm test:docker --mssql`을 사용하세요. 이 이미지는 `linux/amd64` 지원이 필요합니다. Xec는 실패한 경우에도 프로젝트와 볼륨 제거를 시도합니다. 정리에 실패하면 출력된 프로젝트 이름을 사용하여 리소스를 제거하기 전에 해당 실행 상태를 점검하세요.

### CI/CD 매트릭스 테스트 {#cicd-matrix-testing}

Kysera의 `.github/workflows/ci.yml`은 자체 일회용 서비스를 프로비저닝합니다. 동일한 PostgreSQL 및 MySQL 픽스처를 적용하고 공유 테스트 스위트를 순차적으로 실행합니다. SQL Server는 별도의 실험적 단계로 실행됩니다.

애플리케이션 CI의 경우 테스트 데이터베이스의 소유 주체를 하나로 정하세요. 일회용 Compose 실행을 원한다면 Kysera 체크아웃에서 `xec test-docker`를 사용하세요. CI 러너가 이미 서비스를 제공하는 경우에는 테스트 호스트와 포트를 설정하고, 헬스 체크가 통과한 후에만 `TEST_POSTGRES=true` 또는 `TEST_MYSQL=true`를 활성화하세요. 테스트 스위트가 일회용 데이터베이스만 가리키도록 설정하세요. [프로젝트 레지스트리 설정](/ko/docs/getting-started#prerequisites)과 고정된 lockfile을 사용하세요. 공개 설치에는 토큰이 필요하지 않습니다.

## 마이그레이션 고려 사항 {#migration-considerations}

필요한 경우 데이터베이스별 SQL과 함께 Kysera의 마이그레이션 시스템을 사용하세요:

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

## 모범 사례 {#best-practices}

1. **페이지네이션에는 항상 ORDER BY를 사용하세요** - MSSQL에서는 필수이며, 모든 데이터베이스에서 좋은 습관입니다.

2. **대상 데이터베이스에서 테스트하세요** - Kysera가 차이점을 추상화해 주더라도 항상 프로덕션 데이터베이스 타입에서 테스트하세요.

3. **컬럼 시맨틱을 확인하세요** - 대상 드라이버 및 방언에 맞춰 특히 자동 생성 ID와 시간 필드의 동작을 점검하세요.

4. **플래그를 명시적으로 매핑하세요** - 드라이버가 정수 값을 노출하는 경우 명시적으로 변환하세요.

5. **핵심 로직에서는 데이터베이스별 기능을 피하세요** - 방언별 코드는 마이그레이션에 유지하세요.

6. **환경 변수를 사용하세요** - 데이터베이스 선택을 설정 가능하게 만드세요.

7. **커넥션 풀링** - 워크로드에 맞는 적절한 풀 크기를 설정하세요.

8. **외래 키 제약 조건** - MSSQL의 cascade 제한 사항을 유의하세요.

9. **JSON 연산** - JSON 기능을 사용할 때는 함수 뒤로 추상화하세요.

10. **날짜/시간대** - UTC 타임스탬프로 저장하고 애플리케이션 계층에서 변환하세요.

## 다음 단계 {#next-steps}

- [마이그레이션 가이드](/ko/docs/guides/migrations) - 데이터베이스 스키마 버전 관리
- [리포지토리 패턴](/ko/docs/api/repository) - 타입 안전한 리포지토리
- [DAL 패턴](/ko/docs/api/dal) - 함수형 데이터 접근
- [플러그인](/ko/docs/plugins/overview) - 크로스 데이터베이스 기능

## 참고 자료 {#resources}

- [Kysely Dialects Documentation](https://kysely.dev/docs/dialects)
- [PostgreSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/postgres)
- [MySQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mysql)
- [SQLite Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/sqlite)
- [MSSQL Dialect](https://github.com/kysely-org/kysely/tree/master/src/dialect/mssql)
