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
description: "适用于 PostgreSQL、MySQL、SQLite 和 MSSQL 的方言专用工具集"
slug: "/zh/docs/api/dialects"
locale: "zh"
canonicalId: "api/dialects"
canonicalSha256: "218fd43b819955c2"
---

# @kysera/dialects {#kysera-dialects}

用于 Kysely 数据库操作的方言专用工具集。为 PostgreSQL、MySQL、SQLite 和 MSSQL 提供统一的适配器接口，包含连接管理、错误检测、数据库内省、多租户 schema 工具以及效率辅助工具。

## 安装 {#installation}

```bash
npm install @kysera/dialects kysely
```

## 概述 {#overview}

**依赖项：** @kysera/core (peer: kysely >=0.29.0)
**支持数据库：** PostgreSQL、MySQL、SQLite、MSSQL

:::info{title="包类型"}
这是一个提供方言专用抽象的**工具包**。它可直接与 Kysely 实例配合使用，并由其他 Kysera 包（executor、repository、DAL）在内部调用以实现跨数据库兼容性。
:::

## 核心特性 {#key-features}

- **统一适配器接口** - 为所有受支持的方言提供单一 API
- **连接 URL 工具** - 解析和构建连接 URL
- **错误检测** - 识别约束冲突（唯一约束、外键约束、非空约束）
- **数据库内省** - 检查表是否存在、获取列信息、列出所有表
- **Schema 管理** - 创建、删除、克隆 schema（PostgreSQL/MSSQL）
- **多租户工具** - 生成和解析租户 schema 名称
- **Schema 检查** - 获取索引、外键和 schema 信息（PostgreSQL）
- **搜索路径管理** - 控制 PostgreSQL 的 search_path
- **方言辅助函数** - 标识符转义、时间戳格式化、日期处理
- **测试工具** - 清空表（truncate）、获取数据库大小

## 快速开始 {#quick-start}

### 使用适配器（推荐） {#using-adapters-recommended}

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

### 使用辅助函数（向后兼容） {#using-helper-functions-backward-compatible}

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

## 导出内容 {#exports}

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

| 导出项 | 用途 |
| --- | --- |
| `DatabaseErrorLike` | 用于数据库错误检测的错误对象结构 |
| `postgresAdapter` | 默认使用 'public' schema 的 PostgreSQL 适配器实例 |
| `mysqlAdapter` | 默认的 MySQL 适配器实例 |
| `sqliteAdapter` | 默认的 SQLite 适配器实例 |
| `mssqlAdapter` | 默认使用 'dbo' schema 的 MSSQL 适配器实例 |

## 核心概念 {#core-concepts}

### 适配器模式 {#adapter-pattern}

`DialectAdapter` 接口为方言特定操作提供了统一的 API：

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

### SchemaOptions 接口 {#schemaoptions-interface}

用于支持 schema 的数据库操作的选项：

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

**示例：**
```typescript
// Query tables in specific schema
await adapter.tableExists(db, 'users', { schema: 'auth' })

// Multi-tenant usage
await adapter.getTables(db, { schema: `tenant_${tenantId}` })
```

## API 参考 {#api-reference}

### 工厂函数 {#factory-functions}

#### `getAdapter(dialect)` {#getadapterdialect}

获取指定方言的单例适配器实例。

<!-- doc-snippet: skip -->
```typescript
function getAdapter(dialect: Dialect): DialectAdapter

// Example
const adapter = getAdapter('postgres')
console.log(adapter.getDefaultPort())   // 5432
console.log(adapter.defaultSchema)      // 'public'
```

**支持的方言：** `postgres`、`mysql`、`sqlite`、`mssql`

#### `createDialectAdapter(dialect, options?)` {#createdialectadapterdialect-options}

使用自定义选项创建一个新的适配器实例。

```typescript standalone
import { createDialectAdapter } from '@kysera/dialects'

// Example - custom default schema
const adapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
console.log(adapter.defaultSchema)  // 'auth'
```

#### `registerAdapter(adapter)` {#registeradapteradapter}

注册自定义方言适配器，以替换默认实例。

<!-- doc-snippet: skip -->
```typescript
function registerAdapter(adapter: DialectAdapter): void

// Example
const customAdapter = new PostgresAdapter({ defaultSchema: 'custom' })
registerAdapter(customAdapter)
```

#### `AdapterOptions` 类型 {#adapteroptions-type}

将每种方言与其适配器选项配对的可辨识联合类型——适用于将适配器配置作为单个值存储：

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

### 连接工具 {#connection-utilities}

#### `parseConnectionUrl(url)` {#parseconnectionurlurl}

将数据库连接 URL 解析为配置对象。

```typescript standalone
import { parseConnectionUrl } from '@kysera/dialects'

// Examples
const config1 = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

const config2 = parseConnectionUrl('mysql://localhost/testdb')
// host: 'localhost', database: 'testdb', ssl: false. No port or credentials.
```

#### `buildConnectionUrl(dialect, config)` {#buildconnectionurldialect-config}

根据配置对象构建连接 URL。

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

获取方言的默认端口。

```typescript
getDefaultPort('postgres')  // 5432
getDefaultPort('mysql')     // 3306
getDefaultPort('sqlite')    // null
getDefaultPort('mssql')     // 1433
```

---

## 多租户工具 {#multi-tenant-utilities}

用于管理按租户划分 schema（schema-per-tenant）多租户模式的工具。

### `getTenantSchemaName(tenantId, config?)` {#gettenantschemanametenantid-config}

根据租户 ID 生成租户 schema 名称。

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'

// Examples
getTenantSchemaName('123')                        // 'tenant_123'
getTenantSchemaName('acme')                       // 'tenant_acme'
getTenantSchemaName('corp', { prefix: 'org_' })   // 'org_corp'
```

**抛出异常：** 如果生成的 schema 名称无效则抛出 Error

### `parseTenantSchemaName(schemaName, config?)` {#parsetenantschemanameschemaname-config}

从租户 schema 名称中提取租户 ID。

```typescript standalone
import { parseTenantSchemaName } from '@kysera/dialects'

// Examples
parseTenantSchemaName('tenant_123')                       // '123'
parseTenantSchemaName('tenant_acme')                      // 'acme'
parseTenantSchemaName('public')                           // null
parseTenantSchemaName('org_corp', { prefix: 'org_' })     // 'corp'
```

### `isTenantSchema(schemaName, config?)` {#istenantschemaschemaname-config}

检查 schema 名称是否匹配租户 schema 模式。

```typescript standalone
import { isTenantSchema } from '@kysera/dialects'

// Examples
isTenantSchema('tenant_123')                       // true
isTenantSchema('public')                           // false
isTenantSchema('org_corp', { prefix: 'org_' })     // true
```

### `filterTenantSchemas(schemas, config?)` {#filtertenantschemasschemas-config}

将 schema 名称数组过滤为仅包含租户 schema。

<!-- doc-snippet: skip -->
```typescript
function filterTenantSchemas(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
filterTenantSchemas(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['tenant_1', 'tenant_2']
```

### `extractTenantIds(schemas, config?)` {#extracttenantidsschemas-config}

从 schema 名称数组中提取租户 ID。

<!-- doc-snippet: skip -->
```typescript
function extractTenantIds(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
extractTenantIds(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['1', '2']
```

### `TenantSchemaConfig` 接口 {#tenantschemaconfig-interface}

```typescript
interface TenantSchemaConfig {
  /** Prefix for tenant schema names (default: 'tenant_') */
  prefix?: string
}
```

---

## 错误检测工具 {#error-detection-utilities}

用于检测和处理数据库约束错误的工具。

### `extractErrorInfo(error)` {#extracterrorinfoerror}

从数据库错误中提取并规范化错误信息。

```typescript standalone
import { extractErrorInfo } from '@kysera/dialects'

const error = Object.assign(new Error('Unique constraint violation'), { code: '23505' })
const info = extractErrorInfo(error)
console.log(info.code)            // '23505'
console.log(info.message)         // 'unique constraint violation' (lowercase)
console.log(info.originalMessage) // 'Unique constraint violation'
console.log(info.number)          // undefined (an MSSQL error can have a number)
```

### `ExtractedErrorInfo` 接口 {#extractederrorinfo-interface}

```typescript
interface ExtractedErrorInfo {
  code: string                  // Error code (e.g., '23505')
  message: string               // Lowercase message for matching
  originalMessage: string       // Original error message
  number: number | undefined    // MSSQL error number
}
```

### `createErrorMatcher(config)` {#createerrormatcherconfig}

创建自定义错误匹配器函数。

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

### `ErrorMatcherConfig` 接口 {#errormatcherconfig-interface}

```typescript
interface ErrorMatcherConfig {
  codes?: string[]      // PostgreSQL/MySQL error codes
  numbers?: number[]    // MSSQL error numbers
  messages?: string[]   // Message substrings (case-insensitive)
}
```

### `errorMatchers` 对象 {#errormatchers-object}

适用于所有方言的预置错误匹配器：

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

**示例：**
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

## Schema 工具 {#schema-utilities}

### `resolveSchema(defaultSchema, options?)` {#resolveschemadefaultschema-options}

解析并校验 schema 名称。

```typescript standalone
import { resolveSchema } from '@kysera/dialects'

// Examples
resolveSchema('public', { schema: 'auth' })  // 'auth'
resolveSchema('public', {})                  // 'public'
resolveSchema('public')                      // 'public'
```

**抛出异常：** 如果 schema 名称无效则抛出 Error

### `qualifyTableName(schema, tableName, escapeIdentifierFn)` {#qualifytablenameschema-tablename-escapeidentifierfn}

创建带有 schema 前缀的限定表名。

```typescript standalone
import { qualifyTableName, escapeIdentifier } from '@kysera/dialects'

qualifyTableName('auth', 'users', id => escapeIdentifier(id, 'postgres'))
// PostgreSQL: "auth"."users"

qualifyTableName('app', 'users', id => escapeIdentifier(id, 'mysql'))
// MySQL: `app`.`users`
```

### `validateIdentifier(name)` {#validateidentifiername}

校验 SQL 标识符（表名、列名、schema 名）。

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

**规则：**
- 必须以字母或下划线开头
- 可包含字母、数字、下划线和点号
- 最大长度为 128 个字符

### `assertValidIdentifier(name, context?)` {#assertvalididentifiername-context}

断言标识符有效；如果无效则抛出错误。

<!-- doc-snippet: skip -->
```typescript
function assertValidIdentifier(name: string, context?: string): void

// Examples
assertValidIdentifier('users', 'table name')     // passes
assertValidIdentifier('123bad', 'table name')    // throws: "Invalid table name: 123bad"
```

---

## PostgreSQL 适配器 {#postgresql-adapter}

### PostgresAdapterOptions {#postgresadapteroptions}

```typescript
interface PostgresAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

### 创建适配器 {#creating-an-adapter}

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

### Schema 管理方法 {#schema-management-methods}

PostgreSQL 适配器提供完整的 schema 管理能力：

#### `schemaExists(db, schemaName)` {#schemaexistsdb-schemaname}

检查 schema 是否存在。

```typescript
const exists = await adapter.schemaExists(db, 'auth')
```

#### `getSchemas(db)` {#getschemasdb}

获取所有 schema（排除系统 schema：`pg_%`、`information_schema`）。

```typescript
const schemas = await adapter.getSchemas(db)
// ['public', 'auth', 'admin', 'tenant_1', 'tenant_2']
```

#### `createSchema(db, schemaName, options?)` {#createschemadb-schemaname-options}

创建新的 schema。

```typescript
// Basic usage
await adapter.createSchema(db, 'tenant_123')

// With IF NOT EXISTS
await adapter.createSchema(db, 'tenant_123', { ifNotExists: true })
```

**返回值：** 创建成功返回 `true`，若已存在则返回 `false`

#### `dropSchema(db, schemaName, options?)` {#dropschemadb-schemaname-options}

删除 schema。

```typescript
// Basic usage
await adapter.dropSchema(db, 'tenant_123')

// With IF EXISTS
await adapter.dropSchema(db, 'tenant_123', { ifExists: true })

// With CASCADE (drops all contained objects)
await adapter.dropSchema(db, 'tenant_123', { ifExists: true, cascade: true })
```

**受保护的 schema**（不可删除）：
- `public`
- `pg_catalog`
- `information_schema`

### Schema 检查方法 {#schema-inspection-methods}

#### `getSchemaInfo(db, schemaName)` {#getschemainfodb-schemaname}

获取有关 schema 的详细信息。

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

获取指定 schema 中所有表的索引信息。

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

获取指定 schema 中的外键关系。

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

### 搜索路径管理 {#search-path-management}

#### `getSearchPath(db)` {#getsearchpathdb}

获取当前的 search_path 设置。

```typescript
const path = await adapter.getSearchPath(db)
// ['public', 'tenant_123']
```

#### `setSearchPath(db, schemas)` {#setsearchpathdb-schemas}

为当前会话设置搜索路径。除简单的 schema 名称外，还支持 PostgreSQL 的精确占位符 `$user`。

```typescript
await adapter.setSearchPath(db, ['tenant_123', 'public'])
```

#### `withSearchPath(db, schemas, fn)` {#withsearchpathdb-schemas-fn}

使用临时搜索路径执行函数，并在完成后恢复先前的精确设置（包括空路径）。使用连接池时，请为整个操作获取同一个连接，并在回调中的所有查询中使用该连接。

```typescript
const result = await db.connection().execute(conn =>
  adapter.withSearchPath(conn, ['tenant_123'], () =>
    conn.selectFrom('users').selectAll().execute()
  )
)
```

### Schema 克隆方法 {#schema-cloning-methods}

#### `cloneSchema(db, sourceSchema, targetSchema, options?)` {#cloneschemadb-sourceschema-targetschema-options}

将 schema 的结构（表、索引、约束）克隆到新的 schema。

```typescript
// Clone structure only
await adapter.cloneSchema(db, 'template', 'tenant_456')

// Clone with data
await adapter.cloneSchema(db, 'template', 'tenant_456', { includeData: true })

// Exclude certain tables
await adapter.cloneSchema(db, 'template', 'tenant_456', { excludeTables: ['logs'] })
```

**选项：** `{ includeData?: boolean; excludeTables?: string[] }`
- `includeData` - 是否包含表数据（默认值：`false`）
- `excludeTables` - 克隆时要排除的表

:::note
导出的 `SchemaCopyOptions` 类型是一个独立的辅助类型，而**不是** `cloneSchema()` 的参数类型——特别是它的 `includeTables` 字段并不被 `cloneSchema()` 支持。
:::

#### `compareSchemas(db, schema1, schema2)` {#compareschemasdb-schema1-schema2}

比较两个 schema 并返回差异。

```typescript
const diff = await adapter.compareSchemas(db, 'template', 'tenant_123')
// {
//   onlyInFirst: ['archived_users'],
//   onlyInSecond: ['custom_settings'],
//   inBoth: ['users', 'posts']
// }
```

---

## MySQL 适配器 {#mysql-adapter}

### MySQLAdapterOptions {#mysqladapteroptions}

```typescript
interface MySQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="MySQL Schema 行为"}
在 MySQL 中，“schema”和“database”是同义词。`schema` 选项会映射到当前数据库上下文。空字符串表示使用当前数据库（`DATABASE()`）。
:::

### 创建适配器 {#creating-an-adapter-1}

```typescript standalone
import { createMySQLAdapter } from '@kysera/dialects'

// Default (current database)
const adapter = createMySQLAdapter()

// Specific database as default
const customAdapter = createMySQLAdapter({ defaultSchema: 'my_database' })
```

### 方言特定行为 {#dialect-specific-behavior}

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

## SQLite 适配器 {#sqlite-adapter}

### SQLiteAdapterOptions {#sqliteadapteroptions}

```typescript
interface SQLiteAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="SQLite Schema 行为"}
`defaultSchema` 为 `'main'`。通过 SchemaOptions 传入非 `'main'` 的 schema 会指向对应名称的 `ATTACH` 附加数据库——内省查询随后将通过 `<schema>.sqlite_master` 和限定表名进行。如果没有附加数据库，则仅存在 `'main'`。
:::

### 创建适配器 {#creating-an-adapter-2}

```typescript standalone
import { createSQLiteAdapter } from '@kysera/dialects'

const adapter = createSQLiteAdapter()
```

### 方言特定行为 {#dialect-specific-behavior-1}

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

## MSSQL 适配器 {#mssql-adapter}

### MSSQLAdapterOptions {#mssqladapteroptions}

```typescript
interface MSSQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

支持 SQL Server 2017+、Azure SQL Database 和 Azure SQL Edge。

### 创建适配器 {#creating-an-adapter-3}

```typescript standalone
import { createMSSQLAdapter } from '@kysera/dialects'

// Default (dbo schema)
const adapter = createMSSQLAdapter()

// Custom default schema
const customAdapter = createMSSQLAdapter({ defaultSchema: 'app' })
```

### Schema 管理方法（MSSQL） {#schema-management-methods-mssql}

MSSQL 适配器提供与 PostgreSQL 类似的 schema 管理功能：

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

**受保护的 schema**（不可删除）：
- `dbo`
- `sys`
- `INFORMATION_SCHEMA`
- `guest`

### 方言特定行为 {#dialect-specific-behavior-2}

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

**MSSQL 专用错误代码：**
- `2627` - 唯一约束冲突（PRIMARY KEY）
- `2601` - 唯一约束冲突（UNIQUE INDEX）
- `547` - 外键约束冲突
- `515` - NOT NULL 约束冲突

---
## 使用场景与示例 {#use-cases-and-examples}

### 1. 多租户 SaaS 应用 {#1-multi-tenant-saas-application}

按租户划分 Schema 的隔离模式：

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

### 2. 优雅的错误处理 {#2-graceful-error-handling}

检测并处理数据库约束冲突：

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

### 3. 数据库 Schema 验证 {#3-database-schema-validation}

验证迁移状态和 Schema 一致性：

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

### 4. Schema 漂移检测 {#4-schema-drift-detection}

比较 Schema 以检测漂移：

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

### 5. 测试工具 {#5-testing-utilities}

在测试之间清理数据库状态：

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

### 6. 数据库监控 {#6-database-monitoring}

监控数据库和 Schema 大小：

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

## 最佳实践 {#best-practices}

1. **优先使用适配器而非辅助函数：**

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

2. **在配置中存储方言：**

   ```typescript
   // ✅ Good - single source of truth
   const config = { dialect: 'postgres' as Dialect }
   const adapter = getAdapter(config.dialect)
   ```

3. **使用内置的错误匹配器：**

   ```typescript
   // ✅ Good - consistent error handling
   import { errorMatchers } from '@kysera/dialects'

   if (errorMatchers.postgres.uniqueConstraint(error)) {
     // Handle duplicate
   }
   ```

4. **使用多租户工具进行 Schema 命名：**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - consistent naming
   import { getTenantSchemaName } from '@kysera/dialects'
   const schema = getTenantSchemaName(tenantId)

   // ❌ Avoid - manual concatenation
   const schema = `tenant_${tenantId}`
   ```

5. **使用 withSearchPath 处理租户上下文：**

   ```typescript
   await db.connection().execute(conn =>
     adapter.withSearchPath(conn, [tenantSchema], () =>
       conn.selectFrom('users').selectAll().execute()
     )
   )
   ```

6. **在截断操作中排除迁移记录：**

   ```typescript
   // ✅ Good - preserve migration history
   await adapter.truncateAllTables(db, ['kysely_migrations'])

   // ❌ Avoid - truncating everything
   await adapter.truncateAllTables(db)
   ```

---

## 性能考量 {#performance-considerations}

- **适配器查找速度快：** 单例实例会被缓存
- **Schema 代理缓存：** 执行器的 `withSchema()` 代理采用 LRU 缓存（最多缓存 100 个 Schema）——该功能位于 [@kysera/executor](/zh/docs/api/executor) 中，而非本包中
- **内省查询：** 使用 `information_schema`（对于小型 Schema 速度很快）
- **截断操作：** 使用特定于数据库的优化（CASCADE、RESTART IDENTITY）
- **错误检测：** 字符串/错误码匹配速度很快（不使用正则表达式）

---

## 跨运行时支持 {#cross-runtime-support}

支持 Node.js >=22、Bun >=1.0 以及 Deno（实验性支持）：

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

## 相关包 {#related-packages}

- [@kysera/core](/zh/docs/api/core) - 核心工具与类型
- [@kysera/executor](/zh/docs/api/executor) - 统一执行层（使用 dialects）
- [@kysera/repository](/zh/docs/api/repository) - 仓储模式（使用 dialects）
- [@kysera/dal](/zh/docs/api/dal) - 函数式数据访问层（使用 dialects）
- [@kysera/rls](/zh/docs/api/rls) - 支持 Schema 的行级安全性（Row-Level Security）
