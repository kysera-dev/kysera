---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Справочник API плагина автоматических временных меток"
slug: "/ru/docs/api/timestamps"
locale: "ru"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Плагин автоматического управления временными метками для Kysera — автоматически управляет полями `created_at` и `updated_at` в ваших сущностях.

## Установка {#installation}

```bash
npm install @kysera/timestamps
```

## Обзор {#overview}

| Метрика               | Значение                                                                          |
| --------------------- | --------------------------------------------------------------------------------- |
| **Размер бандла**     | ~4 КБ (минифицированный)                                                          |
| **Зависимости**       | @kysera/core                                                                      |
| **Peer-зависимости**  | @kysera/executor, kysely >=0.29.0, @kysera/repository (опционально), zod (опционально) |

## Экспорты {#exports}

<!-- doc-snippet: skip -->
```typescript
// Main plugin
export { timestampsPlugin } from './index'

// Types
export type { TimestampsOptions, TimestampMethods, TimestampsRepository }

// Schema (optional, requires Zod)
export { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from './schema'
```

## timestampsPlugin {#timestampsplugin}

Создаёт экземпляр плагина временных меток.

<!-- doc-snippet: skip -->
```typescript
function timestampsPlugin(options?: TimestampsOptions): Plugin
```

### TimestampsOptions {#timestampsoptions}

```typescript
interface TimestampsOptions {
  /**
   * Name of the created_at column
   * @default 'created_at'
   */
  createdAtColumn?: string

  /**
   * Name of the updated_at column
   * @default 'updated_at'
   */
  updatedAtColumn?: string

  /**
   * Whether to set updated_at on insert operations
   * @default false
   */
  setUpdatedAtOnInsert?: boolean

  /**
   * List of tables to apply timestamps to (whitelist)
   * If not specified, all tables will have timestamps
   */
  tables?: string[]

  /**
   * List of tables to exclude from timestamps (blacklist)
   */
  excludeTables?: string[]

  /**
   * Custom timestamp generator function.
   * When not provided, the plugin derives the value from dateFormat:
   * a dialect-formatted string by default ('iso'), a number for 'unix',
   * or a Date object for 'date'.
   */
  getTimestamp?: () => Date | string | number

  /**
   * Date format for timestamps
   * - 'iso': dialect-appropriate string (default) — ISO 8601 for
   *   PostgreSQL/SQLite, 'YYYY-MM-DD HH:MM:SS.mmm' for MySQL/MSSQL
   *   (their DATETIME columns reject the 'T' separator and 'Z' suffix)
   * - 'unix': Unix timestamp in seconds
   * - 'date': JavaScript Date object
   * @default 'iso'
   */
  dateFormat?: 'iso' | 'unix' | 'date'

  /**
   * Name of the primary key column
   * Used by touch(), updateMany(), and touchMany() methods
   * @default 'id'
   */
  primaryKeyColumn?: string

  /**
   * Logger for plugin operations
   */
  logger?: KyseraLogger
}
```

### Примеры конфигурации {#configuration-examples}

<!-- doc-snippet: skip -->
```typescript
import { timestampsPlugin } from '@kysera/timestamps'

// Default configuration (zero config)
const plugin = timestampsPlugin()

// Custom column names
const plugin = timestampsPlugin({
  createdAtColumn: 'created',
  updatedAtColumn: 'modified'
})

// Unix timestamps (seconds since epoch)
const plugin = timestampsPlugin({
  dateFormat: 'unix'
})

// Only specific tables
const plugin = timestampsPlugin({
  tables: ['users', 'posts', 'comments']
})

// Exclude specific tables
const plugin = timestampsPlugin({
  excludeTables: ['audit_logs', 'migrations']
})

// Custom timestamp source
const plugin = timestampsPlugin({
  getTimestamp: () => new Date().toISOString()
})

// Set updated_at on insert
const plugin = timestampsPlugin({
  setUpdatedAtOnInsert: true
})

// Custom primary key (affects touch(), updateMany(), touchMany(), createMany())
const plugin = timestampsPlugin({
  primaryKeyColumn: 'user_id'
})
```

## Методы репозитория {#repository-methods}

Когда репозиторий расширяется плагином временных меток, к нему добавляются следующие методы:

### Интерфейс TimestampMethods {#timestampmethods-interface}

```typescript
interface TimestampMethods<T> {
  // Date range queries
  findCreatedAfter(date: Date | string): Promise<T[]>
  findCreatedBefore(date: Date | string): Promise<T[]>
  findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
  findUpdatedAfter(date: Date | string): Promise<T[]>

  // Recent records
  findRecentlyCreated(limit?: number): Promise<T[]>
  findRecentlyUpdated(limit?: number): Promise<T[]>

  // Batch operations
  createMany(inputs: unknown[]): Promise<T[]>
  updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
  touchMany(ids: (number | string)[]): Promise<void>

  // Utilities
  touch(id: number): Promise<void>
  createWithoutTimestamps(input: unknown): Promise<T>
  updateWithoutTimestamp(id: number, input: unknown): Promise<T>
  getTimestampColumns(): { createdAt: string; updatedAt: string }
}
```

### Запросы по диапазону дат {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Найти записи, созданные после указанной даты.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Параметры:**

- `date` — объект Date или строка в формате ISO

**Пример:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Найти записи, созданные до указанной даты.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Пример:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Найти записи, созданные в указанном диапазоне дат.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Пример:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Найти записи, обновлённые после указанной даты.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Пример:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Недавние записи {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Получить последние созданные записи.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Параметры:**

- `limit` — максимальное количество записей (по умолчанию: 10)

**Пример:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Получить последние обновлённые записи.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Пример:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Пакетные операции {#batch-operations}

:::info{title="bulkCreate и bulkUpdate также оборачиваются"}
Если базовый репозиторий предоставляет методы `bulkCreate()` и `bulkUpdate()`, плагин переопределяет и их — пакетные записи получают те же временные метки, что и операции с одной строкой, без каких-либо дополнительных вызовов.
:::

#### createMany {#createmany}

Создать несколько записей с автоматическими временными метками.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Пример:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Обновить несколько записей с автоматическим заполнением `updated_at`. Для условия WHERE используется настроенный `primaryKeyColumn`.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Возвращает:** массив обновлённых записей.

**Пример:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Обновить только временные метки для нескольких записей. Для условия WHERE используется настроенный `primaryKeyColumn`.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Пример:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Утилиты {#utilities}

#### touch {#touch}

Обновить только временную метку `updated_at` для записи. Для условия WHERE используется настроенный `primaryKeyColumn`.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Параметры:**

- `id` — первичный ключ записи (числовой)

**Возвращает:** void (обновляет запись на месте)

**Пример:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Создать запись без автоматической установки временных меток.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Пример:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Обновить запись без изменения `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Пример:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Получить настроенные имена столбцов.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Пример:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Автоматическая установка временных меток {#automatic-timestamp-setting}

### При создании {#on-create}

Плагин автоматически устанавливает `created_at` при вставке записей:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### При обновлении {#on-update}

Плагин автоматически устанавливает `updated_at` при обновлении записей:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Как это работает {#how-it-works}

У плагина **нет перехватчика запросов** — он полностью работает через хук `extendRepository()`. При создании репозитория плагин переопределяет его методы записи так, чтобы временные метки добавлялись во входные данные до выполнения исходного метода:

- `create()`, `createMany()` и `bulkCreate()` устанавливают `created_at` (а также `updated_at`, если `setUpdatedAtOnInsert` равно true)
- `update()`, `updateMany()` и `bulkUpdate()` устанавливают `updated_at`

<!-- doc-snippet: skip -->
```typescript
// Plugin implementation (simplified)
extendRepository(repo) {
  const originalCreate = repo.create.bind(repo)
  const originalUpdate = repo.update.bind(repo)

  return {
    ...repo,
    async create(input) {
      const timestamp = getTimestamp(options, dialect)
      // Explicitly provided values win over the generated timestamp
      return await originalCreate({ ...input, [createdAtColumn]: input[createdAtColumn] ?? timestamp })
    },
    async update(id, input) {
      const timestamp = getTimestamp(options, dialect)
      return await originalUpdate(id, { ...input, [updatedAtColumn]: input[updatedAtColumn] ?? timestamp })
    }
    // bulkCreate/bulkUpdate are wrapped the same way
  }
}
```

Поскольку плагин оборачивает методы репозитория, а не перехватывает запросы, записи, выполненные напрямую через исполнитель или DAL (`executor.insertInto(...)`, сырые запросы Kysely), **не** получают временных меток — это происходит только в методах репозитория.

## Использование с контейнером плагинов {#usage-with-plugin-container}

```typescript standalone
import type { Kysely } from 'kysely'
import { createORM, createSimpleRepository } from '@kysera/repository'
import { timestampsPlugin } from '@kysera/timestamps'
import { z } from 'zod'

interface Database {
  posts: { id: number; title: string; content: string; created_at: Date; updated_at: Date | null }
}

const input = z.object({ title: z.string().min(1), content: z.string() })

async function publish(db: Kysely<Database>, data: unknown) {
  const orm = await createORM(db, [timestampsPlugin()])
  const posts = orm.createRepository(exec => createSimpleRepository(exec, 'posts', row => row))
  // Parse client fields before the plugin adds its own timestamp columns.
  const post = await posts.create(input.parse(data))
  const updated = await posts.update(post.id, { title: 'Updated title' })
  return { createdAt: post.created_at, updatedAt: updated.updated_at }
}
```

## Схема базы данных {#database-schema}

```sql
-- PostgreSQL
ALTER TABLE posts ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TIMESTAMP;
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);

-- MySQL
ALTER TABLE posts ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at DATETIME;

-- SQLite
ALTER TABLE posts ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE posts ADD COLUMN updated_at TEXT;
```

## Типы TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Тип схемы базы данных {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Производительность {#performance}

Плагин временных меток вносит минимальные накладные расходы:

| Операция            | Накладные расходы                                                             |
| ------------------- | ----------------------------------------------------------------------------- |
| create              | +0.1 мс                                                                       |
| update              | +0.1 мс                                                                       |
| findRecentlyCreated | +0.2 мс                                                                       |
| createMany          | Один пакетный INSERT в PostgreSQL/SQLite; построчный откат в MySQL/MSSQL      |

`createMany()` выполняет один пакетный запрос `INSERT ... RETURNING` в PostgreSQL и SQLite. MySQL и MSSQL не поддерживают `RETURNING`, поэтому используется построчная вставка с последующим получением каждой записи по первичному ключу — два запроса на запись, из-за чего стоимость растёт линейно с количеством записей.

## Поддержка столбца первичного ключа {#primary-key-column-support}

Опция `primaryKeyColumn` используется всеми методами, работающими по ID:

| Метод             | Учитывает `primaryKeyColumn`? |
| ----------------- | ----------------------------- |
| `create()`        | Н/П                           |
| `update()`        | Н/П                           |
| `touch(id)`       | ✅ Да                         |
| `updateMany(ids)` | ✅ Да                         |
| `touchMany(ids)`  | ✅ Да                         |
| `createMany()`    | ✅ Да (для отката в MySQL)    |

## Рекомендации {#best-practices}

### 1. Индексируйте столбцы временных меток {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Используйте для отслеживания активности {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Комбинируйте с другими плагинами {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Исключайте системные таблицы {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Валидация схемы (опционально) {#schema-validation-optional}

Плагин временных меток предоставляет опциональные Zod-схемы для валидации конфигурации. Это полезно для CLI-инструментов, парсинга конфигурационных файлов и валидации во время выполнения.

:::info{title="Отдельный экспорт"}
Схемы экспортируются из `@kysera/timestamps/schema`, чтобы Zod оставался опциональной зависимостью. Основной экспорт `@kysera/timestamps` работает без установленного Zod.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Zod-схема для валидации конфигурации `TimestampsOptions`.

```typescript standalone
import { TimestampsOptionsSchema } from '@kysera/timestamps/schema'

// Validate configuration
const result = TimestampsOptionsSchema.safeParse({
  createdAtColumn: 'created_at',
  updatedAtColumn: 'updated_at',
  setUpdatedAtOnInsert: true,
  dateFormat: 'iso'
})

if (result.success) {
  console.log('Valid config:', result.data)
} else {
  console.error('Invalid config:', result.error.issues)
}
```

### Поля схемы {#schema-fields}

```typescript
const TimestampsOptionsSchema = z.object({
  createdAtColumn: z.string().optional(),
  updatedAtColumn: z.string().optional(),
  setUpdatedAtOnInsert: z.boolean().optional(),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  getTimestamp: z.function().optional(),
  dateFormat: z.enum(['iso', 'unix', 'date']).optional(),
  primaryKeyColumn: z.string().optional()
})
```

### Вывод типов {#type-inference}

```typescript standalone
import { TimestampsOptionsSchema, type TimestampsOptionsSchemaType } from '@kysera/timestamps/schema'

// Type inferred from schema
type Options = TimestampsOptionsSchemaType

// Same as TimestampsOptions interface
const config: Options = {
  createdAtColumn: 'created',
  updatedAtColumn: 'modified',
  dateFormat: 'iso'
}
```

## См. также {#see-also}

- [Руководство по плагину временных меток](/ru/docs/plugins/timestamps)
- [@kysera/repository](/ru/docs/api/repository)
- [@kysera/soft-delete](/ru/docs/api/soft-delete)
