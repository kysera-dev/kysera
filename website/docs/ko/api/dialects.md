---
symbols:
  - ConnectionConfig
  - DatabaseErrorLike
  - DialectAdapter
  - DialectAdapterOptions
  - MSSQLAdapter
  - MySQLAdapter
  - PostgresAdapter
  - SQLiteAdapter
  - SchemaCopyOptions
  - createMSSQLAdapter
  - createMySQLAdapter
  - createPostgresAdapter
  - createSQLiteAdapter
  - escapeIdentifier
  - formatDate
  - getCurrentTimestamp
  - getDatabaseSize
  - getTableColumns
  - getTables
  - isForeignKeyError
  - isNotNullError
  - isUniqueConstraintError
  - mssqlAdapter
  - mysqlAdapter
  - postgresAdapter
  - sqliteAdapter
  - tableExists
  - truncateAllTables
title: "@kysera/dialects"
description: "PostgreSQL, MySQL, SQLite, MSSQL을 위한 방언별 유틸리티"
slug: "/ko/docs/api/dialects"
locale: "ko"
canonicalId: "api/dialects"
canonicalSha256: "218fd43b819955c2"
---

# @kysera/dialects {#kysera-dialects}

Kysely 데이터베이스 작업을 위한 방언별 유틸리티입니다. PostgreSQL, MySQL, SQLite, MSSQL에 대해 연결 관리, 오류 감지, 데이터베이스 인트로스펙션, 멀티 테넌트 스키마 유틸리티 및 생산성 도구를 갖춘 통합 어댑터 인터페이스를 제공합니다.

## 설치 {#installation}

```bash
npm install @kysera/dialects kysely
```

## 개요 {#overview}

**의존성:** @kysera/core (peer: kysely >=0.29.0)
**지원 데이터베이스:** PostgreSQL, MySQL, SQLite, MSSQL

:::info{title="패키지 유형"}
이 패키지는 방언별 추상화를 제공하는 **유틸리티 패키지**입니다. Kysely 인스턴스와 함께 직접 동작하며, 데이터베이스 간 호환성을 위해 다른 Kysera 패키지(executor, repository, DAL)에서 내부적으로 사용됩니다.
:::

## 주요 기능 {#key-features}

- **통합 어댑터 인터페이스** - 지원되는 모든 방언을 위한 단일 API
- **연결 URL 유틸리티** - 연결 URL 파싱 및 생성
- **오류 감지** - 제약 조건 위반(고유, 외래 키, not-null) 식별
- **데이터베이스 인트로스펙션** - 테이블 존재 여부 확인, 컬럼 조회, 테이블 목록 조회
- **스키마 관리** - 스키마 생성, 삭제, 복제 (PostgreSQL/MSSQL)
- **멀티 테넌트 유틸리티** - 테넌트 스키마 이름 생성 및 파싱
- **스키마 검사** - 인덱스, 외래 키, 스키마 정보 조회 (PostgreSQL)
- **Search Path 관리** - PostgreSQL search_path 제어
- **방언 헬퍼** - 식별자 이스케이프, 타임스탬프 포맷팅, 날짜 처리
- **테스트 유틸리티** - 테이블 비우기(truncate), 데이터베이스 크기 조회

## 빠른 시작 {#quick-start}

### 어댑터 사용 (권장) {#using-adapters-recommended}

```typescript
import { getAdapter } from '@kysera/dialects'
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new Pool({
      /* ... */
    })
  })
})

// Get adapter for your dialect
const adapter = getAdapter('postgres')

// Use adapter methods
const exists = await adapter.tableExists(db, 'users')
console.log('Users table exists:', exists)

// With schema support
const authTables = await adapter.getTables(db, { schema: 'auth' })
console.log('Auth tables:', authTables)

// Get table columns
const columns = await adapter.getTableColumns(db, 'users', { schema: 'auth' })
console.log('Columns:', columns)

// Check error types
try {
  await db.insertInto('users').values({ email: 'duplicate@example.com' }).execute()
} catch (error) {
  if (adapter.isUniqueConstraintError(error)) {
    console.log('Duplicate email!')
  }
}
```

### 헬퍼 함수 사용 (하위 호환) {#using-helper-functions-backward-compatible}

```typescript
import {
  tableExists,
  getTableColumns,
  escapeIdentifier,
  isUniqueConstraintError,
  parseConnectionUrl,
  buildConnectionUrl,
  // Multi-tenant utilities
  getTenantSchemaName,
  filterTenantSchemas,
  // Error detection
  errorMatchers
} from '@kysera/dialects'

// Check table existence with schema
const exists = await tableExists(db, 'users', 'postgres', { schema: 'auth' })

// Get columns
const columns = await getTableColumns(db, 'users', 'mysql')

// Escape identifier
const escaped = escapeIdentifier('my-table', 'sqlite')

// Parse connection URL
const config = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

// Multi-tenant schema naming
const tenantSchema = getTenantSchemaName('acme')  // 'tenant_acme'

// Pre-built error matchers
if (errorMatchers.postgres.uniqueConstraint(error)) {
  console.log('Duplicate value!')
}
```

## 내보내기 {#exports}

```typescript
// Types
export type {
  Dialect,                // 'postgres' | 'mysql' | 'sqlite' | 'mssql' (from @kysera/core)
  ConnectionConfig,       // Connection configuration interface
  DialectAdapter,         // Adapter interface
  DialectAdapterOptions,  // Adapter configuration options
  SchemaOptions,          // Schema-aware operation options
  DatabaseErrorLike       // Error object shape
} from './types'

// Factory and adapters
export {
  getAdapter,             // Get singleton adapter instance
  createDialectAdapter,   // Create new adapter instance
  registerAdapter,        // Register custom adapter
  type AdapterOptions     // Discriminated union of dialect + adapter options
} from './factory'

export {
  PostgresAdapter,        // PostgreSQL adapter class
  postgresAdapter,        // PostgreSQL singleton
  createPostgresAdapter,  // Factory function
  type PostgresAdapterOptions
} from './adapters/postgres'

export {
  MySQLAdapter,           // MySQL adapter class
  mysqlAdapter,           // MySQL singleton
  createMySQLAdapter,     // Factory function
  type MySQLAdapterOptions
} from './adapters/mysql'

export {
  SQLiteAdapter,          // SQLite adapter class
  sqliteAdapter,          // SQLite singleton
  createSQLiteAdapter,    // Factory function
  type SQLiteAdapterOptions
} from './adapters/sqlite'

export {
  MSSQLAdapter,           // MSSQL adapter class
  mssqlAdapter,           // MSSQL singleton
  createMSSQLAdapter,     // Factory function
  type MSSQLAdapterOptions
} from './adapters/mssql'

// Connection utilities
export {
  parseConnectionUrl,     // Parse database URL
  buildConnectionUrl,     // Build database URL
  getDefaultPort          // Get default port for dialect
} from './connection'

// Helper functions (standalone, backward compatible)
export {
  validateIdentifier,     // Validate SQL identifier
  assertValidIdentifier,  // Assert valid identifier (throws)
  tableExists,            // Check if table exists
  getTableColumns,        // Get table column names
  getTables,              // Get all tables
  escapeIdentifier,       // Escape SQL identifier
  getCurrentTimestamp,    // Get current timestamp expression
  formatDate,             // Format date for database
  isUniqueConstraintError,// Check unique constraint error
  isForeignKeyError,      // Check foreign key error
  isNotNullError,         // Check not-null constraint error
  getDatabaseSize,        // Get database size in bytes
  truncateAllTables,      // Truncate all tables (testing)
  // Schema utilities
  resolveSchema,          // Resolve schema name with validation
  qualifyTableName,       // Create qualified table name
  // Multi-tenant utilities
  getTenantSchemaName,    // Generate tenant schema name
  parseTenantSchemaName,  // Extract tenant ID from schema name
  isTenantSchema,         // Check if schema is a tenant schema
  filterTenantSchemas,    // Filter array to tenant schemas only
  extractTenantIds,       // Extract tenant IDs from schema array
  type TenantSchemaConfig,  // Multi-tenant configuration
  type SchemaCopyOptions,   // Standalone schema-copy options type (NOT the cloneSchema parameter)
  // Error detection utilities
  extractErrorInfo,       // Extract normalized error info
  createErrorMatcher,     // Create custom error matcher
  errorMatchers,          // Pre-built error matchers
  type ExtractedErrorInfo,  // Normalized error information
  type ErrorMatcherConfig   // Error matcher configuration
} from './helpers'
```

| 내보내기 | 용도 |
| --- | --- |
| `DatabaseErrorLike` | 데이터베이스 오류 감지를 위한 오류 객체 형태 |
| `postgresAdapter` | 'public' 스키마를 사용하는 기본 PostgreSQL 어댑터 인스턴스 |
| `mysqlAdapter` | 기본 MySQL 어댑터 인스턴스 |
| `sqliteAdapter` | 기본 SQLite 어댑터 인스턴스 |
| `mssqlAdapter` | 'dbo' 스키마를 사용하는 기본 MSSQL 어댑터 인스턴스 |

## 핵심 개념 {#core-concepts}

### 어댑터 패턴 {#adapter-pattern}

`DialectAdapter` 인터페이스는 방언별 작업을 위한 통합 API를 제공합니다:

```typescript
interface DialectAdapter {
  readonly dialect: Dialect
  readonly defaultSchema: string

  // Port and formatting
  getDefaultPort(): number | null
  getCurrentTimestamp(): string
  escapeIdentifier(identifier: string): string
  formatDate(date: Date): string

  // Error detection
  isUniqueConstraintError(error: unknown): boolean
  isForeignKeyError(error: unknown): boolean
  isNotNullError(error: unknown): boolean

  // Introspection (with optional schema support)
  tableExists(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<boolean>
  getTableColumns(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<string[]>
  getTables(db: Kysely<any>, options?: SchemaOptions): Promise<string[]>

  // Testing utilities (with optional schema support)
  getDatabaseSize(db: Kysely<any>, databaseName?: string): Promise<number>
  truncateTable(db: Kysely<any>, tableName: string, options?: SchemaOptions): Promise<boolean>
  truncateAllTables(db: Kysely<any>, exclude?: string[], options?: SchemaOptions): Promise<void>
}
```

### SchemaOptions 인터페이스 {#schemaoptions-interface}

스키마 인식 데이터베이스 작업을 위한 옵션입니다:

```typescript
interface SchemaOptions {
  /**
   * Schema name for the operation.
   * - PostgreSQL: Defaults to 'public' if not specified
   * - MySQL: Uses DATABASE() (schema = database in MySQL)
   * - SQLite: Not supported (single schema only)
   * - MSSQL: Defaults to 'dbo' if not specified
   */
  schema?: string
}
```

**예제:**
```typescript
// Query tables in specific schema
await adapter.tableExists(db, 'users', { schema: 'auth' })

// Multi-tenant usage
await adapter.getTables(db, { schema: `tenant_${tenantId}` })
```

## API 레퍼런스 {#api-reference}

### 팩토리 함수 {#factory-functions}

#### `getAdapter(dialect)` {#getadapterdialect}

지정한 방언에 대한 싱글톤 어댑터 인스턴스를 가져옵니다.

<!-- doc-snippet: skip -->
```typescript
function getAdapter(dialect: Dialect): DialectAdapter

// Example
const adapter = getAdapter('postgres')
console.log(adapter.getDefaultPort())   // 5432
console.log(adapter.defaultSchema)      // 'public'
```

**지원 방언:** `postgres`, `mysql`, `sqlite`, `mssql`

#### `createDialectAdapter(dialect, options?)` {#createdialectadapterdialect-options}

사용자 지정 옵션으로 새 어댑터 인스턴스를 생성합니다.

```typescript standalone
import { createDialectAdapter } from '@kysera/dialects'

// Example - custom default schema
const adapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
console.log(adapter.defaultSchema)  // 'auth'
```

#### `registerAdapter(adapter)` {#registeradapteradapter}

기본 인스턴스를 대체하여 사용자 지정 방언 어댑터를 등록합니다.

<!-- doc-snippet: skip -->
```typescript
function registerAdapter(adapter: DialectAdapter): void

// Example
const customAdapter = new PostgresAdapter({ defaultSchema: 'custom' })
registerAdapter(customAdapter)
```

#### `AdapterOptions` 타입 {#adapteroptions-type}

각 방언과 해당 어댑터 옵션을 짝짓는 판별 공용체(discriminated union)로, 어댑터 설정을 단일 값으로 저장할 때 유용합니다:

```typescript
type AdapterOptions =
  | { dialect: 'postgres'; options?: PostgresAdapterOptions }
  | { dialect: 'mysql'; options?: MySQLAdapterOptions }
  | { dialect: 'sqlite'; options?: SQLiteAdapterOptions }
  | { dialect: 'mssql'; options?: MSSQLAdapterOptions }

// Example
const config: AdapterOptions = { dialect: 'postgres', options: { defaultSchema: 'app' } }
const adapter = createDialectAdapter(config.dialect, config.options)
```

### 연결 유틸리티 {#connection-utilities}

#### `parseConnectionUrl(url)` {#parseconnectionurlurl}

데이터베이스 연결 URL을 설정 객체로 파싱합니다.

```typescript standalone
import { parseConnectionUrl } from '@kysera/dialects'

// Examples
const config1 = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

const config2 = parseConnectionUrl('mysql://localhost/testdb')
// host: 'localhost', database: 'testdb', ssl: false. No port or credentials.
```

#### `buildConnectionUrl(dialect, config)` {#buildconnectionurldialect-config}

설정 객체로부터 연결 URL을 생성합니다.

```typescript standalone
import { buildConnectionUrl } from '@kysera/dialects'

// Examples
const url = buildConnectionUrl('postgres', {
  host: 'localhost',
  database: 'mydb',
  user: 'admin',
  password: 'secret',
  ssl: true
})
// 'postgresql://admin:secret@localhost:5432/mydb?ssl=true'
```

#### `getDefaultPort(dialect)` {#getdefaultportdialect}

방언의 기본 포트를 가져옵니다.

```typescript
getDefaultPort('postgres')  // 5432
getDefaultPort('mysql')     // 3306
getDefaultPort('sqlite')    // null
getDefaultPort('mssql')     // 1433
```

---

## 멀티 테넌트 유틸리티 {#multi-tenant-utilities}

테넌트별 스키마(schema-per-tenant) 멀티 테넌시 패턴을 관리하기 위한 유틸리티입니다.

### `getTenantSchemaName(tenantId, config?)` {#gettenantschemanametenantid-config}

테넌트 ID로부터 테넌트 스키마 이름을 생성합니다.

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'

// Examples
getTenantSchemaName('123')                        // 'tenant_123'
getTenantSchemaName('acme')                       // 'tenant_acme'
getTenantSchemaName('corp', { prefix: 'org_' })   // 'org_corp'
```

**예외 발생:** 생성된 스키마 이름이 유효하지 않으면 Error를 발생시킵니다

### `parseTenantSchemaName(schemaName, config?)` {#parsetenantschemanameschemaname-config}

테넌트 스키마 이름에서 테넌트 ID를 추출합니다.

```typescript standalone
import { parseTenantSchemaName } from '@kysera/dialects'

// Examples
parseTenantSchemaName('tenant_123')                       // '123'
parseTenantSchemaName('tenant_acme')                      // 'acme'
parseTenantSchemaName('public')                           // null
parseTenantSchemaName('org_corp', { prefix: 'org_' })     // 'corp'
```

### `isTenantSchema(schemaName, config?)` {#istenantschemaschemaname-config}

스키마 이름이 테넌트 스키마 패턴과 일치하는지 확인합니다.

```typescript standalone
import { isTenantSchema } from '@kysera/dialects'

// Examples
isTenantSchema('tenant_123')                       // true
isTenantSchema('public')                           // false
isTenantSchema('org_corp', { prefix: 'org_' })     // true
```

### `filterTenantSchemas(schemas, config?)` {#filtertenantschemasschemas-config}

스키마 이름 배열을 테넌트 스키마만 남도록 필터링합니다.

<!-- doc-snippet: skip -->
```typescript
function filterTenantSchemas(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
filterTenantSchemas(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['tenant_1', 'tenant_2']
```

### `extractTenantIds(schemas, config?)` {#extracttenantidsschemas-config}

스키마 이름 배열에서 테넌트 ID를 추출합니다.

<!-- doc-snippet: skip -->
```typescript
function extractTenantIds(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
extractTenantIds(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['1', '2']
```

### `TenantSchemaConfig` 인터페이스 {#tenantschemaconfig-interface}

```typescript
interface TenantSchemaConfig {
  /** Prefix for tenant schema names (default: 'tenant_') */
  prefix?: string
}
```

---

## 오류 감지 유틸리티 {#error-detection-utilities}

데이터베이스 제약 조건 오류를 감지하고 처리하기 위한 유틸리티입니다.

### `extractErrorInfo(error)` {#extracterrorinfoerror}

데이터베이스 오류에서 오류 정보를 추출하고 정규화합니다.

```typescript standalone
import { extractErrorInfo } from '@kysera/dialects'

const error = Object.assign(new Error('Unique constraint violation'), { code: '23505' })
const info = extractErrorInfo(error)
console.log(info.code)            // '23505'
console.log(info.message)         // 'unique constraint violation' (lowercase)
console.log(info.originalMessage) // 'Unique constraint violation'
console.log(info.number)          // undefined (an MSSQL error can have a number)
```

### `ExtractedErrorInfo` 인터페이스 {#extractederrorinfo-interface}

```typescript
interface ExtractedErrorInfo {
  code: string                  // Error code (e.g., '23505')
  message: string               // Lowercase message for matching
  originalMessage: string       // Original error message
  number: number | undefined    // MSSQL error number
}
```

### `createErrorMatcher(config)` {#createerrormatcherconfig}

사용자 지정 오류 매처 함수를 생성합니다.

```typescript standalone
import { createErrorMatcher } from '@kysera/dialects'

// Example - create a unique constraint matcher
const isUniqueConstraint = createErrorMatcher({
  codes: ['23505'],
  messages: ['unique constraint']
})

const error = Object.assign(new Error('Duplicate email'), { code: '23505' })
if (isUniqueConstraint(error)) {
  console.log('Duplicate value!')
}
```

### `ErrorMatcherConfig` 인터페이스 {#errormatcherconfig-interface}

```typescript
interface ErrorMatcherConfig {
  codes?: string[]      // PostgreSQL/MySQL error codes
  numbers?: number[]    // MSSQL error numbers
  messages?: string[]   // Message substrings (case-insensitive)
}
```

### `errorMatchers` Object {#errormatchers-object}

모든 방언에 대해 미리 구성된 오류 매처:

```typescript standalone
import { errorMatchers } from '@kysera/dialects'

function classify(dialect: keyof typeof errorMatchers, error: unknown) {
  const match = errorMatchers[dialect]
  if (match.uniqueConstraint(error)) return 'duplicate'
  if (match.foreignKey(error)) return 'foreign-key'
  if (match.notNull(error)) return 'missing-value'
  return 'unknown'
}

// PostgreSQL codes 23505, 23503, 23502
classify('postgres', { code: '23505' }) // 'duplicate'
// MySQL codes ER_DUP_ENTRY, ER_NO_REFERENCED_ROW_2, ER_BAD_NULL_ERROR
classify('mysql', { code: 'ER_NO_REFERENCED_ROW_2' }) // 'foreign-key'
// SQLite reports UNIQUE, FOREIGN KEY and NOT NULL constraint failures in messages.
classify('sqlite', new Error('NOT NULL constraint failed: users.name')) // 'missing-value'
// SQL Server numbers 2627/2601, 547, 515
classify('mssql', { number: 2601 }) // 'duplicate'
```

**예제:**
```typescript
import { errorMatchers } from '@kysera/dialects'

try {
  await db.insertInto('users').values(data).execute()
} catch (error) {
  if (errorMatchers.postgres.uniqueConstraint(error)) {
    console.log('Duplicate email')
  } else if (errorMatchers.postgres.foreignKey(error)) {
    console.log('Invalid foreign key reference')
  }
}
```

---

## 스키마 유틸리티 {#schema-utilities}

### `resolveSchema(defaultSchema, options?)` {#resolveschemadefaultschema-options}

유효성 검사와 함께 스키마 이름을 확인합니다.

```typescript standalone
import { resolveSchema } from '@kysera/dialects'

// Examples
resolveSchema('public', { schema: 'auth' })  // 'auth'
resolveSchema('public', {})                  // 'public'
resolveSchema('public')                      // 'public'
```

**예외 발생:** 스키마 이름이 유효하지 않으면 Error를 발생시킵니다

### `qualifyTableName(schema, tableName, escapeIdentifierFn)` {#qualifytablenameschema-tablename-escapeidentifierfn}

스키마 접두사가 포함된 정규화된 테이블 이름을 생성합니다.

```typescript standalone
import { qualifyTableName, escapeIdentifier } from '@kysera/dialects'

qualifyTableName('auth', 'users', id => escapeIdentifier(id, 'postgres'))
// PostgreSQL: "auth"."users"

qualifyTableName('app', 'users', id => escapeIdentifier(id, 'mysql'))
// MySQL: `app`.`users`
```

### `validateIdentifier(name)` {#validateidentifiername}

SQL 식별자(테이블 이름, 컬럼 이름, 스키마 이름)의 유효성을 검사합니다.

```typescript standalone
import { validateIdentifier } from '@kysera/dialects'

// Examples
validateIdentifier('users')           // true
validateIdentifier('public.users')    // true
validateIdentifier('_private_table')  // true
validateIdentifier('123invalid')      // false (starts with number)
validateIdentifier('table-name')      // false (contains hyphen)
validateIdentifier('')                // false (empty)
```

**규칙:**
- 문자 또는 밑줄(_)로 시작해야 함
- 문자, 숫자, 밑줄(_), 점(.)을 포함할 수 있음
- 최대 128자

### `assertValidIdentifier(name, context?)` {#assertvalididentifiername-context}

식별자가 유효한지 단언하며, 유효하지 않으면 오류를 발생시킵니다.

<!-- doc-snippet: skip -->
```typescript
function assertValidIdentifier(name: string, context?: string): void

// Examples
assertValidIdentifier('users', 'table name')     // passes
assertValidIdentifier('123bad', 'table name')    // throws: "Invalid table name: 123bad"
```

---

## PostgreSQL 어댑터 {#postgresql-adapter}

### PostgresAdapterOptions {#postgresadapteroptions}

```typescript
interface PostgresAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

### 어댑터 생성 {#creating-an-adapter}

```typescript standalone
import { consoleLogger } from '@kysera/core'
import { createPostgresAdapter } from '@kysera/dialects'

// Default (public schema)
const adapter = createPostgresAdapter()

// Custom default schema
const authAdapter = createPostgresAdapter({ defaultSchema: 'auth' })

// With logger
const customAdapter = createPostgresAdapter({
  defaultSchema: 'app',
  logger: consoleLogger
})
```

### 스키마 관리 메서드 {#schema-management-methods}

PostgreSQL 어댑터는 전체 스키마 관리 기능을 제공합니다:

#### `schemaExists(db, schemaName)` {#schemaexistsdb-schemaname}

스키마가 존재하는지 확인합니다.

```typescript
const exists = await adapter.schemaExists(db, 'auth')
```

#### `getSchemas(db)` {#getschemasdb}

모든 스키마를 가져옵니다(시스템 스키마 `pg_%`, `information_schema` 제외).

```typescript
const schemas = await adapter.getSchemas(db)
// ['public', 'auth', 'admin', 'tenant_1', 'tenant_2']
```

#### `createSchema(db, schemaName, options?)` {#createschemadb-schemaname-options}

새 스키마를 생성합니다.

```typescript
// Basic usage
await adapter.createSchema(db, 'tenant_123')

// With IF NOT EXISTS
await adapter.createSchema(db, 'tenant_123', { ifNotExists: true })
```

**반환값:** 생성된 경우 `true`, 이미 존재하는 경우 `false`

#### `dropSchema(db, schemaName, options?)` {#dropschemadb-schemaname-options}

스키마를 삭제합니다.

```typescript
// Basic usage
await adapter.dropSchema(db, 'tenant_123')

// With IF EXISTS
await adapter.dropSchema(db, 'tenant_123', { ifExists: true })

// With CASCADE (drops all contained objects)
await adapter.dropSchema(db, 'tenant_123', { ifExists: true, cascade: true })
```

**보호되는 스키마** (삭제 불가):
- `public`
- `pg_catalog`
- `information_schema`

### 스키마 검사 메서드 {#schema-inspection-methods}

#### `getSchemaInfo(db, schemaName)` {#getschemainfodb-schemaname}

스키마에 대한 상세 정보를 가져옵니다.

```typescript
const info = await adapter.getSchemaInfo(db, 'tenant_123')
// {
//   name: 'tenant_123',
//   tableCount: 15,
//   owner: 'app_user',
//   sizeBytes: 1048576
// }
```

#### `getSchemaIndexes(db, options?)` {#getschemaindexesdb-options}

스키마 내 모든 테이블의 인덱스 정보를 가져옵니다.

```typescript
const indexes = await adapter.getSchemaIndexes(db, { schema: 'auth' })
// [
//   {
//     tableName: 'users',
//     indexName: 'users_pkey',
//     indexType: 'btree',
//     isUnique: true,
//     isPrimary: true,
//     columns: ['id']
//   },
//   {
//     tableName: 'users',
//     indexName: 'users_email_idx',
//     indexType: 'btree',
//     isUnique: true,
//     isPrimary: false,
//     columns: ['email']
//   }
// ]
```

#### `getSchemaForeignKeys(db, options?)` {#getschemaforeignkeysdb-options}

스키마 내 외래 키 관계를 가져옵니다.

```typescript
const fks = await adapter.getSchemaForeignKeys(db, { schema: 'public' })
// [
//   {
//     constraintName: 'posts_user_id_fkey',
//     tableName: 'posts',
//     columnName: 'user_id',
//     referencedSchema: 'public',
//     referencedTable: 'users',
//     referencedColumn: 'id',
//     onDelete: 'CASCADE',
//     onUpdate: 'CASCADE'
//   }
// ]
```

### Search Path 관리 {#search-path-management}

#### `getSearchPath(db)` {#getsearchpathdb}

현재 search_path 설정을 가져옵니다.

```typescript
const path = await adapter.getSearchPath(db)
// ['public', 'tenant_123']
```

#### `setSearchPath(db, schemas)` {#setsearchpathdb-schemas}

현재 세션의 search path를 설정합니다. 일반 스키마 이름과 함께 정확한 PostgreSQL 플레이스홀더 `$user`도 지원됩니다.

```typescript
await adapter.setSearchPath(db, ['tenant_123', 'public'])
```

#### `withSearchPath(db, schemas, fn)` {#withsearchpathdb-schemas-fn}

임시 search path로 함수를 실행한 뒤 빈 경로를 포함한 이전 설정을 정확히 복원합니다. 커넥션 풀을 사용할 때는 전체 작업 동안 단일 커넥션을 획득하고, 콜백 내의 모든 쿼리에 해당 커넥션을 사용하세요.

```typescript
const result = await db.connection().execute(conn =>
  adapter.withSearchPath(conn, ['tenant_123'], () =>
    conn.selectFrom('users').selectAll().execute()
  )
)
```

### 스키마 복제 메서드 {#schema-cloning-methods}

#### `cloneSchema(db, sourceSchema, targetSchema, options?)` {#cloneschemadb-sourceschema-targetschema-options}

스키마의 구조(테이블, 인덱스, 제약 조건)를 새 스키마로 복제합니다.

```typescript
// Clone structure only
await adapter.cloneSchema(db, 'template', 'tenant_456')

// Clone with data
await adapter.cloneSchema(db, 'template', 'tenant_456', { includeData: true })

// Exclude certain tables
await adapter.cloneSchema(db, 'template', 'tenant_456', { excludeTables: ['logs'] })
```

**옵션:** `{ includeData?: boolean; excludeTables?: string[] }`
- `includeData` - 테이블 데이터 포함 여부 (기본값: `false`)
- `excludeTables` - 복제에서 제외할 테이블

:::note
내보내진 `SchemaCopyOptions` 타입은 독립형 헬퍼 타입이며 `cloneSchema()`의 매개변수 타입이 **아닙니다** — 특히 `includeTables` 필드는 `cloneSchema()`에서 지원되지 않습니다.
:::

#### `compareSchemas(db, schema1, schema2)` {#compareschemasdb-schema1-schema2}

두 스키마를 비교하여 차이점을 반환합니다.

```typescript
const diff = await adapter.compareSchemas(db, 'template', 'tenant_123')
// {
//   onlyInFirst: ['archived_users'],
//   onlyInSecond: ['custom_settings'],
//   inBoth: ['users', 'posts']
// }
```

---

## MySQL 어댑터 {#mysql-adapter}

### MySQLAdapterOptions {#mysqladapteroptions}

```typescript
interface MySQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="MySQL 스키마 동작"}
MySQL에서 "schema"와 "database"는 동의어입니다. `schema` 옵션은 현재 데이터베이스 컨텍스트에 매핑됩니다. 빈 문자열은 현재 데이터베이스(`DATABASE()`)를 사용함을 의미합니다.
:::

### 어댑터 생성 {#creating-an-adapter-1}

```typescript standalone
import { createMySQLAdapter } from '@kysera/dialects'

// Default (current database)
const adapter = createMySQLAdapter()

// Specific database as default
const customAdapter = createMySQLAdapter({ defaultSchema: 'my_database' })
```

### 방언별 동작 {#dialect-specific-behavior}

```typescript
const adapter = getAdapter('mysql')

adapter.getDefaultPort()                    // 3306
adapter.getCurrentTimestamp()               // 'CURRENT_TIMESTAMP'
adapter.escapeIdentifier('my-table')        // `my-table`
adapter.formatDate(new Date())              // 'YYYY-MM-DD HH:MM:SS.mmm' (includes milliseconds)
adapter.isUniqueConstraintError(e)          // code 'ER_DUP_ENTRY' or '1062'
adapter.isForeignKeyError(e)                // code '1451', '1452'
adapter.isNotNullError(e)                   // code 'ER_BAD_NULL_ERROR' or '1048'
```

---

## SQLite 어댑터 {#sqlite-adapter}

### SQLiteAdapterOptions {#sqliteadapteroptions}

```typescript
interface SQLiteAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="SQLite 스키마 동작"}
`defaultSchema`는 `'main'`입니다. SchemaOptions를 통해 전달된 `'main'`이 아닌 스키마는 해당 이름의 `ATTACH`된 데이터베이스를 대상으로 하며, 인트로스펙션 쿼리는 `<schema>.sqlite_master`와 정규화된 테이블 이름을 통해 실행됩니다. 연결된(attached) 데이터베이스가 없으면 `'main'`만 존재합니다.
:::

### 어댑터 생성 {#creating-an-adapter-2}

```typescript standalone
import { createSQLiteAdapter } from '@kysera/dialects'

const adapter = createSQLiteAdapter()
```

### 방언별 동작 {#dialect-specific-behavior-1}

```typescript
const adapter = getAdapter('sqlite')

adapter.getDefaultPort()                    // null (file-based)
adapter.getCurrentTimestamp()               // "datetime('now')"
adapter.escapeIdentifier('my-table')        // "my-table"
adapter.formatDate(new Date())              // ISO string
adapter.isUniqueConstraintError(e)          // message 'UNIQUE constraint failed'
adapter.isForeignKeyError(e)                // message 'FOREIGN KEY constraint failed'
adapter.isNotNullError(e)                   // message 'NOT NULL constraint failed'
```

---

## MSSQL 어댑터 {#mssql-adapter}

### MSSQLAdapterOptions {#mssqladapteroptions}

```typescript
interface MSSQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

SQL Server 2017+, Azure SQL Database 및 Azure SQL Edge를 지원합니다.

### 어댑터 생성 {#creating-an-adapter-3}

```typescript standalone
import { createMSSQLAdapter } from '@kysera/dialects'

// Default (dbo schema)
const adapter = createMSSQLAdapter()

// Custom default schema
const customAdapter = createMSSQLAdapter({ defaultSchema: 'app' })
```

### 스키마 관리 메서드 (MSSQL) {#schema-management-methods-mssql}

MSSQL 어댑터는 PostgreSQL과 유사한 스키마 관리 기능을 제공합니다:

```typescript
// Check if schema exists
const exists = await adapter.schemaExists(db, 'auth')

// Get all schemas (excludes system schemas)
const schemas = await adapter.getSchemas(db)
// ['dbo', 'auth', 'admin', ...]

// Create a new schema
await adapter.createSchema(db, 'auth')

// Drop a schema
await adapter.dropSchema(db, 'auth')
```

**보호되는 스키마** (삭제 불가):
- `dbo`
- `sys`
- `INFORMATION_SCHEMA`
- `guest`

### 방언별 동작 {#dialect-specific-behavior-2}

```typescript
const adapter = getAdapter('mssql')

adapter.getDefaultPort()                    // 1433
adapter.getCurrentTimestamp()               // 'GETDATE()'
adapter.escapeIdentifier('my-table')        // [my-table]
adapter.formatDate(new Date())              // 'YYYY-MM-DD HH:MM:SS.mmm'
adapter.defaultSchema                       // 'dbo'
adapter.isUniqueConstraintError(e)          // number 2627 or 2601
adapter.isForeignKeyError(e)                // number 547
adapter.isNotNullError(e)                   // number 515
```

**MSSQL 전용 오류 코드:**
- `2627` - 고유 제약 조건 위반 (PRIMARY KEY)
- `2601` - 고유 제약 조건 위반 (UNIQUE INDEX)
- `547` - 외래 키 제약 조건 위반
- `515` - NOT NULL 제약 조건 위반

---
## 사용 사례 및 예제 {#use-cases-and-examples}

### 1. 멀티테넌트 SaaS 애플리케이션 {#1-multi-tenant-saas-application}

테넌트별 스키마 격리 패턴:

```typescript
import {
  createPostgresAdapter,
  getTenantSchemaName,
  filterTenantSchemas,
  extractTenantIds
} from '@kysera/dialects'

const adapter = createPostgresAdapter()

// Tenant provisioning
async function createTenant(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)  // 'tenant_acme'

  // Create tenant schema from template
  await adapter.createSchema(db, schema)
  await adapter.cloneSchema(db, 'template', schema)

  return schema
}

// List all tenants
async function listTenants(db: Kysely<any>) {
  const schemas = await adapter.getSchemas(db)
  return extractTenantIds(schemas)  // ['acme', 'globex', '123']
}

// Tenant cleanup
async function deleteTenant(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)
  await adapter.dropSchema(db, schema, { cascade: true })
}

// Query within tenant context
async function getTenantUsers(db: Kysely<any>, tenantId: string) {
  const schema = getTenantSchemaName(tenantId)

  return db.connection().execute(conn =>
    adapter.withSearchPath(conn, [schema], () =>
      conn.selectFrom('users').selectAll().execute()
    )
  )
}
```

### 2. 우아한 에러 처리 {#2-graceful-error-handling}

데이터베이스 제약 조건 위반 감지 및 처리:

```typescript
import { getAdapter, errorMatchers, extractErrorInfo } from '@kysera/dialects'

async function createUser(db: Kysely<Database>, data: UserInput) {
  try {
    return await db.insertInto('users').values(data).returningAll().executeTakeFirstOrThrow()
  } catch (error) {
    const info = extractErrorInfo(error)

    if (errorMatchers.postgres.uniqueConstraint(error)) {
      throw new ConflictError(`User with email ${data.email} already exists`)
    }
    if (errorMatchers.postgres.foreignKey(error)) {
      throw new BadRequestError('Invalid organization reference')
    }
    if (errorMatchers.postgres.notNull(error)) {
      throw new BadRequestError(`Missing required field: ${info.originalMessage}`)
    }

    throw error  // Unknown error
  }
}
```

### 3. 데이터베이스 스키마 검증 {#3-database-schema-validation}

마이그레이션 상태 및 스키마 일관성 검증:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

async function validateDatabase(db: Kysely<any>) {
  const adapter = createPostgresAdapter()

  // Check migrations table
  const hasMigrations = await adapter.tableExists(db, 'kysely_migrations')
  if (!hasMigrations) {
    throw new Error('Migrations table not found. Run migrations first.')
  }

  // Validate required tables
  const requiredTables = ['users', 'posts', 'comments']
  const existingTables = await adapter.getTables(db)

  const missingTables = requiredTables.filter(t => !existingTables.includes(t))
  if (missingTables.length > 0) {
    throw new Error(`Missing tables: ${missingTables.join(', ')}`)
  }

  // Validate indexes exist
  const indexes = await adapter.getSchemaIndexes(db)
  const requiredIndexes = ['users_email_idx', 'posts_user_id_idx']

  const indexNames = indexes.map(i => i.indexName)
  const missingIndexes = requiredIndexes.filter(i => !indexNames.includes(i))

  if (missingIndexes.length > 0) {
    console.warn(`Missing indexes: ${missingIndexes.join(', ')}`)
  }

  console.log('✓ Database validation passed')
}
```

### 4. 스키마 드리프트 감지 {#4-schema-drift-detection}

스키마를 비교하여 드리프트 감지:

```typescript
import { createPostgresAdapter } from '@kysera/dialects'

async function detectSchemaDrift(db: Kysely<any>, tenantId: string) {
  const adapter = createPostgresAdapter()
  const tenantSchema = `tenant_${tenantId}`

  const diff = await adapter.compareSchemas(db, 'template', tenantSchema)

  if (diff.onlyInFirst.length > 0) {
    console.warn(`Tables missing in tenant schema: ${diff.onlyInFirst.join(', ')}`)
  }

  if (diff.onlyInSecond.length > 0) {
    console.info(`Custom tables in tenant schema: ${diff.onlyInSecond.join(', ')}`)
  }

  return {
    hasDrift: diff.onlyInFirst.length > 0,
    missingTables: diff.onlyInFirst,
    extraTables: diff.onlyInSecond
  }
}
```

### 5. 테스트 유틸리티 {#5-testing-utilities}

테스트 간 데이터베이스 상태 초기화:

```typescript
import { getAdapter } from '@kysera/dialects'
import { beforeEach, describe, it } from 'vitest'

describe('User Repository', () => {
  const adapter = getAdapter('postgres')

  beforeEach(async () => {
    // Truncate all tables except migrations
    await adapter.truncateAllTables(db, ['kysely_migrations'])
  })

  it('creates user', async () => {
    const user = await createUser({ email: 'test@example.com' })
    expect(user.email).toBe('test@example.com')
  })
})
```

### 6. 데이터베이스 모니터링 {#6-database-monitoring}

데이터베이스 및 스키마 크기 모니터링:

```typescript
import { createPostgresAdapter, filterTenantSchemas } from '@kysera/dialects'

async function monitorDatabase(db: Kysely<any>) {
  const adapter = createPostgresAdapter()

  // Total database size
  const totalSize = await adapter.getDatabaseSize(db)
  console.log(`Total database size: ${(totalSize / 1024 / 1024).toFixed(2)} MB`)

  // Per-schema sizes
  const schemas = await adapter.getSchemas(db)
  const tenantSchemas = filterTenantSchemas(schemas)

  for (const schema of tenantSchemas) {
    const info = await adapter.getSchemaInfo(db, schema)
    console.log(`${schema}: ${info.tableCount} tables, ${(info.sizeBytes / 1024).toFixed(2)} KB`)
  }
}
```

---

## 모범 사례 {#best-practices}

1. **헬퍼 함수보다 어댑터 사용:**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - single adapter lookup
   const adapter = getAdapter('postgres')
   const exists = await adapter.tableExists(db, 'users')
   const columns = await adapter.getTableColumns(db, 'users')

   // ❌ Avoid - multiple adapter lookups
   const exists = await tableExists(db, 'users', 'postgres')
   const columns = await getTableColumns(db, 'users', 'postgres')
   ```

2. **설정에 다이얼렉트 저장:**

   ```typescript
   // ✅ Good - single source of truth
   const config = { dialect: 'postgres' as Dialect }
   const adapter = getAdapter(config.dialect)
   ```

3. **사전 구축된 에러 매처 사용:**

   ```typescript
   // ✅ Good - consistent error handling
   import { errorMatchers } from '@kysera/dialects'

   if (errorMatchers.postgres.uniqueConstraint(error)) {
     // Handle duplicate
   }
   ```

4. **스키마 이름 지정에 멀티테넌트 유틸리티 사용:**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - consistent naming
   import { getTenantSchemaName } from '@kysera/dialects'
   const schema = getTenantSchemaName(tenantId)

   // ❌ Avoid - manual concatenation
   const schema = `tenant_${tenantId}`
   ```

5. **테넌트 컨텍스트에 withSearchPath 사용:**

   ```typescript
   await db.connection().execute(conn =>
     adapter.withSearchPath(conn, [tenantSchema], () =>
       conn.selectFrom('users').selectAll().execute()
     )
   )
   ```

6. **truncate 대상에서 마이그레이션 제외:**

   ```typescript
   // ✅ Good - preserve migration history
   await adapter.truncateAllTables(db, ['kysely_migrations'])

   // ❌ Avoid - truncating everything
   await adapter.truncateAllTables(db)
   ```

---

## 성능 고려 사항 {#performance-considerations}

- **빠른 어댑터 조회:** 싱글톤 인스턴스가 캐시됩니다
- **스키마 프록시 캐싱:** 실행기(executor)의 `withSchema()` 프록시는 LRU 캐시됩니다(최대 100개 스키마). 이 기능은 이 패키지가 아니라 [@kysera/executor](/ko/docs/api/executor)에 있습니다
- **인트로스펙션 쿼리:** `information_schema`를 사용합니다(작은 스키마에서 빠름)
- **Truncate 작업:** 데이터베이스별 최적화(CASCADE, RESTART IDENTITY)를 사용합니다
- **에러 감지:** 문자열/코드 매칭이 빠릅니다(정규 표현식 미사용)

---

## 크로스 런타임 지원 {#cross-runtime-support}

Node.js >=22, Bun >=1.0 및 Deno(실험적 지원)에서 동작합니다:

```typescript standalone
import { getAdapter } from '@kysera/dialects'
import { Pool } from 'pg'
import Database from 'better-sqlite3'

// Node.js and Bun can both use pg. Match the adapter to the actual driver.
function openPostgres(connectionString: string) {
  return { pool: new Pool({ connectionString }), adapter: getAdapter('postgres') }
}

// The native SQLite driver below is for Node.js.
function openSqlite(filename: string) {
  return { connection: new Database(filename), adapter: getAdapter('sqlite') }
}
```

---

## 관련 패키지 {#related-packages}

- [@kysera/core](/ko/docs/api/core) - 핵심 유틸리티 및 타입
- [@kysera/executor](/ko/docs/api/executor) - 통합 실행 계층(다이얼렉트 사용)
- [@kysera/repository](/ko/docs/api/repository) - 리포지토리 패턴(다이얼렉트 사용)
- [@kysera/dal](/ko/docs/api/dal) - 함수형 데이터 접근 계층(다이얼렉트 사용)
- [@kysera/rls](/ko/docs/api/rls) - 스키마를 지원하는 행 수준 보안(Row-Level Security)
