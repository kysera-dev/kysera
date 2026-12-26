---
symbols:
  - TimestampsOptionsSchemaType
title: "@kysera/timestamps"
description: "Довідник API плагіна автоматичних часових міток"
slug: "/uk/docs/api/timestamps"
locale: "uk"
canonicalId: "api/timestamps"
canonicalSha256: "dacf22e7d66fe70f"
---

# @kysera/timestamps {#kysera-timestamps}

Плагін автоматичного керування часовими мітками для Kysera — автоматично керуйте часовими мітками `created_at` і `updated_at` на ваших сутностях.

## Встановлення {#installation}

```bash
npm install @kysera/timestamps
```

## Огляд {#overview}

| Метрика               | Значення                                                                                |
| --------------------- | --------------------------------------------------------------------------------------- |
| **Розмір бандла**     | ~4 KB (мініфіковано)                                                                    |
| **Залежності**        | @kysera/core                                                                            |
| **Peer-залежності**   | @kysera/executor, kysely >=0.29.0, @kysera/repository (необов’язково), zod (необов’язково) |

## Експорти {#exports}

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

Створює екземпляр плагіна часових міток.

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

### Приклади конфігурації {#configuration-examples}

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

## Методи репозиторію {#repository-methods}

Коли репозиторій розширено плагіном часових міток, додаються такі методи:

### Інтерфейс TimestampMethods {#timestampmethods-interface}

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

### Запити за діапазоном дат {#date-range-queries}

#### findCreatedAfter {#findcreatedafter}

Знайти записи, створені після певної дати.

<!-- doc-snippet: skip -->
```typescript
async findCreatedAfter(date: Date | string): Promise<T[]>
```

**Параметри:**

- `date` — об’єкт `Date` або рядок у форматі ISO

**Приклад:**

```typescript
const weekAgo = new Date()
weekAgo.setDate(weekAgo.getDate() - 7)
const recentPosts = await postRepo.findCreatedAfter(weekAgo)
```

#### findCreatedBefore {#findcreatedbefore}

Знайти записи, створені до певної дати.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBefore(date: Date | string): Promise<T[]>
```

**Приклад:**

```typescript
const oldPosts = await postRepo.findCreatedBefore('2024-01-01')
```

#### findCreatedBetween {#findcreatedbetween}

Знайти записи, створені в межах певного діапазону дат.

<!-- doc-snippet: skip -->
```typescript
async findCreatedBetween(start: Date | string, end: Date | string): Promise<T[]>
```

**Приклад:**

```typescript
const posts = await postRepo.findCreatedBetween('2024-01-01', '2024-01-31')
```

#### findUpdatedAfter {#findupdatedafter}

Знайти записи, оновлені після певної дати.

<!-- doc-snippet: skip -->
```typescript
async findUpdatedAfter(date: Date | string): Promise<T[]>
```

**Приклад:**

```typescript
const yesterday = new Date()
yesterday.setDate(yesterday.getDate() - 1)
const updatedPosts = await postRepo.findUpdatedAfter(yesterday)
```

### Нещодавні записи {#recent-records}

#### findRecentlyCreated {#findrecentlycreated}

Отримати останні створені записи.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyCreated(limit?: number): Promise<T[]>
```

**Параметри:**

- `limit` — максимальна кількість записів (за замовчуванням: 10)

**Приклад:**

<!-- doc-snippet: skip -->
```typescript
// Get 10 most recently created posts
const latestPosts = await postRepo.findRecentlyCreated()

// Get 50 most recently created
const latestPosts = await postRepo.findRecentlyCreated(50)
```

#### findRecentlyUpdated {#findrecentlyupdated}

Отримати останні оновлені записи.

<!-- doc-snippet: skip -->
```typescript
async findRecentlyUpdated(limit?: number): Promise<T[]>
```

**Приклад:**

```typescript
const recentlyUpdated = await postRepo.findRecentlyUpdated(25)
```

### Пакетні операції {#batch-operations}

:::info{title="bulkCreate та bulkUpdate також обгортаються"}
Коли базовий репозиторій надає `bulkCreate()` і `bulkUpdate()`, плагін перевизначає і їх — пакетні записи отримують ті самі часові мітки, що й операції з окремими рядками, без жодного додаткового виклику.
:::

#### createMany {#createmany}

Створити кілька записів з автоматичними часовими мітками.

<!-- doc-snippet: skip -->
```typescript
async createMany(inputs: unknown[]): Promise<T[]>
```

**Приклад:**

```typescript
const posts = await postRepo.createMany([
  { title: 'Post 1', content: '...' },
  { title: 'Post 2', content: '...' },
  { title: 'Post 3', content: '...' }
])
// All posts have created_at set automatically
```

#### updateMany {#updatemany}

Оновити кілька записів з автоматичним `updated_at`. Використовує налаштований `primaryKeyColumn` для умови `WHERE`.

<!-- doc-snippet: skip -->
```typescript
async updateMany(ids: (number | string)[], input: unknown): Promise<T[]>
```

**Повертає:** масив оновлених записів.

**Приклад:**

```typescript
const updated = await postRepo.updateMany([1, 2, 3], { status: 'published' })
console.log(`Updated ${updated.length} posts`)
```

#### touchMany {#touchmany}

Оновити лише часові мітки для кількох записів. Використовує налаштований `primaryKeyColumn` для умови `WHERE`.

<!-- doc-snippet: skip -->
```typescript
async touchMany(ids: (number | string)[]): Promise<void>
```

**Приклад:**

```typescript
await postRepo.touchMany([1, 2, 3, 4, 5])

// For UUID primary keys, configure primaryKeyColumn:
// timestampsPlugin({ primaryKeyColumn: 'uuid' })
await userRepo.touchMany(['uuid-1', 'uuid-2', 'uuid-3'])
```

### Утиліти {#utilities}

#### touch {#touch}

Оновити лише часову мітку `updated_at` для запису. Використовує налаштований `primaryKeyColumn` для умови `WHERE`.

<!-- doc-snippet: skip -->
```typescript
async touch(id: number): Promise<void>
```

**Параметри:**

- `id` — первинний ключ запису (числовий)

**Повертає:** `void` (оновлює запис безпосередньо в базі)

**Приклад:**

```typescript
// Update user's last activity timestamp
await userRepo.touch(userId)

// Fetch the user to see the updated timestamp
const user = await userRepo.findById(userId)
console.log(`User last active: ${user.updated_at}`)
```

#### createWithoutTimestamps {#createwithouttimestamps}

Створити запис, оминаючи автоматичне встановлення часових міток.

<!-- doc-snippet: skip -->
```typescript
async createWithoutTimestamps(input: unknown): Promise<T>
```

**Приклад:**

```typescript
// Useful for data imports
const importedPost = await postRepo.createWithoutTimestamps({
  title: 'Imported Post',
  content: '...',
  created_at: originalCreatedAt // Preserve original date
})
```

#### updateWithoutTimestamp {#updatewithouttimestamp}

Оновити запис без зміни `updated_at`.

<!-- doc-snippet: skip -->
```typescript
async updateWithoutTimestamp(id: number, input: unknown): Promise<T>
```

**Приклад:**

```typescript
// Update view count without changing updated_at
await postRepo.updateWithoutTimestamp(postId, {
  view_count: post.view_count + 1
})
```

#### getTimestampColumns {#gettimestampcolumns}

Отримати налаштовані імена стовпців.

<!-- doc-snippet: skip -->
```typescript
getTimestampColumns(): { createdAt: string; updatedAt: string }
```

**Приклад:**

```typescript
const columns = postRepo.getTimestampColumns()
console.log(columns) // { createdAt: 'created_at', updatedAt: 'updated_at' }
```

## Автоматичне встановлення часових міток {#automatic-timestamp-setting}

### Під час створення {#on-create}

Плагін автоматично встановлює `created_at` під час вставлення записів:

```typescript
const post = await postRepo.create({
  title: 'Hello World',
  content: 'My first post'
})
console.log(post.created_at) // 2024-01-15T10:30:00.000Z
```

### Під час оновлення {#on-update}

Плагін автоматично встановлює `updated_at` під час оновлення записів:

```typescript
await postRepo.update(postId, { title: 'Updated Title' })
// updated_at is set automatically
```

## Як це працює {#how-it-works}

Плагін **не має перехоплювача запитів** — він працює повністю через хук `extendRepository()`. Коли створюється репозиторій, плагін перевизначає його методи запису так, щоб часові мітки додавалися до вхідних даних перед виконанням оригінального методу:

- `create()`, `createMany()` і `bulkCreate()` встановлюють `created_at` (і `updated_at`, коли `setUpdatedAtOnInsert` дорівнює `true`)
- `update()`, `updateMany()` і `bulkUpdate()` встановлюють `updated_at`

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

Оскільки плагін обгортає методи репозиторію, а не перехоплює запити, записи, виконані безпосередньо через виконавець або DAL (`executor.insertInto(...)`, сирі запити Kysely), **не** отримують часових міток — це стосується лише методів репозиторію.

## Використання з контейнером плагінів {#usage-with-plugin-container}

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

## Схема бази даних {#database-schema}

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

## Типи TypeScript {#typescript-types}

### TimestampsRepository {#timestampsrepository}

```typescript
type TimestampsRepository<Entity, DB> = Repository<Entity, DB> & TimestampMethods<Entity>
```

### Тип схеми бази даних {#database-schema-type}

```typescript
interface PostsTable {
  id: Generated<number>
  title: string
  content: string
  created_at: Generated<Date> // Generated - has default
  updated_at: Date | null // Nullable for new records
}
```

## Продуктивність {#performance}

Плагін часових міток додає мінімальні накладні витрати:

| Операція            | Накладні витрати                                                                       |
| ------------------- | -------------------------------------------------------------------------------------- |
| create              | +0.1 мс                                                                                |
| update              | +0.1 мс                                                                                |
| findRecentlyCreated | +0.2 мс                                                                                |
| createMany          | Один пакетний INSERT у PostgreSQL/SQLite; порядова вставка як резервний варіант у MySQL/MSSQL |

`createMany()` виконує один пакетний запит `INSERT ... RETURNING` у PostgreSQL та SQLite. MySQL і MSSQL не підтримують `RETURNING`, тому метод переходить до порядового вставлення з подальшим отриманням кожного запису за первинним ключем — по два запити на запис, отже вартість зростає лінійно залежно від кількості.

## Підтримка стовпця первинного ключа {#primary-key-column-support}

Параметр `primaryKeyColumn` використовується всіма методами, що працюють за ідентифікатором:

| Метод             | Враховує `primaryKeyColumn`?         |
| ----------------- | ------------------------------------ |
| `create()`        | Не застосовується                    |
| `update()`        | Не застосовується                    |
| `touch(id)`       | ✅ Так                                |
| `updateMany(ids)` | ✅ Так                                |
| `touchMany(ids)`  | ✅ Так                                |
| `createMany()`    | ✅ Так (для резервного варіанта MySQL) |

## Найкращі практики {#best-practices}

### 1. Індексуйте стовпці часових міток {#1-index-timestamp-columns}

```sql
CREATE INDEX idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX idx_posts_updated_at ON posts(updated_at DESC);
```

### 2. Використовуйте для відстеження активності {#2-use-for-activity-tracking}

```typescript
// Track user activity without explicit field
app.use(async (req, res, next) => {
  if (req.user) {
    await userRepo.touch(req.user.id)
  }
  next()
})
```

### 3. Поєднуйте з іншими плагінами {#3-combine-with-other-plugins}

```typescript
const orm = await createORM(db, [
  timestampsPlugin(), // Handles timestamps
  softDeletePlugin(), // Handles deleted_at separately
  auditPlugin() // Full audit trail
])
```

### 4. Виключайте системні таблиці {#4-exclude-system-tables}

```typescript
timestampsPlugin({
  excludeTables: ['migrations', 'audit_logs', 'system_config']
})
```

## Валідація схеми (необов’язково) {#schema-validation-optional}

Плагін часових міток надає необов’язкові схеми Zod для валідації конфігурації. Це корисно для CLI-інструментів, розбору файлів конфігурації та валідації під час виконання.

:::info{title="Окремий експорт"}
Схеми експортуються з `@kysera/timestamps/schema`, щоб залишити Zod необов’язковою залежністю. Основний експорт `@kysera/timestamps` працює і без встановленого Zod.
:::

### TimestampsOptionsSchema {#timestampsoptionsschema}

Схема Zod для валідації конфігурації `TimestampsOptions`.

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

### Поля схеми {#schema-fields}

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

### Виведення типів {#type-inference}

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

## Дивіться також {#see-also}

- [Посібник із плагіна Timestamps](/uk/docs/plugins/timestamps)
- [@kysera/repository](/uk/docs/api/repository)
- [@kysera/soft-delete](/uk/docs/api/soft-delete)
