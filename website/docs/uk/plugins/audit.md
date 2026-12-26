---
title: "Аудит"
description: "Плагін журналювання аудиту для Kysera"
slug: "/uk/docs/plugins/audit"
locale: "uk"
canonicalId: "plugins/audit"
canonicalSha256: "192589a6af57ad6b"
---

# Плагін аудиту {#audit-plugin}

Автоматично відстежуйте зміни в базі даних за допомогою комплексного журналювання аудиту. Це **плагін рівня репозиторію**: він працює шляхом обгортання методів мутації репозиторію через `extendRepository()` і не має перехоплювача запитів — аудиту підлягають лише мутації, виконані через репозиторії.

## Встановлення {#installation}

```bash
npm install @kysera/audit
```

## Базове використання {#basic-usage}

### Із патерном Repository {#with-repository-pattern}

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

### Прямі записи через виконавець (executor) НЕ підлягають аудиту {#direct-executor-writes-are-not-audited}

Плагін не має хука `interceptQuery` — аудит відбувається лише в обгортках методів репозиторію. Запис, виконаний безпосередньо через виконавець (або з мутації DAL), виконується нормально, але **не створює запису в журналі аудиту**. Це відбувається тихо: нічого не ламається, просто рядок ніколи не з'являється в журналі аудиту.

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
Якщо важливий повний журнал аудиту, спрямовуйте **кожну мутацію** через репозиторій, а пряме використання виконавця/DAL залишайте лише для читання.
:::

## Конфігурація {#configuration}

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

### Приклади конфігурації {#configuration-examples}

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

## Структура журналу аудиту {#audit-log-structure}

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

## Додані методи {#added-methods}

| Метод                                 | Опис                                                  | Повертає                 |
| ------------------------------------- | ----------------------------------------------------- | ------------------------ |
| `getAuditHistory(entityId, options?)` | Отримати історію змін сутності                        | `ParsedAuditLogEntry[]`  |
| `getAuditLogs(entityId, options?)`    | Псевдонім для getAuditHistory                         | `ParsedAuditLogEntry[]`  |
| `getAuditLog(auditId)`                | Отримати конкретний запис журналу аудиту (сирий)      | `AuditLogEntry \| null`  |
| `getTableAuditLogs(filters?)`         | Запит записів аудиту по всій таблиці з фільтрами      | `ParsedAuditLogEntry[]`  |
| `getUserChanges(userId, options?)`    | Зміни, внесені користувачем у таблицю цього репозиторію | `ParsedAuditLogEntry[]`  |
| `restoreFromAudit(auditId)`           | Відновити сутність до попереднього стану              | `T`                      |

:::info{title="Оброблені та сирі записи"}
Методи історії повертають `ParsedAuditLogEntry[]`. Вони приймають як текст JSON, так і об'єкти, декодовані драйвером бази даних. `restoreFromAudit()` відновлює теговані дати та великі цілі числа в обох форматах. `getAuditLog()` повертає сирий рядок — із рядками для стандартних текстових стовпців або специфічними для драйвера значеннями для нативних стовпців JSON.
:::

## Запити до журналу аудиту {#querying-audit-logs}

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

### Запити по всій таблиці {#table-wide-queries}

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

### Відстеження активності користувача {#user-activity-tracking}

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

### Типи фільтрів {#filter-types}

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

## Відновлення з аудиту {#restoring-from-audit}

```typescript
// Restore entity to a previous state
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

Поведінка залежить від операції, зафіксованої в записі аудиту:

| Операція в записі | Поведінка відновлення                                                  |
| ----------------- | ---------------------------------------------------------------------- |
| `UPDATE`          | Повертає сутність до `old_values` через аудійоване оновлення. Працює навіть якщо рядок було м'яко видалено після аудійованої зміни — оновлення повторно відправляється через виконавець із областю `includeDeleted`. |
| `DELETE`          | Повторно створює сутність із `old_values` через аудійоване створення.  |
| `INSERT`          | Викидає `AuditRestoreError` — сутність уже існує; немає попереднього стану для відкату. |

Відновлення проходить через аудійований шлях створення/оновлення, тому воно створює новий запис аудиту і є атомарним, як і будь-яка інша мутація.

## Схема бази даних {#database-schema}

Під час `onInit` плагін перевіряє `auditTable` (за замовчуванням `audit_logs`). Наявні таблиці він залишає без змін. Якщо таблиця відсутня, він створює генерований цілочисельний первинний ключ (`GENERATED BY DEFAULT AS IDENTITY` у PostgreSQL, `AUTO_INCREMENT` у MySQL) і стовпці `TEXT` для полів аудиту. Вторинних індексів він не створює.

У MySQL ініціалізуйте плагін на базі даних **до відкриття транзакції** або створіть таблицю в міграції. DDL у MySQL неявно фіксує (commit) незавершені записи. Ініціалізація всередині транзакції відмовляється створювати відсутню таблицю і приймає наявну.

Створення таблиці вручну є необов'язковим — робіть це, коли потрібні нативні для бази даних типи (наприклад, `JSONB` у PostgreSQL) або коли схемою має керувати ваша система міграцій:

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

## Підтримка транзакцій {#transaction-support}

Журнали аудиту враховують транзакції:

<!-- doc-snippet: skip -->
```typescript
await db.transaction().execute(async (trx) => {
  const repos = createRepos(trx)

  await repos.users.update(userId, { status: 'active' })
  await repos.orders.create({ user_id: userId, ... })

  // If transaction fails, audit logs are also rolled back
})
```

### Атомарність поза явними транзакціями {#atomicity-outside-explicit-transactions}

Коли мутація виконується на **кореневому виконавці** (без відкритої транзакції), плагін повторно відправляє її всередині неявної транзакції з повторним застосуванням повного ланцюжка плагінів, тому мутація та її запис аудиту фіксуються або відкочуються **разом**.

- **Усередині явної транзакції**: викликач уже контролює атомарність — мутація та запис аудиту записуються в тій самій транзакції.
- **Неявна транзакція недоступна** (наприклад, репозиторій неможливо перебудувати на транзакції): плагін переходить на послідовне журналювання за принципом best-effort — спочатку мутація, потім запис аудиту.

## Оптимізація масових операцій {#bulk-operation-optimization}

:::tip{title="Оптимізації продуктивності (v0.7.3)"}
Плагін аудиту містить значні оптимізації продуктивності для пакетних операцій, забезпечуючи **приблизно в 100 разів швидше** виконання для великих пакетів порівняно з наївними реалізаціями.
:::

Плагін аудиту оптимізує масові операції за допомогою пакетного `INSERT` для всіх записів аудиту:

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

### Порівняння продуктивності {#performance-comparison}

| Підхід        | 100 записів     | Кількість запитів   |
| ------------- | --------------- | ------------------- |
| **Старий (N+1)** | 100 запитів INSERT | ~102 запити      |
| **Новий (пакетний)** | 1 пакетний INSERT | ~3 запити        |
| **Покращення** | **~100x швидше** | **~97% менше запитів** |

### Оптимізовані методи {#optimized-methods}

Плагін аудиту обгортає масові методи базового репозиторію пакетним журналюванням аудиту:

- `bulkCreate(inputs)` — один пакетний INSERT для записів аудиту
- `bulkUpdate(updates)` — пакетне отримання старих значень, пакетний INSERT аудиту
- `bulkDelete(ids)` — пакетна перевірка перед видаленням (також захоплює старі значення), пакетний INSERT аудиту

:::warning{title="createMany / updateMany НЕ підлягають аудиту"}
`createMany()` та `updateMany()` додаються **плагіном timestamps** і записують безпосередньо через виконавець — вони ніколи не проходять через обгортки аудиту, тому не створюють записів аудиту. Для масових записів з аудитом використовуйте `bulkCreate()` / `bulkUpdate()` / `bulkDelete()`.
:::

### Спільне отримання рядка з іншими плагінами (v0.10+) {#shared-row-fetch-with-other-plugins-v010}

Отримання старих значень для `update()`, `delete()` та `bulkUpdate()` проходить
через **кеш рядка на одну операцію** в `@kysera/core` і читає рядок
через сирий db (перехоплення плагінами оминається). У поєднанні з `@kysera/rls`
одна захищена мутація тепер виконує лише один спільний попередній SELECT —
захоплення старих значень для аудиту та перевірка політик значень у RLS
повторно використовують той самий рядок — замість одного SELECT на кожен плагін.
Кеш обмежений рівно одним викликом репозиторію і ніколи не використовується повторно між викликами.

Оскільки записи аудиту створюються лише тоді, коли мутація справді завершилася успіхом
(рядок, що пройшов успішно, відповідав усім звуженням на рівні SQL — фільтрам RLS,
предикату м'якого видалення — на момент мутації), перемикання отримання на сирий db
не змінює того, які записи створюються. У вікнах стану гонитви check-then-act
захоплені `old_values` тепер є справжнім попереднім образом рядка, а не
`null` через фільтрацію.

### Покриття операцій м'якого видалення {#soft-delete-operation-coverage}

Коли плагін м'якого видалення розширює той самий репозиторій (він виконується першим — вищий пріоритет), плагін аудиту також обгортає його методи:

| Метод                                    | Фіксується в аудиті як |
| ---------------------------------------- | ---------------------- |
| `softDelete(id)` / `softDeleteMany(ids)` | `UPDATE`               |
| `restore(id)` / `restoreMany(ids)`       | `UPDATE`               |
| `hardDelete(id)` / `hardDeleteMany(ids)` | `DELETE`               |

Старі значення для цих записів захоплюються через виконавець із областю `includeDeleted`, тож рядки, приховані фільтром м'якого видалення (ціль відновлення або остаточного видалення), все одно можна прочитати для запису аудиту — усі інші плагіни (RLS тощо) залишаються активними. Для `softDelete(id)` та `restore(id)` це отримання також проходить через кеш рядка на одну операцію: власна перевірка існування в `restore()` плагіна м'якого видалення має ідентичну видимість і повторно використовує його (один спільний SELECT замість двох).

## Плагіни для конкретних баз даних {#database-specific-plugins}

Для оптимальної сумісності використовуйте плагін аудиту, відповідний до бази даних:

:::info{title="Автоматичне визначення діалекту"}
Починаючи з v0.8.7, `auditPlugin()` автоматично визначає діалект бази даних через `detectDialect()` з `@kysera/core` і форматує позначки часу належним чином для кожної бази даних. Варіанти для конкретних діалектів оголошено застарілими.
:::

| База даних | Плагін                         | Примітки                                         |
| ---------- | ------------------------------ | ------------------------------------------------ |
| Усі        | `auditPlugin()`                | Автовизначення діалекту, коректне форматування позначок часу |
| PostgreSQL | ~~`auditPluginPostgreSQL()`~~ | **Застарілий** — використовуйте `auditPlugin()`  |
| MySQL      | ~~`auditPluginMySQL()`~~      | **Застарілий** — використовуйте `auditPlugin()`  |
| SQLite     | ~~`auditPluginSQLite()`~~     | **Застарілий** — використовуйте `auditPlugin()`  |

### Рекомендоване використання (усі бази даних) {#recommended-usage-all-databases}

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

### Застарілі варіанти для конкретних баз даних {#deprecated-database-specific-variants}

```typescript
// @deprecated — use auditPlugin() instead
import { auditPluginPostgreSQL } from '@kysera/audit'
import { auditPluginMySQL } from '@kysera/audit'
import { auditPluginSQLite } from '@kysera/audit'
```

:::note
Усі плагіни для конкретних баз даних наразі використовують ту саму базову реалізацію з форматуванням позначок часу, відповідним до бази даних. Загальний `auditPlugin()` також працює з усіма базами даних. Варіанти для конкретних баз даних надаються для майбутніх оптимізацій та явної чіткості типів.
:::

## Найкращі практики {#best-practices}

### 1. Виключайте таблицю аудиту з самого аудиту {#1-exclude-audit-table-from-auditing}

```typescript
auditPlugin({
  excludeTables: ['audit_logs'] // Prevent infinite loop
})
```

### 2. Додавайте контекст запиту {#2-include-request-context}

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

### 3. Партиціонуйте великі таблиці аудиту {#3-partition-large-audit-tables}

```sql
-- PostgreSQL partitioning by date
CREATE TABLE audit_logs (
  ...
) PARTITION BY RANGE (changed_at);

CREATE TABLE audit_logs_2024_q1 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-01-01') TO ('2024-04-01');
```

### 4. Архівуйте старі записи аудиту {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

## Дивіться також {#see-also}

- [Довідник API @kysera/audit](/uk/docs/api/audit)
- [Посібник з плагіна Timestamps](/uk/docs/plugins/timestamps)
