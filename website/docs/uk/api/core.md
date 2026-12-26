---
symbols:
  - CursorSecurityOptions
title: "@kysera/core"
description: "Довідник API пакета базових утиліт"
slug: "/uk/docs/api/core"
locale: "uk"
canonicalId: "api/core"
canonicalSha256: "ef6b2496d5f54b2e"
---

# @kysera/core {#kysera-core}

Мінімальні базові утиліти для роботи з базами даних за допомогою Kysely.

**Версія:** 0.10.7

## Встановлення {#installation}

```bash
npm install @kysera/core
```

## Огляд {#overview}

**Залежності:** `@kysera/executor` (оголошено як залежність часу виконання, але використовується лише для імпорту типів — не додає коду часу виконання) (peer: kysely >=0.29.0)
**Підтримка баз даних:** PostgreSQL, MySQL, SQLite, MSSQL

## Експорти {#exports}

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

:::info{title="Модулі перенесено до окремих пакетів"}
Наступні модулі було перенесено до окремих пакетів для кращого tree-shaking та розділення відповідальності:

- **Утиліти налагодження** → [`@kysera/debug`](/uk/docs/api/debug)
- **Перевірки стану, повторні спроби, автоматичний вимикач (circuit breaker), завершення роботи** → [`@kysera/infra`](/uk/docs/api/infra)
- **Утиліти для тестування** → [`@kysera/testing`](/uk/docs/api/testing)
  :::

## Модулі {#modules}

### [Помилки](/uk/docs/api/core/errors) {#errors}

Парсинг помилок різних баз даних із типізованими помилками.

```typescript
import { parseDatabaseError, UniqueConstraintError } from '@kysera/core'

const error = parseDatabaseError(rawError, 'postgres')
if (error instanceof UniqueConstraintError) {
  console.log(error.columns) // ['email']
}
```

Також можна імпортувати уніфіковану систему кодів помилок:

```typescript
import { ErrorCodes, isValidErrorCode, getErrorCategory, type ErrorCode } from '@kysera/core'

ErrorCodes.VALIDATION_UNIQUE_VIOLATION // 'VALIDATION_UNIQUE_VIOLATION'
isValidErrorCode('DB_TIMEOUT') // true (type guard narrowing to ErrorCode)
getErrorCategory('DB_TIMEOUT') // 'DB'
```

- `ErrorCodes` — константний об'єкт з усіма уніфікованими кодами помилок (`DB_*`, `VALIDATION_*`, `RESOURCE_*`, `MIGRATION_*`, `PLUGIN_*`, ...)
- `ErrorCode` — об'єднаний тип (union type) усіх рядкових кодів
- `isValidErrorCode(code)` — захисник типу (type guard) для невідомих рядків
- `getErrorCategory(code)` — повертає префікс категорії коду (наприклад, `'DB'`, `'VALIDATION'`; `'UNKNOWN'`, якщо префікса немає)

### [Пагінація](/uk/docs/api/core/pagination) {#pagination}

Пагінація на основі зміщення (offset) та курсорів із налаштовуваними обмеженнями.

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

**Обмеження пагінації** (внутрішні константи — застосовуються автоматично, не експортуються):
- Максимальний номер сторінки: 1,000,000
- Максимальна кількість елементів на сторінці: 10,000
- Ліміт за замовчуванням: 20 елементів
- `limit: 0` обробляється як особливий випадок: рядки не вибираються (`data: []`); `paginate()` все одно виконує запит COUNT і повертає `totalPages: 0`
- Ці обмеження запобігають надмірному навантаженню на базу даних і споживанню пам'яті

### Допоміжні функції запитів {#query-helpers}

Легковісні допоміжні функції для поширених патернів запитів.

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

### [Логер](/uk/docs/api/core/logger) {#logger}

Налаштовуваний інтерфейс логування.

```typescript standalone
import { consoleLogger, silentLogger, createPrefixedLogger } from '@kysera/core'

const myLogger = createPrefixedLogger('[myapp]', consoleLogger)
```

### Безпека курсорів {#cursor-security}

Криптографічні функції для захисту курсорів пагінації за допомогою підпису HMAC та шифрування AES-256-GCM.

:::caution{title="Вимога до довжини секрету"}
Усі функції криптографії курсорів **викидають виняток**, якщо секрет коротший за 32 символи. Згенеруйте надійний секрет (наприклад, `openssl rand -hex 32`) і передайте його через конфігурацію.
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

**Експорти:**
- `signCursor(cursor, secret, algorithm?)` — підписати курсор за допомогою HMAC
- `verifyCursor(signedCursor, secret, algorithm?)` — перевірити та витягти курсор
- `encryptCursor(cursor, secret)` — зашифрувати курсор за допомогою AES-256-GCM
- `decryptCursor(encryptedCursor, secret)` — розшифрувати курсор
- `CursorSecurityOptions` — тип параметрів безпеки

**CursorSecurityOptions** (приймається функцією `paginateCursor` через параметр `security`):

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

### Визначення діалекту {#dialect-detection}

Автоматичне визначення діалекту бази даних з екземплярів Kysely.

```typescript
import { detectDialect } from '@kysera/core'

const dialect = detectDialect(db)
// Returns: 'postgres' | 'mysql' | 'sqlite' | 'mssql'

// Use for dialect-specific logic
if (dialect === 'postgres') {
  // PostgreSQL-specific code
}
```

**Експорти:**
- `detectDialect(executor)` — визначити діалект бази даних з екземпляра Kysely
- `Dialect` — тип для підтримуваних діалектів

### Версія {#version}

Інформація про версію пакета.

```typescript standalone
import { VERSION } from '@kysera/core'

console.log(VERSION) // '0.10.7'
```

**Експорти:**
- `VERSION` — константа поточної версії пакета

## Типи {#types}

### Executor {#executor}

```typescript
type Executor<DB> = Kysely<DB> | Transaction<DB>
```

### AnyExecutor {#anyexecutor}

```typescript
type AnyExecutor<DB> = Kysely<DB> | Transaction<DB> | (Kysely<DB> & KyseraExecutorMarker<DB>)
```

Правильний тип параметра для функцій, які мають приймати як виконавці з підтримкою плагінів, так і звичайні екземпляри Kysely та транзакції. Використовуйте його замість `Executor<DB>` щоразу, коли може передаватися `KyseraExecutor` (із `@kysera/executor`):

```typescript
import type { AnyExecutor } from '@kysera/core'

async function findUser(db: AnyExecutor<Database>, userId: number) {
  return db.selectFrom('users').where('id', '=', userId).selectAll().executeTakeFirst()
}
```

### Загальні інтерфейси {#common-interfaces}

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

### Інтерфейс логера {#logger-interface}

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

### Інтерфейси допоміжних функцій запитів {#query-helper-interfaces}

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

## API допоміжних функцій запитів {#query-helpers-api}

### applyOffset {#applyoffset}

Застосувати limit/offset до запиту без підрахунку загальної кількості. Легковісна альтернатива `paginate()`.

<!-- doc-snippet: skip -->
```typescript
function applyOffset<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: OffsetOptions
): SelectQueryBuilder<DB, TB, O>
```

**Особливості:**

- Без запиту COUNT(\*) (~50% швидше за paginate на великих таблицях)
- Немає ліміту за замовчуванням — пропуск `limit` залишає запит без обмежень; якщо параметр передано, він обмежується діапазоном 1-100 (запобігає випадковим великим запитам)
- Зміщення (`offset`) має бути невід'ємним
- Сумісність із SQLite: коли `offset` використовується без `limit`, автоматично додається великий LIMIT, оскільки SQLite вимагає LIMIT разом з OFFSET. Це обхідне рішення також застосовується, коли діалект невідомий (безпечне значення за замовчуванням) — передайте `dialect`, щоб пропустити його для відомих баз даних, відмінних від SQLite

**Сценарії використання:** Нескінченне прокручування (infinite scroll), кнопки «Завантажити ще», прості списки без загальної кількості.

### formatTimestampForDb {#formattimestampfordb}

Форматувати `Date` як рядок часової мітки, сумісний із базою даних.

<!-- doc-snippet: skip -->
```typescript
function formatTimestampForDb(date?: Date, dialect?: Dialect): string
```

**Вивід залежно від діалекту:**

- `mysql` / `mssql`: `YYYY-MM-DD HH:MM:SS.mmm` — ці бази даних відхиляють роздільник `T` і суфікс `Z` стандарту ISO 8601 у стовпцях DATETIME/TIMESTAMP
- `postgres` / `sqlite` (та значення за замовчуванням): ISO 8601 (`YYYY-MM-DDTHH:MM:SS.mmmZ`)

**Приклад:**

```typescript standalone
import { formatTimestampForDb } from '@kysera/core'

formatTimestampForDb() // '2024-01-15T10:30:00.000Z' (defaults: now, ISO 8601)
formatTimestampForDb(new Date(), 'mysql') // '2024-01-15 10:30:00.000'
formatTimestampForDb(new Date(), 'postgres') // '2024-01-15T10:30:00.000Z'
```

Використовуйте цю функцію замість `new Date().toISOString()` під час ручного запису часових міток, щоб формат залишався коректним у різних діалектах.

### applyDateRange {#applydaterange}

Застосувати фільтр діапазону дат до запиту.

<!-- doc-snippet: skip -->
```typescript
function applyDateRange<DB, TB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  column: string,
  options?: DateRangeOptions
): SelectQueryBuilder<DB, TB, O>
```

**Особливості:**

- Обидві межі включні (`>=` та `<=`)
- Обробляє об'єкти Date (перетворює на рядок ISO)
- Повертає незмінений запит, якщо не передано ні `from`, ні `to`

### executeCount {#executecount}

Виконати запит підрахунку й повернути числовий результат.

<!-- doc-snippet: skip -->
```typescript
async function executeCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>
): Promise<number>
```

**Приклад:**

```typescript
import { executeCount } from '@kysera/core'

// Count all active users
const count = await executeCount(db.selectFrom('users').where('status', '=', 'active'))
console.log(`Active users: ${count}`)
```

### executeGroupedCount {#executegroupedcount}

Виконати згрупований запит підрахунку й повернути кількість за групами.

<!-- doc-snippet: skip -->
```typescript
async function executeGroupedCount<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  groupColumn: string
): Promise<Record<string, number>>
```

**Приклад:**

```typescript
import { executeGroupedCount } from '@kysera/core'

// Count users by status
const countsByStatus = await executeGroupedCount(db.selectFrom('users'), 'status')
// { active: 150, inactive: 23, pending: 12 }
```

### paginateCursorSimple {#paginatecursorsimple}

Проста курсорна пагінація, яка використовує стовпець `id` у порядку зростання. Зручна обгортка навколо `paginateCursor`.

<!-- doc-snippet: skip -->
```typescript
async function paginateCursorSimple<DB, TB extends keyof DB, O>(
  query: SelectQueryBuilder<DB, TB, O>,
  options?: PaginationOptions
): Promise<PaginatedResult<O>>
```

**Приклад:**

```typescript
import { paginateCursorSimple } from '@kysera/core'

const result = await paginateCursorSimple(db.selectFrom('posts').selectAll(), {
  limit: 20,
  cursor: lastCursor
})
// { data: [...], pagination: { limit: 20, hasNext: true, hasPrev: true, nextCursor: '...', prevCursor: '...' } }
```

## Базові утиліти для плагінів {#plugin-base-utilities}

Core надає базові абстракції для створення плагінів Kysera, зменшуючи шаблонний код і забезпечуючи узгоджену поведінку в усій екосистемі плагінів.

### BasePluginOptions {#basepluginoptions}

Загальні параметри, спільні для всіх плагінів Kysera.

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

**Інтерфейс BasePluginOptions:**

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

Створює сформовану конфігурацію плагіна із застосованими значеннями за замовчуванням.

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

**Повертає:**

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

Перевірити, чи повинен плагін обробляти задану таблицю з урахуванням білого/чорного списків. Використовуйте цю функцію замість ручної реалізації фільтрації таблиць у власних плагінах.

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

**Правила:** непорожній білий список `tables` має перевагу (збігаються лише перелічені таблиці, `excludeTables` ігнорується); інакше непорожній чорний список `excludeTables` відхиляє зазначені в ньому таблиці; якщо жоден список не задано (або масиви порожні), збігається кожна таблиця.

**Приклад:**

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

Оскільки `BasePluginOptions` розширює `TableFilterConfig`, об'єкт конфігурації, створений функцією `createPluginConfig()`, можна передавати безпосередньо.

### createPluginMetadata() {#createpluginmetadata}

Створює метадані плагіна з необов'язковими значеннями за замовчуванням.

```typescript standalone
import { createPluginMetadata, PLUGIN_PRIORITIES } from '@kysera/core'

const metadata = createPluginMetadata('soft-delete', '0.10.7', {
  priority: PLUGIN_PRIORITIES.FILTER,
  conflictsWith: ['hard-delete-only'],
  dependencies: ['timestamps']
})
```

**Повертає:**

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

Рекомендовані значення пріоритету для різних типів плагінів. Вищий пріоритет = виконується першим.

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

**Порядок виконання:**

1. **CONTEXT (1100)** — маршрутизація схем, визначення області запиту (наприклад, `schemaPlugin` із `@kysera/executor`) — виконується перед безпекою, щоб плагіни безпеки могли читати визначений контекст (наприклад, `metadata.__resolvedSchema`)
2. **SECURITY (1000)** — RLS, фільтри автентифікації
3. **FILTER (500)** — м'яке видалення (soft delete), ізоляція орендарів (tenant isolation)
4. **TRANSFORM (100)** — часові мітки, перетворення даних
5. **AUDIT (50)** — аудит-логування, відстеження змін
6. **DEFAULT (0)** — плагіни без явного пріоритету
7. **DEBUG (-100)** — логування запитів, профілювання

**Приклад:**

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

## Посібник із міграції {#migration-guide}

Якщо ви оновлюєтеся з попередньої версії, де ці утиліти були в `@kysera/core`:

```typescript standalone
// Move health checks and retries from @kysera/core to @kysera/infra.
// Import testInTransaction from @kysera/testing.
import { checkDatabaseHealth, withRetry, CircuitBreaker } from '@kysera/infra'
import { testInTransaction, createFactory } from '@kysera/testing'
import { withDebug, QueryProfiler } from '@kysera/debug'
```
