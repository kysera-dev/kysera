---
title: "Аудит (Audit)"
description: "Плагин журналирования аудита для Kysera"
slug: "/ru/docs/plugins/audit"
locale: "ru"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Плагин Audit {#audit-plugin}

Автоматически отслеживайте изменения в базе данных с помощью комплексного аудита (audit logging). Это **плагин уровня репозитория**: он работает за счёт оборачивания мутирующих методов репозитория через `extendRepository()` и не использует перехватчик запросов — аудируются только мутации, выполненные через репозитории.

## Установка {#installation}

```bash
npm install @kysera/audit
```

## Базовое использование {#basic-usage}

### С паттерном Repository {#with-repository-pattern}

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

### Прямые записи через executor НЕ аудируются {#direct-executor-writes-are-not-audited}

У плагина нет хука `interceptQuery` — аудит выполняется только в обёртках методов репозитория. Запись, выполненная напрямую через executor (или через мутацию в DAL), выполнится как обычно, но **не создаст запись в журнале аудита**. Это происходит без ошибок: ничего не падает, строка просто никогда не появляется в журнале аудита.

```typescript
import { createExecutor } from '@kysera/executor'
import { auditPlugin } from '@kysera/audit'

const executor = await createExecutor(db, [
  auditPlugin({
    getUserId: () => currentUser?.id || null
  })
])

// Executes fine — but NO audit entry is written (silent audit-trail loss)
const user = await executor
  .insertInto('users')
  .values({ email: 'john@example.com', name: 'John' })
  .returningAll()
  .executeTakeFirst()
```

:::warning
Если важен полный журнал аудита, направляйте **каждую мутацию** через репозиторий, а прямое использование executor/DAL оставьте для операций чтения.
:::

## Конфигурация {#configuration}

```typescript
interface AuditOptions {
  auditTable?: string // Default: 'audit_logs'
  primaryKeyColumn?: string // Default: 'id'
  captureOldValues?: boolean // Default: true
  captureNewValues?: boolean // Default: true
  skipSystemOperations?: boolean // Default: false
  tables?: string[] // Whitelist tables
  excludeTables?: string[] // Blacklist tables
  getUserId?: () => string | null
  getTimestamp?: () => Date | string
  metadata?: () => Record<string, unknown> // Custom metadata
  logger?: KyseraLogger
}
```

### Примеры конфигурации {#configuration-examples}

```typescript standalone
import { auditPlugin } from '@kysera/audit'

interface RequestInfo { userId: string; requestId: string; ip: string; userAgent: string }

function auditOptions(current: () => RequestInfo | undefined) {
  const getUserId = () => current()?.userId ?? null
  return {
    basic: auditPlugin({ getUserId }),
    detailed: auditPlugin({
      getUserId,
      captureOldValues: true,
      captureNewValues: true,
      metadata: () => ({
        ip: current()?.ip,
        userAgent: current()?.userAgent,
        requestId: current()?.requestId
      }),
      excludeTables: ['sessions', 'audit_logs']
    }),
    uuid: auditPlugin({ primaryKeyColumn: 'uuid', getUserId })
  }
}
```

## Структура журнала аудита {#audit-log-structure}

```typescript
interface AuditLogEntry {
  id: number
  table_name: string
  entity_id: string
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
  old_values: string | null // JSON
  new_values: string | null // JSON
  changed_by: string | null
  changed_at: string
  metadata: string | null // JSON
}
```

## Добавляемые методы {#added-methods}

| Метод                                 | Описание                                                | Возвращает               |
| ------------------------------------- | ------------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Получить историю изменений для сущности                 | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Псевдоним для getAuditHistory                           | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Получить конкретную запись аудита (без разбора)         | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Запросить записи аудита по таблице с фильтрами          | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Изменения, внесённые пользователем в таблицу этого репозитория | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Восстановить сущность к предыдущему состоянию           | `T`                      |

:::info{title="Разобранные и необработанные записи"}
Методы истории возвращают `ParsedAuditLogEntry[]`. Они принимают как JSON-текст, так и объекты, декодированные драйвером базы данных. `restoreFromAudit()` восстанавливает тегированные даты и большие целые числа (big integers) в обоих форматах. `getAuditLog()` возвращает сырую строку — со строками для текстовых столбцов по умолчанию или со значениями драйвера для нативных JSON-столбцов.
:::

## Запрос записей аудита {#querying-audit-logs}

<!-- doc-snippet: skip -->
```typescript
// Get history for specific entity
const history = await userRepo.getAuditHistory(userId)

// With pagination
const history = await userRepo.getAuditHistory(userId, {
  limit: 10,
  offset: 0
})

// Get specific audit entry
const entry = await userRepo.getAuditLog(auditLogId)

// Values are already parsed from JSON -- no JSON.parse needed
console.log(history[0].old_values) // Record<string, unknown> | null
console.log(history[0].new_values) // Record<string, unknown> | null
```

### Запросы по всей таблице {#table-wide-queries}

```typescript
// Query audit logs across the entire table with filters
const logs = await userRepo.getTableAuditLogs({
  operation: 'UPDATE',
  startDate: new Date('2025-01-01'),
  endDate: new Date('2025-01-31'),
  limit: 100
})

// Filter by specific operations
const deletions = await userRepo.getTableAuditLogs({
  operation: 'DELETE',
  limit: 50
})
```

### Отслеживание активности пользователей {#user-activity-tracking}

```typescript
// Get changes made by a specific user to THIS repository's table
// (scoped with WHERE table_name = 'users' — query each repo for cross-table activity)
const userActivity = await userRepo.getUserChanges('admin-123', {
  limit: 100,
  offset: 0
})

// Track what a user modified
for (const change of userActivity) {
  console.log(`${change.operation} on ${change.entity_id} at ${change.changed_at}`)
}
```

### Типы фильтров {#filter-types}

```typescript
interface AuditFilters extends AuditPaginationOptions {
  /** Filter by operation type */
  operation?: 'INSERT' | 'UPDATE' | 'DELETE'
  /** Filter by user ID (changed_by field) */
  userId?: string
  /** Filter by start date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  startDate?: Date | string | number
  /** Filter by end date (inclusive) - accepts Date, ISO string, or unix timestamp (ms) */
  endDate?: Date | string | number
}

interface AuditPaginationOptions {
  /** Maximum number of records to return */
  limit?: number
  /** Number of records to skip */
  offset?: number
}
```

## Восстановление из журнала аудита {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Поведение зависит от операции, записанной в записи аудита:

| Операция в записи | Поведение при восстановлении                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `UPDATE`          | Откатывает сущность к `old_values` через аудируемое обновление. Работает даже если строка была мягко удалена после аудируемого изменения — обновление повторно отправляется через executor с областью `includeDeleted`. |
| `DELETE`          | Повторно создаёт сущность из `old_values` через аудируемое создание.                         |
| `INSERT`          | Выбрасывает `AuditRestoreError` — сущность уже существует; предыдущего состояния для отката нет. |

Восстановление проходит через аудируемый путь создания/обновления, поэтому оно создаёт новую запись аудита и выполняется атомарно, как и любая другая мутация.

## Схема базы данных {#database-schema}

Во время `onInit` плагин проверяет таблицу `auditTable` (по умолчанию `audit_logs`). Существующие таблицы остаются без изменений. Если таблица отсутствует, плагин создаёт автогенерируемый целочисленный первичный ключ (`GENERATED BY DEFAULT AS IDENTITY` в PostgreSQL, `AUTO_INCREMENT` в MySQL) и столбцы типа `TEXT` для полей аудита. Вторичные индексы не создаются.

В MySQL инициализируйте плагин на базе данных **до открытия транзакции** либо создайте таблицу в миграции. DDL-операции в MySQL неявно фиксируют ожидающие записи. Инициализация внутри транзакции отказывается создавать отсутствующую таблицу и принимает только уже существующую.

Создавать таблицу вручную необязательно — делайте это, если нужны нативные типы БД (например, `JSONB` в PostgreSQL) или если схемой должна управлять ваша система миграций:

```sql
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

### Атомарность вне явных транзакций {#atomicity-outside-explicit-transactions}

Когда мутация выполняется на **корневом executor** (без открытой транзакции), плагин повторно отправляет её внутри неявной транзакции с повторным применением всей цепочки плагинов, чтобы мутация и её запись аудита фиксировались или откатывались **вместе**.

- **Внутри явной транзакции**: вызывающий код уже управляет атомарностью — мутация и запись аудита записываются в одной и той же транзакции.
- **Неявная транзакция недоступна** (например, репозиторий нельзя перестроить на транзакции): плагин откатывается к последовательному логированию по принципу best-effort — сначала мутация, затем запись аудита.

## Оптимизация массовых операций {#bulk-operation-optimization}

:::tip{title="Оптимизации производительности (v0.7.3)"}
Плагин аудита включает существенные оптимизации производительности для пакетных операций, достигая ускорения **~100x** на больших пакетах по сравнению с наивными реализациями.
:::

Плагин аудита оптимизирует массовые операции, используя пакетный INSERT для всех записей аудита:

```typescript
// Instead of N queries for old values, uses single IN query
await userRepo.bulkUpdate([
  { id: 1, data: { status: 'active' } },
  { id: 2, data: { status: 'active' } },
  { id: 3, data: { status: 'active' } }
])
// 1 query to fetch old values
// 1 query to update
// 1 query to insert audit logs (batch INSERT)
```

### Сравнение производительности {#performance-comparison}

| Подход | 100 записей | Количество запросов |
| ------ | ----------- | ------------------- |
| **Старый (N+1)** | 100 запросов INSERT | ~102 запроса |
| **Новый (пакетный)** | 1 пакетный INSERT | ~3 запроса |
| **Улучшение** | **~100x быстрее** | **на ~97% меньше запросов** |

### Оптимизированные методы {#optimized-methods}

Плагин аудита оборачивает массовые методы базового репозитория пакетным логированием аудита:

- `bulkCreate(inputs)` — один пакетный INSERT для записей аудита
- `bulkUpdate(updates)` — пакетная выборка старых значений, пакетный INSERT записей аудита
- `bulkDelete(ids)` — пакетная проверка перед удалением (также сохраняет старые значения), пакетный INSERT записей аудита

:::warning{title="createMany / updateMany НЕ аудируются"}
`createMany()` и `updateMany()` добавляются **плагином timestamps** и выполняют запись напрямую через executor — они никогда не проходят через обёртки аудита, поэтому не создают записей аудита. Для аудируемой массовой записи используйте `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Общая выборка строки с другими плагинами (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

Выборка старых значений для `update()`, `delete()` и `bulkUpdate()` выполняется
через **кэш строк на уровне операции** в `@kysera/core` и читает строку
через сырую БД (в обход перехвата плагинами). При совместном использовании с `@kysera/rls`
одна защищённая мутация теперь выполняет один общий предварительный SELECT — сбор
старых значений для аудита и проверка value-policy в RLS переиспользуют одну и ту же строку —
вместо отдельного SELECT на каждый плагин. Кэш ограничен ровно одним вызовом
репозитория и никогда не переиспользуется между вызовами.

Поскольку записи аудита создаются только тогда, когда мутация действительно прошла успешно
(успешно изменённая строка удовлетворяла всем сужениям на уровне SQL — фильтрам RLS,
предикату soft-delete — на момент мутации), переключение выборки на сырую БД
не меняет состав создаваемых записей. В окнах состояния гонки check-then-act
захваченные значения `old_values` теперь отражают истинное состояние строки до изменения,
а не `null` при срабатывании фильтра.

### Покрытие операций мягкого удаления (Soft-Delete) {#soft-delete-operation-coverage}

Когда плагин soft-delete расширяет тот же репозиторий (он выполняется первым — у него выше приоритет), плагин аудита оборачивает и его методы:

| Метод                                    | Аудируется как |
| ---------------------------------------- | -------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`       |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`       |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`       |

Старые значения для этих записей извлекаются через executor с областью `includeDeleted`, поэтому строки, скрытые фильтром мягкого удаления (цель `restore` или `hardDelete`), всё равно можно прочитать для записи аудита — все остальные плагины (RLS, ...) остаются активными. Для `softDelete(id)` и `restore(id)` эта выборка также проходит через кэш строк на уровне операции: собственная проверка существования в `restore()` из soft-delete имеет идентичную видимость и переиспользует её (один общий SELECT вместо двух).

## Плагины для конкретных баз данных {#database-specific-plugins}

Для оптимальной совместимости используйте плагин аудита для конкретной базы данных:

:::info{title="Автоопределение диалекта"}
Начиная с v0.8.7, `auditPlugin()` автоматически определяет диалект базы данных через `detectDialect()` из `@kysera/core` и форматирует временные метки соответствующим образом для каждой БД. Варианты для конкретных диалектов объявлены устаревшими (deprecated).
:::

| База данных | Плагин                       | Примечания                                                     |
| ----------- | ---------------------------- | -------------------------------------------------------------- |
| Все         | `auditPlugin()`              | Автоматически определяет диалект, корректно форматирует метки времени |
| PostgreSQL  | ~~`auditPluginPostgreSQL()`~~ | **Устарел** — используйте `auditPlugin()`                      |
| MySQL       | ~~`auditPluginMySQL()`~~      | **Устарел** — используйте `auditPlugin()`                      |
| SQLite      | ~~`auditPluginSQLite()`~~     | **Устарел** — используйте `auditPlugin()`                      |

### Рекомендуемое использование (все базы данных) {#recommended-usage-all-databases}

```typescript
import { auditPlugin } from '@kysera/audit'

// Works with PostgreSQL, MySQL, SQLite — dialect auto-detected
const plugins = [
  auditPlugin({
    getUserId: () => getCurrentUserId()
  })
]

const executor = await createExecutor(db, plugins)
```

### Устаревшие варианты для конкретных баз данных {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Все плагины для конкретных баз данных в настоящее время используют одну и ту же базовую реализацию с форматированием временных меток под соответствующую БД. Универсальный `auditPlugin()` также работает во всех базах данных. Варианты для конкретных БД оставлены для будущих оптимизаций и явной ясности типов.
:::

## Лучшие практики {#best-practices}

### 1. Исключайте таблицу аудита из аудита {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Включайте контекст запроса {#2-include-request-context}

```typescript
auditPlugin({
  getUserId: () => currentUser?.id,
  metadata: () => ({
    ip: request.ip,
    sessionId: session.id,
    userAgent: request.headers['user-agent']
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

## Смотрите также {#see-also}

- [Справочник API @kysera/audit](/ru/docs/api/audit)
- [Руководство по плагину Timestamps](/ru/docs/plugins/timestamps)
