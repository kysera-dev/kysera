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
description: "Утилиты для работы со спецификой диалектов PostgreSQL, MySQL, SQLite и MSSQL"
slug: "/ru/docs/api/dialects"
locale: "ru"
canonicalId: "api/dialects"
canonicalSha256: "218fd43b819955c2"
---

# @kysera/dialects {#kysera-dialects}

Утилиты для операций с базами данных Kysely, учитывающие специфику диалектов. Предоставляют унифицированный интерфейс адаптера для PostgreSQL, MySQL, SQLite и MSSQL с управлением подключениями, распознаванием ошибок, интроспекцией базы данных, утилитами для мультитенантных схем и инструментами повышения продуктивности.

## Установка {#installation}

```bash
npm install @kysera/dialects kysely
```

## Обзор {#overview}

**Зависимости:** @kysera/core (peer: kysely >=0.29.0)
**Поддержка баз данных:** PostgreSQL, MySQL, SQLite, MSSQL

:::info{title="Тип пакета"}
Это **вспомогательный пакет**, предоставляющий абстракции для конкретных диалектов. Он работает с экземплярами Kysely напрямую и используется внутри других пакетов Kysera (executor, repository, DAL) для обеспечения совместимости между разными СУБД.
:::

## Основные возможности {#key-features}

- **Унифицированный интерфейс адаптера** — единый API для всех поддерживаемых диалектов
- **Утилиты для URL подключения** — парсинг и формирование URL подключения
- **Распознавание ошибок** — определение нарушений ограничений (уникальности, внешнего ключа, NOT NULL)
- **Интроспекция базы данных** — проверка существования таблиц, получение столбцов, вывод списка таблиц
- **Управление схемами** — создание, удаление, клонирование схем (PostgreSQL/MSSQL)
- **Утилиты для мультитенантности** — генерация и парсинг имён схем тенантов
- **Инспекция схем** — получение индексов, внешних ключей и информации о схеме (PostgreSQL)
- **Управление search_path** — контроль PostgreSQL search_path
- **Хелперы диалектов** — экранирование идентификаторов, форматирование временных меток, работа с датами
- **Утилиты для тестирования** — очистка таблиц, получение размера базы данных

## Быстрый старт {#quick-start}

### Использование адаптеров (рекомендуется) {#using-adapters-recommended}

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

### Использование вспомогательных функций (обратная совместимость) {#using-helper-functions-backward-compatible}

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

## Экспорты {#exports}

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

| Экспорт | Назначение |
| --- | --- |
| `DatabaseErrorLike` | Структура объекта ошибки для распознавания ошибок базы данных |
| `postgresAdapter` | Экземпляр адаптера PostgreSQL по умолчанию со схемой 'public' |
| `mysqlAdapter` | Экземпляр адаптера MySQL по умолчанию |
| `sqliteAdapter` | Экземпляр адаптера SQLite по умолчанию |
| `mssqlAdapter` | Экземпляр адаптера MSSQL по умолчанию со схемой 'dbo' |

## Основные концепции {#core-concepts}

### Паттерн адаптера {#adapter-pattern}

Интерфейс `DialectAdapter` предоставляет унифицированный API для операций, специфичных для диалекта:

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

### Интерфейс SchemaOptions {#schemaoptions-interface}

Параметры для операций с базой данных, учитывающих схему:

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

**Пример:**
```typescript
// Query tables in specific schema
await adapter.tableExists(db, 'users', { schema: 'auth' })

// Multi-tenant usage
await adapter.getTables(db, { schema: `tenant_${tenantId}` })
```

## Справочник API {#api-reference}

### Фабричные функции {#factory-functions}

#### `getAdapter(dialect)` {#getadapterdialect}

Возвращает singleton-экземпляр адаптера для указанного диалекта.

<!-- doc-snippet: skip -->
```typescript
function getAdapter(dialect: Dialect): DialectAdapter

// Example
const adapter = getAdapter('postgres')
console.log(adapter.getDefaultPort())   // 5432
console.log(adapter.defaultSchema)      // 'public'
```

**Поддерживаемые диалекты:** `postgres`, `mysql`, `sqlite`, `mssql`

#### `createDialectAdapter(dialect, options?)` {#createdialectadapterdialect-options}

Создаёт новый экземпляр адаптера с пользовательскими параметрами.

```typescript standalone
import { createDialectAdapter } from '@kysera/dialects'

// Example - custom default schema
const adapter = createDialectAdapter('postgres', { defaultSchema: 'auth' })
console.log(adapter.defaultSchema)  // 'auth'
```

#### `registerAdapter(adapter)` {#registeradapteradapter}

Регистрирует пользовательский адаптер диалекта, заменяя экземпляр по умолчанию.

<!-- doc-snippet: skip -->
```typescript
function registerAdapter(adapter: DialectAdapter): void

// Example
const customAdapter = new PostgresAdapter({ defaultSchema: 'custom' })
registerAdapter(customAdapter)
```

#### Тип `AdapterOptions` {#adapteroptions-type}

Размеченное объединение (discriminated union), сопоставляющее каждый диалект с параметрами его адаптера — удобно для хранения конфигурации адаптера в одном значении:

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

### Утилиты подключения {#connection-utilities}

#### `parseConnectionUrl(url)` {#parseconnectionurlurl}

Выполняет парсинг URL подключения к базе данных в объект конфигурации.

```typescript standalone
import { parseConnectionUrl } from '@kysera/dialects'

// Examples
const config1 = parseConnectionUrl('postgresql://user:pass@localhost:5432/mydb?ssl=true')
// { host: 'localhost', port: 5432, database: 'mydb', user: 'user', password: 'pass', ssl: true }

const config2 = parseConnectionUrl('mysql://localhost/testdb')
// host: 'localhost', database: 'testdb', ssl: false. No port or credentials.
```

#### `buildConnectionUrl(dialect, config)` {#buildconnectionurldialect-config}

Формирует URL подключения из объекта конфигурации.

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

Возвращает порт по умолчанию для диалекта.

```typescript
getDefaultPort('postgres')  // 5432
getDefaultPort('mysql')     // 3306
getDefaultPort('sqlite')    // null
getDefaultPort('mssql')     // 1433
```

---

## Утилиты для мультитенантности {#multi-tenant-utilities}

Утилиты для управления паттернами мультитенантности «схема на тенанта» (schema-per-tenant).

### `getTenantSchemaName(tenantId, config?)` {#gettenantschemanametenantid-config}

Генерирует имя схемы тенанта на основе идентификатора тенанта.

```typescript standalone
import { getTenantSchemaName } from '@kysera/dialects'

// Examples
getTenantSchemaName('123')                        // 'tenant_123'
getTenantSchemaName('acme')                       // 'tenant_acme'
getTenantSchemaName('corp', { prefix: 'org_' })   // 'org_corp'
```

**Выбрасывает:** Error, если итоговое имя схемы некорректно

### `parseTenantSchemaName(schemaName, config?)` {#parsetenantschemanameschemaname-config}

Извлекает идентификатор тенанта из имени схемы тенанта.

```typescript standalone
import { parseTenantSchemaName } from '@kysera/dialects'

// Examples
parseTenantSchemaName('tenant_123')                       // '123'
parseTenantSchemaName('tenant_acme')                      // 'acme'
parseTenantSchemaName('public')                           // null
parseTenantSchemaName('org_corp', { prefix: 'org_' })     // 'corp'
```

### `isTenantSchema(schemaName, config?)` {#istenantschemaschemaname-config}

Проверяет, соответствует ли имя схемы шаблону схемы тенанта.

```typescript standalone
import { isTenantSchema } from '@kysera/dialects'

// Examples
isTenantSchema('tenant_123')                       // true
isTenantSchema('public')                           // false
isTenantSchema('org_corp', { prefix: 'org_' })     // true
```

### `filterTenantSchemas(schemas, config?)` {#filtertenantschemasschemas-config}

Фильтрует массив имён схем, оставляя только схемы тенантов.

<!-- doc-snippet: skip -->
```typescript
function filterTenantSchemas(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
filterTenantSchemas(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['tenant_1', 'tenant_2']
```

### `extractTenantIds(schemas, config?)` {#extracttenantidsschemas-config}

Извлекает идентификаторы тенантов из массива имён схем.

<!-- doc-snippet: skip -->
```typescript
function extractTenantIds(schemas: string[], config?: TenantSchemaConfig): string[]

// Example
extractTenantIds(['public', 'tenant_1', 'tenant_2', 'auth'])
// ['1', '2']
```

### Интерфейс `TenantSchemaConfig` {#tenantschemaconfig-interface}

```typescript
interface TenantSchemaConfig {
  /** Prefix for tenant schema names (default: 'tenant_') */
  prefix?: string
}
```

---

## Утилиты распознавания ошибок {#error-detection-utilities}

Утилиты для обнаружения и обработки ошибок ограничений базы данных.

### `extractErrorInfo(error)` {#extracterrorinfoerror}

Извлекает и нормализует информацию об ошибке из ошибки базы данных.

```typescript standalone
import { extractErrorInfo } from '@kysera/dialects'

const error = Object.assign(new Error('Unique constraint violation'), { code: '23505' })
const info = extractErrorInfo(error)
console.log(info.code)            // '23505'
console.log(info.message)         // 'unique constraint violation' (lowercase)
console.log(info.originalMessage) // 'Unique constraint violation'
console.log(info.number)          // undefined (an MSSQL error can have a number)
```

### Интерфейс `ExtractedErrorInfo` {#extractederrorinfo-interface}

```typescript
interface ExtractedErrorInfo {
  code: string                  // Error code (e.g., '23505')
  message: string               // Lowercase message for matching
  originalMessage: string       // Original error message
  number: number | undefined    // MSSQL error number
}
```

### `createErrorMatcher(config)` {#createerrormatcherconfig}

Создаёт пользовательскую функцию сопоставления ошибок.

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

### Интерфейс `ErrorMatcherConfig` {#errormatcherconfig-interface}

```typescript
interface ErrorMatcherConfig {
  codes?: string[]      // PostgreSQL/MySQL error codes
  numbers?: number[]    // MSSQL error numbers
  messages?: string[]   // Message substrings (case-insensitive)
}
```

### Объект `errorMatchers` {#errormatchers-object}

Готовые сопоставители ошибок для всех диалектов:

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

**Пример:**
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

## Утилиты для работы со схемами {#schema-utilities}

### `resolveSchema(defaultSchema, options?)` {#resolveschemadefaultschema-options}

Определяет имя схемы с выполнением валидации.

```typescript standalone
import { resolveSchema } from '@kysera/dialects'

// Examples
resolveSchema('public', { schema: 'auth' })  // 'auth'
resolveSchema('public', {})                  // 'public'
resolveSchema('public')                      // 'public'
```

**Выбрасывает:** Error, если имя схемы некорректно

### `qualifyTableName(schema, tableName, escapeIdentifierFn)` {#qualifytablenameschema-tablename-escapeidentifierfn}

Формирует квалифицированное имя таблицы с префиксом схемы.

```typescript standalone
import { qualifyTableName, escapeIdentifier } from '@kysera/dialects'

qualifyTableName('auth', 'users', id => escapeIdentifier(id, 'postgres'))
// PostgreSQL: "auth"."users"

qualifyTableName('app', 'users', id => escapeIdentifier(id, 'mysql'))
// MySQL: `app`.`users`
```

### `validateIdentifier(name)` {#validateidentifiername}

Выполняет валидацию SQL-идентификатора (имени таблицы, столбца или схемы).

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

**Правила:**
- Должен начинаться с буквы или символа подчёркивания
- Может содержать буквы, цифры, символы подчёркивания и точки
- Максимум 128 символов

### `assertValidIdentifier(name, context?)` {#assertvalididentifiername-context}

Проверяет корректность идентификатора и выбрасывает ошибку, если он некорректен.

<!-- doc-snippet: skip -->
```typescript
function assertValidIdentifier(name: string, context?: string): void

// Examples
assertValidIdentifier('users', 'table name')     // passes
assertValidIdentifier('123bad', 'table name')    // throws: "Invalid table name: 123bad"
```

---

## Адаптер PostgreSQL {#postgresql-adapter}

### PostgresAdapterOptions {#postgresadapteroptions}

```typescript
interface PostgresAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

### Создание адаптера {#creating-an-adapter}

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

### Методы управления схемами {#schema-management-methods}

Адаптер PostgreSQL предоставляет полные возможности управления схемами:

#### `schemaExists(db, schemaName)` {#schemaexistsdb-schemaname}

Проверяет, существует ли схема.

```typescript
const exists = await adapter.schemaExists(db, 'auth')
```

#### `getSchemas(db)` {#getschemasdb}

Возвращает все схемы (исключая системные схемы: `pg_%`, `information_schema`).

```typescript
const schemas = await adapter.getSchemas(db)
// ['public', 'auth', 'admin', 'tenant_1', 'tenant_2']
```

#### `createSchema(db, schemaName, options?)` {#createschemadb-schemaname-options}

Создаёт новую схему.

```typescript
// Basic usage
await adapter.createSchema(db, 'tenant_123')

// With IF NOT EXISTS
await adapter.createSchema(db, 'tenant_123', { ifNotExists: true })
```

**Возвращает:** `true`, если схема создана, `false`, если она уже существует

#### `dropSchema(db, schemaName, options?)` {#dropschemadb-schemaname-options}

Удаляет схему.

```typescript
// Basic usage
await adapter.dropSchema(db, 'tenant_123')

// With IF EXISTS
await adapter.dropSchema(db, 'tenant_123', { ifExists: true })

// With CASCADE (drops all contained objects)
await adapter.dropSchema(db, 'tenant_123', { ifExists: true, cascade: true })
```

**Защищённые схемы** (нельзя удалить):
- `public`
- `pg_catalog`
- `information_schema`

### Методы инспекции схем {#schema-inspection-methods}

#### `getSchemaInfo(db, schemaName)` {#getschemainfodb-schemaname}

Возвращает подробную информацию о схеме.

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

Возвращает информацию об индексах для всех таблиц в схеме.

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

Возвращает связи внешних ключей в схеме.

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

### Управление search_path {#search-path-management}

#### `getSearchPath(db)` {#getsearchpathdb}

Возвращает текущее значение настройки search_path.

```typescript
const path = await adapter.getSearchPath(db)
// ['public', 'tenant_123']
```

#### `setSearchPath(db, schemas)` {#setsearchpathdb-schemas}

Устанавливает путь поиска (search path) для текущей сессии. Наряду с простыми именами схем поддерживается точный плейсхолдер PostgreSQL `$user`.

```typescript
await adapter.setSearchPath(db, ['tenant_123', 'public'])
```

#### `withSearchPath(db, schemas, fn)` {#withsearchpathdb-schemas-fn}

Выполняет функцию с временным путём поиска и восстанавливает точное предыдущее значение, включая пустой путь. При использовании пула выделите одно соединение для всей операции. Используйте это соединение для каждого запроса внутри callback-функции.

```typescript
const result = await db.connection().execute(conn =>
  adapter.withSearchPath(conn, ['tenant_123'], () =>
    conn.selectFrom('users').selectAll().execute()
  )
)
```

### Методы клонирования схем {#schema-cloning-methods}

#### `cloneSchema(db, sourceSchema, targetSchema, options?)` {#cloneschemadb-sourceschema-targetschema-options}

Клонирует структуру схемы (таблицы, индексы, ограничения) в новую схему.

```typescript
// Clone structure only
await adapter.cloneSchema(db, 'template', 'tenant_456')

// Clone with data
await adapter.cloneSchema(db, 'template', 'tenant_456', { includeData: true })

// Exclude certain tables
await adapter.cloneSchema(db, 'template', 'tenant_456', { excludeTables: ['logs'] })
```

**Параметры:** `{ includeData?: boolean; excludeTables?: string[] }`
- `includeData` — включать данные таблиц (по умолчанию: `false`)
- `excludeTables` — таблицы, исключаемые из клонирования

:::note
Экспортируемый тип `SchemaCopyOptions` является отдельным вспомогательным типом и **не** является типом параметра `cloneSchema()` — в частности, его поле `includeTables` не поддерживается в `cloneSchema()`.
:::

#### `compareSchemas(db, schema1, schema2)` {#compareschemasdb-schema1-schema2}

Сравнивает две схемы и возвращает различия.

```typescript
const diff = await adapter.compareSchemas(db, 'template', 'tenant_123')
// {
//   onlyInFirst: ['archived_users'],
//   onlyInSecond: ['custom_settings'],
//   inBoth: ['users', 'posts']
// }
```

---

## Адаптер MySQL {#mysql-adapter}

### MySQLAdapterOptions {#mysqladapteroptions}

```typescript
interface MySQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="Поведение схем в MySQL"}
В MySQL «схема» и «база данных» являются синонимами. Параметр `schema` сопоставляется с текущим контекстом базы данных. Пустая строка означает использование текущей базы данных (`DATABASE()`).
:::

### Создание адаптера {#creating-an-adapter-1}

```typescript standalone
import { createMySQLAdapter } from '@kysera/dialects'

// Default (current database)
const adapter = createMySQLAdapter()

// Specific database as default
const customAdapter = createMySQLAdapter({ defaultSchema: 'my_database' })
```

### Поведение, специфичное для диалекта {#dialect-specific-behavior}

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

## Адаптер SQLite {#sqlite-adapter}

### SQLiteAdapterOptions {#sqliteadapteroptions}

```typescript
interface SQLiteAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

:::note{title="Поведение схем в SQLite"}
Значение `defaultSchema` равно `'main'`. Схема, отличная от `'main'`, переданная через SchemaOptions, обращается к базе данных с таким именем, подключённой через `ATTACH` — при этом запросы интроспекции идут через `<schema>.sqlite_master` и квалифицированные имена таблиц. Без подключённых баз данных существует только `'main'`.
:::

### Создание адаптера {#creating-an-adapter-2}

```typescript standalone
import { createSQLiteAdapter } from '@kysera/dialects'

const adapter = createSQLiteAdapter()
```

### Поведение, специфичное для диалекта {#dialect-specific-behavior-1}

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

## Адаптер MSSQL {#mssql-adapter}

### MSSQLAdapterOptions {#mssqladapteroptions}

```typescript
interface MSSQLAdapterOptions extends DialectAdapterOptions {
  logger?: KyseraLogger
}
```

Поддерживает SQL Server 2017+, Azure SQL Database и Azure SQL Edge.

### Создание адаптера {#creating-an-adapter-3}

```typescript standalone
import { createMSSQLAdapter } from '@kysera/dialects'

// Default (dbo schema)
const adapter = createMSSQLAdapter()

// Custom default schema
const customAdapter = createMSSQLAdapter({ defaultSchema: 'app' })
```

### Методы управления схемами (MSSQL) {#schema-management-methods-mssql}

Адаптер MSSQL предоставляет управление схемами, аналогичное PostgreSQL:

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

**Защищённые схемы** (нельзя удалить):
- `dbo`
- `sys`
- `INFORMATION_SCHEMA`
- `guest`

### Поведение, специфичное для диалекта {#dialect-specific-behavior-2}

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

**Коды ошибок, специфичные для MSSQL:**
- `2627` — нарушение ограничения уникальности (PRIMARY KEY)
- `2601` — нарушение ограничения уникальности (UNIQUE INDEX)
- `547` — нарушение ограничения внешнего ключа
- `515` — нарушение ограничения NOT NULL

---
## Сценарии использования и примеры {#use-cases-and-examples}

### 1. Мультитенантное SaaS-приложение {#1-multi-tenant-saas-application}

Паттерн изоляции «схема на тенанта» (schema-per-tenant):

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

### 2. Корректная обработка ошибок {#2-graceful-error-handling}

Обнаружение и обработка нарушений ограничений базы данных:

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

### 3. Валидация схемы базы данных {#3-database-schema-validation}

Проверка состояния миграций и согласованности схемы:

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

### 4. Обнаружение расхождения схем {#4-schema-drift-detection}

Сравнение схем для выявления расхождений:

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

### 5. Утилиты для тестирования {#5-testing-utilities}

Очистка состояния базы данных между тестами:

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

### 6. Мониторинг базы данных {#6-database-monitoring}

Мониторинг размеров базы данных и схем:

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

## Лучшие практики {#best-practices}

1. **Используйте адаптеры вместо вспомогательных функций:**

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

2. **Храните диалект в конфигурации:**

   ```typescript
   // ✅ Good - single source of truth
   const config = { dialect: 'postgres' as Dialect }
   const adapter = getAdapter(config.dialect)
   ```

3. **Используйте готовые сопоставители ошибок:**

   ```typescript
   // ✅ Good - consistent error handling
   import { errorMatchers } from '@kysera/dialects'

   if (errorMatchers.postgres.uniqueConstraint(error)) {
     // Handle duplicate
   }
   ```

4. **Используйте мультитенантные утилиты для именования схем:**

   <!-- doc-snippet: skip -->
   ```typescript
   // ✅ Good - consistent naming
   import { getTenantSchemaName } from '@kysera/dialects'
   const schema = getTenantSchemaName(tenantId)

   // ❌ Avoid - manual concatenation
   const schema = `tenant_${tenantId}`
   ```

5. **Используйте withSearchPath для контекста тенанта:**

   ```typescript
   await db.connection().execute(conn =>
     adapter.withSearchPath(conn, [tenantSchema], () =>
       conn.selectFrom('users').selectAll().execute()
     )
   )
   ```

6. **Исключайте таблицы миграций при очистке (truncate):**

   ```typescript
   // ✅ Good - preserve migration history
   await adapter.truncateAllTables(db, ['kysely_migrations'])

   // ❌ Avoid - truncating everything
   await adapter.truncateAllTables(db)
   ```

---

## Вопросы производительности {#performance-considerations}

- **Быстрый поиск адаптера:** экземпляры-синглтоны кэшируются
- **Кэширование прокси схем:** прокси `withSchema()` исполнителя кэшируются с помощью LRU-кэша (до 100 схем) — эта логика находится в [@kysera/executor](/ru/docs/api/executor), а не в данном пакете
- **Запросы интроспекции:** используют `information_schema` (работают быстро для небольших схем)
- **Операции очистки (truncate):** используют оптимизации, специфичные для конкретной СУБД (CASCADE, RESTART IDENTITY)
- **Обнаружение ошибок:** сопоставление по строкам и кодам работает быстро (без регулярных выражений)

---

## Поддержка различных сред выполнения {#cross-runtime-support}

Работает в Node.js >=22, Bun >=1.0 и Deno (экспериментально):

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

## Связанные пакеты {#related-packages}

- [@kysera/core](/ru/docs/api/core) - базовые утилиты и типы
- [@kysera/executor](/ru/docs/api/executor) - унифицированный слой выполнения (использует диалекты)
- [@kysera/repository](/ru/docs/api/repository) - паттерн «Репозиторий» (использует диалекты)
- [@kysera/dal](/ru/docs/api/dal) - функциональный слой доступа к данным (использует диалекты)
- [@kysera/rls](/ru/docs/api/rls) - безопасность на уровне строк (RLS) с поддержкой схем
