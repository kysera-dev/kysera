---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Справочник API пакета базовых утилит"
slug: "/ru/docs/api/core"
locale: "ru"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Минималистичные базовые утилиты для работы с базами данных на Kysely.

**Версия:** 0.10.7

## Установка {#installation}

```bash
npm install @kysera/core
```

## Обзор {#overview}

**Зависимости:** `@kysera/executor` (указан как runtime-зависимость, но используется только для импорта типов — не добавляет кода времени выполнения) (peer: kysely >=0.29.0)
**Поддержка баз данных:** PostgreSQL, MySQL, SQLite, MSSQL

## Экспорты {#exports}

```typescript
// Error handling
export * from './errors'
export * from './error-codes'

// Pagination
export * from './pagination'

// Query Helpers
export * from './helpers'

// Types and Logger
export * from './types'
export * from './logger'

// Cursor Security (only the type is re-exported from main entry)
export type { CursorSecurityOptions } from './cursor-crypto'
// Functions available via '@kysera/core/cursor-crypto' subpath import

// Dialect Detection
export * from './dialect-detection'

// Plugin Base Utilities
export * from './plugin-base'

// Version
export * from './version'
```

:::info{title="Модули вынесены в отдельные пакеты"}
Следующие модули были вынесены в отдельные пакеты для лучшего tree-shaking и разделения ответственности:

- **Утилиты отладки** → [`@kysera/debug`](/ru/docs/api/debug)
- **Проверки работоспособности, повторные попытки, circuit breaker, завершение работы** → [`@kysera/infra`](/ru/docs/api/infra)
- **Утилиты тестирования** → [`@kysera/testing`](/ru/docs/api/testing)
  :::

## Модули {#modules}

### [Ошибки](/ru/docs/api/core/errors) {#errors}

Парсинг ошибок для различных баз данных с типизированными ошибками.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Единая система кодов ошибок также доступна для импорта:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` — константный объект со всеми едиными кодами ошибок (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` — тип-объединение всех строковых кодов
- `isValidErrorCode(code)` — type guard для неизвестных строк
- `getErrorCategory(code)` — возвращает префикс категории кода (например, `'DB'`, `'VALIDATION'`; `'UNKNOWN'`, если префикс отсутствует)

### [Пагинация](/ru/docs/api/core/pagination) {#pagination}

Пагинация на основе смещения (offset) и курсора с настраиваемыми ограничениями.

```typescript
import { paginate, paginateCursor } from '@kysera/core'

// Offset pagination
const page = await paginate(query, { page: 1, limit: 20 })

// Cursor pagination
const result = await paginateCursor(query, {
  orderBy: [{ column: 'created_at', direction: 'desc' }],
  limit: 20
})
```

**Ограничения пагинации** (внутренние константы — применяются автоматически, не экспортируются):
- Максимальный номер страницы: 1 000 000
- Максимум элементов на странице: 10 000
- Лимит по умолчанию: 20 элементов
- `limit: 0` обрабатывается как особый случай: строки не выбираются (`data: []`); `paginate()` всё равно выполняет запрос `COUNT` и возвращает `totalPages: 0`
- Эти ограничения предотвращают чрезмерную нагрузку на базу данных и избыточное потребление памяти

### Хелперы запросов {#query-helpers}

Лёгкие вспомогательные функции для распространённых паттернов запросов.

```typescript
import { applyOffset, applyDateRange } from '@kysera/core'

// Lightweight offset pagination (without COUNT(*))
const users = await applyOffset(db.selectFrom('users').selectAll().orderBy('id'), {
  limit: 20,
  offset: 0
}).execute()

// Date range filtering
const posts = await applyDateRange(db.selectFrom('posts').selectAll(), 'created_at', {
  from: new Date('2024-01-01'),
  to: new Date('2024-12-31')
}).execute()

// Combine helpers for paginated date-filtered results
const analytics = await applyOffset(
  applyDateRange(db.selectFrom('events').selectAll().orderBy('created_at', 'desc'), 'created_at', {
    from: startDate,
    to: endDate
  }),
  { limit: 100, offset: 0 }
).execute()
```

### [Логгер](/ru/docs/api/core/logger) {#logger}

Настраиваемый интерфейс логирования.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Безопасность курсоров {#cursor-security}

Криптографические функции для защиты курсоров пагинации с помощью подписи HMAC и шифрования AES-256-GCM.

:::caution{title="Требование к длине секрета"}
Все функции криптографии курсоров **выбрасывают исключение**, если длина секрета меньше 32 символов. Сгенерируйте надёжный секрет (например, `openssl rand -hex 32`) и передайте его через конфигурацию.
:::

```typescript
import { signCursor, verifyCursor, encryptCursor, decryptCursor } from '@kysera/core/cursor-crypto'

// Secret must be at least 32 characters (throws otherwise)
const secret = process.env.CURSOR_SECRET! // e.g. 64 hex chars from `openssl rand -hex 32`

// Sign a cursor with HMAC
const signed = signCursor(cursor, secret)

// Verify and extract cursor
const original = verifyCursor(signed, secret)

// Encrypt cursor with AES-256-GCM
const encrypted = encryptCursor(cursor, secret)

// Decrypt cursor
const decrypted = decryptCursor(encrypted, secret)
```

**Экспорты:**
- `signCursor(cursor, secret, algorithm?)` — подписать курсор с помощью HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` — проверить подпись и извлечь курсор
- `encryptCursor(cursor, secret)` — зашифровать курсор с помощью AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` — расшифровать курсор
- `CursorSecurityOptions` — тип параметров безопасности

**CursorSecurityOptions** (принимается в `paginateCursor` через опцию `security`):

```typescript
interface CursorSecurityOptions {
  /** Secret key for signing/encryption - MUST be at least 32 characters (functions throw otherwise) */
  secret: string
  /** Enable AES-256-GCM encryption in addition to HMAC signing (default: false) */
  encrypt?: boolean
  /** HMAC algorithm for signing (default: 'sha256') */
  algorithm?: 'sha256' | 'sha384' | 'sha512'
}
```

### Определение диалекта {#dialect-detection}

Автоматическое определение диалекта базы данных по экземплярам Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Экспорты:**
- `detectDialect(executor)` — определить диалект базы данных по экземпляру Kysely
- `Dialect` — тип поддерживаемых диалектов

### Версия {#version}

Информация о версии пакета.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Экспорты:**
- `VERSION` — константа текущей версии пакета

## Типы {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Правильный тип параметра для функций, которые должны принимать как исполнители с поддержкой плагинов, так и обычные экземпляры и транзакции Kysely. Используйте его вместо `Executor<DB>` везде, где может быть передан `KyseraExecutor` (из `@kysera/executor`):

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Общие интерфейсы {#common-interfaces}

```typescript
interface Timestamps {
  created_at: Date
  updated_at?: Date
}

interface SoftDelete {
  deleted_at: Date | null
}

interface AuditFields {
  created_by?: number
  updated_by?: number
}
```

### Интерфейс логгера {#logger-interface}

```typescript
interface KyseraLogger {
  trace(message: string, ...args: unknown[]): void
  debug(message: string, ...args: unknown[]): void
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
  fatal(message: string, ...args: unknown[]): void
}
```

### Интерфейсы хелперов запросов {#query-helper-interfaces}

```typescript
interface OffsetOptions {
  /** Maximum rows to return (max: 100). No default - omitting it applies no LIMIT */
  limit?: number
  /** Rows to skip (default: 0) */
  offset?: number
  /** Database dialect - lets the SQLite OFFSET workaround be skipped for other databases */
  dialect?: Dialect
}

interface DateRangeOptions {
  /** Start of date range (inclusive) */
  from?: Date
  /** End of date range (inclusive) */
  to?: Date
}
```

## API хелперов запросов {#query-helpers-api}

### applyOffset {#applyoffset}

Применяет `limit`/`offset` к запросу без подсчёта общего количества записей. Лёгкая альтернатива `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Особенности:**

- Отсутствует запрос COUNT(\*) (~на 50% быстрее `paginate` на больших таблицах)
- Нет лимита по умолчанию — если `limit` не указан, запрос остаётся без ограничения; если указан, значение ограничивается диапазоном 1–100 (предотвращает случайные слишком большие выборки)
- Значение `offset` должно быть неотрицательным
- Совместимость с SQLite: при использовании `offset` без `limit` автоматически добавляется большой `LIMIT`, так как в SQLite для `OFFSET` требуется `LIMIT`. Этот обходной путь также применяется при неизвестном диалекте (безопасное поведение по умолчанию) — передайте `dialect`, чтобы пропустить его для заведомо отличных от SQLite баз данных

**Сценарии использования:** бесконечная прокрутка, кнопки «Загрузить ещё», простые списки без общего количества элементов.

### formatTimestampForDb {#formattimestampfordb}

Форматирует объект `Date` в строку временной метки, совместимую с базой данных.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Формат вывода в зависимости от диалекта:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — эти СУБД отклоняют разделитель `T` и суффикс `Z` стандарта ISO 8601 в столбцах DATETIME/TIMESTAMP
- `postgres` / `sqlite` (и значение по умолчанию): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Пример:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Используйте эту функцию вместо `new Date().toISOString()` при ручной записи временных меток, чтобы формат оставался корректным во всех диалектах.

### applyDateRange {#applydaterange}

Применяет фильтр по диапазону дат к запросу.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Особенности:**

- Обе границы включительные (`>=` и `<=`)
- Поддерживает объекты `Date` (преобразует в строку ISO)
- Возвращает запрос без изменений, если не указаны ни `from`, ни `to`

### executeCount {#executecount}

Выполняет запрос подсчёта и возвращает числовой результат.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Пример:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Выполняет сгруппированный запрос подсчёта и возвращает количество записей по группам.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Пример:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Простая курсорная пагинация, использующая столбец `id` в порядке возрастания. Удобная обёртка вокруг `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Пример:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Базовые утилиты для плагинов {#plugin-base-utilities}

Пакет core предоставляет базовые абстракции для создания плагинов Kysera, сокращая шаблонный код и обеспечивая единообразное поведение в экосистеме плагинов.

### BasePluginOptions {#basepluginoptions}

Общие параметры, используемые всеми плагинами Kysera.

```typescript
import type { BasePluginOptions, BasePluginOptionsWithPrimaryKey } from '@kysera/core'

// Define plugin-specific options by extending base options
interface MyPluginOptions extends BasePluginOptions {
  customOption: string
  anotherOption?: number
}

// With primary key support
interface AuditPluginOptions extends BasePluginOptionsWithPrimaryKey {
  auditTable?: string
  captureOldValues?: boolean
}
```

**Интерфейс BasePluginOptions:**

```typescript
interface BasePluginOptions extends TableFilterConfig {
  /** Logger for plugin operations. @default silentLogger */
  logger?: KyseraLogger
  /** Tables to apply plugin to (whitelist) */
  tables?: string[]
  /** Tables to exclude from plugin processing */
  excludeTables?: string[]
}

interface BasePluginOptionsWithPrimaryKey extends BasePluginOptions {
  /** Primary key column name. @default 'id' */
  primaryKeyColumn?: string
}
```

### createPluginConfig() {#createpluginconfig}

Создаёт итоговую конфигурацию плагина с применёнными значениями по умолчанию.

```typescript standalone
import { createPluginConfig, type BasePluginOptionsWithPrimaryKey } from '@kysera/core'
import { softDeletePlugin } from '@kysera/soft-delete'

interface SoftDeleteOptions extends BasePluginOptionsWithPrimaryKey {
  deletedAtColumn?: string
}

function configureSoftDelete(options: SoftDeleteOptions = {}) {
  const config = createPluginConfig('soft-delete', options)
  config.logger.debug('Initializing soft-delete plugin')
  // Keep the resolved table selection and primary key (default: id).
  return softDeletePlugin({ ...options, primaryKeyColumn: config.primaryKeyColumn })
}
```

**Возвращает:**

```typescript
interface ResolvedPluginConfig {
  readonly name: string
  readonly logger: KyseraLogger
  readonly tables: string[] | undefined
  readonly excludeTables: string[]
  readonly primaryKeyColumn: string
}
```

### shouldApplyToTable() {#shouldapplytotable}

Проверяет, должен ли плагин обрабатывать указанную таблицу, с учётом конфигурации белого/чёрного списка. Используйте эту функцию вместо самостоятельной реализации фильтрации таблиц в пользовательских плагинах.

<!-- doc-snippet: skip -->
```typescript
function shouldApplyToTable(tableName: string, config: TableFilterConfig): boolean

interface TableFilterConfig {
  /** Tables to apply to (whitelist). When non-empty, takes precedence over excludeTables */
  tables?: string[]
  /** Tables to exclude (blacklist). Only consulted when no whitelist is set */
  excludeTables?: string[]
}
```

**Правила:** непустой белый список `tables` имеет приоритет (совпадают только перечисленные таблицы, `excludeTables` игнорируется); в противном случае непустой чёрный список `excludeTables` отклоняет перечисленные в нём таблицы; если не задан ни один список (или массивы пусты), подходят все таблицы.

**Пример:**

```typescript standalone
import type { Plugin } from '@kysera/executor'
import { shouldApplyToTable, type TableFilterConfig } from '@kysera/core'

const config: TableFilterConfig = { excludeTables: ['migrations', 'audit_logs'] }

shouldApplyToTable('users', config)      // true
shouldApplyToTable('migrations', config) // false

const logPlugin: Plugin = {
  name: 'query-log',
  version: '1.0.0',
  interceptQuery(qb, context) {
    if (shouldApplyToTable(context.table, config)) console.log(context.operation, context.table)
    return qb
  }
}
```

Поскольку `BasePluginOptions` расширяет `TableFilterConfig`, объект конфигурации, возвращаемый `createPluginConfig()`, можно передавать напрямую.

### createPluginMetadata() {#createpluginmetadata}

Создаёт метаданные плагина с необязательными значениями по умолчанию.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Возвращает:**

```typescript
interface PluginMetadata {
  name: string
  version: string
  dependencies?: readonly string[]
  priority?: number
  conflictsWith?: readonly string[]
}
```

### PLUGIN_PRIORITIES {#plugin_priorities}

Рекомендуемые значения приоритета для различных типов плагинов. Более высокий приоритет = выполняется раньше.

```typescript standalone
import { PLUGIN_PRIORITIES, type PluginPriority } from '@kysera/core'

const priorities = {
  CONTEXT: 1100,   // Schema routing, request scoping - run before security
  SECURITY: 1000,  // RLS, auth filters - run first among enforcement tiers
  FILTER: 500,     // Soft delete, tenant isolation
  TRANSFORM: 100,  // Timestamps, data transformation
  AUDIT: 50,       // Audit logging, change tracking
  DEFAULT: 0,      // Default priority
  DEBUG: -100      // Query logging, profiling - run last
} satisfies Record<keyof typeof PLUGIN_PRIORITIES, PluginPriority>
```

**Порядок выполнения:**

1. **CONTEXT (1100)** — маршрутизация схем, определение контекста запроса (например, `schemaPlugin` из `@kysera/executor`) — выполняется до плагинов безопасности, чтобы они могли читать разрешённый контекст (например, `metadata.__resolvedSchema`)
2. **SECURITY (1000)** — RLS, фильтры аутентификации
3. **FILTER (500)** — мягкое удаление, изоляция арендаторов (tenant isolation)
4. **TRANSFORM (100)** — временные метки, преобразование данных
5. **AUDIT (50)** — аудит-логирование, отслеживание изменений
6. **DEFAULT (0)** — плагины без явно заданного приоритета
7. **DEBUG (-100)** — логирование запросов, профилирование

**Пример:**

```typescript standalone
import { PLUGIN_PRIORITIES, createPluginMetadata } from '@kysera/core'

// Security plugin - runs first
const rlsMetadata = createPluginMetadata('rls', '1.0.0', {
  priority: PLUGIN_PRIORITIES.SECURITY
})

// Audit plugin - runs after transforms
const auditMetadata = createPluginMetadata('audit', '1.0.0', {
  priority: PLUGIN_PRIORITIES.AUDIT
})
```

## Руководство по миграции {#migration-guide}

Если вы обновляетесь с более ранней версии, в которой эти утилиты находились в `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
