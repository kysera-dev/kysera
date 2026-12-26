---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Справочник API плагина журнала аудита"
slug: "/ru/docs/api/audit"
locale: "ru"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Плагин журналирования аудита для Kysera — автоматическое отслеживание всех изменений в базе данных с подробным журналом аудита.

## Установка {#installation}

```bash
npm install @kysera/audit
```

## Обзор {#overview}

| Метрика | Значение |
| --------------------- | --------------------------------------------------------------------------------- |
| **Размер бандла** | ~8 KB (минифицированный) |
| **Зависимости** | @kysera/core |
| **Peer-зависимости** | @kysera/executor, kysely >=0.29.0, @kysera/repository (опционально), zod (опционально) |

## Экспорты {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { auditPlugin } from './index'

// Deprecated aliases — each simply calls auditPlugin(), which auto-detects the dialect
/** @deprecated Use auditPlugin() instead */
export { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite }

// Types
export type {
  AuditOptions,
  AuditLogEntry,
  AuditFilters,
  AuditRepositoryExtensions,
  ParsedAuditLogEntry,
  AuditPaginationOptions,
  AuditTimestamp
}

// Schema (optional, requires Zod)
export { AuditOptionsSchema, type AuditOptionsSchemaType } from './schema'
```

| Экспорт | Назначение |
| --- | --- |
| `AuditTimestamp` | Временная метка аудита может быть объектом Date или строкой |

## auditPlugin {#auditplugin}

Создаёт экземпляр плагина журналирования аудита.

<!-- doc-snippet: skip -->
```typescript
function auditPlugin(options?: AuditOptions): Plugin
```

### AuditOptions {#auditoptions}

```typescript
interface AuditOptions {
  /**
   * Name of the audit log table
   * @default 'audit_logs'
   */
  auditTable?: string

  /**
   * Name of the primary key column in tracked tables
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Capture old values on UPDATE/DELETE
   * The pre-mutation fetch reads the row via the raw db (v0.10+) and goes
   * through @kysera/core's per-operation row cache, so it is shared with
   * other plugins guarding the same call (e.g. RLS's policy fetch) — one
   * SELECT per operation instead of one per plugin
   * @default true
   */
  captureOldValues?: boolean

  /**
   * Capture new values on INSERT/UPDATE
   * @default true
   */
  captureNewValues?: boolean

  /**
   * Skip audit for system operations (migrations, seeds)
   * @default false
   */
  skipSystemOperations?: boolean

  /**
   * List of tables to audit (whitelist)
   * If not specified, all tables except excludeTables will be audited
   */
  tables?: string[]

  /**
   * List of tables to exclude from auditing (blacklist)
   */
  excludeTables?: string[]

  /**
   * Function to get the current user ID
   */
  getUserId?: () => string | null

  /**
   * Function to get the timestamp for audit entries.
   * By default the plugin stores formatTimestampForDb(new Date(), dialect) —
   * ISO 8601 for PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL.
   * A returned Date is formatted the same way; a returned string is stored as-is.
   */
  getTimestamp?: () => Date | string

  /**
   * Function to get additional metadata for audit entries
   */
  metadata?: () => Record<string, unknown>

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Примеры конфигурации {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { auditPlugin } from '@kysera/audit'

// Basic setup
const plugin = auditPlugin({
  getUserId: () => currentUser?.id
})

// Full setup with metadata
const plugin = auditPlugin({
  getUserId: () => currentUser?.id,
  captureOldValues: true,
  captureNewValues: true,
  metadata: () => ({
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
    sessionId: session?.id
  }),
  excludeTables: ['sessions', 'audit_logs']
})

// UUID primary keys
const plugin = auditPlugin({
  primaryKeyColumn: 'uuid',
  getUserId: () => currentUser?.uuid
})

// Only specific tables
const plugin = auditPlugin({
  tables: ['users', 'orders', 'payments'],
  getUserId: () => currentUser?.id
})

// Custom audit table name
const plugin = auditPlugin({
  auditTable: 'change_history',
  getUserId: () => currentUser?.id
})
```

## Методы репозитория {#repository-methods}

Когда репозиторий расширяется плагином аудита, к нему добавляются следующие методы:

### Интерфейс AuditRepositoryExtensions {#auditrepositoryextensions-interface}

```typescript
interface AuditRepositoryExtensions<T> {
  /**
   * Get change history for an entity
   * Returns parsed entries with old_values/new_values as objects
   */
  getAuditHistory(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Alias for getAuditHistory
   */
  getAuditLogs(
    entityId: string | number,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Get a specific audit log entry by ID (raw, unparsed)
   */
  getAuditLog(auditId: number): Promise<AuditLogEntry | null>

  /**
   * Get all audit logs for this table with optional filters
   * Returns parsed entries with old_values/new_values as objects
   */
  getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>

  /**
   * Get all changes made by a specific user
   * Returns parsed entries with old_values/new_values as objects
   */
  getUserChanges(
    userId: string,
    options?: AuditPaginationOptions
  ): Promise<ParsedAuditLogEntry[]>

  /**
   * Restore entity to a previous state from an audit log
   */
  restoreFromAudit(auditId: number): Promise<T>
}
```

### getAuditHistory {#getaudithistory}

Получить историю изменений для конкретной сущности.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Параметры:**

- `entityId` — первичный ключ сущности
- `options.limit` — максимальное количество записей
- `options.offset` — количество пропускаемых записей

**Возвращает:** Массив разобранных записей журнала аудита, начиная с самых новых. Поля `old_values`, `new_values` и `metadata` принимают JSON-текст или объекты, декодированные драйвером.

**Пример:**

<!-- doc-snippet: skip -->
```typescript
// Get full history
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Access changes - values are already parsed (no JSON.parse needed)
history.forEach(entry => {
  console.log(`${entry.operation} by ${entry.changed_by} at ${entry.changed_at}`)
  if (entry.old_values) {
    console.log('Before:', entry.old_values) // Already an object
  }
  if (entry.new_values) {
    console.log('After:', entry.new_values) // Already an object
  }
})
```

### getAuditLogs {#getauditlogs}

Псевдоним для `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Получить конкретную запись журнала аудита.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Параметры:**

- `auditId` — идентификатор записи журнала аудита

**Возвращает:** Запись журнала аудита или null

**Пример:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Получить все записи аудита для таблицы с опциональными фильтрами.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Параметры:**

- `filters` — опциональные фильтры для запроса

**Возвращает:** Массив разобранных записей журнала аудита, соответствующих фильтрам

**Пример:**

```typescript
// Get all audit logs for the users table
const allLogs = await userRepo.getTableAuditLogs()

// Filter by operation type
const insertLogs = await userRepo.getTableAuditLogs({
  operation: 'INSERT'
})

// Filter by date range
const recentLogs = await userRepo.getTableAuditLogs({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-01-31')
})

// Filter by user
const userLogs = await userRepo.getTableAuditLogs({
  userId: 'user-123'
})

// Combine multiple filters with pagination
const filteredLogs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  userId: 'admin',
  limit: 50,
  offset: 0
})
```

### getUserChanges {#getuserchanges}

Получить все изменения, внесённые конкретным пользователем в данной таблице.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Параметры:**

- `userId` — идентификатор пользователя, чьи изменения нужно получить (строка)
- `options.limit` — максимальное количество записей
- `options.offset` — количество пропускаемых записей

**Возвращает:** Массив разобранных записей журнала аудита для пользователя

**Пример:**

```typescript
// Get all changes made by a specific user
const userChanges = await userRepo.getUserChanges('admin-user-id')

// With pagination
const recentChanges = await userRepo.getUserChanges('admin-user-id', {
  limit: 20,
  offset: 0
})

// Review what a user changed
userChanges.forEach(entry => {
  console.log(`${entry.operation} on entity ${entry.entity_id}`)
  console.log(`At: ${entry.changed_at}`)
})
```

### restoreFromAudit {#restorefromaudit}

Восстановить сущность к предыдущему состоянию из записи журнала аудита.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Параметры:**

- `auditId` — идентификатор записи журнала аудита, из которой выполняется восстановление

**Возвращает:** Восстановленную сущность

**Поведение в зависимости от типа операции:**

- Записи `UPDATE` — сущность обновляется обратно до `old_values` из записи, отменяя изменение. Это работает даже в том случае, если строка была мягко удалена после аудируемого обновления. Восстановление выполняется через аудируемый метод `update()`, поэтому для него записывается новая запись аудита.
- Записи `DELETE` — сущность воссоздаётся из `old_values` через аудируемый метод `create()`, что фиксирует новую запись INSERT.
- Записи `INSERT` — восстановление невозможно (сущность уже существует); выбрасывает `AuditRestoreError`.

**Исключения:**

- `NotFoundError` — запись журнала аудита с указанным ID не найдена
- `AuditMissingValuesError` — в записи отсутствует `old_values` (или его не удаётся разобрать)
- `AuditRestoreError` — записи INSERT, отсутствие первичного ключа в `old_values` или репозиторий без необходимого метода `create`/`update`

Все три класса ошибок экспортируются из `@kysera/core`.

**Пример:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Структура записей журнала аудита.

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: string | null // JSON string
  new_values: string | null // JSON string
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON string
}
```

Поле `operation` типизировано как обычная строка `string` (экспортируемый тип `AuditOperation` отсутствует); плагин записывает стандартные значения `'INSERT'`, `'UPDATE'` и `'DELETE'`.

## AuditFilters {#auditfilters}

Фильтры для выборки записей аудита.

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type ('INSERT', 'UPDATE', 'DELETE') */
  operation?: string
  /** Filter by user who made the change */
  userId?: string
  /** Filter changes from this date - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter changes until this date - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of entries to return */
  limit?: number
  /** Number of entries to skip */
  offset?: number
}
```

### ParsedAuditLogEntry {#parsedauditlogentry}

Методы выборки (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) возвращают `ParsedAuditLogEntry[]`, где `old_values`, `new_values` и `metadata` являются объектами или `null` независимо от того, вернул ли драйвер JSON-текст или уже декодированные объекты.

```typescript
interface ParsedAuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string
  old_values: Record<string, unknown> | null  // Parsed from JSON
  new_values: Record<string, unknown> | null  // Parsed from JSON
  changed_by: string | null
  changed_at: Date | string
  metadata: Record<string, unknown> | null    // Parsed from JSON
}
```

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'

async function compareValues(repo: AuditRepositoryExtensions, userId: number) {
  const history = await repo.getAuditHistory(userId)
  // Values are already parsed. Never log private row contents.
  return history.map(entry => ({ before: entry.old_values, after: entry.new_values }))
}
```

**Примечание** — `getAuditLog(auditId)` возвращает необработанную строку таблицы. Тип `AuditLogEntry` описывает текстовые столбцы по умолчанию. Драйверы могут возвращать объекты для нативных JSON-столбцов. Используйте методы истории для получения единообразно разобранных значений.

### Сериализация BigInt и Date {#bigint-and-date-serialization}

Поля `old_values` и `new_values` сохраняются в формате JSON. Значения, которые JSON не может представить нативно, записываются в тегированном виде и прозрачно восстанавливаются методом `restoreFromAudit()`:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

При восстановлении тегированные даты возвращаются как объекты `Date`, а тегированные большие целые числа — как значения `bigint`, вместо того чтобы превращаться в строки (Date) или вызывать ошибку при сериализации (BigInt).

## Автоматическое ведение журнала аудита {#automatic-audit-logging}

Плагин автоматически регистрирует изменения для операций INSERT, UPDATE и DELETE:

### При INSERT {#on-insert}

```typescript
await userRepo.create({ email: 'john@example.com', name: 'John' })

// Audit log entry:
// {
//   operation: 'INSERT',
//   old_values: null,
//   new_values: '{"email":"john@example.com","name":"John","id":1}'
// }
```

### При UPDATE {#on-update}

```typescript
await userRepo.update(userId, { name: 'John Smith' })

// Audit log entry:
// {
//   operation: 'UPDATE',
//   old_values: '{"name":"John"}',
//   new_values: '{"name":"John Smith"}'
// }
```

### При DELETE {#on-delete}

```typescript
await userRepo.delete(userId)

// Audit log entry:
// {
//   operation: 'DELETE',
//   old_values: '{"id":1,"email":"john@example.com","name":"John Smith"}',
//   new_values: null
// }
```

## Как это работает {#how-it-works}

У плагина **нет перехватчика запросов** — он полностью работает через хук `extendRepository()`. При создании репозитория плагин оборачивает его методы мутаций (`create`, `update`, `delete`, их массовые варианты и методы мягкого удаления, если они присутствуют), чтобы каждый вызов сохранял старые/новые значения и записывал запись аудита:

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async update(id, input) {
      const oldValues = await repo.findById(id) // capture old values
      const result = await originalUpdate(id, input)
      await insertAuditEntry({
        operation: 'UPDATE',
        old_values: oldValues,
        new_values: result
      })
      return result
    }
    // create/delete/bulk methods are wrapped the same way
  }
}
```

Поскольку плагин оборачивает методы репозитория, а не перехватывает SQL-запросы, мутации, выполненные напрямую через исполнитель или DAL (`executor.updateTable(...)`, прямые запросы Kysely), **не** аудируются — аудируются только методы репозитория.

## Использование с контейнером плагинов {#usage-with-plugin-container}

```typescript standalone
import { createORM } from '@kysera/repository'
import { auditPlugin, type AuditRepositoryExtensions } from '@kysera/audit'
import { z } from 'zod'
import { createRepositoryFactory, zodAdapter } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

const CreateUserSchema = z.object({ email: z.email(), name: z.string().min(1) })

async function auditChanges(db: Kysely<Database>, actor: () => string | null) {
  const orm = await createORM<Database>(db, [
    auditPlugin({ getUserId: actor, captureOldValues: true, captureNewValues: true })
  ])
  const base = orm.createRepository(exec => createRepositoryFactory(exec).create({
    tableName: 'users',
    mapRow: row => row,
    schemas: {
      create: zodAdapter(CreateUserSchema),
      update: zodAdapter(CreateUserSchema.partial())
    }
  }))
  const users = base as typeof base & AuditRepositoryExtensions<Database['users']>
  const created = await users.create({ email: 'john@example.com', name: 'John' })
  await users.update(created.id, { name: 'John Smith' })
  await users.delete(created.id)
  return users.getAuditHistory(created.id)
}
```

## Плагины для конкретных БД (устарели) {#database-specific-plugins-deprecated}

:::warning{title="Устарело"}
Начиная с версии v0.8.7, `auditPlugin()` автоматически определяет диалект и корректно форматирует временные метки. Используйте `auditPlugin()` для всех баз данных. Функции `auditPluginPostgreSQL`, `auditPluginMySQL` и `auditPluginSQLite` являются тонкими псевдонимами, которые просто вызывают `auditPlugin()`, и не содержат собственной логики, зависящей от диалекта.
:::

```typescript
// Recommended: works with all databases
import { auditPlugin } from '@kysera/audit'

// @deprecated — aliases of auditPlugin(), kept for backwards compatibility
import { auditPluginPostgreSQL, auditPluginMySQL, auditPluginSQLite } from '@kysera/audit'

const orm = await createORM(db, [
  auditPluginPostgreSQL({
    getUserId: () => currentUser?.id
  })
])
```

## Схема базы данных {#database-schema}

:::info{title="Автоматическое создание таблицы"}
Во время `onInit` плагин проверяет наличие таблицы `auditTable` (по умолчанию `audit_logs`). Существующие таблицы остаются без изменений. Если таблица отсутствует, плагин создаёт её с генерируемым целочисленным первичным ключом (`GENERATED BY DEFAULT AS IDENTITY` в PostgreSQL, `AUTO_INCREMENT` в MySQL) и столбцами `TEXT` для полей аудита. Вторичные индексы при этом не создаются.

В MySQL инициализируйте плагин на базе данных **до открытия транзакции** либо создайте таблицу в миграции. DDL-операции в MySQL неявно фиксируют ожидающие записи. Инициализация внутри транзакции отказывается создавать отсутствующую таблицу и принимает только уже существующую.
:::

Используйте одну из этих опциональных схем миграции для нативных JSON-столбцов или индексов. Выберите отдельное имя `auditTable`, если в вашем приложении уже используется другая схема `audit_logs`.

```sql
-- PostgreSQL
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  changed_by VARCHAR(255),
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSONB
);

-- Indexes for common queries
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at);

-- MySQL
CREATE TABLE audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  table_name VARCHAR(255) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  operation VARCHAR(10) NOT NULL,
  old_values JSON,
  new_values JSON,
  changed_by VARCHAR(255),
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata JSON
);

-- SQLite
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  old_values TEXT,
  new_values TEXT,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  metadata TEXT
);
```

## Поддержка транзакций {#transaction-support}

Записи аудита учитывают транзакции:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Атомарные записи аудита (v0.9) {#atomic-audit-entries-v09}

Начиная с версии v0.9, мутации на **корневом исполнителе** (вне какой-либо транзакции) перенаправляются через неявную транзакцию, поэтому сама мутация и её запись аудита фиксируются или откатываются вместе. Если репозиторий не удаётся перепривязать к транзакции (например, пользовательские формы репозитория без `withTransaction`), плагин переходит к последовательной записи по принципу best-effort — сначала фиксируется мутация, а затем записывается запись аудита. Внутри явной транзакции обе операции просто присоединяются к ней, и атомарностью управляет вызывающий код.

## Оптимизация массовых операций {#bulk-operation-optimization}

Плагин аудита оптимизирует массовые операции:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])

// Execution:
// 1 query to fetch old values (SELECT ... WHERE id IN (1, 2, 3))
// 1 query to update
// 1 query to insert audit logs (bulk insert)
```

## Типы TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Пакет не экспортирует тип `AuditRepository` — вместо этого скомбинируйте интерфейс `AuditRepositoryExtensions<T>` с вашим типом репозитория:

```typescript standalone
import type { AuditRepositoryExtensions } from '@kysera/audit'
import type { Repository } from '@kysera/repository'
import type { Kysely } from 'kysely'

interface Database {
  users: { id: number; email: string; name: string }
}

type User = Database['users']
type AuditedUserRepo = Repository<User, Database> & AuditRepositoryExtensions<User>

function getHistory(users: AuditedUserRepo, id: number) {
  return users.getAuditHistory(id)
}
```

### AuditLogEntry {#auditlogentry-1}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: string // 'INSERT' | 'UPDATE' | 'DELETE' by convention
  old_values: string | null
  new_values: string | null
  changed_by: string | null
  changed_at: string
  metadata: string | null
}
```

## Лучшие практики {#best-practices}

### 1. Исключайте таблицу аудита из аудирования {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Передавайте контекст запроса {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent'],
    requestId: request.id
  })
})
```

### 3. Партиционируйте большие таблицы аудита {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
```

### 4. Архивируйте старые записи аудита {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Используйте индексы для частых запросов {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Вопросы производительности {#performance-considerations}

### Управление памятью {#memory-management}

- Старые и новые значения фиксируются для каждой операции
- Используйте `captureOldValues: false`, если старые значения не нужны
- Используйте `captureNewValues: false`, если новые значения не нужны

### Оптимизация запросов {#query-optimization}

- Массовые операции используют одиночные запросы для получения старых значений
- Записи аудита вставляются массовой вставкой (bulk-insert)
- Индексы по `(table_name, entity_id)` крайне важны

### Рост объёма хранилища {#storage-growth}

- Журнал аудита растёт с каждым изменением
- Заранее планируйте архивацию или партиционирование
- Рассмотрите политики TTL для старых записей

## Комбинирование с другими плагинами {#combining-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Auto timestamps
  softDeletePlugin(), // Soft delete (audited)
  auditPlugin({
    // Comprehensive audit
    getUserId: () => currentUser?.id,
    excludeTables: ['audit_logs']
  })
])

// All plugins work together:
// - Soft delete creates audit entry
// - Timestamps are included in audit values
```

### Поддержка мягкого удаления {#soft-delete-coverage}

Когда плагин мягкого удаления установлен вместе с плагином аудита, его методы также аудируются:

- `softDelete()` и `restore()` (а также `softDeleteMany()` / `restoreMany()`) записываются как операции `UPDATE` — это переходы состояния столбца `deleted_at`
- `hardDelete()` и `hardDeleteMany()` записываются как операции `DELETE`
- Старые значения извлекаются через исполнителя с областью видимости `includeDeleted`, поэтому записи остаются полными даже тогда, когда целевая строка уже мягко удалена (например, при `restore()` или `hardDelete()` скрытой строки)

## Валидация схемы (опционально) {#schema-validation-optional}

Плагин аудита предоставляет опциональные Zod-схемы для валидации конфигурации. Это удобно для CLI-инструментов, разбора файлов конфигурации и валидации во время выполнения.

:::info{title="Отдельный экспорт"}
Схемы экспортируются из `@kysera/audit/schema`, чтобы Zod оставался опциональной зависимостью. Основной экспорт `@kysera/audit` работает и без установленного Zod.
:::

### AuditOptionsSchema {#auditoptionsschema}

Zod-схема для валидации конфигурации `AuditOptions`.

```typescript standalone
import { AuditOptionsSchema } from '@kysera/audit/schema'

// Validate configuration
const result = AuditOptionsSchema.safeParse({
  auditTable: 'audit_logs',
  captureOldValues: true,
  captureNewValues: true,
  excludeTables: ['migrations', 'sessions']
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Поля схемы {#schema-fields}

```typescript
const AuditOptionsSchema = z.object({
  auditTable: z.string().optional(),
  primaryKeyColumn: z.string().optional(),
  captureOldValues: z.boolean().optional(),
  captureNewValues: z.boolean().optional(),
  skipSystemOperations: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getUserId: z.function().optional(),
  getTimestamp: z.function().optional(),
  metadata: z.function().optional()
})
```

### Вывод типов {#type-inference}

```typescript standalone
import { AuditOptionsSchema, type AuditOptionsSchemaType } from '@kysera/audit/schema'

// Type inferred from schema
type Options = AuditOptionsSchemaType

// Same as AuditOptions interface
const config: Options = {
  auditTable: 'change_history',
  captureOldValues: true
}
```

## Смотрите также {#see-also}

- [Руководство по плагину аудита](/ru/docs/plugins/audit)
- [@kysera/repository](/ru/docs/api/repository)
- [@kysera/soft-delete](/ru/docs/api/soft-delete)
