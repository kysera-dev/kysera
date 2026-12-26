---
symbols:
  - AuditOptionsSchemaType
  - AuditPaginationOptions
  - AuditTimestamp
  - auditPluginMySQL
  - auditPluginPostgreSQL
  - auditPluginSQLite
title: "@kysera/audit"
description: "Довідник API плагіна журналювання аудиту"
slug: "/uk/docs/api/audit"
locale: "uk"
canonicalId: "api/audit"
canonicalSha256: "205730dc47b5938b"
---

# @kysera/audit {#kysera-audit}

Плагін журналювання аудиту для Kysera — автоматично відстежуйте всі зміни в базі даних за допомогою комплексного аудиту.

## Встановлення {#installation}

```bash
npm install @kysera/audit
```

## Огляд {#overview}

| Метрика                | Значення                                                                             |
| --------------------- | --------------------------------------------------------------------------------- |
| **Розмір бандлу**       | ~8 КБ (мініфікований)                                                                   |
| **Залежності**      | @kysera/core                                                                       |
| **Peer-залежності** | @kysera/executor, kysely >=0.29.0, @kysera/repository (опціонально), zod (опціонально) |

## Експорти {#exports}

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

| Експорт | Призначення |
| --- | --- |
| `AuditTimestamp` | Мітка часу аудиту може бути типу Date або string |

## auditPlugin {#auditplugin}

Створює екземпляр плагіна журналювання аудиту.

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

### Приклади конфігурації {#configuration-examples}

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

## Методи репозиторію {#repository-methods}

Коли репозиторій розширюється плагіном аудиту, додаються такі методи:

### Інтерфейс AuditRepositoryExtensions {#auditrepositoryextensions-interface}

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

Отримати історію змін для конкретної сутності.

<!-- doc-snippet: skip -->
```typescript
async getAuditHistory(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Параметри:**

- `entityId` - Первинний ключ сутності
- `options.limit` - Максимальна кількість записів
- `options.offset` - Кількість записів, які потрібно пропустити

**Повертає:** Масив розпарсених записів журналу аудиту, починаючи з найновіших. Поля `old_values`, `new_values` та `metadata` приймають текст JSON або об'єкти, декодовані драйвером.

**Приклад:**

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

Псевдонім для `getAuditHistory`.

<!-- doc-snippet: skip -->
```typescript
async getAuditLogs(
  entityId: string | number,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

### getAuditLog {#getauditlog}

Отримати конкретний запис журналу аудиту.

<!-- doc-snippet: skip -->
```typescript
async getAuditLog(auditId: number): Promise<AuditLogEntry | null>
```

**Параметри:**

- `auditId` - ID запису журналу аудиту

**Повертає:** Запис журналу аудиту або null

**Приклад:**

```typescript
const entry = await userRepo.getAuditLog(auditLogId)
if (entry) {
  console.log(`Operation: ${entry.operation}`)
  console.log(`Changed by: ${entry.changed_by}`)
}
```

### getTableAuditLogs {#gettableauditlogs}

Отримати всі журнали аудиту для таблиці з опціональними фільтрами.

<!-- doc-snippet: skip -->
```typescript
async getTableAuditLogs(filters?: AuditFilters): Promise<ParsedAuditLogEntry[]>
```

**Параметри:**

- `filters` - Опціональні фільтри для запиту

**Повертає:** Масив розпарсених записів журналу аудиту, що відповідають фільтрам

**Приклад:**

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

Отримати всі зміни, зроблені конкретним користувачем у цій таблиці.

<!-- doc-snippet: skip -->
```typescript
async getUserChanges(
  userId: string,
  options?: AuditPaginationOptions
): Promise<ParsedAuditLogEntry[]>
```

**Параметри:**

- `userId` - ID користувача, чиї зміни потрібно отримати (string)
- `options.limit` - Максимальна кількість записів
- `options.offset` - Кількість записів, які потрібно пропустити

**Повертає:** Масив розпарсених записів журналу аудиту для користувача

**Приклад:**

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

Відновити сутність до попереднього стану із запису журналу аудиту.

<!-- doc-snippet: skip -->
```typescript
async restoreFromAudit(auditId: number): Promise<T>
```

**Параметри:**

- `auditId` - ID запису журналу аудиту, з якого виконується відновлення

**Повертає:** Відновлену сутність

**Поведінка залежно від типу операції:**

- Записи `UPDATE` — сутність оновлюється назад до `old_values` запису, скасовуючи зміну. Це працює навіть якщо рядок був м'яко видалений (soft-deleted) після аудійованого оновлення. Відновлення виконується через аудійований метод `update()`, тому для нього створюється новий запис аудиту.
- Записи `DELETE` — сутність створюється повторно з `old_values` через аудійований метод `create()`, що фіксує новий запис INSERT.
- Записи `INSERT` — не можуть бути відновлені (сутність уже існує); викидає `AuditRestoreError`.

**Викидає помилки:**

- `NotFoundError` — запис журналу аудиту з вказаним ID не існує
- `AuditMissingValuesError` — запис не містить `old_values` (або їх неможливо розпарсити)
- `AuditRestoreError` — записи INSERT, відсутній первинний ключ в `old_values` або репозиторій без необхідного методу `create`/`update`

Усі три класи помилок експортуються з `@kysera/core`.

**Приклад:**

```typescript
// Revert an UPDATE (or undo a DELETE) recorded in the audit log
const restoredUser = await userRepo.restoreFromAudit(auditLogId)
```

## AuditLogEntry {#auditlogentry}

Структура записів журналу аудиту.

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

`operation` типізовано як звичайний `string` (експортованого типу `AuditOperation` немає); плагін записує стандартні значення `'INSERT'`, `'UPDATE'` та `'DELETE'`.

## AuditFilters {#auditfilters}

Фільтри для запитів до журналів аудиту.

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

Методи запитів (`getAuditHistory`, `getAuditLogs`, `getTableAuditLogs`, `getUserChanges`) повертають `ParsedAuditLogEntry[]`, де `old_values`, `new_values` та `metadata` є об'єктами або `null`, незалежно від того, чи повернув драйвер текст JSON або декодовані об'єкти.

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

**Примітка** — `getAuditLog(auditId)` повертає необроблений (raw) рядок. Тип `AuditLogEntry` описує текстові стовпці за замовчуванням. Драйвери можуть повертати об'єкти для нативних JSON-стовпців. Використовуйте методи історії для отримання узгоджених розпарсених значень.

### Серіалізація BigInt та Date {#bigint-and-date-serialization}

`old_values` та `new_values` зберігаються у форматі JSON. Значення, які JSON не може представити нативно, записуються у тегованому вигляді та прозоро відновлюються методом `restoreFromAudit()`:

```json
{ "created_at": { "$kysera": "date", "value": "2026-01-15T10:30:00.000Z" } }
{ "big_number": { "$kysera": "bigint", "value": "9007199254740993" } }
```

Під час відновлення теговані дати повертаються як об'єкти `Date`, а теговані bigint — як значення `bigint`, замість деградації до рядків (Date) або викидання помилки під час серіалізації (BigInt).

## Автоматичне журналювання аудиту {#automatic-audit-logging}

Плагін автоматично журналює зміни для операцій INSERT, UPDATE та DELETE:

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

## Як це працює {#how-it-works}

Плагін **не має перехоплювача запитів** — він повністю працює через хук `extendRepository()`. Коли створюється репозиторій, плагін обгортає його методи мутації (`create`, `update`, `delete`, їхні масові варіанти та методи м'якого видалення, якщо вони присутні), щоб кожен виклик фіксував старі/нові значення і створював запис аудиту:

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

Оскільки плагін обгортає методи репозиторію, а не перехоплює запити, мутації, виконані безпосередньо через виконавець (executor) або DAL (`executor.updateTable(...)`, сирі запити Kysely), **не** аудитуються — аудитуються лише методи репозиторію.

## Використання з контейнером плагінів {#usage-with-plugin-container}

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

## Плагіни для конкретних БД (застарілі) {#database-specific-plugins-deprecated}

:::warning{title="Застаріло"}
Починаючи з версії v0.8.7, `auditPlugin()` автоматично визначає діалект і правильно форматує мітки часу. Використовуйте `auditPlugin()` для всіх баз даних. `auditPluginPostgreSQL`, `auditPluginMySQL` та `auditPluginSQLite` є тонкими псевдонімами, які просто викликають `auditPlugin()` — вони не містять власної специфічної для діалекту поведінки.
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

## Схема бази даних {#database-schema}

:::info{title="Автоматичне створення таблиці"}
Під час `onInit` плагін перевіряє `auditTable` (за замовчуванням `audit_logs`). Він залишає існуючі таблиці без змін. Якщо таблиця відсутня, він створює згенерований цілочисельний первинний ключ (`GENERATED BY DEFAULT AS IDENTITY` у PostgreSQL, `AUTO_INCREMENT` у MySQL) і стовпці типу `TEXT` для полів аудиту. Вторинні індекси не створюються.

У MySQL ініціалізуйте плагін у базі даних **до відкриття транзакції** або створіть таблицю в міграції. DDL у MySQL неявно фіксує (commit) очікуючі записи. Ініціалізація всередині транзакції відмовляється створювати відсутню таблицю і приймає існуючу.
:::

Використовуйте одну з цих опціональних схем міграції для нативних стовпців JSON або індексів. Оберіть інше значення `auditTable`, якщо ваш застосунок уже має іншу схему `audit_logs`.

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

### Атомарні записи аудиту (v0.9) {#atomic-audit-entries-v09}

Починаючи з версії v0.9, мутації на **кореневому виконавці (root executor)** (поза будь-якою транзакцією) повторно диспетчеризуються через неявну транзакцію, тому мутація та її запис аудиту фіксуються або відкочуються разом. Якщо репозиторій неможливо переприв'язати до транзакції (наприклад, кастомні форми репозиторіїв без `withTransaction`), плагін переходить до послідовного запису за принципом best-effort — спочатку фіксується мутація, а потім записується запис аудиту. Усередині явної транзакції обидва записи просто приєднуються до неї, і атомарність контролює той, хто викликає.

## Оптимізація масових операцій {#bulk-operation-optimization}

Плагін аудиту оптимізує масові операції:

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

## Типи TypeScript {#typescript-types}

### AuditRepositoryExtensions {#auditrepositoryextensions}

Пакет не експортує тип `AuditRepository` — натомість поєднайте інтерфейс `AuditRepositoryExtensions<T>` із типом вашого репозиторію:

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

## Найкращі практики {#best-practices}

### 1. Виключіть таблицю аудиту з журналювання {#1-exclude-audit-table-from-auditing}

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
    userAgent: request.headers['user-agent'],
    requestId: request.id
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

CREATE TABLE audit_logs_2024_q2 PARTITION OF audit_logs
  FOR VALUES FROM ('2024-04-01') TO ('2024-07-01');
```

### 4. Архівуйте старі журнали аудиту {#4-archive-old-audit-logs}

```sql
-- Move old logs to archive
INSERT INTO audit_logs_archive
SELECT * FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';

DELETE FROM audit_logs
WHERE changed_at < NOW() - INTERVAL '1 year';
```

### 5. Використовуйте індекси для частих запитів {#5-use-indexes-for-common-queries}

```sql
-- Essential indexes
CREATE INDEX idx_audit_logs_table_entity ON audit_logs(table_name, entity_id);
CREATE INDEX idx_audit_logs_changed_at ON audit_logs(changed_at DESC);

-- Optional indexes based on usage
CREATE INDEX idx_audit_logs_changed_by ON audit_logs(changed_by);
CREATE INDEX idx_audit_logs_operation ON audit_logs(operation);
```

## Питання продуктивності {#performance-considerations}

### Керування пам'яттю {#memory-management}

- Старі/нові значення фіксуються для кожної операції
- Використовуйте `captureOldValues: false`, якщо вони не потрібні
- Використовуйте `captureNewValues: false`, якщо вони не потрібні

### Оптимізація запитів {#query-optimization}

- Масові операції використовують поодинокі запити для старих значень
- Записи аудиту вставляються масово (bulk-inserted)
- Індекси на `(table_name, entity_id)` є критично важливими

### Зростання обсягу сховища {#storage-growth}

- Журнали аудиту зростають із кожною зміною
- Плануйте архівування або партиціонування
- Розгляньте політики TTL для старих записів

## Поєднання з іншими плагінами {#combining-with-other-plugins}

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

### Покриття м'якого видалення (Soft-Delete) {#soft-delete-coverage}

Коли плагін м'якого видалення встановлений разом з аудитом, його методи також аудитуються:

- `softDelete()` та `restore()` (а також `softDeleteMany()` / `restoreMany()`) записуються як записи `UPDATE` — це переходи стану стовпця `deleted_at`
- `hardDelete()` та `hardDeleteMany()` записуються як записи `DELETE`
- Старі значення отримуються через виконавець з областю видимості `includeDeleted`, тому записи є повними навіть тоді, коли цільовий рядок уже м'яко видалено (наприклад, `restore()` або `hardDelete()` невидимого рядка)

## Валідація схеми (опціонально) {#schema-validation-optional}

Плагін аудиту надає опціональні схеми Zod для валідації конфігурації. Це корисно для CLI-інструментів, парсингу файлів конфігурації та валідації під час виконання.

:::info{title="Окремий експорт"}
Схеми експортуються з `@kysera/audit/schema`, щоб залишити Zod опціональною залежністю. Основний експорт `@kysera/audit` працює без встановленого Zod.
:::

### AuditOptionsSchema {#auditoptionsschema}

Схема Zod для валідації конфігурації `AuditOptions`.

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

### Поля схеми {#schema-fields}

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

### Виведення типів {#type-inference}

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

## Дивіться також {#see-also}

- [Посібник із плагіна аудиту](/uk/docs/plugins/audit)
- [@kysera/repository](/uk/docs/api/repository)
- [@kysera/soft-delete](/uk/docs/api/soft-delete)
